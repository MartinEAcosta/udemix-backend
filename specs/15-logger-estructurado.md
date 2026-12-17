# SPEC 15 — Logger estructurado: `LoggerPlugin`, winston y `HandlerResponses` como instancia

> **Status:** Aprobado — pendientes de observabilidad **resueltos por el [SPEC 16](./16-observabilidad-del-runtime.md)**
> **Depende de:** SPEC 14 (propagación de errores de `fromObject`)
> **Fecha:** 2026-12-15
> **Objetivo:** Que un error de runtime deje una línea de log consultable por campos —entidad, campo, `_id`, contexto— en vez de un `console.error` suelto, sin que nada de eso viaje al cliente; y cerrar el refactor que eso obliga: `HandlerResponses` deja de ser estático.

## Por qué existe este spec

El spec 14 hizo que un documento inconsistente lance `EntityValidationError` con stack, entidad, campo y `_id`. Lo que no resolvió es **dónde queda eso**: los dos caminos de log eran `console.error`, y la decisión explícita fue dejarlo así —"Un logger estructurado (pino/winston) en lugar de `console`. Es un cambio transversal y merece su propio spec"—. Ese es este spec.

Con `console.error`:

- No hay niveles. No se puede bajar el ruido en producción ni subirlo para debuggear.
- No hay campos. La información queda concatenada en un string, así que "todos los fallos de `CourseEntity`" o "todos los descartes de `findAllCourses`" se buscan por substring y no por consulta.
- No hay forma de dirigir la salida. Un recolector de logs necesita una línea por evento con una forma estable; `console.error( error )` imprime un objeto `Error` serializado por Node, distinto según el tipo de error.

Y hay un problema propio del spec 14 que sólo se ve con el logger puesto: el riesgo que el propio spec 14 anotaba —"`source` expone nombres internos de clases y campos … es un mapa parcial del modelo de datos"— dejaba de tener contrapartida. `source` viajaba al cliente porque el log no servía para encontrar el documento roto. Con el log estructurado sí sirve, así que `source` no necesita salir.

### Qué no se toca

- **El foco centralizado de errores.** `handleError` sigue siendo el único punto de traducción a HTTP, y `CustomError` sigue siendo la separación entre error operacional y error de programación. Igual que en el spec 14, lo único que cambia es qué pone la rama genérica en el body.
- **El contrato del sobre de respuesta.** `{ ok , status , error }` no cambia en ninguna rama. `body.error` sigue siendo el centinela `'Internal Server Error'` en los 500, así que el `readApiErrorMessage` del front sigue leyendo lo mismo. Cero cambios obligatorios en el front.
- **Las invariantes y la regla de descartar vs fallar fuerte del spec 14.** Ni una validación se agrega, se saca ni se afloja; los 7 call sites de listas conservan su decisión.

## Scope

**Incluye:**

- `LoggerPlugin` en `src/domain/services/`: clase abstracta con `log` / `error` / `warn` / `info` / `debug`, más los tipos `LogLevel`, `LogFormat` y `LogMeta`.
- `WinstonAdapter` en `src/config/adapters/`, exportado por el barrel como cualquier otro adapter.
- `LOG_LEVEL` y `LOG_FORMAT` en `envs.ts`, las dos con default.
- `HandlerResponses` pasa de métodos estáticos a instancia con `logger` por constructor, y se inyecta por constructor en los 11 controladores y los 2 middlewares que la usan (238 call sites).
- `mapSkippingInvalid` recibe el logger por parámetro y loguea por él.
- Se saca `source` del body del 500 y se borra `EntityValidationError.logLine`, con la actualización del spec 14 que eso implica.
- Fake de `LoggerPlugin` para tests (`tests/helpers/fake-logger.ts`) y reescritura de los tests que afirmaban sobre `console.error`.

**Fuera de alcance:**

