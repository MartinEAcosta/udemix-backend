# SPEC 14 — Propagación de errores de `fromObject`: error tipado, origen en la respuesta y listas tolerantes

> **Status:** Aprobado — con la clave `source` **superada por el [SPEC 15](./15-logger-estructurado.md)**
> **Depende de:** —
> **Fecha:** 2026-12-12
>
> **Nota (2026-12-15):** el spec 15 saca `source` del body del 500 y borra `logLine`. Todo
> lo demás de este spec sigue vigente tal cual: `EntityValidationError`, los 42 throws
> tipados, la regla de descartar vs fallar fuerte y los 7 call sites. Las secciones
> afectadas están marcadas abajo; el criterio original se conserva, no se borra.
> **Objetivo:** Que una invariante de entidad que falla al hidratar un documento persistido lance un error tipado con stack, deje en el log la entidad, el campo y el `_id`, y devuelva en el 500 de qué entidad y campo salió — sin filtrar datos de la base.

## Por qué existe este spec

Las 11 entidades de `src/domain/entities/` validan invariantes en su `static fromObject()` y lanzan **strings pelados**, 42 en total:

```ts
if( !title ) throw 'Debes asignar un titulo a la lección.';   // lesson.entity.ts:45
```

Eso produce tres problemas encadenados:

- **`throw '<string>'` es un antipatrón de JavaScript.** No hay stack trace, `instanceof Error` es `false`, y `error.message` da `undefined` — así que cualquier `catch` que lea `error.message` genera un segundo bug encima del primero. Es lo que prohíben las reglas `no-throw-literal` de ESLint y `@typescript-eslint/only-throw-error`.
- **El log no sirve.** `HandlerResponses.handleError` hace `console.log( error )`, que sobre un string imprime la frase suelta: no dice qué entidad, qué campo ni **qué documento** está roto. Y la frase es ambigua entre entidades: `'El nombre es requerido.'` sale de `UserEntity.first_name` y `'El titulo es requerido.'` de `CourseEntity.title`, pero ninguna de las dos lo dice.
- **La respuesta no dice nada.** Un string no es `CustomError`, así que cae en la rama genérica: `500 { ok: false, status: 500, error: 'Internal Server Error' }`. Para debuggear desde el front hay que ir al log del servidor, y el log —por el punto anterior— tampoco alcanza.

Hay un cuarto problema, de forma distinta: estos `fromObject` corren muchas veces dentro de un `.map()` sobre una lista. **Un solo documento inconsistente tira abajo la respuesta entera**, así que un listado de categorías con una categoría vieja sin `slug` contesta 500 y el usuario no ve ninguna. Para un listado, devolver el resto es mejor que no devolver nada; para un curriculum, no — descartar una lección no da una respuesta parcial, da una **incorrecta**, porque `total_lessons` baja y todos los porcentajes de progreso del spec 10 se corren en silencio. Esa distinción está a medio aplicar en el working tree y este spec la cierra.

### Qué no se toca

El foco centralizado de errores **no es el problema y no se cambia**. `HandlerResponses.handleError` como único punto de traducción a HTTP es un error boundary, y `CustomError` con sus factories es la separación clásica entre error **operacional** (esperado, el cliente lo puede corregir → su mensaje viaja) y error de **programación** (bug, nadie afuera lo puede corregir → mensaje genérico). Lo único que cambia es qué pone la rama genérica en el body.

## Scope

**Incluye:**

- `EntityValidationError extends Error` en `src/domain/errors/`, con `entity`, `field`, `document_id` y un getter `source`.
- Los 42 `throw '<string>'` de las 11 entidades pasan a lanzarla.
- `handleError` suma la clave `source` al body del 500 **sólo** para `EntityValidationError`, y loguea entidad + campo + `_id` + stack.
- La regla de **descartar vs fallar fuerte** por call site, con `mapSkippingInvalid` ya escrito: documentada, justificada y aplicada en los 7 sitios que mapean listas.
- Arreglo de `mapSkippingInvalid`: hoy loguea `item._id`, que llega siempre `undefined`.
- Tests DB-free de `EntityValidationError` (por entidad) y de `handleError`.

**Fuera de alcance:**

