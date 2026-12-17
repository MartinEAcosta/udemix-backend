# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Environment

Env vars are required (see `src/config/envs.ts`, validated via `env-var`, throws at import time if missing). Local dev reads `.env`; tests read `.env.test` (loaded by `setupTests.ts`, wired via `jest.config.ts` `setupFiles`). Full required set:

`PORT`, `DB_CON`, `DB_NAME`, `SECRET_JWT_SEED`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET_KEY`, `MAILER_SERVICE`, `MAILER_EMAIL`, `MAILER_SECRET_KEY`, `FRONTEND_BASE_URL`, `WEBSERVICE_URL`, `GOOGLE_AUTH_CLIENT_ID`, `GOOGLE_AUTH_SECRET`.

`LOG_LEVEL` and `LOG_FORMAT` are also read but are **not** required — they default to `info` / `json` (see Logging below).

Note: `.env.template` is out of date — it is missing `DB_NAME`, `GOOGLE_AUTH_CLIENT_ID` and `GOOGLE_AUTH_SECRET`, which `envs.ts` requires. Copying the template alone will not boot the app.

Docker build is a two-stage build (`Dockerfile`): builder stage runs `npm run build`, runner stage copies `dist/` only and runs as non-root `node` user on port 4201.

## Working agreement: resolve open questions before building on them

Do not keep building work that a later answer could invalidate. When something is unresolved — an ambiguous requirement, a missing decision, a half-finished piece of work, an assumption you cannot verify in the code — stop at that point and either:

1. **Hand it over.** Deliver what is already complete and usable, and state plainly what is unfinished and why.
2. **Interview me.** Ask the specific question(s) needed to unblock, one decision at a time, with the options and the trade-off for each.

Rules:

- Never silently pick an interpretation and build a large amount of code on top of it. Small, reversible judgment calls are fine — state the assumption and move on.
- If different readings of the request would produce materially different code, that is a blocking question: ask before writing the code, not after.
- Finish every part of the task that does **not** depend on the open question first. Only the dependent part waits.
- When reporting back, be explicit: what is done, what is blocked, what question unblocks it.
- Partial work that is about to be thrown away is worse than no work. Prefer asking.

## Architecture

Clean/hexagonal architecture with strict layering. Dependencies point inward — `presentation` → `domain` ← `infraestructure`/`data`. Domain layer has zero framework/DB imports.

```
src/
  domain/            # framework-agnostic core
    entities/        # plain classes, private constructor + static fromObject() factory that validates and throws plain strings on bad input
    dtos/             # request/response shape validators, same private-constructor + static create()/fromObject() pattern
    repository/       # abstract classes (not interfaces) — the contracts controllers/use-cases depend on
    datasources/       # abstract classes — contracts implemented by infraestructure/datasources
    use-cases/<feature>/   # one class per use case, `execute()` method, injected with repositories via constructor
                           # features: auth, category, course, enrollment, file, lesson, lesson-comment, module, order, payment
    policies/          # domain rules that need repositories, injected via constructor (LessonAccessPolicy)
    services/          # abstract service contracts (Encrypter, TokenManager, FileStorage, MailerService,
                       # SocialAuthProvider, PaymentService, UnitOfWork)
    errors/custom-error.ts   # CustomError — static factories (badRequest/unauthorized/forbidden/notFound/internalServer), the only error type controllers translate to HTTP
    helpers/            # regex constants (`regular.exp.ts`), transactional email HTML builders (`email-templates.ts`),
                        # number parsers (`number-parsers.ts`), optional query-param parsers (`query-parsers.ts`)

  infraestructure/     # implements domain contracts
    datasources/<feature>-datasource-impl.ts   # talks to Mongoose models directly — OR, when the feature's state lives in an
                                               # external system, delegates to a domain/services contract (see order below)
    repositories/<feature>-repository-impl.ts  # implements domain/repository/*, delegates to a datasource, maps raw docs to entities via mappers
    mappers/            # raw Mongo doc -> domain entity mapping; also domain DTO <-> third-party SDK types (see order.mapper.ts)

  data/
    mongo/models/       # Mongoose schemas/models: category, course, enrollment, file, lesson, lesson-comment, module, payment,
                        # single-use-token, user
    mongo/seed.ts       # `npm run seed` — populates categories, users, courses, modules, lessons, enrollments, payments
    init.ts             # MongoDatabase.connect() (mongoose connection)
    mongoose-unit-of-work.ts   # UnitOfWork impl using Mongoose ClientSession for multi-step transactions (used by enrollment/lesson-completion flows)

  presentation/         # Express layer
    <feature>/<feature>-controller.ts   # thin: extracts req data, builds DTO, calls use-case, calls HandlerResponses
                                        # auth/ has two: auth-controller.ts + email-controller.ts (validation-email endpoints)
    <feature>/<feature>-routes.ts       # express.Router() wiring middlewares + controller methods
                                        # feature dirs: auth, category, course, enrollment, file, lesson, module, order, payment
    middlewares/          # AuthMiddleware (JWT validation, role checks, owner-assignment), FileMiddleware, PaymentMiddleware
    helpers/handler-responses.ts   # HandlerResponses: handleSuccess/handleError/handleAuthSuccess — the only place HTTP status/JSON shape is decided.
                                   # Instance, not static: takes a LoggerPlugin via constructor, built once in dependency-container as `responses`
                                   # and injected as the LAST ctor arg of every controller + AuthMiddleware/PaymentMiddleware
    helpers/pagination-response.ts # buildPaginationResponse — paginated envelope + next/prev links (links keep the applied filters)
    dependency-container.ts   # manual DI, singleton (DependencyContainer.getInstance()) — wires adapters -> repositories -> middlewares -> controllers by hand; this is where new features get registered
    routes.ts              # AppRoutes.routes mounts each feature router under /api/<feature>
    server.ts              # Server class: express app setup (json body parser, cors, express-fileupload 50MB limit, static /public), listens on configured port

  config/
    envs.ts                # single source of truth for env vars, validated at import time
    adapters/               # concrete implementations of domain/services contracts
                            # (BcryptAdapter, JwtAdapter, CloudinaryAdapter, EmailSenderAdapter, GoogleAdapter, MercadoPagoAdapter)

  app.ts                  # entrypoint: connects to Mongo with retry (5 attempts, 2s backoff), then starts Server with AppRoutes.routes