- **Los `console.log` de debug que quedan en `src/`.** Son unos 20: 14 con la forma `console.log(error); return this.responses.handleError( error , res )` en lesson/file/payment/order-controller, y el resto en use-cases imprimiendo datos (`console.log( user.id )` en `create-order`, `console.log(gatewayResponse)`, `console.log('User exists:', userExists)` en `social-login-with-google`). Varios imprimen datos de usuario y merecen irse, pero es una limpieza de criterio por sitio, no mecánica, y mezclarla con 238 reemplazos haría el diff ilegible. Queda pendiente.
- Los `console.log` de `seed.ts`, `migrations/`, `server.ts` e `init.ts`: son scripts y arranque, no camino de request. La salida por consola ahí es la interfaz, no un log.
- **Transporte a archivo.** Hoy hay un solo transport (Console). `*.log` ya está en `.gitignore`, pero nada escribe archivos todavía.
- ~~`exceptionHandlers` / `rejectionHandlers` de winston para `uncaughtException` y `unhandledRejection`.~~ **Hecho en el spec 16**, aunque con `process.on` explícito en vez de las opciones de winston: el adapter de logging no tiene que decidir cuándo muere el proceso.
- ~~`request_id` / correlation id.~~ **Hecho en el spec 16**, con `AsyncLocalStorage` y un format que lo estampa en cada línea. Era, efectivamente, el siguiente paso.
- Redacción automática de campos sensibles (tokens, `Authorization`, password) en el meta. Hoy la garantía es que nadie loguea esos campos, no que el logger los filtre.
- Un `NODE_ENV`. Igual que en el spec 14: `LOG_FORMAT` es una preferencia de salida, no una rama de comportamiento. Lo que pasa en dev es lo que pasa en prod, con otra tipografía.

## Modelo de datos

No hay campos ni colecciones nuevas. Ningún documento cambia de forma.

## El contrato

```ts
// src/domain/services/LoggerPlugin.ts

export const LOG_LEVELS  = [ 'error', 'warn', 'info', 'debug' ] as const;
export const LOG_FORMATS = [ 'json', 'pretty' ] as const;

export type LogLevel  = typeof LOG_LEVELS[ number ];
export type LogFormat = typeof LOG_FORMATS[ number ];
export type LogMeta   = Record<string, unknown>;

export abstract class LoggerPlugin {
    abstract log   ( message : string , meta ?: LogMeta ) : void;
    abstract error ( message : string , meta ?: LogMeta ) : void;
    abstract warn  ( message : string , meta ?: LogMeta ) : void;
    abstract info  ( message : string , meta ?: LogMeta ) : void;
    abstract debug ( message : string , meta ?: LogMeta ) : void;
}
```

Clase abstracta y no interface, igual que `Encrypter`, `TokenManager`, `FileStorage` y el resto de `domain/services/`. El dominio no importa winston.

La firma es `( message , meta )` y no `( error )`: el que loguea decide qué campos salen. Pasarle la excepción al logger haría que un `Error` de Mongoose o del SDK de Cloudinary se serialice entero —connection strings y tokens incluidos— en una decisión que nadie tomó. `LogMeta` es `Record<string, unknown>` para no cerrar el conjunto de campos, pero los que ya existen son fijos: `source`, `document_id`, `context`, `detail`, `stack`.

### `WinstonAdapter`

`src/config/adapters/winston.adapter.ts`. Constructor privado + `static createInstance( level , format )`, así que el container no lo puede `new`-ear por accidente. Dos formatos:

- `json` (default): `combine( timestamp() , json() )`. Una línea JSON por evento, con el meta como campos de primer nivel. Es la forma que un recolector puede indexar.
- `pretty`: `combine( colorize() , timestamp({ format : 'HH:mm:ss' }) , printf( … ) )`. Hora, nivel coloreado, mensaje, el meta en JSON al final y el `stack` como traza abajo. Es para mirar una consola, no para indexar.

