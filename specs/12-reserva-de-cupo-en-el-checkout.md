# SPEC 12 — Reserva de cupo en el checkout y reversión del pago

> **Status:** Borrador
> **Depende de:** SPEC 03 (`spots_remaining`)
> **Fecha:** 2026-12-03
> **Objetivo:** Que el cupo quede reservado desde que se crea la orden hasta que el pago se resuelve, con liberación de las reservas vencidas, webhook idempotente y un estado explícito para el pago aprobado que no se pudo entregar.

## Por qué existe este spec

El cupo se chequea en un momento y se consume en otro:

- `CreateOrder` lee el curso y rechaza si `spots_remaining === 0` (`create-order.ts:35`), pero **no toma nada**.
- El cupo recién se consume en `EnrollmentDatasourceImpl.saveEnrollment`, con un `findOneAndUpdate` + `$inc` atómico — la única defensa real contra inscripciones concurrentes.
- Entre esos dos momentos puede pasar cualquier cosa: con `capacity: 1`, dos alumnos pueden crear su orden a la vez y los dos pagan.

Cuando llega el webhook del segundo, `FulfillPayment` ya actualizó el pago a `'processed'` y después `saveEnrollment` lanza `CustomError.badRequest('El curso no existe o ya no tiene cupos disponibles.')` dentro de un **fire-and-forget** (`order-controller.ts:31`, `.catch( error => console.log(error) )`). Resultado: alumno cobrado, pago `'processed'`, sin inscripción, y el único rastro es una línea en el log.

Encima está la deuda que `CLAUDE.md` ya anota: no hay guard de idempotencia, así que una redelivery del webhook **duplica inscripciones**. Mientras eso siga, cualquier conteo de cupo se corrompe igual y reservar no sirve de nada: por eso entra en este spec.

## Scope

**Incluye:**

- `Course.reserved_spots` y `spots_remaining = capacity - current_enrolled - reserved_spots`.
- `Payment.expires_at` y el estado nuevo `'reverted'` en el enum de `status`.
- Reserva atómica de cupo al crear la orden, todo-o-nada para el carrito entero.
- Liberación de la reserva: pago rechazado, fallo del gateway, o vencimiento (barrido perezoso al crear una orden).
- Promoción de reserva a inscripción: un solo movimiento `reserved_spots -1 / current_enrolled +1` + creación del `Enrollment`.
- Guard de idempotencia en `FulfillPayment` (cierra la deuda de redelivery).
- Caso borde "aprobado sin cupo": pago a `'reverted'`, sin inscripciones, mail al alumno y al administrador.
- Tests unitarios con mocks de `CreateOrder`, `FulfillPayment` y el barrido.

**Fuera de alcance:**

- Reembolsos automáticos vía MercadoPago (`PaymentService` no gana `refundOrder`). La plata la devuelve una persona.
- Reembolsos parciales y entregas parciales del carrito.
- Un cron o worker: el barrido es perezoso, en el camino de escritura.
- Mandar la expiración al gateway (`expiration_time` de la orden de MercadoPago).
- Migrar los cursos existentes: `reserved_spots` se lee con `$ifNull` mientras el campo no esté.
- Adaptar el frontend al estado `'reverted'`.

## Modelo de datos

### `Course` (`src/data/mongo/models/course.model.ts`)

| Campo | Tipo | Notas |
|---|---|---|
| `reserved_spots` | Number, `default: 0`, `min: 0` | Cupos tomados por pagos `pending` que todavía no vencieron. Nunca negativo: todo `$inc` de -1 va con guard `reserved_spots: { $gt: 0 }`. |

`CourseEntity.calculateSpotsRemaining( capacity , current_enrolled , reserved_spots )` pasa a restar los tres, y `course.mapper.ts` le pasa el campo nuevo. `capacity: null` sigue significando ilimitado y devuelve `null`.

### `Payment` (`src/data/mongo/models/payment.model.ts`)

