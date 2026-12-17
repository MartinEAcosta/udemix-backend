# Udemix Backend

API REST para una plataforma de cursos online (estilo Udemy). Maneja usuarios, cursos, módulos, lecciones, inscripciones (enrollments) y progreso, preguntas y respuestas en lecciones, pagos con MercadoPago (Orders API), categorías y subida de archivos (Cloudinary).

El frontend vive en el repo `seminario-angular`.

Arquitectura Clean/Hexagonal: capas `domain` (núcleo, sin dependencias de framework), `infraestructure`/`data` (implementación Mongoose y adaptadores externos), `presentation` (Express: controllers + routes). El detalle de capas, convenciones y decisiones de diseño está en [`CLAUDE.md`](./CLAUDE.md).

## Tecnologías

**Runtime / Lenguaje**
- Node.js + TypeScript

**Framework / servidor**
- Express 5
- CORS
- express-fileupload (subida de archivos, límite 50MB)

**Base de datos**
- MongoDB + Mongoose (ODM, incluye transacciones vía `ClientSession` / Unit of Work)

**Auth / seguridad**
- JSON Web Tokens (jsonwebtoken)
- bcrypt (hash de contraseñas)
- google-auth-library (login con Google)

**Servicios externos**
- Cloudinary (almacenamiento de archivos/imágenes)
- MercadoPago (Orders API + webhooks firmados con HMAC)
- Nodemailer (validación de email y recuperación de contraseña)

**Config / utilidades**
- dotenv + env-var (validación de variables de entorno al arrancar)
- uuid

**Testing**
- Jest + ts-jest
- Supertest

**Build / tooling**
- ts-node-dev (dev con auto-restart)
- tsc (compilación a `dist/`)
- rimraf

**Infra**
- Docker (build multi-stage sobre `node:22-alpine`, corre como usuario `node` no-root, puerto 4201, `HEALTHCHECK` sobre `/health`)

## Requisitos

- Node.js
- MongoDB accesible (`DB_CON`). Las transacciones requieren un replica set (o Atlas).
- Cuentas/credenciales: Cloudinary, MercadoPago, Google OAuth y un servicio de mailing (Gmail u otro SMTP soportado por Nodemailer).

## Variables de entorno

Crear `.env` (dev) y `.env.test` (tests). Todas son obligatorias: `src/config/envs.ts` las valida al importar y la app no arranca si falta alguna.

> ⚠️ `.env.template` está desactualizado: le faltan `DB_NAME`, `GOOGLE_AUTH_CLIENT_ID` y `GOOGLE_AUTH_SECRET`. Copiarlo tal cual no alcanza para levantar la app.

| Variable | Descripción |
|---|---|
| `PORT` | Puerto del servidor (4201 en el template y en Docker) |
| `DB_CON` | Connection string de MongoDB |
| `DB_NAME` | Nombre de la base de datos |
| `SECRET_JWT_SEED` | Semilla para firmar los JWT |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Credenciales de Cloudinary |
| `MERCADOPAGO_ACCESS_TOKEN` | Access token de MercadoPago |
| `MERCADOPAGO_WEBHOOK_SECRET_KEY` | Clave para verificar la firma HMAC de los webhooks |
| `MAILER_SERVICE`, `MAILER_EMAIL`, `MAILER_SECRET_KEY` | Credenciales del mailer |
| `FRONTEND_BASE_URL` | URL del frontend (base de los links de los emails) |
| `WEBSERVICE_URL` | URL pública del backend |
| `GOOGLE_AUTH_CLIENT_ID`, `GOOGLE_AUTH_SECRET` | Credenciales OAuth de Google |

## Instalación y uso

```bash
npm install

npm run dev              # dev, auto-restart (src/app.ts)
npm run build            # compila a dist/
npm start                # corre el build compilado (dist/app.js)
npm run seed             # carga datos de prueba (se niega a correr con NODE_ENV=production)

npm test                 # suite completa con coverage
npm run test:watch
npm run test:coverage

npx jest tests/domain/auth/register-user.test.ts   # un archivo
npx jest -t "should do X"                           # por nombre
```

Al arrancar (`app.ts`) construye el contenedor de dependencias, instala los handlers de `uncaughtException` / `unhandledRejection`, conecta a MongoDB con reintento (5 intentos, backoff de 2s), levanta el servidor Express y registra el apagado ordenado de `SIGTERM` / `SIGINT`. Todas esas líneas salen por el logger, no por `console`.

### Observabilidad

Cada request recibe un `request_id` —se respeta el header `x-request-id` del cliente si tiene forma de id, si no se genera uno— que vuelve en la respuesta como header y acompaña a todas las líneas de log de ese request. Spec 16.

