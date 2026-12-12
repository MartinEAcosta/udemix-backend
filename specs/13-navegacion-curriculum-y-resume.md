# SPEC 13 — Navegación del curso: curriculum con progreso y lección de reanudación

> **Status:** Aprobado
> **Depende de:** SPEC 10 (`last_lesson` y `calculateEnrollmentProgress`)
> **Fecha:** 2026-12-03
> **Objetivo:** Que el front arme toda la navegación de un curso con una sola llamada —el curriculum ordenado con el progreso del alumno— y que exista un punto de reanudación confiable por inscripción.

## Por qué existe este spec

Hoy la navegación dentro de un curso es un único endpoint, `GET /api/lessons/next/:id_enrollment` (`lesson-routes.ts` → `LessonController.findNextLesson` → `FindNextLessonForEnrollment`), y tiene cuatro problemas:

- **Mezcla dos conceptos.** Recibe una **inscripción**, no una lección: es un "continuar curso" (reanudar), pero se llama `next` y se usa como si fuera el siguiente de una lista.
- **Deduce la posición del orden de marcado.** Toma el **último elemento de `completed_lessons`** y devuelve `lesson_number + 1`. Con las lecciones 1, 2 y 3 completadas, desmarcar la 2 (spec 10) deja el array en `[1, 3]`: la "próxima" sigue siendo la 4 y la 2 queda inalcanzable para siempre.
- **Hace aritmética sobre `lesson_number`, que no es confiable.** La numeración arranca en **0** cuando la lección la crea la API (`create-lesson.ts:45`: `lastLesson ? lesson_number + 1 : 0`) y en **1** cuando la crea el seed (`seed.ts:168`). Borrar una lección deja huecos, y `lesson_number + 1` sobre un hueco devuelve `null` → 404 "no se encontró la siguiente lección".
- **Obliga a un round-trip por click.** El front no tiene la lista, así que no puede ofrecer anterior/siguiente, ni autoplay al terminar un video, ni una barra lateral con el progreso.

### Cómo lo resuelven las plataformas del rubro

Udemy, Coursera, Pluralsight y LinkedIn Learning comparten el mismo reparto de responsabilidades:

1. **El curriculum baja una vez por curso**: árbol ordenado de módulos y lecciones con `is_completed` por ítem.
2. **`next` y `prev` los calcula el cliente**, como índice ±1 sobre esa lista aplanada. Navegación sin latencia y autoplay fluido.
3. **El servidor es dueño de dos cosas**: las escrituras de progreso y un **puntero de reanudación** ("continue watching" de Netflix, "last seen lecture" de Udemy).
4. **Reanudar ≠ siguiente.** Reanudar es "qué lección abro"; siguiente es "qué viene en la lista".

Este spec adopta ese reparto: un endpoint de curriculum, un endpoint de reanudación, y el front hace el resto.

## Scope

**Incluye:**

- `GET /api/courses/:id_course/curriculum`: árbol ordenado con progreso del alumno.
- `GET /api/enrollments/:id_enrollment/resume`: lección para reanudar.
- Helpers de dominio compartidos: `pickResumeLesson` y `nextLessonNumber`.
- Centralización de la asignación de `lesson_number` (una sola autoridad, base 1) entre `CreateLesson` y el seed.
- **Se elimina** `GET /api/lessons/next/:id_enrollment`, junto con `LessonController.findNextLesson` y `FindNextLessonForEnrollment`.
- `lesson_number` en `ModuleResponsePopulatedDto.lessons`.
- Tests unitarios: los dos helpers (puros) y los dos use-cases (con mocks).

**Fuera de alcance:**

- Adaptar el frontend (seminario-angular) al cambio de endpoint.
- Bloqueo secuencial / prerrequisitos (`is_locked`).
- Duración por lección y tiempo restante del curso (no existe el dato).
- Escribir `last_lesson` / `last_accessed_at` al **abrir** una lección (hoy sólo los escribe el marcado del spec 10).
- Un script de renumeración de las lecciones ya creadas con base 0: Martin corrige esos datos a mano, fuera del código.
- Un endpoint de reordenamiento de lecciones.
- Tocar `GET /api/modules/course/detailed/:id_course`, que es la vitrina pública.