| Campo | Tipo | Notas |
|---|---|---|
| `expires_at` | Date \| null | Vencimiento de la reserva. Se escribe al crear el pago `pending` (`now + 30 min`). `null` en pagos ya resueltos y en los viejos. |
| `status` | String enum | Pasa a `['pending','in_process','processed','rejected','reverted']` |

`'reverted'` = el gateway aprobó pero **no pudimos entregar** (no había cupo). Es distinto de `'rejected'` (el gateway no aprobó) justamente porque hay plata que alguien tiene que mirar. `PaymentEntity` y `PaymentResponseDto` suman `expires_at`; `'processed'` sigue siendo el único estado de éxito.

**Sin índice TTL en `expires_at`**: a diferencia de `SingleUseTokenModel`, acá el documento no se tira al vencer — el pago es un registro contable y el vencimiento sólo dispara la liberación del cupo.

## Flujo de reserva

### Crear la orden (`POST /api/orders`)

1. Usuario logueado (igual que hoy).
2. **Barrido perezoso**: por cada curso del carrito, `ReleaseExpiredReservations` libera las reservas vencidas de ese curso (ver abajo).
3. Se recalculan los precios desde `CourseRepository` (igual que hoy) y se arma el total.
4. Dentro de `unitOfWork.startTransaction`:
   - por cada curso, `CourseRepository.reserveSpot( id_course , ts )`;
   - `PaymentRepository.createPayment` con `status: 'pending'`, `id_payment: null`, `expires_at: now + 30 min`.
   Si algún `reserveSpot` devuelve `false`, se lanza `CustomError.badRequest( 'El curso "<title>" no tiene cupos disponibles.' )` y **la transacción aborta**: no queda ni pago ni reservas a medias.
5. **Fuera de la transacción**, `orderRepository.createOrder` contra MercadoPago (`external_reference` = `_id` del pago, como hoy). Una llamada HTTP a un tercero no va adentro de una transacción de Mongo: la mantendría abierta todo lo que tarde el gateway.
6. Si el gateway falla o tira: se liberan las reservas y el pago queda `'rejected'`. El error se propaga al cliente como hasta ahora.
7. Si el gateway responde `'processed'` en el acto, se promueven las reservas a inscripciones (misma rutina que usa el webhook) y el pago se actualiza con `id_payment` y `status`.

`reserveSpot` es el mismo truco que ya usa `saveEnrollment`, un solo `findOneAndUpdate` atómico:

```ts
CourseModel.findOneAndUpdate(
    {
        _id : id_course,
        $or : [
            { capacity : { $exists : false } },
            { capacity : null },
            { $expr : { $lt : [ { $add : [ { $ifNull : [ "$current_enrolled" , 0 ] } ,
                                           { $ifNull : [ "$reserved_spots"   , 0 ] } ] } , "$capacity" ] } },
        ],
    },
    { $inc : { reserved_spots : 1 } },
    { new : true , session },
)
```

### Promover la reserva a inscripción

`EnrollmentRepository.saveEnrollmentFromReservation( dto , ts )`: `$inc { reserved_spots: -1, current_enrolled: +1 }` con guard `reserved_spots: { $gt : 0 }`, más el `EnrollmentModel.create` en la misma sesión. Si el guard no matchea (la reserva venció y el cupo se lo llevó otro), devuelve `null` y el llamador revierte todo el pago.

`saveEnrollment` **se conserva tal cual** para `EnrollUserInCourse` (inscripción directa, sin pago de por medio): ahí no hay reserva previa que consumir.

### Liberar

`ReleaseExpiredReservations.execute( id_course )`, use-case de dominio llamado por `CreateOrder`:

1. `PaymentRepository.findExpiredPendingByCourseId( id_course )` → pagos `pending` con `expires_at < now` que incluyan ese curso.
2. Por cada uno, **claim atómico**: `findOneAndUpdate({ _id, status: 'pending', expires_at: { $lt: now } }, { $set: { status: 'rejected', expires_at: null } })`. Sólo el que se queda con el documento libera los cupos — mismo patrón de claim que los tokens de un solo uso del spec 06, y la razón es la misma: dos llamadas concurrentes no pueden liberar dos veces.
3. El ganador hace `$inc { reserved_spots: -1 }` (con guard `$gt: 0`) por cada curso del pago.

