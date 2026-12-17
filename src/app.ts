import { envs } from './config/envs';
import { MongoDatabase } from './data';
import { LoggerPlugin } from './domain/services';
import { DependencyContainer } from './presentation/dependency-container';
import { AppRoutes } from './presentation/routes';
import { Server } from './presentation/server';

(async() => {
    await main();
})();

async function main () {

    // Primero el container: todo lo que sigue —incluido un fallo de conexión— tiene que
    // poder loguearse, y el logger vive acá adentro.
    const { logger } = DependencyContainer.getInstance();

    installCrashHandlers( logger );

    try {
        await connectWithRetry( logger );

        installDatabaseLogging( logger );

        const server = new Server({
            port: envs.PORT,
            routes: AppRoutes.routes,
            logger,
        });

        await server.start();

        installShutdownHandlers( server , logger );
    }
    catch( error ){
        logger.error( 'Fallo el arranque de la aplicación.' , {
            stack : error instanceof Error ? error.stack : String( error ),
        });
        process.exit( 1 );
    }
}

async function connectWithRetry( logger : LoggerPlugin , retries = 5, delayMs = 2000) {
    for (let i = 1; i <= retries; i++) {
        try {
            await MongoDatabase.connect({
                dbUrl: envs.DB_CON!,
                dbName: envs.DB_NAME!,
            });
            logger.info( 'Conectado a MongoDB.' , { attempt : i });
            return;
        } catch (error) {
            logger.warn( 'Fallo el intento de conexión con MongoDB.' , {
                attempt     : i,
                retries,
                retry_in_ms : delayMs,
                stack       : error instanceof Error ? error.stack : String( error ),
            });
            if (i === retries) throw error;
            await new Promise(resolve => setTimeout(resolve, delayMs));
        }
    }
}

/**
 * La conectividad con la base es lo único que se cae solo y se arregla solo: mongoose
 * reintenta la selección de servidor por su cuenta y vuelve sin que nadie reinicie nada.
 * Sin estos listeners eso pasaba **invisible** — en el log quedaban 500 sueltos sin causa,
 * porque el evento que los explica no lo escuchaba nadie.
 *
 * El listener de `error` además es obligatorio, no cosmético: un evento `'error'` de un
 * EventEmitter **sin ningún listener** escala a `uncaughtException`, así que caía en
 * `fatal` y mataba el proceso entero. Con un listener, es una línea de log y la app sigue
 * sirviendo los 500 hasta que la base vuelve.
 *
 * Va acá y no en `init.ts` porque `MongoDatabase.connect` no recibe logger a propósito:
 * la llaman tests y scripts con sólo `{ dbUrl , dbName }`.
 */
function installDatabaseLogging( logger : LoggerPlugin ) {

    const { connection } = MongoDatabase;

    connection.on( 'error' , ( error : unknown ) => {
        logger.error( 'Error de conexión con MongoDB.' , {
            stack : error instanceof Error ? error.stack : String( error ),
        });
    });

    connection.on( 'disconnected' , () => {
        logger.warn( 'MongoDB desconectado. Las queries van a fallar hasta que vuelva.' );
    });

    connection.on( 'reconnected' , () => {
        logger.info( 'MongoDB reconectado.' );
    });
}

/**
 * Sin esto, un crash lo imprime Node por su cuenta y el logger ni se entera: el log
 * cuenta todo salvo lo único que más importa, por qué se murió el proceso.
 *
 * Se usa `process.on` explícito y no los `exceptionHandlers`/`rejectionHandlers` de
 * winston porque esas opciones hacen que el adapter de logging decida el ciclo de vida
 * del proceso (llama a `process.exit` por su cuenta vía `exitOnError`). Quién mata el
 * proceso tiene que estar en el entrypoint.
 */
function installCrashHandlers( logger : LoggerPlugin ) {

    const fatal = ( event : string ) => ( error : unknown ) => {
        logger.error( event , {
            stack : error instanceof Error ? error.stack : String( error ),
        });

        // Después de un uncaughtException el estado del proceso es indefinido: hay que
        // salir. El respiro es para que el transport alcance a escribir: según la tabla
        // de I/O de Node, stdout es sincrónico a archivo y a pipe en los dos sistemas,
        // pero **asincrónico a una TTY en Windows** — o sea, justo el caso de mirar la
        // consola en desarrollo, donde un `process.exit` inmediato puede truncar la
        // última línea. A archivo y por pipe se verificó que sobrevive sin el respiro;
        // los 100ms cubren el caso que no se pudo medir desde acá.
        //
        // Sin `unref()` a propósito, al revés que el watchdog del apagado: acá el timer
        // **es** lo que tiene que mantener vivo el proceso esos 100ms. Soltándolo, un
        // crash que deje el event loop vacío haría que Node saliera solo con código 0
        // antes de ejecutar este callback — un fallo reportando éxito.
        setTimeout( () => process.exit( 1 ) , 100 );
    };

    process.on( 'uncaughtException'  , fatal( 'uncaughtException' ) );
    process.on( 'unhandledRejection' , fatal( 'unhandledRejection' ) );
}

/**
 * `SIGTERM` es lo que manda la plataforma en cada redeploy. Sin handler el proceso muere
 * de golpe: los requests en vuelo se cortan y lo que el logger tenía en buffer se pierde.
 */
function installShutdownHandlers( server : Server , logger : LoggerPlugin ) {

    const shutdown = ( signal : string ) => async () => {
        logger.info( 'Apagado solicitado.' , { signal });

        // Red de seguridad: si un close se cuelga, la plataforma nos iba a matar igual;
        // mejor salir nosotros y dejarlo dicho en el log.
        setTimeout( () => {
            logger.error( 'El apagado ordenado no terminó a tiempo.' , { signal });
            process.exit( 1 );
        } , 10_000 ).unref();

        await server.stop();

        // Cerrar la conexión emite `disconnected`, y su listener existe para avisar de
        // una caída inesperada: dejarlo puesto haría que cada deploy limpio dejara un
        // `warn` diciendo que las queries van a fallar, que acá es falso. Se saca sólo
        // ese; el de `error` sigue, porque un fallo al cerrar sí hay que verlo.
        MongoDatabase.connection?.removeAllListeners( 'disconnected' );
        await MongoDatabase.connection?.close();

        logger.info( 'Apagado completo.' , { signal });
        process.exit( 0 );
    };

    // `once` y no `on`: un segundo Ctrl+C no tiene que arrancar un segundo apagado en
    // paralelo al que ya está corriendo.
    process.once( 'SIGTERM' , shutdown( 'SIGTERM' ) );
    process.once( 'SIGINT'  , shutdown( 'SIGINT' ) );
}