- **Filtrar el centinela `'Internal Server Error'` en el front** (`readApiErrorMessage` de seminario-angular). Ver riesgos: ese texto le sigue llegando al usuario.
- Que el front **lea** `source`. Viaja en el body y se ve en la pestaña Network y en el `console.error`; nadie lo consume por código.
- Los DTOs (`CreateCourseDto`, `UpdateLessonDto`, …). Validan input del cliente y ya devuelven `CustomError`: otro problema, otro error, otro status.
- `NODE_ENV` en `envs.ts`. No se agrega: no hay ninguna rama por ambiente en este spec.
- Un logger estructurado (pino/winston) en lugar de `console`. Es un cambio transversal y merece su propio spec.
- `request_id` / correlation id en las respuestas.
- Corregir los documentos inconsistentes que ya estén en la base. Este spec hace que se puedan **encontrar**; arreglarlos es a mano.
- Las validaciones en sí: ninguna invariante se agrega, se saca ni se afloja. Cambia **cómo** se lanza, no **qué** se valida.

## Modelo de datos

No hay campos ni colecciones nuevas. Ningún documento cambia de forma.

## `EntityValidationError`

```ts
// src/domain/errors/entity-validation-error.ts

/**
 * Invariante de dominio violada al hidratar un documento **ya persistido**.
 *
 * No es un `CustomError`: un `CustomError` es un error operacional cuyo mensaje viaja
 * al cliente porque el cliente lo puede corregir. Esto es lo contrario — el cliente no
 * mandó nada mal, el dato en la base está roto — así que cae en la rama genérica de
 * `handleError` y su `message` NO se expone. Lo único que viaja es `source`.
 */
export class EntityValidationError extends Error {

    constructor(
        public readonly entity      : string,
        public readonly field       : string,
        message : string,
        public readonly document_id ?: unknown,
    ){
        super( message );
        this.name = 'EntityValidationError';
    }

    /** Lo único de esta clase que se expone hacia afuera. */
    get source() : string {
        return `${ this.entity }.${ this.field }`;
    }

    /** Línea de log. La comparten `handleError` y `mapSkippingInvalid`. NO se expone al cliente. */
    get logLine() : string {
        return `[EntityValidationError] ${ this.source } (id: ${ this.document_id ?? 'desconocido' }): ${ this.message }`;
    }
}
```

> **Superado por el spec 15:** `logLine` ya no existe. El prefijo de texto greppable lo
> reemplaza el campo `source` del log estructurado, que los dos caminos emiten igual.

`logLine` vive en la clase y no en cada llamador porque el error se loguea desde **dos** caminos que nunca se cruzan: `handleError`, cuando llega al borde HTTP, y `mapSkippingInvalid`, cuando el item se descarta y por lo tanto nunca llega. Con el formato escrito en los dos lados, un `grep` por el prefijo encontraría sólo la mitad de los casos.

`tsconfig.json` tiene `"target": "es2016"`, así que las clases se emiten nativas y `instanceof` funciona sobre una subclase de `Error` sin el ritual de `Object.setPrototypeOf`.

Uso en las entidades — el `message` es **textualmente el de hoy**, no se reescribe ninguno:

```ts
static fromObject( object : { [ key : string ] : any } ) {
    const { id , id_course , id_module , title , ... } = object;

    if( !id_course ) throw new EntityValidationError(
        'LessonEntity' , 'id_course' , 'Debes asignar un curso a la lección.' , id );
    if( !title )     throw new EntityValidationError(
        'LessonEntity' , 'title' , 'Debes asignar un titulo a la lección.' , id );
    ...
}
```

El cuarto argumento es el `id` que ya se destructura, sin `?? object._id`: **todos** los datasources devuelven salida de mapper (`UserMapper.fromUserResponseDto`, `PaymentMapper.fromPaymentResponseDto`, …), y los mappers emiten `id`, nunca `_id`. Leer `_id` primero sería una rama que no se evalúa nunca. Si alguna vez entra un documento crudo por un camino que saltee el mapper, el log va a decir `desconocido` y hay que volver acá — es el precio de no arrastrar código muerto.

`entity` es el nombre de la clase como string literal, no `this.constructor.name`: `fromObject` es estático y el valor tiene que sobrevivir a una minificación.