`GET /health` responde `200 { ok, uptime_seconds }`. Es una sonda de liveness: no consulta la base a propósito, así que sigue respondiendo 200 con Mongo caído.

Los logs van a stdout/stderr y no a un archivo: en un contenedor el archivo se pierde con el contenedor. Para leerlos sin mirar la consola hace falta el recolector de la plataforma donde se despliegue — ver `specs/16-observabilidad-del-runtime.md`.

### Docker

Build multi-stage con `node:22-alpine` en los dos stages: el stage `builder` compila (`npm run build`) y el stage `runner` copia solo `dist/`, corre como usuario no-root `node` y expone el puerto 4201. Trae un `HEALTHCHECK` que le pega a `/health`. No hay CI ni config de ninguna plataforma: el deploy hoy es manual.

## Rutas de la API

Todas montadas bajo `/api`. Los endpoints con 🔒 requieren JWT (`Authorization: Bearer <token>`); algunos además exigen un rol (`student` | `teacher` | `admin`).

### Auth — `/api/auth`
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/register` | Registro de usuario |
| POST | `/login` | Login con email y contraseña |
| POST | `/login/google` | Login con Google |
| PUT | `/update/user` 🔒 | Edita el usuario autenticado |
| PUT | `/update/user/:id` 🔒 | Edita un usuario por ID |
| GET | `/renew` 🔒 | Renueva el JWT |
| POST | `/forgot-password` | Envía link de recuperación (responde igual exista o no el email) |
| POST | `/reset-password` | Cambia la contraseña con el token del link (un solo uso) |
| GET | `/reset-password/:token/status` | Indica si el link de recuperación sigue válido (`{ valid }`, no lo consume) |
| PUT | `/password` 🔒 | Cambia la contraseña actual (pide `current_password`) |
| POST | `/password/set` 🔒 | Define contraseña para cuentas que no tienen (p. ej. creadas con Google) |
| POST | `/send-validation-email` 🔒 | Envía el email de validación de cuenta |
| POST | `/validate-email/:token` | Valida el email con el token (un solo uso) |

La validación de email es `POST` a propósito: el prefetch de links del navegador o del cliente de correo consumiría el token con un `GET`.

### Categories — `/api/categories`
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` | Lista categorías |
| POST | `/new` 🔒 (admin) | Crea categoría |
| DELETE | `/:id` 🔒 (admin) | Elimina categoría |

### Courses — `/api/courses`
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` | Lista cursos con filtros y paginación (ver abajo) |
| GET | `/bulk` | Cursos por lista de IDs |
| GET | `/:id` | Curso por ID |
| POST | `/new` 🔒 (teacher/admin) | Crea curso (el owner se asigna desde el usuario autenticado) |
| PUT | `/update/:id` 🔒 (teacher/admin) | Edita curso |
| DELETE | `/delete/:id` 🔒 (teacher/admin) | Elimina curso |

**Listado (`GET /api/courses`)**: todo por query string.
- Filtros: `id_category`, `category_name` (match exacto sin distinguir mayúsculas), `title`, `priceMin`, `priceMax`, `notFullyEnrolled`.
- Paginación: `current_page` (default 1) y `limit` (default 10, entre 1 y 100), ambos enteros.
- La respuesta es un sobre paginado con links `next`/`prev` que conservan los filtros aplicados.

Los cursos tienen `capacity` (null = ilimitado) y `current_enrolled`; `spots_remaining` se calcula, no se guarda. Inscribirse o comprar un curso sin cupo se rechaza.

### Modules — `/api/modules`
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` 🔒 (admin) | Lista todos los módulos |
| GET | `/:id` 🔒 | Módulo por ID |
| GET | `/course/:id_course` | Módulos de un curso |
| GET | `/course/detailed/:id_course` | Módulos de un curso, populados |
| POST | `/new` 🔒 | Crea módulo |
| POST | `/update/:id` 🔒 | Edita módulo |
| DELETE | `/delete/:id` 🔒 | Elimina módulo |

### Lessons — `/api/lessons`
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/new` 🔒 | Crea lección |
| PUT | `/update/:id` 🔒 | Edita lección |
| DELETE | `/delete/:id` 🔒 | Elimina lección (y sus comentarios, en la misma transacción) |
| GET | `/course/:course_id` 🔒 | Lecciones de un curso |
| GET | `/populated/course/:course_id` 🔒 | Lecciones de un curso, populadas |
| GET | `/:id` 🔒 | Lección por ID (owner, admin o inscripto) |
| GET | `/populated/:id` 🔒 | Lección por ID, populada |
| GET | `/next/:id_enrollment` 🔒 | Siguiente lección pendiente de un enrollment |

### Comments (preguntas y respuestas) — `/api/comments`
Todas 🔒. Hilos de un nivel: una pregunta raíz y sus respuestas (no se responde a una respuesta).

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/teacher/pending` 🔒 | Bandeja del docente: preguntas sin respuesta del owner en sus cursos |
| GET | `/lesson/:id_lesson` 🔒 | Preguntas de una lección |
| POST | `/lesson/:id_lesson` 🔒 | Crea una pregunta en la lección |
| GET | `/:id/replies` 🔒 | Respuestas de una pregunta |
| POST | `/:id/replies` 🔒 | Responde una pregunta |
| PUT | `/:id` 🔒 | Edita un comentario (solo el autor) |
| DELETE | `/:id` 🔒 | Borrado lógico (autor, owner del curso o admin) |

