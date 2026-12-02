# SPEC 09 — Comentarios (preguntas y respuestas) en lecciones

> **Status:** Aprobado
> **Depende de:** — (reutiliza `PaginationDto` / `buildPaginationResponse` del spec 08)
> **Fecha:** 2026-11-28
> **Objetivo:** Que los alumnos inscriptos puedan hacer consultas sobre una lección y que el profesor del curso las responda, con hilos paginados y reglas de permisos claras.

## Por qué existe este spec

Hoy no hay ningún canal entre alumno y profesor dentro de una lección. El repo ya tiene todas las piezas para resolverlo sin dependencias nuevas:

- **Quién puede ver una lección** ya está resuelto en `FindLessonById`: dueño del curso, `admin`, o usuario con `Enrollment` en el curso. Esa misma regla es la que define quién puede leer y escribir comentarios.
- **Quién es "el profesor"** es `Course.id_owner` (no el rol `teacher` a secas: un `teacher` no es profesor de los cursos de otro).
- **Paginación**: `PaginationDto.create(req.query)` + `buildPaginationResponse` (spec 08).
- **Mails**: `MailerService` + `email-templates.ts`, por si se suman notificaciones.

## Scope

**Incluye:**

- Modelo `LessonComment` con hilos de **un nivel** (pregunta raíz + respuestas).
- Entity, DTOs, repository/datasource abstractos, use-cases, datasource/repository impl, mapper, controller, routes, registro en `dependency-container.ts` y montaje en `/api/comments`.
- Un guard de dominio reutilizable para "¿este usuario puede acceder a esta lección, y con qué rol?".
- Soft delete y edición con marca `edited_at`.
- Tests unitarios con mocks (mismo estilo que `tests/domain/auth/`).

**Fuera de alcance (salvo que se decida lo contrario abajo):**

- Notificaciones (mail o in-app).
- Reacciones / votos / adjuntos / menciones.
- Tiempo real (websockets).
- Adaptar el frontend (seminario-angular).

## Modelo de datos

`src/data/mongo/models/lesson-comment.model.ts` (colección `lessoncomments`):

| Campo | Tipo | Notas |
|---|---|---|
| `id_lesson` | ObjectId → Lesson | requerido |
| `id_course` | ObjectId → Course | requerido. **Desnormalizado** desde la lección al crear: permite chequear permisos sin otro read y listar "preguntas de mis cursos" para el profesor. |
| `id_author` | ObjectId → User | requerido, siempre `req.user.id` |
| `id_parent` | ObjectId → LessonComment \| null | `null` = pregunta raíz. Una respuesta nunca puede tener `id_parent` apuntando a otra respuesta (un solo nivel). |
| `is_course_owner` | Boolean | Lo estampa el servidor al crear: `true` si el autor es el owner del curso. Sirve para el badge "Profesor". No es un rol: un `teacher` inscripto en el curso de otro tiene `false`. |
| `content` | String | requerido, trim, 1..2000 caracteres |
| `replies_count` | Number | sólo en raíces. Se recalcula (`syncThreadStats`) al responder / borrar una respuesta |
| `has_owner_reply` | Boolean | sólo en raíces; `true` si hay al menos una respuesta viva del owner. Alimenta el filtro "sin responder" y la bandeja. |
| `edited_at` | Date \| null | |
| `deleted_at` | Date \| null | soft delete |
| `created_at` / `updated_at` | Date | `timestamps` |

Índices:

- `{ id_lesson: 1, id_parent: 1, created_at: -1 }` → listado de preguntas de una lección.
- `{ id_parent: 1, created_at: 1 }` → respuestas de un hilo.
- `{ id_course: 1, has_owner_reply: 1, created_at: -1 }` → bandeja del profesor.

El autor se resuelve con `.populate('id_author', 'first_name last_name id_file')` (o `$lookup`, como el `owner` de `Course`) para devolver nombre y avatar; no se copia el nombre en el comentario.

## Permisos