## Modelo de datos

No hay campos ni colecciones nuevas. Este spec sólo **lee** `completed_lessons` y `last_lesson` de `Enrollment` (los escribe el spec 10) y el orden de `Module.unit` + `Lesson.lesson_number`.

## Fuente única de orden y de progreso

Es el corazón del spec: las dos lecturas se construyen sobre lo mismo, para que no puedan contradecirse.

- **Lista ordenada**: aplanado de `moduleRepository.findModulesByCourseIdPopulated( id_course )`, que ya ordena módulos por `unit` asc y lecciones por `lesson_number` asc. **No** se usa `findAllLessonsPopulatedByCourseId`: ese filtra por `id_course` e incluye lecciones que no pertenecen a ningún módulo (las que deja `DeleteModule` hoy, ver spec 11). Una lección huérfana no se muestra en el curriculum, así que tampoco puede ser la lección sugerida: si no, el resume devolvería para siempre una pendiente que el alumno no puede ver ni completar.
- **Progreso**: `calculateEnrollmentProgress` del spec 10, sin duplicar el conteo. Por eso ese helper no lanza con `total === 0`: acá un curso sin lecciones responde 200 con progreso 0.

El orden de la playlist es **`(unit, lesson_number)`**, no `lesson_number` global: el módulo agrupa y manda, y `lesson_number` ordena dentro del módulo. Con rangos prolijos (módulo 1 = lecciones 1-5, módulo 2 = 6-10) las dos lecturas coinciden; se separan cuando los números se cruzan, y ahí gana la agrupación. El caso que lo decide es que `CreateLesson` numera con `max + 1` **del curso entero**: una lección agregada a un módulo viejo se lleva el número más alto, así que con orden global sonaría al final del curso en vez de dentro de su módulo. Consecuencia: `position` siempre crece de arriba hacia abajo en el árbol que ve el alumno, y `position + 1 == lesson_number` **no** es una invariante — coincide sólo con numeración contigua y rangos alineados.
- **Elección de la lección de reanudación**: `pickResumeLesson`, usado tanto por el endpoint de resume como por el campo `resume_lesson_id` del curriculum.

```ts
// src/domain/helpers/pick-resume-lesson.ts
pickResumeLesson(
    orderedLessons    : { id : string }[] ,   // aplanado de los módulos, en orden
    completed_lessons : string[] ,
    last_lesson       : string | null ,
) : { id : string , index : number , is_course_completed : boolean } | null
```

Reglas, en orden:

1. Primera lección de la lista cuyo id **no** está en `completed_lessons` → esa, con `is_course_completed: false`. Cubre el caso de `completed_lessons` vacío (devuelve la primera) y el de huecos por desmarcado (con `[1, 3]` devuelve **la 2**).
2. Sin pendientes → `is_course_completed: true` y la lección es `last_lesson`, si está seteada y sigue en la lista.
3. Sin pendientes y sin `last_lesson` usable → la **última** de la lista.
4. Lista vacía → `null`.

El punto 2 es la decisión de producto: con el curso terminado, reanudar devuelve la última lección que el alumno marcó, para que repasar no lo mande al principio.

## Endpoint 1 — Reanudar

`GET /api/enrollments/:id_enrollment/resume` (JWT, sólo el dueño de la inscripción).

Use-case `FindResumeLessonForEnrollment` (`domain/use-cases/enrollment/`), que **reemplaza** a `FindNextLessonForEnrollment`:

1. `findEnrollmentById` → 404 si no existe.
2. `enrollment.id_user !== id_user` → 401 (se conserva el criterio y el código actuales).
3. Lista ordenada del curso. Vacía → 404 `'El curso no tiene lecciones.'`
4. `pickResumeLesson(...)` y, con el id elegido, `lessonRepository.findLessonPopulatedById( id )` para devolver el payload completo con archivo: los módulos populados sólo traen `{ id, title, lesson_number }`.

Respuesta:

```json
{ "lesson": { "...": "LessonResponsePopulateDto" },
  "is_course_completed": false,
  "position": { "index": 1, "total": 12 } }
```

`index` es 0-based sobre el aplanado, para que el front se ubique en la lista sin recalcular.

## Endpoint 2 — Curriculum con progreso