Un pago vencido queda en `'rejected'` y no en `'reverted'`: nunca se aprobó nada, y el gateway también da por vencida su orden. Si más tarde llega un `'processed'` igual, lo cubre el caso borde.

## Webhook idempotente (`POST /api/orders/notifications`)

`FulfillPayment` sigue leyendo el estado autoritativo del gateway (`findOrderById`) en lugar de confiar en el body. Lo que cambia:

1. **Claim**: `PaymentRepository.claimForFulfillment( { id_payment , status } )` → `findOneAndUpdate({ id_payment, status: { $ne: 'processed' } }, { $set: { status, … } }, { new: true })`. Si devuelve `null`, el pago ya estaba `'processed'`: se sale sin hacer nada. Eso cierra la duplicación por redelivery.
2. Si el estado del gateway **no** es `'processed'` (rechazado/cancelado), se liberan las reservas del pago y listo.
3. Si es `'processed'`, en una transacción: `saveEnrollmentFromReservation` por cada curso del pago.
   - Todas bien → commit, pago `'processed'`.
   - Alguna devuelve `null` → **abort**: ninguna inscripción, pago a `'reverted'`, y mails (fire-and-forget, fuera de la transacción) al alumno y al administrador. Todo-o-nada: no se entrega medio carrito.

El controller sigue respondiendo 200 inmediato y despachando `FulfillPayment` fire-and-forget. Lo que ya no pasa es que el único rastro de un fallo sea un `console.log`: el estado `'reverted'` queda en la base y los mails salen.

### Mails

Dos templates nuevos en `src/domain/helpers/email-templates.ts`:

- `buildPaymentRevertedHtml( { amount , course_titles } )` → al alumno: su pago se aprobó, el cupo se agotó, se le va a devolver el dinero.
- `buildPaymentRevertedAdminHtml( { id_payment , id_user , amount , course_titles } )` → al administrador, con los datos para hacer el reembolso a mano.

El destinatario administrativo es `envs.MAILER_EMAIL` (la misma casilla que envía). No se agrega una env var nueva en este spec; si hace falta separar la casilla de avisos, es un `ADMIN_EMAIL` más adelante.

## Archivos

```
src/data/mongo/models/course.model.ts                     (reserved_spots)
src/data/mongo/models/payment.model.ts                    (expires_at + 'reverted')
src/domain/entities/course.entity.ts                      (calculateSpotsRemaining con 3 argumentos)
src/domain/entities/payment.entity.ts                     (expires_at)
src/domain/dtos/payment/payment-request.dto.ts            (expires_at)
src/domain/dtos/payment/payment-update.dto.ts             (factories: reverted, releaseExpired, claim)
src/domain/dtos/payment/payment.response.ts               (expires_at)
src/domain/repository/course-repository.ts                (reserveSpot / releaseSpot)
src/domain/repository/enrollment-repository.ts            (saveEnrollmentFromReservation)
src/domain/repository/payment-repository.ts               (claimForFulfillment / findExpiredPendingByCourseId)
src/domain/datasources/{course,enrollment,payment}-datasource.ts
src/domain/use-cases/payment/release-expired-reservations.ts   (nuevo)
src/domain/use-cases/order/create-order.ts                (reserva + UnitOfWork)
src/domain/use-cases/payment/fulfill-payment.ts           (claim + promoción + reversión)
src/domain/helpers/email-templates.ts                     (2 templates)
src/infraestructure/datasources/{course,enrollment,payment}-datasource-impl.ts
src/infraestructure/repositories/{course,enrollment,payment}-repository-impl.ts
src/infraestructure/mappers/{course,payment}.mapper.ts
src/presentation/order/order-controller.ts                (wiring de los use-cases)
src/presentation/dependency-container.ts                  (unitOfWork y mailer al OrderController)
src/data/mongo/seed.ts                                    (reserved_spots: 0)
tests/domain/order/create-order.test.ts                   (nuevo)
tests/domain/payment/fulfill-payment.test.ts              (nuevo)
tests/domain/payment/release-expired-reservations.test.ts (nuevo)
```

