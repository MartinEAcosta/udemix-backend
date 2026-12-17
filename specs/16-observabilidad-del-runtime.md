# SPEC 16 — Que el log sirva fuera de la consola: crash handlers, `request_id`, `/health` y apagado ordenado

> **Status:** Aprobado
> **Depende de:** SPEC 15 (logger estructurado)
> **Fecha:** 2026-12-17
> **Objetivo:** Que el log del spec 15 sirva en un servidor que nadie está mirando: que un proceso que muere deje la razón escrita, que las líneas de dos requests concurrentes se puedan separar, que una plataforma pueda saber si la app está viva, y que un redeploy no corte requests a la mitad.

## Por qué existe este spec

El spec 15 dejó el logger funcionando y la pregunta que lo sigue fue: *"hasta el momento esto no me serviría de nada en producción, ¿verdad? debido a que si no estoy viendo el servidor pierdo el log"*.

La respuesta es que **el destino no es el problema**. La app escribe JSON a stdout y no maneja archivos, que es la regla de Twelve-Factor ("logs as event streams") y el default de cualquier backend en contenedor. Escribir archivos desde adentro de la app —el patrón `winston-daily-rotate-file`— es de la era pm2/VPS: en un contenedor el archivo se va con el contenedor, así que no resuelve nada y suma una dependencia.

Lo que falta es un **recolector**: algo que lea ese stdout y lo guarde. Y eso es una decisión de deploy, no de código.

Ahí está el dato que define el alcance de este spec: **no hay deploy.** El repo tiene un `Dockerfile` y nada más — sin CI, sin `docker-compose`, sin config de ninguna plataforma, sin URL desplegada. Lo único hosteado es Mongo Atlas. Cablear hoy un servicio de logs sería configurar un destino para una app que todavía no sale de la máquina.

La secuencia esperada, para que el próximo que lea el spec 15 no crea que falta un transport:

1. Desplegar. Toda plataforma (Render, Railway, Fly, Cloud Run) captura stdout y lo muestra en su dashboard: ahí se leen los logs sin estar mirando la consola, sin tocar una línea de código.
2. Cuando la retención de la plataforma no alcance (suelen ser días), conectar un *drain* a un servicio tipo Betterstack o Axiom. Eso sí es un transport nuevo, y es una env var más ~10 líneas en `WinstonAdapter`.
3. Si lo que hace falta es **enterarse** de que algo se rompió y no leer el log, eso es Sentry, que es otra herramienta y otro problema.

Entonces este spec no agrega destinos: **arregla lo que hace que el log valga la pena en cualquier destino.** Cuatro huecos, los cuatro confirmados en el código:

- **Un crash no deja rastro en el log.** `app.ts` no tenía `process.on('uncaughtException')` ni `unhandledRejection`, y la IIFE llamaba a `main()` **sin `await`**. Si `connectWithRetry` agotaba los 5 intentos, la promesa quedaba sin manejar: Node imprimía la traza por su cuenta y winston ni se enteraba. El log contaba todo salvo lo único que más importa — por qué se murió el proceso.
- **Dos requests concurrentes mezclan sus líneas.** No había `request_id`; el spec 15 ya lo anotó como riesgo.
- **No había `/health`.** Ninguna plataforma podía distinguir "está vivo" de "está trabado", y el `Dockerfile` tampoco tenía `HEALTHCHECK`.
- **No había manejo de `SIGTERM`.** `server.ts` ni guardaba la referencia del listener, así que no había con qué cerrar. En cada redeploy los requests en vuelo se cortaban de golpe.

### Glosario, porque el resto de los specs no usa estos términos

- **Crash handler**: un callback en `process` que corre cuando una excepción llega hasta arriba sin que nadie la atrape. Sirve para que la última línea antes de morir sea del logger y no de Node.
- **Correlation id** (`request_id`): un identificador al azar por request, pegado a todas las líneas de log de ese request. Sin él, dos usuarios simultáneos producen líneas intercaladas que no se pueden atribuir.
- **Healthcheck**: una ruta trivial que responde 200. La plataforma le pega cada pocos segundos; si deja de responder, reinicia el contenedor.
- **`SIGTERM`**: la señal con la que el sistema le pide al proceso que termine ordenadamente antes de matarlo. Pasa en cada redeploy.
- **Liveness vs readiness**: liveness es "¿el proceso atiende?"; readiness es "¿además puede trabajar, con base y dependencias arriba?". Este spec implementa sólo liveness, a propósito (ver abajo).

### Qué no se toca