### Mapeo de los 42 throws

El `field` sale del `if`, uno a uno. Los que no son un chequeo de presencia directa:

| Entidad | Línea | `field` | Nota |
|---|---|---|---|
| `CourseEntity` | 74 | `price` | `null`/`undefined`, `0` es válido |
| `FileEntity` | 44 | `size` | ídem |
| `LessonCommentEntity` | 67 | `content` | `typeof !== 'string'`; `''` es válido |
| `TeacherRequestEntity` | 73 | `category_ids` | array vacío o no-array |
| `TeacherRequestEntity` | 74 | `experience_level` | fuera del enum |
| `TeacherRequestEntity` | 80 | `status` | fuera del enum |

## `handleError`

> **Superado por el spec 15.** Lo que sigue es el diseño aprobado en su momento; la forma
> vigente está en el spec 15. Dos cambios: `handleError` es un método de instancia que
> recibe un `LoggerPlugin`, y el body del 500 de `EntityValidationError` **no lleva
> `source`** — es el mismo 500 genérico que cualquier otro error, y la entidad, el campo
> y el `_id` van sólo al log.

```ts
static handleError = ( error : unknown , res : Response ) => {
    if( error instanceof CustomError ) {
        return res.status( error.statusCode ).json({
            ok     : false,
            status : error.statusCode,
            error  : error.message,
        });
    }

    if( error instanceof EntityValidationError ) {
        console.error( error.logLine , error.stack );

        return res.status( 500 ).json({
            ok     : false,
            status : 500,
            error  : 'Internal Server Error',
            source : error.source,
        });
    }

    console.error( error );
    return res.status( 500 ).json({
        ok     : false,
        status : 500,
        error  : 'Internal Server Error',
    });
}
```

Body del 500 de una entidad:

```json
{ "ok": false, "status": 500,
  "error": "Internal Server Error",
  "source": "LessonEntity.title" }
```

Tres propiedades que el diseño garantiza:

- **`error` no cambia.** Sigue siendo el centinela `'Internal Server Error'`, así que el `readApiErrorMessage` del front sigue funcionando exactamente igual: lee `body.error` y nunca ve `source`. Cero cambios obligatorios en el front. *(Sigue vigente: el sobre nunca cambió.)*
- ~~**`source` es un nombre de clase y un nombre de campo del esquema, no un dato.**~~ **Superado por el spec 15:** `source` dejó de viajar. Con el log estructurado el origen de la falla se consulta por campo, y el nombre de la clase y del campo ya no salen del server.
- **Cualquier otro error responde sin la clave `source`.** *(Hoy es más fuerte: **ningún** error la lleva, así que el 500 de un documento roto y el de un `TypeError` son idénticos desde afuera.)* Un `TypeError`, un fallo de validación de Mongoose o un error de Cloudinary caen en la tercera rama y no filtran su `message`. Por eso `EntityValidationError` **no** hereda de `CustomError`: si lo hiciera, su mensaje viajaría por la primera rama.

El cambio de `console.log` a `console.error` es para que estos errores salgan por stderr, que es donde un recolector de logs busca fallos. *(El spec 15 lo continúa: winston con `stderrLevels : ['error']`.)*

## Descartar vs fallar fuerte

`mapSkippingInvalid` (`src/infraestructure/helpers/`) mapea una lista descartando los items que fallen, y **loguea cada descarte**: hacia afuera la respuesta se ve normal, así que el log es la única forma de enterarse de que hay un documento roto.

La regla, por call site:

| Call site | Decisión | Por qué |
|---|---|---|
| `CategoryRepositoryImpl.findAllCategories` | descarta | listado independiente |
| `CourseRepositoryImpl.findAllCourses` | descarta | listado paginado independiente |
| `EnrollmentRepositoryImpl.findAllEnrollments` | descarta | listado administrativo |
| `ModuleRepositoryImpl.findAllModules` | descarta | listado administrativo |
| `LessonRepositoryImpl.findAllLessonsByCourseId` | **falla** | componen `total_lessons` y el progreso del spec 10 |
| `ModuleRepositoryImpl.findModulesByCourseId` | **falla** | componen el curriculum del spec 13 |
| `CourseRepositoryImpl.findCoursesByIds` | **falla** | el contrato es "dame exactamente estos ids" |