## Plan de implementación

1. **Esquema y entidades**: `reserved_spots`, `expires_at`, `'reverted'` en el enum, `calculateSpotsRemaining` con el tercer argumento, mappers y DTOs de respuesta. Cambio aditivo: todo sigue funcionando con `reserved_spots = 0`.
2. **`reserveSpot` / `releaseSpot`** en course (datasource + repository), con los `$ifNull` para los cursos que no tienen el campo.
3. **`saveEnrollmentFromReservation`** en enrollment, dejando `saveEnrollment` intacto.
4. **`claimForFulfillment`** y **`findExpiredPendingByCourseId`** en payment, con sus factories en `PaymentUpdateDto`.
5. **`ReleaseExpiredReservations`** + sus tests: claim por pago, liberación una sola vez, idempotente si se llama dos veces.
6. **`CreateOrder`**: barrido, transacción reserva+pago, gateway afuera, compensación si el gateway falla, promoción si vuelve `'processed'`.
7. **`FulfillPayment`**: claim de idempotencia, liberación en los estados no aprobados, promoción todo-o-nada y reversión con mails.
8. **Wiring** en `OrderController` y `dependency-container.ts` (`unitOfWork`, `mailerService`).
9. **`seed.ts`** con `reserved_spots: 0`.
10. `npx tsc --noEmit` + `npm test`.

## Criterios de aceptación

- Con `capacity: 1` y un pago `pending` vivo, `spots_remaining` es 0 y una segunda orden sobre ese curso responde 400 — aunque todavía no haya ninguna inscripción.
- Si un curso del carrito no tiene cupo, no se crea el pago ni se reserva nada de los otros cursos del carrito (400).
- Si MercadoPago falla al crear la orden, la reserva se libera y `spots_remaining` vuelve al valor anterior.
- Pasados 30 minutos sin resolverse, el pago queda `'rejected'` y el cupo vuelve a estar disponible en la siguiente creación de orden sobre ese curso.
- Dos llamadas concurrentes al barrido liberan el cupo una sola vez (`reserved_spots` nunca queda negativo).
- Un webhook `'processed'` repetido (redelivery) **no** crea inscripciones duplicadas: la segunda ejecución sale sin tocar nada.
- Webhook `'processed'` cuando el cupo ya no está: el pago queda en `'reverted'`, no se crea ninguna inscripción (ni de los otros cursos del carrito) y salen los dos mails.
- Webhook con estado rechazado: el pago queda `'rejected'` y las reservas liberadas.
- Una inscripción creada desde un pago mueve exactamente un cupo: `reserved_spots -1`, `current_enrolled +1`.
- `EnrollUserInCourse` (inscripción sin pago) sigue funcionando igual, consumiendo `current_enrolled` con su guard atómico.
- Cursos con `capacity: null` no reservan nada y nunca rechazan por cupo.
- `npx tsc --noEmit` sin errores y los tests nuevos pasan.

## Decisiones