La regla de `FindLessonById` vive en `LessonAccessPolicy.assertCanParticipate(id_lesson, actor)` (`src/domain/policies/`) → `{ lesson, course, is_course_owner }`, que lanza `CustomError.forbidden` (403) si el usuario no tiene acceso. No es un use-case: se construye en `dependency-container.ts` y se inyecta por constructor en los use-cases que la usan, para que la dependencia quede explícita (nada de use-cases instanciados adentro de otros). `FindLessonById` **no** se migra en este spec: responde 401 en ese caso y cambiarlo a 403 podría romper el manejo de errores del frontend.

| Acción | Quién |
|---|---|
| Leer preguntas y respuestas | Quien puede ver la lección (owner, admin, inscripto) |
| Crear pregunta | Inscriptos, owner y admin |
| Responder | Quien puede ver la lección (inscriptos, owner, admin) |
| Editar | Sólo el autor, sólo `content` |
| Borrar | El autor; el owner del curso y admin como moderación |

Reglas de escritura (write-path rule de CLAUDE.md):

- `CreateCommentDto` y `UpdateCommentDto` sólo leen `content` del body. `id_author`, `id_course`, `is_course_owner`, `id_parent` (viene de la URL), `replies_count`, `has_owner_reply`, `deleted_at` nunca se leen de `req.body`.
- `updateComment` arma el `$set` campo por campo (`content`, `edited_at`).
- No se puede responder ni editar un comentario borrado.
- Errores de permiso con `CustomError.forbidden` (403). Nota: las lecciones hoy usan `unauthorized` (401) para "no sos el dueño"; no se toca en este spec.

## Endpoints (`/api/comments`, todos con JWT)

| Método | Ruta | Use-case | Respuesta |
|---|---|---|---|
| `GET` | `/lesson/:id_lesson?current_page&limit[&unanswered=true]` | `FindLessonQuestions` | Raíces paginadas, más nuevas primero, con `replies_count` y autor |
| `GET` | `/:id/replies?current_page&limit` | `FindCommentReplies` | Respuestas paginadas, más viejas primero |
| `POST` | `/lesson/:id_lesson` | `CreateQuestion` | 201 + comentario |
| `POST` | `/:id/replies` | `ReplyToComment` | 201 + respuesta. Usa `UnitOfWork`: crea la respuesta y recalcula `replies_count` y `has_owner_reply` de la raíz. |
| `PUT` | `/:id` | `UpdateComment` | comentario actualizado |
| `DELETE` | `/:id` | `DeleteComment` | soft delete; si es respuesta, recalcula los contadores de la raíz en la misma transacción |
| `GET` | `/teacher/pending?current_page&limit` | `FindPendingQuestionsForTeacher` | Preguntas sin respuesta del profesor en todos sus cursos |

### Cómo llega un comentario borrado al front

El objetivo es que el front sólo tenga que hacer un `if ( comment.is_deleted )`:

- **Respuesta borrada** → no se devuelve. Desaparece del hilo y `replies_count` de la raíz baja en 1.
- **Pregunta borrada sin respuestas** → no se devuelve.
- **Pregunta borrada con respuestas** → se devuelve como placeholder para no dejar huérfanas las respuestas:

```json
{ "id": "…", "is_deleted": true, "content": null, "author": null, "is_course_owner": false,
  "replies_count": 3, "created_at": "…", "edited_at": null }
```

El front muestra "Comentario eliminado" en lugar del texto y del autor, y las respuestas debajo igual que siempre. Todo comentario visible lleva `is_deleted: false`. El contenido original queda en la base (sirve para moderación) pero nunca sale por la API.

## Archivos

```
domain/entities/lesson-comment.entity.ts
domain/dtos/lesson-comment/{create-comment.dto,update-comment.dto,lesson-comment.response.dto}.ts
domain/repository/lesson-comment-repository.ts
domain/datasources/lesson-comment-datasource.ts
domain/policies/lesson-access-policy.ts
domain/entities/user.entity.ts                  (USER_ROLES / UserRole: única definición de roles)
domain/use-cases/lesson-comment/*.ts            (6-7 use-cases de arriba)
infraestructure/datasources/lesson-comment-datasource-impl.ts
infraestructure/repositories/lesson-comment-repository-impl.ts
infraestructure/mappers/lesson-comment.mapper.ts
data/mongo/models/lesson-comment.model.ts
presentation/lesson-comment/{lesson-comment-controller,lesson-comment-routes}.ts
presentation/dependency-container.ts            (registro)
presentation/routes.ts                          (montar /api/comments)
data/mongo/seed.ts                              (opcional: algunos hilos de ejemplo)
```