```

Routers mounted in `src/presentation/routes.ts`: `/api/auth`, `/api/categories`, `/api/courses`, `/api/enrollments`, `/api/file`, `/api/lessons`, `/api/modules`, `/api/payments`, `/api/orders`, `/api/comments`.

### Adding a new feature end-to-end

Follow the existing pattern for e.g. `course` or `lesson`: entity + DTOs in `domain`, abstract `repository`/`datasource` in `domain`, use-case(s) in `domain/use-cases/<feature>`, then `infraestructure/datasources/<feature>-datasource-impl.ts` + `infraestructure/repositories/<feature>-repository-impl.ts` + a mapper, a Mongoose model in `data/mongo/models`, and finally a controller + routes in `presentation`. Register everything in `dependency-container.ts` and mount the router in `presentation/routes.ts`.

### Gateway-backed features (deliberate exception to the pattern)

`order` is the first feature slice with **no entity and no Mongoose model** — an Order is a MercadoPago resource, not a local aggregate. Do not "fix" it to match the normal pattern:

- `src/infraestructure/datasources/order-datasource-impl.ts` delegates to the `PaymentService` contract (implemented by `MercadoPagoAdapter`), not to a model.
- `src/infraestructure/repositories/order-repository-impl.ts` returns the `OrderGatewayResult` DTO as-is — no `XEntity.fromObject` call.
- `src/infraestructure/mappers/order.mapper.ts` maps `OrderRequestAdapterDto` <-> `mercadopago/dist/clients/order/*` SDK types.

`PaymentModel` is the local projection of that external state.

### Payments and orders (MercadoPago Orders API)

The payment feature targets MercadoPago's **Orders API**, not the legacy v1 Payments API. `PaymentService` (`src/domain/services/PaymentService.ts`) exposes `createOrder` / `findOrderById` / `findPaymentsMethods` / `findIdentificationTypes`.

- **Pre-checkout** (`/api/payments`, no JWT): `GET /methods`, `GET /identification-types`, `POST /total` (cart preview via `CalculateTotal`).
- **Checkout** (`/api/orders`, JWT): `POST /` -> `OrderRequestAdapterDto.create(req.body)` -> `CreateOrder` -> creates a local `Payment` with `status: 'pending'`, `id_payment: null` -> `OrderRepository.createOrder` -> MP order created with `external_reference = <payment _id>` -> local payment updated with `id_payment = <MP order id>` + status. Item prices are recomputed server-side from `CourseRepository`; client-supplied prices are ignored.
- **Webhook** (`POST /api/orders/notifications`, no JWT): `PaymentMiddleware.validateMercadoPagoNotification` verifies HMAC-SHA256 over `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` using `MERCADOPAGO_WEBHOOK_SECRET_KEY`. The controller ACKs 200 immediately and dispatches `FulfillPayment` fire-and-forget. `FulfillPayment` **re-reads authoritative state from the gateway** instead of trusting the webhook body, then resolves the local row via `PaymentRepository.updatePaymentByIdPayment`.
- **Order read** (`GET /api/orders/:id`, JWT): straight gateway read-through.
- **Correlation keys**: `external_reference` = Mongo payment `_id` (outbound), `id_payment` = MP order id (inbound).
- **Status enum**: `['pending','in_process','processed','rejected']` (`src/data/mongo/models/payment.model.ts`). `'processed'` is the success state everywhere.
- **Pending-first persistence**: the payment row is created *before* the gateway call, so `id_payment` and `method` are nullable/optional across the model, `PaymentEntity` and `PaymentResponseDto`.
- **Known debt, not design**: there is no idempotency guard. `id_payment` no longer carries a `unique` index, and both `CreateOrder` and `FulfillPayment` create enrollments when they see `'processed'` — a webhook redelivery duplicates enrollments.

### DTO naming

Convention is `PascalCase` + `Dto` suffix (`PaymentUpdateDto`, `OrderRequestAdapterDto`). Pure response shapes are plain interfaces with no `create()` factory (`PaymentResponseDto`, `OrderGatewayResult`, `PaymentMethodsResponse`). `PaymentRequestDTO` (all-caps `DTO`) is a deviation to normalize, not a pattern to copy.

### Update DTOs and `$set` (write-path rule)

- `findByIdAndUpdate` / `findOneAndUpdate` do **not** run schema validators (`required`, `enum`, `min`). The update DTO factories (`UpdateCourseDto.create`, `UpdateModuleDto.create`, `UpdateLessonDto.create`, `UpdateUserDto.create`, ...) are the only validation layer: they type-check each field, reject `null` on required fields, and reject an update with no editable field.
- `undefined` means "don't touch" (Mongoose drops undefined keys from `$set`). `null` is only accepted where it has meaning (e.g. `capacity: null` = unlimited).
- Datasource update methods build `$set` **field by field** from named DTO properties — never `{ id, ...rest } = dto`. That explicit list is the whitelist; do not rely on `instanceof` or on the DTO's prototype.
- Fields owned by another flow are never read from `req.body`: `category_name` (stamped from the validated category), `id_file`/`thumbnail_url`/`avatar_url` (only `/api/file`), `id_lessons` (`$addToSet`), a lesson's `id_module`, a module's `id_course`, `current_enrolled` (`$inc`).
- Numeric body fields go through `src/domain/helpers/number-parsers.ts` (`isNaN` accepts `''`, `true`, `[]` by coercion).
- Programming-invariant violations throw a plain `Error` (logged + generic 500), not `CustomError.internalServer`, whose message is sent to the client.

### Error handling

Use-cases and repositories throw `CustomError` (or let underlying errors propagate); repositories generally `try/catch` and rethrow. Controllers catch at the boundary and call `this.responses.handleError(error, res)`, which maps `CustomError` to its `statusCode`/`message` and anything else to a generic 500.

`fromObject` invariant failures on **already persisted** documents throw `EntityValidationError` (`src/domain/errors/`, spec 14) — not `CustomError`, so its `message` never travels. Nothing from it travels: the 500 body is byte-identical to any other uncontrolled error (`{ ok:false, status:500, error:'Internal Server Error' }`). The `instanceof` branch exists only to log `source` (`<Entity>.<field>`), `document_id` and `stack`. Spec 14 originally shipped a `source` key in that body; spec 15 removed it — do not add it back.

List reads choose between **skipping** a broken document and **failing hard**, per call site (spec 14). `mapSkippingInvalid` (`src/infraestructure/helpers/`) skips and logs each discard; it takes a `LoggerPlugin` as its 4th arg, which is why `Category`/`Course`/`Enrollment`/`ModuleRepositoryImpl` take the logger in their constructor. `findAllLessonsByCourseId`, `findModulesByCourseId` and `findCoursesByIds` deliberately do **not** use it — they compose totals the client reads, and a short list is worse than a 500.

### Logging

Structured logging goes through the `LoggerPlugin` contract (`src/domain/services/LoggerPlugin.ts`), implemented by `WinstonAdapter` (`src/config/adapters/winston.adapter.ts`, built via `WinstonAdapter.createInstance( level , format )` — private constructor). Spec 15. `LOG_LEVEL` (`error|warn|info|debug`, default `info`) and `LOG_FORMAT` (`json|pretty`, default `json`) are the only two env vars with defaults; everything else in `envs.ts` is `.required()`. Single Console transport with `stderrLevels: ['error']`, no file transport by design (in a container, a log file is a lost log).

The contract is `( message , meta )` and **never** takes the exception itself: a Mongoose/Cloudinary `Error` serialized whole can leak a connection string or a token. Field names in use: `source`, `document_id`, `context`, `detail`, `stack`. There are still ~20 leftover debug `console.log` calls in `src/` (controllers' `console.log(error)` before `handleError`, and a few in use-cases printing data) — spec 15 deliberately left them; they are not a pattern to copy.

### Auth

`AuthMiddleware.validateJWT` reads `Authorization: Bearer <token>`, validates via `TokenManager` (JWT adapter), loads the user via `AuthRepository`, and attaches it as `req.user`. `validatePermissions(roles)` gates by `user.role`. `validateAndAssignOwner` stamps `req.body.id_owner` from the authenticated user for create endpoints.

Social login goes through the `SocialAuthProvider` contract (`src/domain/services/SocialAuthProvider.ts`), implemented by `GoogleAdapter` (`src/config/adapters/google.adapter.ts`) using `google-auth-library` + `GOOGLE_AUTH_CLIENT_ID`/`GOOGLE_AUTH_SECRET`.

Email sending (validation links, password reset) goes through the `MailerService` contract (`src/domain/services/MailerService.ts`), implemented by `EmailSenderAdapter`. `POST /api/auth/forgot-password` (no JWT) always responds generically regardless of whether the email exists, to avoid leaking account existence; `ForgotPassword` use-case short-circuits to `true` when no user matches.

Password changes are split by whether the user already has a local password: `POST /api/auth/password/set` (JWT) -> `SetPassword` use-case, for users with no password yet (e.g. Google-created accounts) — rejects with 400 if `user.password` is already set. `PUT /api/auth/password` (JWT) -> `UpdatePassword` use-case, for users changing an existing password — requires a valid `current_password`.

Full `/api/auth` route set (`src/presentation/auth/auth-routes.ts`): `POST /register`, `POST /login`, `POST /login/google`, `PUT /update/user[/:id]` (JWT), `GET /renew` (JWT), `POST /forgot-password`, `POST /reset-password`, `GET /reset-password/:token/status`, `PUT /password` (JWT), `POST /password/set` (JWT), `POST /send-validation-email` (JWT), `POST /validate-email/:token`. Email validation is `POST`, not `GET`, deliberately — browser/link prefetch would otherwise consume the token without the user clicking.

#### Single-use tokens (email validation + password reset)

Both email flows issue a JWT **plus** a matching DB row, so the link can be invalidated after one use. The DB row is the authority on "already used"; the JWT only carries identity and expiry.

- `SingleUseTokenModel` (`src/data/mongo/models/single-use-token.model.ts`): `{ id_user, jti (unique), purpose, expires_at }`, `purpose` enum `['password_reset','email_verification']`, plus a TTL index on `expires_at` (`expireAfterSeconds: 0`) so Mongo reaps expired rows itself.
- Contract is the normal stack: `SingleUseTokenDatasource` / `SingleUseTokenRepository` with `create` / `findValidByJti(jti, purpose)` (read-only) / `claim(jti, purpose)`. `claim` is an atomic `findOneAndDelete({ jti, purpose })` — used tokens are deleted, not flagged, and only one concurrent caller gets the row back (the rest get `null`).
- Issue side: `ForgotPassword` (15m, link `${mailerService.baseURL}/auth/reset-password/<token>`) and `SendEmailValidationLink` (2h, link `.../auth/verify-email/<token>`) both `crypto.randomUUID()` a `jti`, persist the row with a matching `expires_at`, then `tokenManager.generateToken({ email, jti }, duration)`.
- Redeem side: `ResetPassword` and `ValidateEmail` validate the JWT, require both `email` and `jti` in the payload, then **`claim` the row before writing** (claim-then-write closes the double-use race; find-write-delete let two concurrent requests both write). `ValidateEmail` first does a read-only `findValidByJti` + the `isEmailVerified` guard so an already-verified user gets 400 without burning the token (spec 07). There is deliberately **no transaction**: if the write fails after the claim, the token is gone and the user requests a new link. Every failure path returns the same 401 `'El token no es valido o ya fue utilizado.'` — do not make these messages more specific; they are deliberately indistinguishable.
- `GET /api/auth/reset-password/:token/status` (no JWT) -> `SingleTokenUseIsValid`: read-only pre-check so the frontend can show "link expired" before the user types a new password. Never consumes (safe under link prefetch, which is why it can be `GET`), always answers 200 `{ valid: boolean }` (errors collapse to `false`), and is wired only for `password_reset`. Never log the token.
- Note: `findValidByJti` / `claim` filter only by `jti` + `purpose` — expiry enforcement comes from the JWT `exp` check plus the TTL index, not from the query.
- HTML bodies come from `src/domain/helpers/email-templates.ts` (`buildEmailValidationHtml`, `buildForgotPasswordHtml`); use-cases build options and never inline markup.

#### User concept

`UserEntity` / `UserModel` use `first_name` + `last_name` (there is no `username`). `last_name` defaults to `''` in the schema, but `UserEntity.fromObject` requires both — a legacy doc with no `last_name` throws. `password` is nullable (Google-created accounts have none).

`avatar_url` is **derived, never persisted**: `UserModel` stores only `id_file`, and every `AuthDatasource` read `.populate('id_file')`s it (`IUserPopulateModel`) so the mapper can hydrate `avatar_url` from the related `File.url`. Do not add an `avatar_url` column back — the whole point was dropping the consistency burden (commits `d6a5c45`, `bd327c2`).

Anti-hijacking on social login: `SocialLoginWithGoogle` reuses a matching email only if the account is verified; if it finds an **unverified** row (a planted account) it calls `UpdateUserDto.reclaimUnverifiedAccount(id)`, which nulls any existing password and sets `isEmailVerified: true`, since Google just proved ownership. `UpdateUserDto.create()` never reads `isEmailVerified` from `req.body` — self-verification is only reachable through the internal `markEmailVerified` factory used by `ValidateEmail`.

### Courses: capacity

`CourseModel` persists `capacity` (nullable = unlimited) and `current_enrolled`. `spots_remaining` is **computed**, not stored — `CourseEntity.calculateSpotsRemaining(capacity, current_enrolled)`, called from the entity constructor and from `course.mapper.ts`. Both `EnrollUserInCourse` and `CreateOrder` reject on `spots_remaining === 0`.

### Listing: filters and pagination

`GET /api/courses` is the only course listing. The controller builds both DTOs straight from `req.query` (no middlewares): `CourseFilterDto.create(req.query)` (`id_category`, `category_name`, `title`, `priceMin`, `priceMax`, `notFullyEnrolled`) and `PaginationDto.create(req.query)` (`current_page` default 1, `limit` default 10, integers only, `limit` 1..100, `skip` getter). Filter DTOs use `query-parsers.ts` (`optionalId`/`optionalText`/`optionalNumber`/`optionalBoolean`/`rejectIf` inside `parseQueryParams`). `buildCourseQuery(filter)` (`infraestructure/helpers/course-query-builder.ts`) translates the DTO to Mongo; `category_name` is an anchored, case-insensitive match on the denormalized `Course.category_name`. There is no `/category/:slug` route any more (spec 08). Filter DTO property names must match their query param names, because pagination links rebuild the query from the DTO.

### Transactions

Multi-step domain operations that must be atomic (e.g. enrolling a user, marking a lesson complete) take a `UnitOfWork` dependency and run through `unitOfWork.startTransaction(async (ts) => { ... })`, which wraps a Mongoose `ClientSession` (commit/abort handled in `MongooseUnitOfWork`).

### Lesson comments (Q&A)

`/api/comments` (all JWT, spec 09). `LessonComment` is a one-level thread: a root question (`id_parent: null`) plus replies; replying to a reply is a 400. `id_course` is copied from the lesson on create, and `is_course_owner` is stamped server-side (true for the course owner even if they are admin; a `teacher` enrolled in someone else's course is false). There is no comment-specific role: user roles are only `USER_ROLES`/`UserRole` (`student | teacher | admin`) in `domain/entities/user.entity.ts`, which `user.model` imports — do not redeclare them. Only `content` is ever read from `req.body`.

- Access: `LessonAccessPolicy.assertCanParticipate` (`domain/policies/`) mirrors `FindLessonById` (owner, admin or enrolled) but returns 403, not 401. It is built in `dependency-container.ts` and injected via constructor — use-cases never instantiate other use-cases. Any user who can see the lesson can ask or reply. Edit = author only. Delete = author, course owner or admin.
- Soft delete (`deleted_at`). The mapper never exposes a deleted comment's content/author: deleted replies and deleted questions with no live replies are filtered out of listings; a deleted question with replies is returned as `is_deleted: true`, `content`/`author` null and `is_course_owner` false.
- `replies_count` / `has_owner_reply` on roots are **recomputed** by `syncThreadStats` (not `$inc`) inside the same `UnitOfWork` transaction as the reply create / soft delete.
- `GET /teacher/pending` is the teacher inbox (live roots without an owner reply in courses they own, via `CourseRepository.findCourseIdsByOwnerId`). No email notifications by design.
- `DeleteLesson` hard-deletes the lesson's comments in the same transaction.

## Specs

`specs/*.md` holds versioned work specs, numbered `01`..`15` (upload folder names, seed, `spots_remaining`, Google-user password login, anti-hijacking social-login merge, single-use reset-password token, single-use email-validation token, Course filters/pagination refactor, lesson comments, un-completing a lesson, course cascade delete, checkout seat reservation, curriculum navigation/resume, `fromObject` error propagation, structured logger). A later spec can supersede part of an earlier one — spec 14's `source` key was superseded by spec 15 — and the earlier spec is annotated, not rewritten: the decision history is the point of those files. Workflow is spec -> branch (`spec-NN-<slug>`) -> PR. Check `specs/` before starting a numbered feature, and add the next-numbered spec before building one.

## Testing

Tests live under `tests/`, mirroring `src/` structure (`tests/domain/...`, `tests/infraestructure/...`, `tests/presentation/...`). Jest uses `ts-jest` preset, `jest-environment-node`, coverage collection on by default. No path alias config — imports in tests use relative paths into `src/`.

Coverage is partial, not mirrored: only `auth` (datasource, datasource-impl, repository, register-user, user entity, auth-controller), `envs`, `server`, `init`, `user.model`, and the course listing pieces (`CourseFilterDto`, `PaginationDto`, `buildCourseQuery`, `buildPaginationResponse`, all DB-free) are covered. The single-use-token redeem use-cases (`ResetPassword`, `ValidateEmail`, `SingleTokenUseIsValid`) have mocked unit tests in `tests/domain/auth/`. Lesson comments have mocked use-case + DTO tests in `tests/domain/lesson-comment/` and a mapper test in `tests/infraestructure/lesson-comment/` (the datasource queries are not covered). There are no tests for payment, order, course, lesson, module, category, enrollment, or file.
