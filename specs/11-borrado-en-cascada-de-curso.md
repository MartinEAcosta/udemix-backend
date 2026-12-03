# SPEC 11 — Borrado en cascada de un curso y de un módulo

> **Status:** Borrador
> **Depende de:** — (continúa la cascada que abrió el spec 09 con `DeleteLesson`)
> **Fecha:** 2026-12-03
> **Objetivo:** Que borrar un curso o un módulo borre en la misma transacción todo lo que depende de él —inscripciones, módulos, lecciones y comentarios— en lugar de dejarlo huérfano en la base.

## Por qué existe este spec

`DeleteCourse` valida dueño/admin y después hace un único `CourseModel.deleteOne` (`course-datasource-impl.ts:134`). Todo lo que apunta al curso sobrevive:

- `Enrollment` con `id_course` inexistente: el alumno sigue viéndolo en "mis cursos" y `findEnrollmentsByUserId` popula `id_course` en `null`.
- `Module` y `Lesson` con `id_course` colgado, invisibles pero contables.
- `LessonComment` con `id_course` e `id_lesson` colgados, que siguen apareciendo en `GET /teacher/pending` del dueño.

El spec 09 ya estableció el criterio para el caso chico: `DeleteLesson` borra físicamente los comentarios de la lección dentro de una `UnitOfWork`, porque sin la lección no hay hilo que preservar. Esto es el mismo criterio un nivel más arriba.

**El borrado de módulo tiene el mismo agujero, y es más dañino.** `DELETE /api/modules/delete/:id` (`module.routes.ts:45`) llega a `DeleteModule`, que hace un solo `findByIdAndDelete` (`delete-module.ts:27`): las lecciones del módulo quedan con `id_module` apuntando a un documento que no existe y fuera de todo `id_lessons`. Esas lecciones huérfanas son **invisibles e imposibles de completar** para el alumno, porque el progreso del spec 10 y la navegación del spec 13 se construyen desde los módulos del curso. Por eso el borrado de módulo entra en este spec: es la fuente de las huérfanas.

## Scope

**Incluye:**

- `DeleteCourse` reescrito: corre dentro de `unitOfWork.startTransaction` y borra comentarios, lecciones, módulos, inscripciones y por último el curso.
- `DeleteModule` reescrito: corre dentro de `unitOfWork.startTransaction` y borra los comentarios de las lecciones del módulo, después esas lecciones, y por último el módulo. Conserva su guard actual (**sólo el dueño del curso**, `delete-module.ts:25`).
- Métodos de borrado masivo por `id_course` en los repositorios/datasources de comment, lesson, module y enrollment, más borrado por `id_module` en lesson y por lista de `id_lessons` en comment. Todos aceptan `TransactionSession`.
- `CourseRepository.deleteCourse` / `CourseDatasource.deleteCourse` y `ModuleRepository.deleteModule` / `ModuleDatasource.deleteModule` pasan a aceptar `ts ?: TransactionSession`.
- Tests unitarios con mocks de `DeleteCourse` y `DeleteModule`.

**Fuera de alcance:**

- Borrar los documentos `File` del curso y de sus lecciones, y los binarios en Cloudinary.
- Tocar los `Payment` que referencian el curso.
- Un barrido de limpieza de los huérfanos que ya existen en la base.
- Soft delete de curso o de módulo (el borrado sigue siendo físico).
- Unificar los permisos de borrado: `DeleteCourse` deja pasar al `admin` y `DeleteModule` no. La asimetría se mantiene tal cual.
- Limpiar `completed_lessons` de las inscripciones cuando se borran lecciones.
- Avisar por mail a los alumnos inscriptos que el curso se dio de baja.

## Modelo de datos

No hay campos ni colecciones nuevas. Lo que cambia es qué se borra junto al curso y junto al módulo:

| Colección | Cómo se encuentra lo que hay que borrar | Acción |
|---|---|---|
| `lessoncomments` | `{ id_course }` (ya está desnormalizado, spec 09) | borrado físico |
| `lessons` | `{ id_course }` | borrado físico |
| `modules` | `{ id_course }` | borrado físico |
| `enrollments` | `{ id_course }` | borrado físico |
| `courses` | `{ _id }` | borrado físico |

Los comentarios se borran por `id_course` en una sola operación — no hay que recorrer lección por lección — justamente porque el spec 09 desnormalizó el campo.

Al borrar un **módulo**, el barrido es por `id_module` y no alcanza el `id_course` desnormalizado (borraría los comentarios de todo el curso):

| Colección | Filtro | Acción |
|---|---|---|
| `lessons` | `{ id_module }` | borrado físico; devuelve los ids borrados |
| `lessoncomments` | `{ id_lesson : { $in : <ids borrados> } }` | borrado físico |
| `modules` | `{ _id }` | borrado físico |

## Contratos nuevos