- **Reservar al crear la orden y liberar si no se aprueba** (decidido por Martin): previene la sobreventa en vez de compensarla después. Descartado el reembolso automático como mecanismo principal: habría requerido automatizar una operación de plata en el gateway sin tests de integración.
- **Todo o nada para el carrito** (decidido por Martin): una entrega parcial dejaría un pago cuyo monto no se corresponde con los items entregados, y exigiría reembolsos parciales.
- **La idempotencia del webhook entra en este spec** (decidido por Martin): sin ella, una redelivery duplica inscripciones y corrompe el conteo de cupo, con lo cual la reserva no garantizaría nada.
- **Estado nuevo `'reverted'`** (decidido por Martin): distingue "el gateway lo rechazó" de "lo aprobó y no pudimos entregar". Reusar `'rejected'` habría borrado la única señal de que hay plata para devolver.
- **`reserved_spots` como campo aparte, no reusar `current_enrolled`** (decidido por Martin): `current_enrolled` sigue significando inscriptos reales. Meter reservas ahí haría mentir a cualquier reporte y a la propia inscripción directa.
- **Reserva de 30 minutos, constante en código** (decidido por Martin): alcanza para pagar con tarjeta y reintentar, sin secuestrar el cupo medio día. No es env var: cambia con un deploy, no con configuración.
- **Barrido perezoso con `expires_at`, sin cron** (decidido por Martin): el repo no tiene scheduler ni workers, y el server sólo sirve HTTP. Montar un cron es infraestructura nueva para un problema que el camino de escritura resuelve.
- **Aprobado sin cupo: `'reverted'` + mails, sin reembolso automático** (decidido por Martin): queda registrado y lo resuelve una persona. Descartado inscribir igual pasando el cupo, que rompería la garantía de `capacity`.
- **La llamada al gateway queda fuera de la transacción de Mongo**: una transacción no puede quedar abierta esperando a un tercero. La compensación es explícita (liberar + `'rejected'`) en lugar de un rollback.
- **El claim como guard de concurrencia**, tanto para la idempotencia del webhook como para la liberación de vencidos: es el mismo patrón del spec 06 (`findOneAndDelete` atómico de los tokens de un solo uso) — gana uno solo y el resto no hace nada.
- **Sin TTL index en `expires_at`**: el pago vencido no se borra, se marca. Es un registro contable.
- **Los cursos existentes no se migran**: `reserved_spots` se lee con `$ifNull` mientras falte el campo, igual que se hizo con `capacity`.

## Interacción con el spec 11 (curso borrado con reservas vivas)

La cascada del spec 11 no toca los `Payment` (decisión de ese spec), así que borrar un curso deja pagos `pending` que lo referencian. Comportamiento esperado, sin código extra:

- `reserved_spots` vive en el documento del curso, así que desaparece con él: no hay cupo que liberar ni que corregir.
- El barrido (`findExpiredPendingByCourseId` + claim) tolera que el curso no exista: el claim igual pasa el pago a `'rejected'` y el `$inc` de liberación simplemente no matchea ningún curso.
- Si después llega un `'processed'`, `saveEnrollmentFromReservation` no encuentra el curso → abort → pago a `'reverted'` + mails. Es exactamente el camino que este spec ya define para "aprobado sin cupo".

## Riesgos

- El barrido corre sólo al crear una orden. Un curso sin intentos de compra puede mostrar `spots_remaining` de menos (reservas vencidas no liberadas) en los listados. El primer checkout lo corrige; si molesta en la vitrina, el siguiente paso es barrer también en el camino de lectura.
- La expiración de 30 minutos no se le comunica a MercadoPago, así que su orden puede seguir pagable después de que liberamos el cupo. Ese es exactamente el caso `'reverted'`; mandar `expiration_time` al gateway lo volvería casi imposible y queda para otro spec.
- Medios de pago offline (efectivo, Rapipago) tardan más de 30 minutos por definición: con esos, el camino normal va a ser reserva vencida → `'reverted'` → reembolso manual. Si se van a soportar en serio, hace falta una duración distinta por medio de pago.
- `UnitOfWork` necesita replica set; `CreateOrder` pasa a depender de transacciones, igual que `EnrollUserInCourse`. En un Mongo standalone, crear órdenes empieza a fallar.
- `reserved_spots` puede quedar inflado si un proceso muere entre el commit de la reserva y la resolución del pago. El vencimiento de 30 minutos es la red que lo recupera; no hay reconciliación contra la realidad más allá de eso.
- El reembolso es manual: depende de que alguien lea el mail. Un `'reverted'` sin atender es un alumno cobrado sin curso.