El criterio en una línea: **se descarta cuando los items son independientes entre sí; se falla cuando componen un total que el cliente va a leer.** Un total parcial es peor que un 500, porque un 500 se ve y un porcentaje mal calculado no.

Los tres sitios que fallan llevan un comentario que dice por qué, para que nadie los "arregle" después por simetría con los otros cuatro.

### Dos detalles

`findAllCourses` devuelve `{ items , total }`, y `total` viene del `countDocuments` de Mongo. Si se descarta un item, `total` queda un punto arriba de `items.length`. Es a propósito: `total` es el total real de la query y la paginación se calcula con él — si se lo bajara, la última página mentiría.

`mapSkippingInvalid` loguea hoy `( item as { _id ?: unknown } )?._id`, pero los datasources devuelven **salida de mapper**, no documentos crudos (`CategoryDatasourceImpl.findAllCategories` ya pasó por `CategoryMapper`), y los mappers emiten `id`, no `_id`. O sea que el log dice `_id: desconocido` **siempre**. Pasa a leer `id ?? _id`, y la etiqueta pasa de `_id:` a `id:` porque ahora lee cualquiera de las dos.

A diferencia de las entidades, acá `_id` **se conserva** como segunda opción: el helper es genérico, recibe `TSource[]` sin saber de dónde viene, y no puede afirmar lo que sí se puede afirmar de un `fromObject`.

Además el `catch` se parte en dos, para que el item descartado también deje la línea con prefijo *(spec 15: sigue partido en dos, pero loguea por `LoggerPlugin` con el `context` como campo en vez de `console.error` con el prefijo concatenado)*:

```ts
if( error instanceof EntityValidationError ){
    console.error( `${ context }: documento descartado. ${ error.logLine }` , error.stack );
    continue;
}

const { id , _id } = ( item ?? {} ) as { id ?: unknown , _id ?: unknown };
console.error( `${ context }: documento descartado (id: ${ id ?? _id ?? 'desconocido' }).` , error );
```

La rama genérica queda para cualquier otro fallo del mapeo (un `TypeError` del propio `mapItem`), que no sabe de qué documento salió y por eso necesita leer el id del item.

## Archivos

```
src/domain/errors/entity-validation-error.ts                     (nuevo)
src/domain/entities/category.entity.ts                           (2 throws)
src/domain/entities/course.entity.ts                             (6)
src/domain/entities/enrollment.entity.ts                         (2)
src/domain/entities/file.entity.ts                               (1)
src/domain/entities/lesson-comment.entity.ts                     (5)
src/domain/entities/lesson.entity.ts                             (4)
src/domain/entities/module.entity.ts                             (3)
src/domain/entities/payment.entity.ts                            (4)
src/domain/entities/single-use-token.entity.ts                   (4)
src/domain/entities/teacher-request.entity.ts                    (8)
src/domain/entities/user.entity.ts                               (3)
src/presentation/helpers/handler-responses.ts                    (rama de source + console.error)
src/infraestructure/helpers/map-skipping-invalid.ts              (id ?? _id)
src/infraestructure/repositories/category-repository-impl.ts     (descarta)
src/infraestructure/repositories/course-repository-impl.ts       (descarta + 2 comentarios)
src/infraestructure/repositories/enrollment-repository-impl.ts   (descarta)
src/infraestructure/repositories/module-repository-impl.ts       (descarta + comentario)
src/infraestructure/repositories/lesson-repository-impl.ts       (comentario)
tests/domain/errors/entity-validation-error.test.ts              (nuevo)
tests/presentation/helpers/handler-responses.test.ts             (nuevo)
tests/infraestructure/helpers/map-skipping-invalid.test.ts       (nuevo)
```

## Plan de implementación

Cada paso deja el sistema compilando.