- **El único transport sigue siendo `Console`.** Es la decisión del spec 15 y no cambia.
- **El contrato `LoggerPlugin`.** El `request_id` no se agrega como parámetro: lo estampa el adapter.
- **El sobre de respuesta.** `{ ok , status , error }` queda igual en todas las ramas; el `request_id` viaja en un header, no en el body.

## Scope

**Incluye:**

- `request_id` por request, con `AsyncLocalStorage`, estampado automáticamente en cada línea de log.
- `process.on('uncaughtException')` y `unhandledRejection` que loguean por el logger antes de salir; la IIFE de `app.ts` pasa a `await main()`.
- Los logs de ciclo de vida (conexión a Mongo, arranque y apagado del server) pasan de `console.log` al logger, más listeners de `error` / `disconnected` / `reconnected` en la conexión y `serverSelectionTimeoutMS` bajado a 10s.
- `GET /health` y `HEALTHCHECK` en el `Dockerfile`.
- `SIGTERM`/`SIGINT` con `Server.stop()` y cierre de la conexión de Mongo.
- Unificar el `Dockerfile` a Node 22 en los dos stages y agregar `engines`.

**Fuera de alcance:**

- **Servicio externo de logs y Sentry**, por lo dicho arriba: no hay dónde desplegar todavía.
- **Transport a archivo**, por lo mismo que en el spec 15.
- **Los ~20 `console.log` de debug** de controladores y use-cases. Siguen siendo deuda del spec 15. El arranque sí se toca porque los crash handlers obligan a abrir esos archivos igual.
- **`request_id` en el body del 500** — ver "Decisiones".
- **Readiness** (`/ready` con chequeo de Mongo).
- **Métricas** (Prometheus, tiempos de respuesta) y **logging de acceso** (un `morgan` que loguee cada request). Este spec hace que las líneas que ya existen sean atribuibles; no agrega líneas nuevas por request.

## Modelo de datos

No hay campos ni colecciones nuevas.

## `request_id`

```ts
// src/config/request-context.ts
export interface RequestContext { request_id : string; }

export const requestContext = new AsyncLocalStorage<RequestContext>();

export const currentRequestId = () : string | undefined =>
    requestContext.getStore()?.request_id;
```

Vive en `config/` y no en `presentation/` porque lo leen los dos extremos: el middleware que lo setea y el `WinstonAdapter` que lo estampa. `domain/` no se entera.

El middleware (`src/presentation/middlewares/request-context.middleware.ts`) es el primero de la cadena, registrado en `AppRoutes.routes` antes de los diez `router.use('/api/...')`:

```ts
assignRequestId = ( req , res , next ) => {
    const incoming = req.header('x-request-id');
    const request_id = isSafeRequestId( incoming ) ? incoming : randomUUID();

    res.setHeader( 'x-request-id' , request_id );

    requestContext.run( { request_id } , () => next() );
}
```

`isSafeRequestId` = `/^[A-Za-z0-9._-]{1,64}$/`. Se respeta el header del cliente cuando tiene forma de id —para poder seguir una traza que venga del front o de otro servicio— y se descarta si no: el valor llega de afuera y termina en el log, así que uno con saltos de línea partiría una línea en dos y permitiría inyectar una entrada falsa, y uno de 10KB inflaría cada línea del request. El id se devuelve en el header de respuesta para que un cliente pueda citarlo.

El estampado es un format de winston, no un merge en cada método del adapter:

```ts
const withRequestId = winston.format( ( info ) => {
    const request_id = currentRequestId();
    if( request_id ) info.request_id = request_id;
    return info;
})();
```

combinado primero en `jsonFormat` y en `prettyFormat`. Así aplica a los cinco niveles y a cualquiera que se agregue. Las líneas de arranque y apagado no tienen request y salen sin el campo, que es lo correcto: inventar un id ahí sería peor que no tenerlo.

## Ciclo de vida del proceso

`app.ts` pasa a: construir el container (para tener logger) → instalar crash handlers → conectar a Mongo → levantar el server → instalar los handlers de apagado. Todo adentro de un `try/catch` que loguea `'Fallo el arranque de la aplicación.'` y sale con 1.

Los crash handlers usan `process.on` explícito y **no** los `exceptionHandlers` / `rejectionHandlers` de winston: esas opciones hacen que el adapter de logging decida el ciclo de vida del proceso —llama a `process.exit` por su cuenta vía `exitOnError`—, y quién mata el proceso tiene que estar en el entrypoint.

```ts
const fatal = ( event : string ) => ( error : unknown ) => {
    logger.error( event , { stack : error instanceof Error ? error.stack : String( error ) });
    setTimeout( () => process.exit( 1 ) , 100 );
};
```

Salir es obligatorio: después de un `uncaughtException` el estado del proceso es indefinido.