Un solo transport: `new winston.transports.Console({ stderrLevels : [ 'error' ] })`. Los errores van a stderr —la continuación de la decisión del spec 14 de pasar `console.log` a `console.error`—, el resto a stdout.

```ts
LOG_LEVEL  : get('LOG_LEVEL').default('info').asEnum([ 'error', 'warn', 'info', 'debug' ]),
LOG_FORMAT : get('LOG_FORMAT').default('json').asEnum([ 'json', 'pretty' ]),
```

Las dos con default, así que ningún `.env` existente deja de bootear por este spec. Son las únicas dos env vars de `envs.ts` que no son `.required()`.

## `handleError`

```ts
export class HandlerResponses {

    constructor ( private readonly logger : LoggerPlugin ) { }

    handleError = ( error : unknown , res : Response ) => {
        if( error instanceof CustomError ) {
            return res.status( error.statusCode ).json({
                ok     : false,
                status : error.statusCode,
                error  : error.message,
            });
        }

        if( error instanceof EntityValidationError ) {
            this.logger.error( error.message , {
                source      : error.source,
                document_id : String( error.document_id ?? 'desconocido' ),
                stack       : error.stack,
            });
        } else {
            this.logger.error( 'Error no controlado' , {
                stack : error instanceof Error ? error.stack : String( error ),
            });
        }

        return res.status( 500 ).json({
            ok     : false,
            status : 500,
            error  : 'Internal Server Error',
        });
    }
    // handleSuccess y handleAuthSuccess no cambian.
}
```

Tres propiedades que el diseño garantiza:

- **Las dos ramas de 500 mandan exactamente el mismo body.** La rama de `EntityValidationError` existe **sólo** para enriquecer el log. Desde afuera, un documento roto y un `TypeError` son indistinguibles — que es el punto: el cliente no puede hacer nada con ninguno de los dos.
- **Nada de la excepción viaja.** Ni el `message`, ni el `_id`, ni el `stack`, ni `source`. Un `CustomError` sigue siendo el único error cuyo mensaje sale, porque es el único que el cliente puede corregir.
- **Un `CustomError` no se loguea.** Es esperado, no un bug: loguear cada 404 y cada 401 convierte el log en ruido y entierra el fallo real.

El `message` del log es el de la invariante, que ya nombra el campo en castellano; los campos `source` y `document_id` son lo que se consulta. `document_id` se interpola con `String( … )` porque es `unknown` a propósito —puede ser un `ObjectId`, un string o nada— y el `?? 'desconocido'` evita un `undefined` en el campo.

## `mapSkippingInvalid`

Cuarto parámetro requerido `logger : LoggerPlugin`. Es una función libre, no una clase: no hay constructor donde inyectarlo, así que viaja como argumento, y los 4 repositorios que la llaman (`CategoryRepositoryImpl`, `CourseRepositoryImpl`, `EnrollmentRepositoryImpl`, `ModuleRepositoryImpl`) suman el logger a su constructor para poder pasarlo.

```ts
if( error instanceof EntityValidationError ){
    logger.error( 'Documento descartado del listado.' , {
        context,
        source      : error.source,
        document_id : String( error.document_id ?? 'desconocido' ),
        detail      : error.message,
        stack       : error.stack,
    });
    continue;
}

const { id , _id } = ( item ?? {} ) as { id ?: unknown , _id ?: unknown };
logger.error( 'Documento descartado del listado.' , {
    context,
    document_id : String( id ?? _id ?? 'desconocido' ),
    stack       : error instanceof Error ? error.stack : String( error ),
});
```

El `context` deja de concatenarse al mensaje y pasa a ser un campo, para poder filtrar por call site. La rama genérica no emite `source`: no sabe de qué entidad ni de qué campo salió el fallo, y un campo vacío mentiría. Acá el `message` de la invariante **sí** va al log, como `detail`: este error nunca llega a una respuesta HTTP, así que no hay nada que exponer.

