# SPEC 10 — Desmarcar lección completada en una inscripción

> **Status:** Aprobado
> **Depende de:** —
> **Fecha:** 2026-12-03
> **Objetivo:** Que un alumno pueda desmarcar una lección que había marcado como completada, con el progreso, `completed_at` y `last_lesson` de la inscripción recalculados de forma consistente en los dos sentidos.

## Por qué existe este spec

Hoy el progreso de una inscripción es de ida nomás: `POST /api/enrollments/mark-lesson-completed` agrega la lección a `completed_lessons` y no hay forma de deshacerlo. Un click equivocado queda para siempre, y el frontend no tiene cómo ofrecer un checkbox que se pueda destildar.

Además, al abrir ese camino quedan a la vista tres cosas del marcado actual (`src/domain/use-cases/enrollment/mark-lesson-as-completed.ts`):

- Curso, lección y usuario inexistentes lanzan `CustomError.internalServer`, cuyo mensaje **llega al cliente** con un 500 (según `CLAUDE.md`, `internalServer` no es para esto: son 404).
- El progreso se calcula con `Math.min( 100 , completadas / totalLecciones * 100 )`. El techo tapa el síntoma de contar lecciones completadas que ya no pertenecen a ningún módulo del curso, en vez de no contarlas.
- `EnrollmentModel` tiene `completed_at`, `last_lesson` y `last_accessed_at` con `default: null` y **nadie los escribe nunca**. El modelo miente sobre el estado de la inscripción.

El verbo también está mal: marcar una lección no crea un recurso, modifica `completed_lessons` de una inscripción existente.

## Scope

**Incluye:**

- Use-case nuevo `UnmarkLessonAsCompleted` en `src/domain/use-cases/enrollment/`.
- Helper de dominio compartido que calcula progreso y finalización a partir de `completed_lessons` + módulos del curso, usado por los dos use-cases.
- Reescritura de `MarkLessonAsCompleted`: usa el helper, cambia `internalServer` por `notFound`/`badRequest`, y pasa a escribir `last_lesson`, `last_accessed_at` y `completed_at`.
- `PUT /api/enrollments/completed-lessons` (marcar) y `DELETE /api/enrollments/completed-lessons` (desmarcar). **Se elimina** `POST /api/enrollments/mark-lesson-completed`.
- `UpdateEnrollmentDto`: factory que transporta los campos nuevos, y whitelist del `$set` ampliada en `EnrollmentDatasourceImpl.updateEnrollment`.
- Tests unitarios con mocks de los dos use-cases y del helper (`tests/domain/enrollment/`, carpeta nueva).

**Fuera de alcance:**

- Adaptar el frontend (seminario-angular) al cambio de verbo y de path.
- Un endpoint de "estoy viendo esta lección" que escriba `last_accessed_at` sin completar nada.
- Migración de datos: las inscripciones ya existentes no se recalculan; se corrigen solas la próxima vez que se marca o desmarca una lección.
- `FindNextLessonForEnrollment`, que **está montado** en `GET /api/lessons/next/:id_enrollment` (`lesson-routes.ts` → `LessonController.findNextLesson`), no se rediseña acá: eso es el spec 13. Ver riesgos.
- Permitir que admin o el profesor del curso corrijan el progreso de un alumno.

## Modelo de datos

No hay campos nuevos. El spec **empieza a usar** tres campos que ya existen en `src/data/mongo/models/enrollment.model.ts`, en `IEnrollmentModel` y en `EnrollmentEntity`:

| Campo | Tipo | Quién lo escribe a partir de este spec |
|---|---|---|
| `completed_lessons` | ObjectId[] → Lesson | marcar agrega al final; desmarcar quita |
| `progress` | Number 0..100 | recalculado en los dos sentidos por el helper |
| `completed_at` | Date \| null | se sella cuando `completed_lessons` cubre todas las lecciones del curso; vuelve a `null` en cuanto deja de cubrirlas |
| `last_lesson` | ObjectId → Lesson \| null | al marcar, la lección marcada. Al desmarcar, el último elemento que queda en `completed_lessons` (`null` si queda vacío) |
| `last_accessed_at` | Date \| null | `new Date()` en cada marcado y en cada desmarcado |

`EnrollmentMapper` ya mapea los tres, así que la respuesta del endpoint los expone sin tocar el mapper.