```ts
// domain/repository + domain/datasources, con su impl en infraestructure
LessonCommentRepository.deleteCommentsByCourseId( id_course : string , ts ?: TransactionSession ) : Promise<number>
LessonRepository.deleteLessonsByCourseId( id_course : string , ts ?: TransactionSession ) : Promise<number>
ModuleRepository.deleteModulesByCourseId( id_course : string , ts ?: TransactionSession ) : Promise<number>
EnrollmentRepository.deleteEnrollmentsByCourseId( id_course : string , ts ?: TransactionSession ) : Promise<number>
CourseRepository.deleteCourse( id : string , ts ?: TransactionSession ) : Promise<boolean>   // suma ts

// cascada de módulo
LessonRepository.deleteLessonsByModuleId( id_module : string , ts ?: TransactionSession ) : Promise<string[]>
LessonCommentRepository.deleteCommentsByLessonIds( id_lessons : string[] , ts ?: TransactionSession ) : Promise<number>
ModuleRepository.deleteModule( id : string , ts ?: TransactionSession ) : Promise<boolean>   // suma ts
```

Cada impl es un `deleteMany({ … }, { session })` que devuelve `deletedCount`. Los contadores no se exponen por HTTP: sirven para log y para los asserts de los tests. `deleteLessonsByModuleId` es la excepción: devuelve los ids borrados porque son la entrada del borrado de comentarios (hay que leerlos antes del `deleteMany`, en la misma sesión). Con la lista vacía, `deleteCommentsByLessonIds` devuelve 0 sin tocar la base.

## Comportamiento

`DeleteCourse.execute( id , id_user , role )` mantiene firma y respuesta (`Promise<boolean>`, 200 con el booleano). Cambia el interior:

1. `findCourseById` → 404 si no existe.
2. Dueño o `admin` → si no, 401 (`CustomError.unauthorized`), igual que hoy. **No se cambia a 403** por el mismo motivo que el spec 09 no migró `FindLessonById`.
3. `unitOfWork.startTransaction( async ( ts ) => { … } )` con este orden: comentarios → lecciones → módulos → inscripciones → curso. De hijo a padre, para que un abort nunca deje el curso borrado con hijos vivos.
4. Si cualquier paso lanza, la transacción aborta y no se borró nada.

**Un curso con alumnos inscriptos se borra igual.** Hoy ya se borra (y deja las inscripciones apuntando al vacío), así que el spec no agrega una barrera nueva: sólo limpia. El alumno pierde el acceso, que es lo que de hecho pasa hoy.

Los `Payment` quedan intactos: son el registro de que alguien pagó algo y el monto tiene que seguir cuadrando con sus items, aun cuando el curso ya no exista.

`DeleteModule.execute( id , id_user )` también mantiene firma y respuesta. Cambia el interior:

1. `findModuleById` → 404; `findCourseById( module.id_course )` → 404; `course.id_owner != id_user` → 401. Los tres guards quedan como están (sin bypass de `admin`).
2. `unitOfWork.startTransaction( async ( ts ) => { … } )`: ids de las lecciones del módulo → borrado de esas lecciones → borrado de sus comentarios → borrado del módulo.
3. Un módulo sin lecciones se borra igual, sin pasos intermedios.

Las inscripciones **no** se tocan al borrar un módulo: el curso sigue existiendo y el alumno sigue inscripto. Su `completed_lessons` puede quedar con ids de lecciones borradas, que el helper de progreso del spec 10 descarta al recalcular.

## Archivos

```
src/domain/use-cases/course/delete-course.ts                          (reescrito)
src/domain/use-cases/module/delete-module.ts                          (reescrito)
src/domain/repository/{course,lesson,module,enrollment,lesson-comment}-repository.ts   (métodos nuevos)
src/domain/datasources/{course,lesson,module,enrollment,lesson-comment}-datasource.ts (métodos nuevos)
src/infraestructure/repositories/*-repository-impl.ts                 (delegan)
src/infraestructure/datasources/*-datasource-impl.ts                  (deleteMany con session)
src/presentation/course/course-controller.ts                          (inyecta los repos nuevos al use-case)
src/presentation/module/module.controller.ts                          (idem para DeleteModule)
src/presentation/dependency-container.ts                              (CourseController y ModuleController reciben los repos que falten + unitOfWork)
tests/domain/course/delete-course.test.ts                             (nuevo)
tests/domain/module/delete-module.test.ts                             (nuevo)
```

## Plan de implementación