Los 3 call sites que fallan fuerte a propósito (`findAllLessonsByCourseId`, `findModulesByCourseId`, `findCoursesByIds`) no se tocan.

## Inyección en los 13 archivos

`HandlerResponses` se construye una sola vez, en `DependencyContainer`, con el logger ya construido:

```ts
this.logger    = WinstonAdapter.createInstance( envs.LOG_LEVEL , envs.LOG_FORMAT );
this.responses = new HandlerResponses( this.logger );
```

y se pasa como **último** argumento a los 11 controladores y a `AuthMiddleware` / `PaymentMiddleware`. Patrón único, sin excepciones: `private readonly responses : HandlerResponses` al final del constructor, y `HandlerResponses.handle*` pasa a `this.responses.handle*`.

Nada de esto toca un archivo de rutas, porque los tres métodos de `HandlerResponses` son arrow properties y todos los handlers de controladores y middlewares también: `router.get( '/', categoryController.findAllCategories )` sigue funcionando sin `.bind()`.

`PaymentMiddleware` no tenía constructor y ahora lo tiene. `FileMiddleware` importaba `HandlerResponses` sin usarla: se borra el import y no recibe nada.

## Archivos

```
src/domain/services/LoggerPlugin.ts                              (nuevo)
src/domain/services/index.ts                                     (export)
src/config/adapters/winston.adapter.ts                           (nuevo)
src/config/adapters/index.ts                                     (export)
src/config/envs.ts                                               (LOG_LEVEL, LOG_FORMAT)
src/domain/errors/entity-validation-error.ts                     (se borra logLine)
src/presentation/helpers/handler-responses.ts                    (instancia + logger, sin source)
src/presentation/dependency-container.ts                         (logger, responses y 17 construcciones)
src/infraestructure/helpers/map-skipping-invalid.ts              (logger por parámetro)
src/infraestructure/repositories/category-repository-impl.ts     (logger en el constructor)
src/infraestructure/repositories/course-repository-impl.ts       (ídem)
src/infraestructure/repositories/enrollment-repository-impl.ts   (ídem)
src/infraestructure/repositories/module-repository-impl.ts       (ídem)
src/presentation/auth/auth-controller.ts                         (32 call sites)
src/presentation/auth/email-controller.ts                        (6)
src/presentation/category/category-controller.ts                 (8)
src/presentation/course/course-controller.ts                     (28)
src/presentation/enrollment/enrollment-controller.ts             (34)
src/presentation/file/file-controller.ts                         (20)
src/presentation/lesson/lesson-controller.ts                     (25)
src/presentation/lesson-comment/lesson-comment-controller.ts     (31)
src/presentation/module/module.controller.ts                     (28)
src/presentation/order/order-controller.ts                       (8)
src/presentation/payment/payment-controller.ts                   (7)
src/presentation/middlewares/auth.middleware.ts                  (8)
src/presentation/middlewares/payment.middleware.ts               (3 + constructor nuevo)
src/presentation/middlewares/file.middleware.ts                  (import muerto)
tests/helpers/fake-logger.ts                                     (nuevo)
tests/presentation/helpers/handler-responses.test.ts             (reescrito)
tests/infraestructure/helpers/map-skipping-invalid.test.ts       (reescrito)
tests/domain/errors/entity-validation-error.test.ts              (se borran los 2 tests de logLine)
specs/14-propagacion-de-errores-en-fromobject.md                 (se marca lo superado)
```

## Plan de implementación