### DTO y whitelist de escritura

`UpdateEnrollmentDto.progressUpdate` queda obsoleto: pasa a ser `UpdateEnrollmentDto.completionUpdate( id, { progress, completed_lessons, last_lesson, last_accessed_at, completed_at } )`, de uso interno (ningún campo sale de `req.body`). `EnrollmentDatasourceImpl.updateEnrollment` suma los tres campos a su whitelist **campo por campo**, nunca por spread (write-path rule de `CLAUDE.md`). `last_lesson` y `completed_at` aceptan `null` deliberadamente: `null` acá significa "no hay", no "no tocar".

## Helper de progreso

`src/domain/helpers/enrollment-progress.ts`:

```ts
calculateEnrollmentProgress( completed_lessons : string[] , modules : ModuleEntity[] )
    : { progress : number , completed_lessons : string[] , total : number , is_course_completed : boolean }
```

- Arma el set de ids de lecciones del curso con `modules.flatMap( m => m.lessons )`.
- **Intersecta** `completed_lessons` con ese set, conservando el orden original. Ese array filtrado es el que se persiste: una lección que se movió fuera de todos los módulos deja de contar (y deja de inflar el progreso), en vez de quedar tapada por `Math.min( 100 , … )`.
- `progress = ( completadas / total ) * 100` **redondeado a entero** (decidido por Martin: 1 de 3 es `33`, no `33.33`). Con lecciones pendientes el valor tiene techo 99: el `100` queda reservado al curso completo, para que 199/200 no muestre "100%" sin estarlo.
- `is_course_completed = total > 0 && completadas === total`.
- Si el curso no tiene lecciones en sus módulos (`total === 0`) devuelve `progress: 0`, `is_course_completed: false` y `completed_lessons: []`. **El helper no lanza**: el 400 `'El curso no tiene lecciones para completar.'` lo tiran `MarkLessonAsCompleted` y `UnmarkLessonAsCompleted`, que son el camino de escritura. El motivo es que el spec 13 reutiliza este mismo helper para el curriculum del curso, y ahí un curso sin lecciones tiene que responder 200 con progreso 0, no un error. El `Infinity` que se persistía antes (x/0) sigue siendo imposible.
- **Fuente única de verdad del orden y del conteo: los módulos del curso**, no la colección de lecciones. Una lección que no pertenece a ningún módulo no cuenta, no se persiste en `completed_lessons` y tampoco aparece en la navegación del spec 13. Las dos specs comparten esta regla a propósito: si una contara por módulos y la otra por `id_course`, el progreso y la lección sugerida se contradirían.

## Endpoints (`/api/enrollments`, los dos con JWT)

| Método | Ruta | Body | Use-case | Respuesta |
|---|---|---|---|---|
| `PUT` | `/completed-lessons` | `{ id_course, id_lesson }` | `MarkLessonAsCompleted` | 200 + inscripción actualizada |
| `DELETE` | `/completed-lessons` | `{ id_course, id_lesson }` | `UnmarkLessonAsCompleted` | 200 + inscripción actualizada |

Permisos: la inscripción se resuelve siempre con `findEnrollmentByUserIdAndCourseId( req.user.id , id_course )`. No se lee `id_user` del body ni de la URL, así que no hay forma de tocar la inscripción de otro.

Coherencia lección ↔ curso: los dos use-cases chequean `lesson.id_course === id_course` (`LessonEntity` ya trae `id_course`) **antes** de tocar `completed_lessons`. Hoy nada lo valida: con el `id_course` de un curso en el que sí estoy inscripto y el `id_lesson` de un curso ajeno, la lección entra igual en mi array. El guard corta eso en el use-case, no sólo en el cálculo del progreso.

Errores:

| Caso | Respuesta |
|---|---|
| Sin JWT | 401 `CustomError.unauthorized` |
| Falta `id_course` o `id_lesson` | 400 |
| Curso o lección inexistentes | 404 (hoy: 500) |
| La lección existe pero es de otro curso | 400 `'La lección no pertenece al curso indicado.'` |
| Sin inscripción en el curso | 404 `'No estás inscrito en el curso indicado.'` |
| `PUT` de una lección ya completada | 400 `'La lección ya ha sido marcada como completada anteriormente.'` |
| `DELETE` de una lección que no está completada | 400 `'La lección no está marcada como completada.'` |
| Curso sin lecciones en sus módulos | 400 |