1. **Contratos y impls de borrado masivo**, uno por colección (incluidos `deleteLessonsByModuleId` y `deleteCommentsByLessonIds`), con sus `deleteMany` y `session`. Cada uno es aditivo: el sistema sigue compilando y los use-cases todavía no los usan.
2. **`CourseDatasource.deleteCourse` y `ModuleDatasource.deleteModule` aceptan `ts`** (parámetro opcional, nadie lo pasa todavía).
3. **Reescribir `DeleteCourse`** con `UnitOfWork` y el orden hijo→padre.
4. **Reescribir `DeleteModule`** con `UnitOfWork`: ids de lecciones → lecciones → comentarios → módulo.
5. **Wiring**: `CourseController` y `ModuleController` (y `dependency-container.ts`) le pasan a cada use-case los repositorios que hoy no tienen y el `unitOfWork`.
6. **Tests** con mocks: para el curso, se llaman los cinco borrados en orden con la misma `ts`, y si uno lanza no se borra nada; 404 sin curso; 401 si no es dueño ni admin. Para el módulo, lecciones → comentarios → módulo con la misma `ts`, módulo sin lecciones, 401 si no es el dueño del curso.
7. `npx tsc --noEmit` + `npm test`.

## Criterios de aceptación

- Borrar un curso con inscriptos borra esas inscripciones: el alumno deja de verlo en `GET /api/enrollments/user/:id_user`.
- Borrar un curso borra sus módulos y sus lecciones.
- Borrar un curso borra los comentarios de todas sus lecciones, y esas preguntas desaparecen de `GET /api/comments/teacher/pending`.
- Si el borrado de alguna de las colecciones falla, no se borra nada (ni el curso).
- Un usuario que no es dueño ni admin sigue recibiendo 401 y no se borra nada.
- Borrar un curso inexistente sigue devolviendo 404.
- Los `Payment` que referencian el curso siguen existiendo intactos después del borrado.
- Borrar un módulo borra sus lecciones y los comentarios de esas lecciones; el curso y las inscripciones siguen existiendo.
- Después de borrar un módulo no queda ninguna lección con `id_module` apuntando a un módulo inexistente.
- Si falla el borrado de las lecciones o de los comentarios del módulo, el módulo no se borra.
- Un módulo sin lecciones se borra sin error.
- Un usuario que no es el dueño del curso sigue recibiendo 401 al borrar un módulo, y no se borra nada.
- `npx tsc --noEmit` sin errores y los tests nuevos pasan.

## Decisiones

- **La cascada cubre inscripciones, módulos, lecciones y comentarios** (decidido por Martin): borrar sólo las inscripciones habría dejado igual de roto el resto. Es un barrido coherente o no sirve.
- **Un curso con inscriptos se borra igual, sin `?force`** (decidido por Martin): es el comportamiento actual, limpiando la basura que hoy queda. Descartado el 409, que hubiera vuelto inborrable cualquier curso vendido (no hay endpoint para desinscribir).
- **Los binarios de Cloudinary no se tocan** (decidido por Martin): el borrado remoto no es transaccional con Mongo, así que un fallo dejaría el estado a medias sin rollback posible. Los `File` y sus assets quedan huérfanos a propósito; limpiarlos es otro spec.
- **Los `Payment` no se tocan** (decidido por Martin): son registros contables de algo que pasó. `id_courses` apuntando a un curso inexistente es históricamente correcto.
- **Borrado físico, no soft delete**: el spec 09 ya fijó el criterio para los comentarios de una lección borrada. Sin curso no hay nada que preservar del lado del alumno.
- **Orden hijo → padre dentro de la transacción**: si el driver aborta a mitad de camino, el peor estado posible es "nada borrado", nunca "curso borrado con hijos colgados".
- **El borrado de módulo entra en este spec** (decidido por Martin): es la fuente de las lecciones huérfanas, que son justamente el dato que descoordinaría el progreso del spec 10 con la navegación del spec 13. Descartado bloquear el borrado de un módulo con lecciones: obligaría a borrar lección por lección sin ganar nada.
- **Al borrar un módulo se borran sus lecciones, no se reasignan**: no hay "módulo por defecto" al que mudarlas, y una lección sin módulo es invisible para el alumno.
- **`completed_lessons` no se limpia** al borrar lecciones (ni acá ni en `DeleteLesson`): los ids viejos quedan en el array y los descarta el helper del spec 10 al recalcular. La alternativa era escribir en todas las inscripciones del curso dentro de la transacción.

## Riesgos

- `UnitOfWork` usa `ClientSession` de Mongoose: requiere replica set. Ya es el caso de `EnrollUserInCourse` y `DeleteLesson`, así que no agrega un requisito nuevo — pero en un Mongo standalone de desarrollo, borrar un curso o un módulo empieza a fallar igual que esos dos flujos.
- Las lecciones huérfanas **que ya existen** (de módulos borrados antes de este spec) siguen ahí: no cuentan para el progreso ni aparecen en la navegación, y ahora tampoco hay forma de borrarlas en cascada. Se limpian con el mismo script pendiente del punto anterior.
- Los huérfanos que ya existen en la base no se limpian con este spec. Hace falta un script aparte si la base de desarrollo ya acumuló cursos borrados.
- Los `File` del curso y de sus lecciones siguen quedando huérfanos (documento y binario), ahora sin ninguna lección que los referencie. Deuda asumida, anotada acá para que no se descubra como bug.