1. **`LoggerPlugin` + `WinstonAdapter` + las dos env vars.** Aditivo: nada lo usa todavía.
2. **`HandlerResponses` a instancia**, con el logger por constructor y sin `source` en el body. Acá el proyecto **deja de compilar**: 238 errores, uno por call site. Es el único paso que rompe el build, y el 7 lo cierra.
3. **`logLine` fuera** de `EntityValidationError`.
4. **`mapSkippingInvalid`** con el logger por parámetro, y los 4 repositorios que la llaman.
5. **`WinstonAdapter` al barrel** de adapters.
6. **Los 13 archivos de `presentation`**: constructor + reemplazo mecánico de `HandlerResponses.handle` por `this.responses.handle`.
7. **`DependencyContainer`**: pasar `this.logger` a los 4 repositorios y `this.responses` a las 13 clases. Con esto `tsc` vuelve a 0.
8. **Tests**: el fake de logger, y los tres archivos que afirmaban sobre `console.error`.
9. **Specs**: este archivo y las marcas de superado en el 14.
10. `npx tsc --noEmit` + `npm test`.

## Criterios de aceptación

- `npx tsc --noEmit` sin errores (antes del paso 7 son 238).
- `grep -rn "HandlerResponses\." src/` devuelve sólo `dependency-container.ts`: ninguna llamada estática sobrevive.
- `grep -rn "logLine" src/ tests/` devuelve 0.
- Ninguna respuesta HTTP contiene la clave `source`, en ninguna rama.
- Un `CustomError` responde su `statusCode` y su `message` reales, y **no** produce ninguna llamada al logger.
- Un documento inconsistente responde `500 { ok:false, status:500, error:'Internal Server Error' }` y produce **una** llamada a `logger.error` con el `message` de la invariante y los campos `source`, `document_id` y `stack`.
- Un `TypeError` responde el mismo 500 y loguea `'Error no controlado'` con sólo `stack`; su `message` no aparece ni en el body.
- Un `throw` de string no rompe el handler: el `stack` del meta lleva el string.
- Un listado tolerante con un documento roto responde 200 con el resto y loguea `'Documento descartado del listado.'` con `context` y el `document_id` real — no `desconocido`.
- Con `LOG_FORMAT=json` cada evento es una línea JSON parseable; con `pretty`, una línea legible con el stack abajo.
- Un `.env` sin `LOG_LEVEL` ni `LOG_FORMAT` bootea igual.

## Decisiones

- **winston y no pino** (decidido por Martin, ya instalado en `74d4fbd`): la decisión está tomada y el adapter escrito. El contrato `LoggerPlugin` es lo que hace que esto sea reversible — cambiar de librería es escribir otro adapter, no tocar 238 call sites otra vez.
- **El logger entra por el contrato de dominio, no por un import directo.** Un `import winston` en `handler-responses.ts` hubiera costado 2 líneas en vez de un refactor de 13 archivos, pero ataría el borde HTTP a una librería concreta y haría que todo test que toque un controlador arrastre winston.
- **`HandlerResponses` deja de ser estático** (la consecuencia que disparó todo esto): el log es una dependencia de infraestructura, y un método estático no la puede recibir sin un singleton global de módulo — que es exactamente el acoplamiento que el DI manual del repo evita en todo el resto del código. El costo asumido es 238 call sites en 13 archivos, todos con el mismo reemplazo mecánico.
- **`source` deja de viajar en el body del 500** (decidido por Martin), **superando la decisión del spec 14**: ese spec lo exponía porque el log no alcanzaba para encontrar el documento roto; ahora alcanza. El body vuelve a ser uno solo para todos los errores no operacionales, y el "mapa parcial del modelo de datos" que el spec 14 listaba como riesgo deja de salir del server. Lo que se pierde: ya no se puede diagnosticar desde la pestaña Network del navegador, hay que mirar el log — que es el lugar correcto y el que este spec hace usable.
- **Se borra `logLine`**: su razón de ser era que los dos caminos de log emitieran un prefijo de texto idéntico para que un `grep` los encontrara juntos. Con campos, eso lo hace `source`. Mantener el getter sería mantener dos formatos del mismo dato.
- **El logger recibe `( message , meta )` y nunca la excepción.** Serializar un `Error` entero deja que un fallo de Mongoose o del SDK de Cloudinary meta un connection string o un token en el log sin que nadie lo haya decidido. Los campos se eligen uno por uno, igual que el body de la respuesta.
- **`mapSkippingInvalid` lo recibe por parámetro y no por un import de módulo**: es una función libre. Un logger importado a nivel de módulo sería un singleton global por la puerta de atrás y haría que el helper no se pueda testear sin mockear el módulo.
- **`LOG_LEVEL` y `LOG_FORMAT` con default, no `.required()`**: son las únicas dos env vars del proyecto que tienen un valor sensato sin configurar. Pedirlas rompería todo `.env` existente por una preferencia de formato.
- **Las listas `LOG_LEVELS` / `LOG_FORMATS` están duplicadas** entre `LoggerPlugin.ts` y el `asEnum` de `envs.ts`. Se deja así: `envs.ts` no importa del dominio en ningún otro lado, y hacer que lo haga por esto invertiría la dirección de dependencia del proyecto para ahorrar dos arrays de cuatro strings.
- **`log()` queda en el contrato aunque sea un duplicado de `info()`.** Hoy el adapter la implementa como `this.logger.log( 'info' , … )`, así que son la misma función con dos nombres, y nadie llama a ninguna de las dos. Sacarla es correcto pero es un cambio de contrato, y este spec ya cambia bastante: queda anotado como deuda.
- **Un solo transport (Console) y nada de archivos**, pese a que `.gitignore` ya ignora `*.log`: en un contenedor, escribir el log a un archivo dentro del contenedor es perderlo. stdout/stderr es la interfaz correcta y el recolector decide dónde va.
- **Los `console.log` de debug no se tocan en este spec.** Son ~20, varios imprimen datos de usuario y deberían irse, pero cada uno es una decisión por sitio y mezclarlos con 238 reemplazos mecánicos haría imposible revisar el diff. Queda pendiente y explícito, no olvidado.