El 400 del `DELETE` es deliberado y simétrico con el del `PUT`: si el front pide desmarcar algo que el backend no tiene como completado, su estado estaba desfasado y conviene que lo sepa.

## Archivos

```
src/domain/helpers/enrollment-progress.ts                            (nuevo)
src/domain/use-cases/enrollment/unmark-lesson-as-completed.ts        (nuevo)
src/domain/use-cases/enrollment/mark-lesson-as-completed.ts          (reescrito sobre el helper)
src/domain/dtos/enrollment/update-enrollment.dto.ts                  (completionUpdate)
src/infraestructure/datasources/enrollment-datasource-impl.ts        (whitelist del $set)
src/presentation/enrollment/enrollment-controller.ts                 (unmarkLessonAsCompleted)
src/presentation/enrollment/enrollment-routes.ts                     (PUT + DELETE, se va el POST)
tests/domain/enrollment/enrollment-progress.test.ts                  (nuevo)
tests/domain/enrollment/mark-lesson-as-completed.test.ts             (nuevo)
tests/domain/enrollment/unmark-lesson-as-completed.test.ts           (nuevo)
```

No hay cambios en `dependency-container.ts`: `EnrollmentController` ya recibe todos los repositorios que necesitan los dos use-cases.

## Plan de implementación

Cada paso deja el sistema compilando.

1. **Helper.** `calculateEnrollmentProgress` + su test unitario (sin DB, sin mocks de repositorio): intersección, redondeo, `is_course_completed`, `total === 0` → `progress: 0` sin lanzar, lección completada fuera de los módulos.
2. **DTO + datasource.** `UpdateEnrollmentDto.completionUpdate` y la whitelist ampliada de `updateEnrollment`. `progressUpdate` se elimina en el paso 3, así que acá pueden convivir un momento.
3. **Reescribir `MarkLessonAsCompleted`** sobre el helper: `notFound` en lugar de `internalServer`, guard de `lesson.id_course === id_course`, y cálculo de `last_lesson = id_lesson`, `last_accessed_at = new Date()`, `completed_at = is_course_completed ? new Date() : null`. Se borra `progressUpdate`.
4. **`UnmarkLessonAsCompleted`.** Mismas validaciones, saca la lección del array, recalcula con el helper, retrocede `last_lesson` al último elemento vivo (`null` si queda vacío) sólo si la desmarcada era `last_lesson`, `last_accessed_at = new Date()`, `completed_at = null` cuando ya no está completo.
5. **Presentación.** Método `unmarkLessonAsCompleted` en el controller (espeja el actual), rutas `PUT` y `DELETE /completed-lessons`, baja del `POST /mark-lesson-completed`.
6. **Tests de los dos use-cases** con mocks de los repositorios, al estilo de `tests/domain/auth/`.
7. `npx tsc --noEmit` + `npm test`.

## Criterios de aceptación

- `DELETE /api/enrollments/completed-lessons` con `{ id_course, id_lesson }` de una lección completada la saca de `completed_lessons` y devuelve 200 con la inscripción actualizada.
- Tras ese `DELETE`, `progress` baja al valor que corresponde al nuevo conteo.
- `DELETE` de una lección que no está en `completed_lessons` → 400.
- `DELETE` sobre un curso en el que el usuario no está inscripto → 404.
- `DELETE` sin `Authorization` → 401.
- No existe forma de desmarcar una lección de la inscripción de otro usuario (no se lee `id_user` del request).
- `PUT` con un `id_lesson` que pertenece a otro curso → 400, y `completed_lessons` queda intacto (hoy la lección ajena se agrega sin chequeo).
- Lo mismo para el `DELETE`: 400 si la lección no es del curso indicado.
- Completar la última lección pendiente deja `completed_at` con fecha; desmarcar cualquiera de las completadas lo vuelve a `null`.
- `last_lesson` queda en la lección marcada después de un `PUT`; después de desmarcar esa misma lección, queda en el último elemento vivo de `completed_lessons` (o `null` si quedó vacío).
- `last_accessed_at` se actualiza en los dos endpoints.
- Una lección completada que ya no pertenece a ningún módulo del curso no cuenta para `progress` ni para `completed_at`, y queda fuera del `completed_lessons` persistido.
- `PUT /api/enrollments/completed-lessons` se comporta como el `POST` anterior en los casos felices y responde 404 (no 500) si el curso o la lección no existen.
- `POST /api/enrollments/mark-lesson-completed` deja de existir.
- `npx tsc --noEmit` sin errores y los tests nuevos pasan.

