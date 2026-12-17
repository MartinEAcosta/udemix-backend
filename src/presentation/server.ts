import express, { Router } from 'express';
import cors from 'cors';
import fileUpload from 'express-fileupload';
import { Server as HttpServer } from 'node:http';

import { LoggerPlugin } from '../domain/services';

interface OptionsServer {
    port: number,
    routes: Router,
    logger: LoggerPlugin,
    public_path?: string,
}

export class Server {

    private app = express();
    private readonly port : number;
    private readonly routes : Router;
    private readonly publicPath : string;
    private readonly logger : LoggerPlugin;

    /** Referencia del listener: sin ella no hay con qué cerrar en un apagado ordenado. */
    private httpServer ?: HttpServer;

    constructor ( options : OptionsServer ) {
        const { port , routes , logger , public_path = 'public' } = options;
        this.port = port;
        this.routes = routes;
        this.publicPath = public_path;
        this.logger = logger;
    }

    async start() {
        // Lectura y parseo del body
        this.app.use( express.json() );
        this.app.use( cors() );
        this.app.use(fileUpload({
            limits: { fileSize: 50 * 1024 * 1024 },
        }));

        // Directorio publico
        this.app.use( express.static( this.publicPath ) );

        // Routes
        this.app.use( this.routes );

        this.httpServer = this.app.listen( this.port , () => {
            this.logger.info( 'Servidor escuchando.' , { port : this.port });
        });
    }

    /**
     * Deja de aceptar conexiones nuevas y espera a que terminen las que están en vuelo.
     * Idempotente: llamarlo sin haber arrancado no hace nada.
     *
     * El barrido de conexiones ociosas no es un detalle: `close()` espera a que **todas**
     * las conexiones abiertas se terminen, y un navegador con una pestaña abierta deja un
     * socket keep-alive listo para reusar. Node sólo descarta las que ya estaban ociosas
     * en el momento de llamar a `close()`; las que se vuelven ociosas después —al
     * terminar su request— quedan colgadas hasta que el cliente las cierre. Sin el
     * barrido, alcanza un usuario conectado para que el apagado nunca termine.
     *
     * Es `closeIdleConnections` y no `closeAllConnections` a propósito: lo que está en
     * vuelo se respeta, que es el punto entero del apagado ordenado.
     */
    async stop() {
        if( !this.httpServer ) return;

        const cerrado = new Promise<void>( resolve => this.httpServer!.close( () => resolve() ) );

        this.httpServer.closeIdleConnections();

        // Repetido, para alcanzar a las que se vuelven ociosas mientras tanto. `unref()`
        // porque este intervalo nunca tiene que ser el motivo de que el proceso siga
        // vivo —al revés que el respiro de 100ms del crash handler, que sí lo es—.
        const barrido = setInterval( () => this.httpServer!.closeIdleConnections() , 250 );
        barrido.unref();

        try { await cerrado; }
        finally { clearInterval( barrido ); }
    }

}