El respiro de 100ms es para que el transport alcance a escribir. Según la tabla de I/O de Node, `process.stdout` es **sincrónico a archivo y a pipe** en Windows y POSIX, y **asincrónico a una TTY en Windows** — o sea, justo el caso de mirar la consola en desarrollo, donde un `process.exit` inmediato puede truncar la última línea. Se midió que a archivo y por pipe la línea sobrevive sin el respiro; los 100ms cubren el caso de la TTY, que no se pudo medir desde el entorno de desarrollo usado (captura stdout, así que nunca hay una TTY real). Es un seguro barato, no una necesidad demostrada en los tres destinos.

**Este timer no lleva `unref()`, al revés que el watchdog del apagado**, y la diferencia no es cosmética. `unref()` significa "este timer no debe mantener vivo el event loop". Acá el timer **es** lo que tiene que mantenerlo vivo esos 100ms: con `unref()`, un crash que deje el loop vacío —por ejemplo antes de que el server llegue a escuchar— hace que Node salga por su cuenta con **código 0** sin ejecutar nunca el callback, o sea un fallo reportando éxito, que la plataforma lee como apagado limpio y no reintenta ni alerta. En el watchdog la intención es la opuesta: ahí el timer nunca tiene que ser el motivo de que el proceso siga vivo.

`MongoDatabase.connect` pierde sus tres `console.log`. **Su firma no cambia: no recibe logger**, porque la llaman tests y scripts con sólo `{ dbUrl , dbName }`. El error ya viaja en el `throw` y el llamador es el que sabe distinguir un reintento de un fallo definitivo.

### Conectividad de la base

La base es lo único que se cae solo y se arregla solo: mongoose reintenta la selección de servidor por su cuenta y vuelve sin que nadie reinicie nada. Sin listeners eso pasaba **invisible** — en el log quedaban 500 sueltos sin causa, porque el evento que los explica no lo escuchaba nadie. `installDatabaseLogging` registra los tres:

```ts
connection.on( 'error' , error => logger.error( 'Error de conexión con MongoDB.' , { stack : ... }) );
connection.on( 'disconnected' , () => logger.warn( 'MongoDB desconectado. Las queries van a fallar hasta que vuelva.' ) );
connection.on( 'reconnected'  , () => logger.info( 'MongoDB reconectado.' ) );
```

El de `error` **no es cosmético, es obligatorio**: un evento `'error'` de un EventEmitter **sin ningún listener** escala a `uncaughtException`. Medido sobre la connection real — antes caía en `fatal` y mataba el proceso entero; ahora es una línea de log y la app sigue sirviendo sus 500 hasta que la base vuelve.

Van en `app.ts` y no en `init.ts` por la decisión de arriba: `connect` no recibe logger.

Un detalle del apagado: cerrar la conexión también emite `disconnected`, así que el `shutdown` hace `removeAllListeners('disconnected')` antes del `close()`. Sin eso, cada deploy limpio dejaba un `warn` avisando que las queries van a fallar, que en ese contexto es falso. El de `error` se deja puesto: un fallo al cerrar sí hay que verlo.

### `serverSelectionTimeoutMS`

`init.ts` lo fija en **10s**; el default de mongoose es 30. Con la base caída, 30s significaba que cada endpoint se quedaba medio minuto colgado antes de contestar su 500 — malo para el usuario, y además es exactamente la forma de request que cuelga el apagado ordenado y hace saltar el watchdog. 10s queda por encima de un failover normal de Atlas —unos pocos segundos, así que un hipo no se vuelve error— y muy por debajo del default. Efecto secundario medido: los 5 reintentos de arranque se rinden en ~60s en vez de ~130s.

No es env var: es una constante con comentario, igual que los 10s del watchdog. No hay ninguna rama por ambiente en este spec.

El apagado:

```ts
const shutdown = ( signal : string ) => async () => {
    logger.info( 'Apagado solicitado.' , { signal });

    setTimeout( () => {
        logger.error( 'El apagado ordenado no terminó a tiempo.' , { signal });
        process.exit( 1 );
    } , 10_000 ).unref();

    await server.stop();
    await MongoDatabase.connection?.close();

    logger.info( 'Apagado completo.' , { signal });
    process.exit( 0 );
};

process.once( 'SIGTERM' , shutdown( 'SIGTERM' ) );
process.once( 'SIGINT'  , shutdown( 'SIGINT' ) );
```

`once` y no `on`: un segundo Ctrl+C no tiene que arrancar un segundo apagado en paralelo al que ya corre. El timeout de 10s es red de seguridad — si un `close` se cuelga, la plataforma nos iba a matar igual, y así por lo menos queda dicho en el log.