Cascada: hoy `DeleteLesson` hace `findByIdAndDelete` sin limpiar nada relacionado. Hay que borrar (o soft-borrar) los comentarios de la lección ahí, idealmente en la misma `UnitOfWork`.

## Notificaciones (fuera de v1)

Para una iteración futura, la opción más barata es mail con el `MailerService` existente, fire-and-forget como el webhook de órdenes:

- Nueva pregunta → mail al owner del curso.
- Respuesta del profesor → mail al autor de la pregunta.

Templates nuevos en `email-templates.ts`. Riesgo: spam al profesor en cursos grandes; por eso la bandeja `/teacher/pending` suele alcanzar para v1.

## Tests

Unitarios con mocks (sin DB):

- `CreateCommentDto` / `UpdateCommentDto`: vacío, sólo espacios, > 2000, tipos inválidos, campos extra ignorados.
- `LessonAccessPolicy`: owner → `is_course_owner: true` (aunque sea admin), admin e inscripto → `false`, `teacher` inscripto en curso ajeno → `false`, no inscripto → 403, lección o curso inexistente → 404.
- `CreateQuestion`, `ReplyToComment` (no responder a una respuesta, no responder a borrados, `is_course_owner` sólo si responde el owner), `UpdateComment` (sólo autor), `DeleteComment` (autor, owner, admin sí; otro alumno 403).
- Mapper / listados: respuesta borrada y pregunta borrada sin respuestas se omiten; pregunta borrada con respuestas sale con `is_deleted: true` y `content`/`author` en null.

## Criterios de aceptación

- Un usuario no inscripto recibe 403 al listar o comentar en una lección.
- Un alumno inscripto puede preguntar; el owner puede responder y la respuesta sale con `is_course_owner: true`.
- No se puede responder a una respuesta (400).
- `PUT` con `id_author` u otros campos en el body sólo cambia `content`.
- Borrar una respuesta decrementa `replies_count` de la raíz.
- Borrar una lección borra sus comentarios.
- `npx tsc --noEmit` sin errores y los tests nuevos pasan.

## Decisiones

- **Hilos de un nivel** (decidido por Martin): pregunta raíz + respuestas. No se puede responder a una respuesta.
- **Responden todos los inscriptos** (decidido por Martin): la respuesta del owner sale con `is_course_owner: true`, y la raíz guarda `has_owner_reply` para la bandeja de "sin responder".
- **Sin roles propios de comentarios** (decidido por Martin en la revisión del PR): los roles de usuario son sólo `student | teacher | admin`, definidos una vez en `USER_ROLES` (`user.entity.ts`). La marca de profesor es `is_course_owner`; el rol real del autor viaja en `author.role`.
- **Sin estado "resuelta"** (decidido por Martin): no hay flag de resuelta del lado del alumno; queda fuera de este spec.
- **Sin mails en v1** (decidido por Martin): no se notifica por mail al preguntar ni al responder. El profesor usa la bandeja `GET /teacher/pending`, que pasa a estar dentro del alcance. Mails en una iteración futura.
- **No se exige email verificado para comentar** (decidido por Martin): alcanza con poder ver la lección, para no sumar fricción.
- **Borrado lógico** (decidido por Martin, a revisar): `deleted_at` en lugar de borrar el documento. El contrato con el front está en "Cómo llega un comentario borrado al front".
- **Contadores recalculados, no `$inc`**: `syncThreadStats` cuenta las respuestas vivas y busca si queda alguna del owner. Es idempotente y, si se borra la única respuesta del profesor, la pregunta vuelve a quedar "sin responder" (con `$inc` el flag quedaba en `true`).
- **Al borrar una lección, sus comentarios se borran físicamente** en la misma transacción: sin la lección no hay hilo que preservar.

## Riesgos

- El guard agrega 2-3 lecturas por request (lección, curso, enrollment). Aceptable para v1; si molesta, se cachea el `id_course` desnormalizado en el comentario para las operaciones sobre comentarios ya existentes.
- Sin rate limiting en la app ni verificación de email, un usuario puede inundar una lección. Fuera de alcance, pero conviene anotarlo.