## Riesgos

- ~~**Sin correlation id, dos requests concurrentes mezclan sus líneas.**~~ **Resuelto por el spec 16.** Decía: el log dice que `CourseEntity.price` falló, pero no en qué request ni para qué usuario. Para encontrar un documento roto alcanza —`document_id` está—, para reconstruir qué pasó en una sesión no.
- **Nadie lee un log que no tiene alertas.** Este spec lo hace consultable, no vigilado. En los 4 listados tolerantes un documento roto sigue siendo invisible desde afuera: si nadie consulta, nadie se entera. El spec 14 ya anotaba este riesgo y sigue abierto; lo único que cambia es que ahora la consulta es posible.
- **`source` deja de estar en la respuesta, y el front todavía muestra `'Internal Server Error'`.** El riesgo del spec 14 sobre `readApiErrorMessage` sigue tal cual: el centinela le llega al usuario. Antes, al menos, `source` se veía en la pestaña Network; ahora para diagnosticar hay que tener acceso al log del server. Para desarrollo local eso es `LOG_FORMAT=pretty` y mirar la consola, que es lo mismo de antes; para producción hace falta acceso al recolector.
- **`LogMeta` es `Record<string, unknown>`**, así que nada impide que alguien loguee un objeto entero —un `req.body`, un user— y meta datos sensibles en el log. La garantía es de criterio, no del tipo. Si el log pasa a persistirse o a salir del server, esto necesita redacción explícita.
- **El meta usa `stack` como clave**, que el `printf` de `prettyFormat` destructura para imprimir como traza. En la rama genérica, cuando el error no es un `Error`, `stack` lleva `String( error )`: el texto del throw aparece bajo una clave que dice "stack". Es deliberado —es todo lo que hay— pero lee raro.
- **238 ediciones mecánicas en 13 archivos.** El riesgo no es `tsc` (cualquier llamada sin migrar es un error de compilación) sino el ruido: el diff es ilegible a ojo y cualquier cambio de comportamiento escondido ahí no se ve. Por eso el reemplazo es exactamente `HandlerResponses.handle` → `this.responses.handle`, sin reformateos ni limpiezas de paso.