1. **`EntityValidationError`** sola, sin usarla todavía. Cambio puramente aditivo.
2. **Rama de `source` en `handleError`** + `console.error`. Ningún error la activa todavía, así que el comportamiento no cambia.
3. **Las 11 entidades**, una por commit o en bloque: cada `throw '<string>'` pasa a `throw new EntityValidationError( '<Entidad>' , '<campo>' , '<mensaje de hoy>' , id_document )`. Los mensajes se copian literal.
4. **`mapSkippingInvalid`**: `id ?? _id` en el log.
5. **Los 7 call sites**: `mapSkippingInvalid` en los cuatro listados independientes, comentario de "sin tolerancia a propósito" en los tres que fallan.
6. **Tests**: `EntityValidationError` (que cada `fromObject` lance el tipo con la `entity` y el `field` correctos), `handleError` (que el `source` aparezca para `EntityValidationError`, que **no** aparezca para `CustomError` ni para un `TypeError`, y que el `message` nunca viaje en la rama genérica), y `mapSkippingInvalid` (descarta el roto, devuelve el resto, loguea el `id`).
7. `npx tsc --noEmit` + `npm test`.

## Criterios de aceptación

- No queda ningún `throw '<string>'` ni `throw "<string>"` en `src/domain/entities/`: `grep -rn "throw '" src/domain/entities/` devuelve 0 líneas.
- Toda invariante de `fromObject` que falla produce un `error instanceof Error` **y** `error instanceof EntityValidationError`, con `stack` definido y `message` igual al string que lanzaba antes.
- ~~`GET` de un documento inconsistente responde `500 { … , source:'<Entidad>.<campo>' }`.~~ **Spec 15:** responde `500 { ok:false, status:500, error:'Internal Server Error' }`, sin `source`.
- Ese mismo 500 **no** contiene el `_id` del documento, ni el `message` de la invariante, ni stack.
- ~~El log de ese caso … en una sola línea identificable por el prefijo `[EntityValidationError]`.~~ **Spec 15:** el log de ese caso lleva el `message` de la invariante y los campos `source`, `document_id` y `stack`.
- Un `CustomError` sigue respondiendo su `statusCode` y su `message` reales, **sin** clave `source`.
- Un `TypeError` o un error de Mongoose responde el 500 genérico **sin** `source` y sin su `message`.
- El `readApiErrorMessage` del front sigue leyendo `body.error` sin cambios y no se rompe con la clave nueva.
- Un listado de categorías con una categoría sin `slug` responde **200** con las demás, y el log registra el `id` de la descartada — no `desconocido`.
- `GET /api/courses` con un curso inconsistente responde 200, el curso roto no aparece en `items`, y `total` sigue siendo el del `countDocuments`.
- `findAllLessonsByCourseId`, `findModulesByCourseId` y `findCoursesByIds` con un documento inconsistente responden 500: **no** devuelven una lista corta.
- `npx tsc --noEmit` sin errores y los tests nuevos pasan.

## Decisiones