`Server` suma `logger` a `OptionsServer`, guarda la referencia del listener en `start()` y expone `stop()`, que es idempotente y seguro sin `start()` previo.

### Por qué `stop()` barre las conexiones ociosas

`close()` no mata nada: deja de aceptar conexiones nuevas y **espera a que todas las abiertas se terminen**. Medido paso a paso sobre esta implementación:

| Estado | `close()` resuelto |
|---|---|
| Request en vuelo, handler sin responder | no |
| Handler respondió, socket keep-alive del cliente vivo | **no**, hasta el barrido |
| Cliente cerró el socket | sí |

La segunda fila es la que no es obvia. Un navegador deja el socket abierto con keep-alive para reusarlo, y Node sólo descarta las conexiones que **ya estaban ociosas en el momento** de llamar a `close()` — las que se vuelven ociosas después, al terminar su request, quedan colgadas hasta que el cliente las cierre. Sin barrido, alcanzaba **una pestaña abierta en el frontend** para que el apagado no terminara nunca y el watchdog saltara en todos los deploys.

Por eso `stop()` llama a `closeIdleConnections()` al cerrar y repite el barrido cada 250ms hasta que el cierre resuelve:

```ts
const cerrado = new Promise<void>( resolve => this.httpServer!.close( () => resolve() ) );

this.httpServer.closeIdleConnections();

const barrido = setInterval( () => this.httpServer!.closeIdleConnections() , 250 );
barrido.unref();

try { await cerrado; }
finally { clearInterval( barrido ); }
```

Es `closeIdleConnections` y **no** `closeAllConnections`: la segunda corta también lo que está en vuelo, que es exactamente lo que el apagado ordenado existe para evitar. El `unref()` del intervalo sí corresponde —nunca tiene que ser el motivo de que el proceso siga vivo—, al revés que el respiro de 100ms del crash handler.

Con esto el watchdog de 10s queda para lo que de verdad lo merece: un request que no termina nunca.

## `/health`

```ts
router.get( '/health' , ( _req , res ) => {
    res.status( 200 ).json({ ok : true , uptime_seconds : Math.round( process.uptime() ) });
});
```

En `AppRoutes.routes`, fuera del prefijo `/api`. Sin carpeta `presentation/health/` y sin controlador: no hay DTO, use-case ni repositorio detrás. Y **sin pasar por `HandlerResponses`**, a propósito: la sonda tiene que contestar aunque el contenedor de dependencias esté roto, que es justo cuando más importa.

El `HEALTHCHECK` del `Dockerfile` le pega con `node -e` y no con `curl`, que la imagen alpine no trae.

## Archivos

```
src/config/request-context.ts                                    (nuevo)
src/presentation/middlewares/request-context.middleware.ts       (nuevo)
src/presentation/middlewares/index.ts                            (export)
src/config/adapters/winston.adapter.ts                           (format withRequestId)
src/presentation/dependency-container.ts                         (requestContextMiddleware)
src/presentation/routes.ts                                       (montaje del contexto + /health)
src/presentation/server.ts                                       (logger, httpServer, stop, publicPath)
src/app.ts                                                       (reescrito: handlers + logger)
src/data/init.ts                                                 (se van los console.log)
Dockerfile                                                       (Node 22 unificado + HEALTHCHECK)
package.json                                                     (engines)
tests/config/request-context.test.ts                             (nuevo)
tests/config/adapters/winston.adapter.test.ts                    (nuevo)
tests/presentation/middlewares/request-context.middleware.test.ts (nuevo)
```

## Criterios de aceptación

- `npx tsc --noEmit` sin errores.
- `curl -i /api/categories` devuelve un header `x-request-id` con forma de uuid, y ese mismo valor aparece en las líneas de log del request.
- Un `x-request-id` del cliente con forma válida se respeta; uno con saltos de línea, vacío, con espacios o de más de 64 caracteres se descarta y se genera uno.
- El `request_id` sobrevive hasta el `.catch` de la cadena de promesas de un controlador: es la línea que importa.
- Las líneas de arranque y apagado **no** traen `request_id`.
- `GET /health` devuelve 200 con la base caída.
- Arrancar con un `DB_CON` inválido produce 5 líneas `warn` y una `error` `'Fallo el arranque de la aplicación.'` **por el logger**, y exit code 1 — no una traza cruda de Node.
- `SIGTERM` produce `'Apagado solicitado.'`, cierra el listener y la conexión de Mongo, loguea `'Apagado completo.'` y sale con 0 — **sin** un `warn` de `disconnected`, que sería falso en un apagado intencional.
- Un evento `error` en la conexión de Mongo deja una línea de log y **no** mata el proceso.
- Con la base caída, un endpoint contesta su 500 en ~10s y no en ~30s.
- `Server.stop()` libera el puerto, se puede llamar dos veces y no explota si nunca se llamó a `start()`.
- La imagen Docker llega a `healthy`.