`GET /api/courses/:id_course/curriculum` (JWT). Acceso: dueño del curso, `admin` o inscripto — misma regla y mismo 401 que `FindAllLessonsFromCourse` (`find-all-lessons-from-course.ts:24-28`). No se usa `LessonAccessPolicy` (spec 09): es por lección y responde 403.

Use-case `FindCourseCurriculum` (`domain/use-cases/course/`): combina la lista ordenada con la inscripción del usuario (si la hay).

Respuesta (`CourseCurriculumResponseDto`):

```json
{ "id_course": "…",
  "total_lessons": 12,
  "completed_count": 3,
  "progress": 25,
  "is_course_completed": false,
  "resume_lesson_id": "…",
  "modules": [
    { "id": "…", "title": "Introducción", "unit": 1,
      "lessons": [
        { "id": "…", "title": "Bienvenida", "lesson_number": 1, "is_completed": true, "position": 0 },
        { "id": "…", "title": "Setup",      "lesson_number": 2, "is_completed": false, "position": 1 }
      ] }
  ] }
```

`position` es el índice global 0-based en el aplanado: es lo que convierte `next`/`prev` en un ±1 del lado del front.

Casos:

- Curso sin lecciones → 200, `modules: []`, `total_lessons: 0`, `progress: 0`, `resume_lesson_id: null`.
- Dueño o `admin` sin inscripción → el árbol completo con todo en `is_completed: false`, `progress: 0` y `resume_lesson_id` apuntando a la primera lección.
- `GET /api/modules/course/detailed/:id_course` (hoy **público**, sin progreso) se mantiene tal cual: es la vitrina para no inscriptos.

Sin `is_locked`: la navegación es libre y "primera pendiente" es una sugerencia, no una reja.

## Numeración centralizada de `lesson_number`

Hoy hay dos autoridades y no coinciden: `CreateLesson` (`create-lesson.ts:36-46`) hace `findAllLessonsByCourseId` → `.pop()` → `lastLesson ? lesson_number + 1 : 0`, y `seed.ts:168` numera desde **1**. Se unifica:

```ts
// src/domain/helpers/lesson-numbering.ts
nextLessonNumber( lessons : { lesson_number : number }[] ) : number
```

`1` con la lista vacía; si no, `max( lesson_number ) + 1`. Usa el **máximo**, no el último elemento, así que no depende de que la lista venga ordenada.

- `CreateLesson` lo usa en lugar de su `lastLesson ? … : 0`.
- `seed.ts` lo usa también, con lo que queda alineado por construcción en lugar de por coincidencia.
- `UpdateLessonDto` valida `lesson_number` con un `parsePositiveInteger` nuevo en `src/domain/helpers/number-parsers.ts`: hoy usa `parseNonNegativeInteger`, que acepta `0`. Editar el número sigue permitido.

Base **1** en todo el sistema, también en los datos: Martin corrige a mano las lecciones `0` que ya existen, así que después de este spec ningún curso tiene una lección numerada `0`. No se escribe un script de migración.

Igual el helper no asume eso: `nextLessonNumber` devuelve `Math.max( highest + 1 , 1 )`, de modo que una base vieja sin corregir (o un dump) no rompe nada, y el resume y el curriculum se posicionan en la lista ordenada, no en el número.

## Archivos

```
src/domain/helpers/lesson-numbering.ts                                 (nuevo)
src/domain/helpers/pick-resume-lesson.ts                               (nuevo)
src/domain/helpers/number-parsers.ts                                   (parsePositiveInteger)
src/domain/use-cases/lesson/create-lesson.ts                           (usa nextLessonNumber)
src/domain/dtos/lesson/update-lesson.dto.ts                            (parsePositiveInteger)
src/data/mongo/seed.ts                                                 (usa nextLessonNumber)
src/domain/use-cases/enrollment/find-resume-lesson-for-enrollment.ts   (nuevo)
src/domain/use-cases/enrollment/find-next-lesson-for-enrollment.ts     (se elimina)
src/domain/use-cases/course/find-course-curriculum.ts                  (nuevo)
src/domain/dtos/course/course-curriculum.response.dto.ts               (nuevo)
src/domain/dtos/module/module.response.dto.ts                          (lesson_number en lessons)
src/infraestructure/mappers/module.mapper.ts
src/presentation/enrollment/{enrollment-controller,enrollment-routes}.ts   (resume)
src/presentation/course/{course-controller,course-routes}.ts               (curriculum)
src/presentation/lesson/{lesson-controller,lesson-routes}.ts               (baja de /next)
src/presentation/dependency-container.ts                                   (wiring)
tests/domain/helpers/lesson-numbering.test.ts                          (nuevo)
tests/domain/helpers/pick-resume-lesson.test.ts                        (nuevo)
tests/domain/enrollment/find-resume-lesson-for-enrollment.test.ts      (nuevo)
tests/domain/course/find-course-curriculum.test.ts                     (nuevo)
```