- ~~**`source` siempre, `detail` y `document_id` nunca, sin rama por ambiente**~~ — **superada por el spec 15, que saca `source` también** (decidido por Martin). El argumento original era que sin `source` en el body había que ir al log del servidor y el log no alcanzaba; con el logger estructurado alcanza, así que la contrapartida de exponer el mapa parcial del modelo de datos desapareció. Lo que **no** cambió es la parte de "sin rama por ambiente": se mantiene, y con más razón. El criterio original, que se conserva acá porque el historial es el valor de este archivo: `source` es el nombre de una clase y de un campo del esquema, no un dato de nadie — y los mensajes de `CustomError` ya nombran campos igual. Descartado el modo dev con `NODE_ENV` (el patrón de Rails/Django/Spring): cuesta una env var nueva en `envs.ts` y, sobre todo, hace que el 500 de producción se comporte distinto al que probaste, que es justo donde más lo necesitás. Con una sola rama, lo que ves en dev es lo que pasa en prod.
- **`EntityValidationError` no hereda de `CustomError`**: si heredara, caería en la primera rama de `handleError` y su `message` viajaría al cliente. La herencia está al servicio de la decisión de exposición, no al revés.
- **Clase propia en vez de `Error` plano**: `handleError` necesita un `instanceof` para saber que puede agregar `source` sin filtrar nada. Con `Error` plano habría que parsear el `message` (frágil) o mandar el `message` de **cualquier** `Error`, y ahí un fallo de Mongoose o de Cloudinary puede filtrar un connection string o un token en el texto de la excepción. Martin había preferido primero `new Error( mensaje )` plano; la subclase quedó forzada al pedir el `source` en la respuesta.
- **Los 42 mensajes se copian literal, no se reescriben**: el valor del spec es la propagación, no el copy. Reescribirlos mezclaría un cambio mecánico y verificable con uno de criterio.
- **`entity` es un string literal, no `this.constructor.name`**: `fromObject` es estático y el nombre tiene que sobrevivir una minificación.
- **Se descarta cuando los items son independientes, se falla cuando componen un total** (decidido por Martin, ya aplicado en el working tree): es la línea entre una respuesta **parcial** y una **incorrecta**. Un `total_lessons` de 9 sobre 10 corre todos los porcentajes de progreso del spec 10 sin que nadie se entere; un 500 se ve.
- **Los tres sitios que fallan llevan comentario explicando por qué**: sin eso, el próximo que vea cuatro `mapSkippingInvalid` y tres `.map()` los uniforma por simetría y rompe el progreso en silencio.
- **`total` de `findAllCourses` no se corrige al descartar un item**: es el total de la query y la paginación se calcula con él.
- **`console.error` en vez de `console.log`**: estos errores van a stderr. No se adopta un logger estructurado acá — es transversal y merece su spec. *(Ese spec es el 15, escrito tres días después.)*
- **Los DTOs quedan afuera**: validan input del cliente y devuelven `CustomError` con 400. Es el problema inverso y no comparte nada con este.
- **Decidido sin investigación de fuentes.** Se lanzó un agente a buscar las posturas de OWASP (CWE-209), RFC 9457, el gating por ambiente de los frameworks maduros y la discusión de DDD sobre validar al reconstituir desde persistencia. **El agente murió por permisos denegados de WebSearch/WebFetch y no entregó nada**, y se decidió igual, por criterio. Las cuatro decisiones de exposición de este spec no están respaldadas por fuentes; si alguna se contradice con OWASP o con el RFC, revisar antes de ampliar lo que viaja en el body.

## Riesgos

- **El front le sigue mostrando `'Internal Server Error'` al usuario.** `readApiErrorMessage` devuelve `body.error` cuando es un string no vacío, y el centinela lo es: `'Internal Server Error'.trim().length > 0`. Así que el `??` nunca se dispara y el `fallbackMessage` de cada `apiError( … )` no se usa en la rama 500 — al contrario de lo que dice el comentario de ese archivo ("cada operación aporta el suyo"). Este spec **no** lo arregla: deja el centinela intacto justamente para no tocar el contrato del sobre. El arreglo es del lado del front (filtrar el centinela, o leer `source` para distinguir el caso) y queda pendiente. Es un acoplamiento por string entre los dos repos.
- ~~`source` expone nombres internos de clases y campos.~~ **Resuelto por el spec 15:** ya no viaja nada. Lo que sigue vigente del párrafo original es el mecanismo: la decisión de qué viaja está en un solo lugar (`handleError`) para que agregar una clave sea una revisión consciente y no un descuido.
- Los documentos ya inconsistentes de la base no se arreglan acá. Lo que cambia es que ahora se pueden **encontrar**; y en los cuatro listados tolerantes, un documento roto deja de ser visible hacia afuera, así que si nadie lee el log, nadie se entera. ~~Sin un logger centralizado, "leer el log" es mirar la consola del server.~~ *(Spec 15: ya hay logger centralizado, pero sigue sin haber alertas: el log es consultable, no vigilado.)*
- `document_id` es `unknown` a propósito (puede ser un `ObjectId`, un string o nada). Se interpola en el log, nunca se compara ni se serializa al cliente.
- Las entidades pasan a importar de `domain/errors/`, que es dentro del mismo dominio: no rompe la regla de capas. Pero `fromObject` deja de ser una función sin dependencias, y los tests de entidades ahora importan la clase de error.
- 42 ediciones mecánicas en 11 archivos: el riesgo real es un `field` mal copiado, que no lo detecta `tsc` (los tres primeros argumentos son `string`). Por eso el test por entidad verifica `entity` y `field`, no sólo el tipo.