## Decisiones

- **No se agrega destino de logs** (decidido por Martin): stdout ya es lo correcto y no hay dónde desplegar. La secuencia esperada queda escrita arriba para que la próxima vez la pregunta no se vuelva a abrir desde cero.
- **`AsyncLocalStorage` y no pasar el id a mano.** La alternativa era que cada capa recibiera el `request_id` y lo pasara a `logger.error( message , meta )`. Eso ensucia la firma de todos los use-cases y repositorios por una preocupación de logging, y alcanza con que uno se olvide para perder la línea que importa. El costo de ALS es que `logger` lee estado implícito; se acota a un solo lugar, el format del adapter.
- **El id se estampa en un format y no en cada método del adapter**: cinco métodos hoy, y cualquiera que se agregue lo hereda.
- **Se respeta el `x-request-id` del cliente, pero validado por forma.** Respetarlo permite trazar un request desde el front; no validarlo sería permitir inyección en el log. Se valida la forma, nunca el contenido.
- **`process.on` explícito en vez de los handlers de winston**: el adapter de logging no decide cuándo muere el proceso.
- **`connect` no recibe logger**: mantener su firma mantiene compilando a tests y scripts, y el llamador tiene más contexto que ella para decidir el nivel.
- **`/health` es liveness y no readiness**, y no consulta la base. Una sonda que falla por un hipo de Mongo hace que la plataforma reinicie un contenedor sano — convierte una indisponibilidad de 2 segundos en un reinicio de 30. Si alguna vez hace falta readiness, es otro endpoint con otro criterio.
- **`/health` no pasa por `HandlerResponses`** y por lo tanto no respeta el sobre `{ ok , data }`: no es un endpoint de la API, es una sonda de infraestructura, y tiene que poder contestar con el DI roto.
- **Node 22 en los dos stages del `Dockerfile`**: compilar con una versión y correr con otra funciona hasta que no — cambia el runtime bajo los pies del código ya compilado. `engines` lo deja escrito en un solo lugar.
- **Los crash y shutdown handlers no tienen tests automatizados**: manipulan `process.on` y `process.exit` globales, y un test que los ejerza de verdad mata el worker de Jest. Se verificaron a mano, y lo que sí tiene test es la pieza que podía estar mal: `Server.stop()`.
- **`request_id` NO viaja en el body del 500.** Sería lo que convierte el centinela `'Internal Server Error'` en algo diagnosticable —el usuario cita el id y uno lo busca en el log— y ataca directo el riesgo que el spec 15 dejó abierto sobre `readApiErrorMessage`. Queda afuera porque volvería a mover el contrato del sobre, que ya se movió dos veces entre los specs 14 y 15, y porque el id **ya viaja en el header `x-request-id`**, que es donde un cliente HTTP lo puede leer sin que cambie el JSON. Candidato número uno para el spec 17.

## Riesgos

- **El `request_id` sólo sirve si alguien lo correlaciona.** Hoy el log tiene el campo; no hay nada que agrupe por él automáticamente. Eso llega con el recolector.
- **Sigue sin haber logging de acceso.** Un request que termina en 200 no deja ninguna línea, así que el `request_id` sólo aparece cuando algo sale mal. Para reconstruir "qué hizo este usuario" haría falta una línea por request, que este spec no agrega.
- **`AsyncLocalStorage` tiene un costo de performance** y es fácil de "perder" si alguna vez entra código que salte el contexto (un `setInterval` de módulo, un worker, una cola). Hoy no hay nada de eso.
- **`SIGTERM` no se puede verificar en Windows.** `taskkill` hace `TerminateProcess`, que no es una señal, y Node sólo recibe `SIGINT` real por Ctrl+C en una consola interactiva. La verificación completa de este punto necesita Docker o Linux.
- **El apagado cierra Mongo después del listener**, lo cual es el orden correcto, pero si un handler en vuelo tarda más que el timeout de 10s el proceso sale con 1 y ese request se pierde igual. 10s es una apuesta: más que lo que tarda cualquier handler de esta app, menos que el grace period típico de una plataforma (30s).
- **`uptime_seconds` en `/health` es la única información que el endpoint expone.** Es inocua, pero es información del server a un endpoint sin auth; si alguna vez se agrega algo más ahí, revisar qué se está contando.