- Participa cualquiera que pueda ver la lección (owner, admin o inscripto); si no, 403. Lo decide `LessonAccessPolicy`.
- `is_course_owner` se marca del lado del servidor, y del body solo se lee `content`.
- Un comentario borrado nunca expone contenido ni autor: si es una pregunta con respuestas vivas se devuelve como `is_deleted: true`; si no, se omite.
- No hay notificaciones por email.

### Enrollments — `/api/enrollments`
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` 🔒 (admin) | Lista todos los enrollments |
| GET | `/:id_enrollment` 🔒 | Enrollment por ID, populado |
| GET | `/user/:id_user` 🔒 | Enrollments de un usuario |
| GET | `/user/:id_user/course/:id_course` 🔒 | Enrollment de un usuario en un curso |
| POST | `/new` 🔒 | Inscribe al usuario en un curso (transaccional) |
| POST | `/mark-lesson-completed` 🔒 | Marca una lección como completada (transaccional) |

### Payments (pre-checkout) — `/api/payments`
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/methods` | Métodos de pago disponibles |
| GET | `/identification-types` | Tipos de identificación para el checkout |
| POST | `/total` | Calcula el total del carrito |

### Orders (checkout) — `/api/orders`
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/` 🔒 | Crea la orden en MercadoPago |
| GET | `/:id` 🔒 | Consulta una orden (lectura directa del gateway) |
| POST | `/notifications` | Webhook de MercadoPago (firma HMAC verificada) |

Flujo: se crea un `Payment` local en `pending`, después la orden en MercadoPago con `external_reference` = `_id` del payment, y se guarda el id de la orden en `id_payment`. Los precios se recalculan en el servidor; los que manda el cliente se ignoran. El webhook responde 200 enseguida y relee el estado real desde MercadoPago antes de actualizar el pago e inscribir. Estados: `pending`, `in_process`, `processed` (éxito), `rejected`.

### Files — `/api/file`
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/upload/single/:folder/:id_entity` 🔒 | Sube un archivo (Cloudinary) y lo asocia a la entidad |
| POST | `/multiple/:folder` | Sube varios archivos |
| GET | `/:id` 🔒 | Archivo por ID |
| DELETE | `/:folder/:id_entity` 🔒 | Elimina el archivo de una entidad |
| DELETE | `/course-thumbnail/:course_id` 🔒 | Elimina el thumbnail de un curso |

## Notas importantes

- Roles de usuario: `student` (default), `teacher`, `admin`. Están definidos una sola vez en `USER_ROLES` (`src/domain/entities/user.entity.ts`).
- Los usuarios tienen `first_name` + `last_name`. El avatar (`avatar_url`) se deriva del `File` asociado (`id_file`), no se guarda en el usuario.
- Los links de recuperación de contraseña (15 min) y de validación de email (2 h) son de un solo uso: el JWT va acompañado de un registro en `SingleUseTokenModel` que se reclama de forma atómica al canjearlo. Todos los fallos devuelven el mismo 401 a propósito.
- En el login con Google, si existe una cuenta con ese email sin verificar, se reclama (se borra su contraseña y se marca verificada).
- Operaciones multi-paso atómicas (inscripción, completar lección, respuestas y borrado de comentarios, borrado de lección) usan `UnitOfWork` con transacciones de Mongoose.
- Errores de dominio usan `CustomError` con factories estáticas (`badRequest`, `unauthorized`, `forbidden`, `notFound`, `internalServer`); `HandlerResponses` es el único punto que decide el status y el JSON de respuesta. Es una instancia —recibe un `LoggerPlugin` por constructor— construida en `DependencyContainer` e inyectada en cada controlador y middleware.
- Deuda conocida: el webhook de pagos no es idempotente, así que una redelivery de MercadoPago puede duplicar enrollments.
- Las specs de cada feature están en `specs/` (`01`..`09`). Flujo: spec → branch `spec-NN-<slug>` → PR.
- No hay path aliases: los imports en tests son relativos a `src/`.