## Plan de implementación

Cada paso deja el sistema compilando.

1. **`nextLessonNumber` + `parsePositiveInteger`** con sus tests; `CreateLesson`, `UpdateLessonDto` y `seed.ts` pasan a usarlos.
2. **`pickResumeLesson`** + tests (función pura, sin mocks).
3. **`lesson_number` en `ModuleResponsePopulatedDto`** y su mapper (cambio aditivo).
4. **`FindResumeLessonForEnrollment`** + tests con mocks.
5. **Ruta `resume`** en enrollment; baja de `/api/lessons/next/:id_enrollment`, de `LessonController.findNextLesson` y del use-case viejo.
6. **`CourseCurriculumResponseDto` + `FindCourseCurriculum`** + tests con mocks.
7. **Ruta `curriculum`** en course y wiring en `dependency-container.ts`.
8. `npx tsc --noEmit` + `npm test`.

## Criterios de aceptación

- Con las lecciones 1, 2 y 3 completadas y la 2 desmarcada, el resume devuelve **la 2**.
- Con todas las lecciones completadas, el resume devuelve `last_lesson` y `is_course_completed: true`; si `last_lesson` es `null` o apunta a una lección que ya no está, devuelve la última de la lista.
- Una inscripción sin lecciones completadas recibe la primera de la lista, con cualquier numeración base (0 o 1).
- Un curso con huecos en `lesson_number` (lección borrada) no produce 404 en el resume.
- Una lección que no pertenece a ningún módulo nunca es devuelta por el resume ni aparece en el curriculum.
- `resume_lesson_id` del curriculum coincide siempre con la lección que devuelve el endpoint de resume para esa misma inscripción.
- Resume de una inscripción ajena → 401; de una inscripción inexistente → 404.
- `GET /curriculum` de un usuario que no es dueño, ni admin, ni inscripto → 401.
- `GET /curriculum` de un inscripto devuelve los módulos por `unit` asc y las lecciones por `lesson_number` asc, con `is_completed`, `completed_count`, `progress` y `resume_lesson_id` coherentes entre sí.
- Curso sin lecciones → curriculum 200 con `progress: 0` y `resume_lesson_id: null`; resume 404.
- `position` es contiguo de 0 a `total_lessons - 1` en el aplanado de los módulos.
- `GET /api/lessons/next/:id_enrollment` deja de existir.
- La primera lección creada por `POST /api/lessons` en un curso vacío queda con `lesson_number: 1`, igual que la del seed.
- `PUT` de lección con `lesson_number: 0` → 400.
- `nextLessonNumber` sobre una lista desordenada o con huecos devuelve `max + 1`.
- `npx tsc --noEmit` sin errores y los tests nuevos pasan.

## Decisiones