## Decisiones

- **`PUT` para marcar y `DELETE` para desmarcar** (decidido por Martin): marcar no crea un recurso, modifica `completed_lessons` de una inscripción existente. El path pasa a nombrar el recurso (`/completed-lessons`) en lugar de un verbo (`/mark-lesson-completed`).
- **Los ids van en el body en los dos endpoints** (decidido por Martin): simetría total entre `PUT` y `DELETE`, un solo parseo. Express lee body en `DELETE` sin problema.
- **El `POST` viejo se elimina, sin alias deprecado** (decidido por Martin): mismo criterio que el spec 08 con `/category/:slug`. El frontend se adapta después.
- **Sólo el dueño de la inscripción puede marcar y desmarcar** (decidido por Martin): ni admin ni el profesor del curso. Mantiene el request sin `id_user` y cierra la puerta por diseño, no por chequeo.
- **400 al desmarcar algo que no está completado** (decidido por Martin): simétrico con el 400 de marcar dos veces. Descartada la variante idempotente 200, que ocultaría estados desfasados en el front.
- **Se arregla el camino de marcar en el mismo spec** (decidido por Martin): un solo helper de progreso y `notFound` en lugar de `internalServer`. Lo alternativo era duplicar la fórmula en el use-case nuevo y arrastrar el bug a dos lugares.
- **Progreso por intersección en lugar de `Math.min( 100 , … )`**: el techo del 100 era un parche sobre lecciones completadas que ya no están en ningún módulo. El helper las descarta y además las saca del array persistido, así el dato se autocorrige.
- **`completed_at` por cobertura de lecciones, no por `progress === 100`** (decidido por Martin): se compara contra el total real de los módulos. Y se limpia al desmarcar — es un flag de estado, no una fecha histórica de finalización.
- **`last_lesson` significa "la última lección que tocó"** (decidido por Martin), no "dónde quedó el cursor": el marcado es la única señal de actividad que existe hoy. `last_accessed_at` se mueve con él.
- **Desmarcar también actualiza `last_accessed_at`**: es actividad del alumno igual que marcar. Decisión chica, se anota para que no parezca un olvido.
- **La lección tiene que ser del curso indicado** (pedido por Martin): guard explícito con 400, en lugar de dejar que la intersección del helper la descarte en silencio. El error dice qué pasó y el array nunca queda contaminado.
- **Las inscripciones existentes no se migran**: `completed_at`/`last_lesson` quedan en `null` hasta el primer marcado o desmarcado posterior. Un script de backfill sería un spec propio.

## Riesgos

- **El frontend que llame a `POST /mark-lesson-completed` se rompe** hasta que migre a `PUT /completed-lessons`. Es el mismo riesgo asumido en el spec 08.
- **`GET /api/lessons/next/:id_enrollment` está vivo y este spec cambia su resultado observable.** `FindNextLessonForEnrollment` deduce la próxima lección del **último elemento de `completed_lessons`** (orden de marcado, no de lección) y devuelve `lesson_number + 1`. Con las lecciones 1, 2 y 3 completadas, desmarcar la 2 deja el array en `[1, 3]`: la "próxima" sigue siendo la 4 y **la 2 queda inalcanzable**. El endpoint además ya falla hoy por dos motivos propios: la numeración arranca en 0 cuando la lección la crea la API (`create-lesson.ts`) y en 1 cuando la crea el seed (`seed.ts`), y borrar una lección deja huecos que vuelven `null` al `lesson_number + 1`. El rediseño —posición en la lista ordenada en lugar de aritmética— es el **spec 13**.
- **Orden entre specs**: el spec 13 consume `last_lesson`, que este spec empieza a escribir. Implementar el 10 antes del 13.
- `progress` persistido puede cambiar de valor para inscripciones viejas la primera vez que se marca o desmarca algo, porque la fórmula pasa a descartar lecciones huérfanas. Es la corrección buscada, pero es un cambio de dato observable.
- `DELETE` con body: algún cliente HTTP viejo o un proxy podría descartarlo. Si aparece, la salida es mover los ids a la URL.