- **Curriculum + resume, con `next`/`prev` del lado del front** (decidido por Martin): es el patrón de Udemy/Coursera. Una llamada por curso y navegación sin latencia. Descartado resolver `next`/`prev` en el servidor: un round-trip por click y autoplay imposible.
- **Con el curso terminado, reanudar devuelve la última lección marcada** (decidido por Martin): repasar no debe mandar al alumno al principio.
- **Ante huecos, reanudar devuelve la primera pendiente** (decidido por Martin), no la siguiente a la última vista: es la única regla que hace alcanzable una lección desmarcada en el medio.
- **`last_lesson` = última lección marcada** (decidido por Martin), no "última abierta": un `GET` no escribe en la base. El "continue watching" real exigiría un endpoint propio de progreso de visualización, que queda fuera.
- **El endpoint se muda a `/api/enrollments/:id_enrollment/resume`** (decidido por Martin) y la ruta vieja se elimina sin alias: el recurso es la inscripción y el nombre ahora dice lo que hace. Mismo criterio que el spec 08 con `/category/:slug`.
- **Navegación libre, sin `is_locked`** (decidido por Martin): la primera pendiente es una sugerencia. Un bloqueo secuencial, además, podría re-bloquear lecciones ya vistas cuando el alumno desmarca una del medio.
- **Posición en la lista ordenada en lugar de aritmética sobre `lesson_number`**: mata de una vez el problema de la base 0 vs 1 y el de los huecos, que son la causa de los 404 actuales.
- **Fuente única = módulos populados**, compartiendo `pickResumeLesson` y `calculateEnrollmentProgress` entre los dos endpoints: si cada lectura contara por su cuenta, el progreso y la lección sugerida se contradirían.
- **`position` global en la respuesta**: el front no tiene que reordenar ni conocer la regla de orden. Es un campo derivado y en parte redundante (el índice del array aplanado da lo mismo), y se expone igual por dos motivos: el endpoint de resume devuelve `position` para una lección **sin** el curriculum, y evita que alguien calcule el índice como `lesson_number - 1`, que falla con huecos.
- **El orden lo manda `(unit, lesson_number)`, no `lesson_number` global** (decidido por Martin, que hasta ahora usaba `lesson_number` como orden de playlist): la agrupación por módulo gana. Descartado renumerar el curso al insertar una lección en un módulo viejo —haría coincidir las dos lecturas— porque es una escritura masiva en transacción que además choca con el índice único `{ id_course, lesson_number }` si no se aplica en orden inverso.
- **Numeración centralizada con base 1** (decidido por Martin): una sola autoridad (`nextLessonNumber`) para `CreateLesson` y el seed. Base 1 porque ya es la del seed y la que espera un humano.
- **Los `lesson_number` 0 existentes se corrigen a mano, sin script** (decidido por Martin): son pocas bases, y después de la corrección ninguna lección queda en `0`. El helper conserva igual el piso en 1 como red de seguridad, porque cuesta una línea y cubre una base sin corregir.
- **`lesson_number` sigue editable por `PUT`** (decidido por Martin): es la única forma que tiene el profesor de reordenar. Un endpoint de reordenamiento en transacción sería lo correcto y queda para otro spec.

## Riesgos

- El frontend que llame a `GET /api/lessons/next/:id_enrollment` se rompe hasta migrar a `/api/enrollments/:id_enrollment/resume` y al curriculum. Mismo riesgo asumido en los specs 08 y 10.
- La corrección de los `lesson_number` 0 es manual, así que depende de que se haga en cada base (dev, la del seminario, cualquier dump que se restaure). Si alguna queda sin corregir, el diseño sigue funcionando —posición en la lista, no aritmética— pero los reportes que lean `lesson_number` crudo verán numeraciones mezcladas. Los huecos por lecciones borradas quedan de todas formas: son esperados.
- Dos `POST /api/lessons` concurrentes sobre el mismo curso pueden calcular el mismo `nextLessonNumber` y chocar con el índice único `{ id_course, lesson_number }` → error 500 en uno de los dos. Ya pasa hoy; queda anotado sin resolver (la salida sería un contador en el curso con `$inc`).
- `lesson_number` editable permite duplicados (que el índice único rechaza) y saltos. El spec los tolera, no los previene.
- Con el orden `(unit, lesson_number)`, una lección agregada a un módulo que no es el último queda con un `lesson_number` más alto que las de los módulos siguientes. No afecta la reproducción —suena en su módulo— pero el número que ve el alumno queda fuera de secuencia. Ordenar eso de verdad necesita un endpoint de reordenamiento, que está fuera de alcance.
- Sin `duration` por lección, el front no puede mostrar tiempos ni estimar lo que falta: el progreso es por cantidad de lecciones.
- El curriculum es una lectura más grande que la actual, pero es una vez por curso y no por click. En cursos muy grandes conviene revisar el tamaño del payload antes de sumarle campos.
