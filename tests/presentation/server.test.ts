import { afterEach, describe, expect, test } from '@jest/globals';
import { Router } from 'express';
import http from 'node:http';
import { createConnection } from 'node:net';

import { Server } from '../../src/presentation/server';
import { LoggerPlugin } from '../../src/domain/services';

const PORT = 4297;

const silentLogger = () : LoggerPlugin => ({
    log : () => {} , error : () => {} , warn : () => {} , info : () => {} , debug : () => {},
}) as unknown as LoggerPlugin;

const buildServer = ( routes : Router = Router() ) =>
    new Server({ port : PORT , routes , logger : silentLogger() });

const isListening = () => new Promise<boolean>( resolve => {
    const socket = createConnection( { port : PORT , host : '127.0.0.1' } )
        .on( 'connect' , () => { socket.destroy(); resolve( true ); })
        .on( 'error'   , () => resolve( false ) );
});

const wait = ( ms : number ) => new Promise( resolve => setTimeout( resolve , ms ) );


describe( 'Server' , () => {

    let running : Server | undefined;

    afterEach( async () => {
        await running?.stop();
        running = undefined;
    });


    test( 'start deja el puerto escuchando y stop lo libera' , async () => {
        running = buildServer();

        await running.start();
        await wait( 100 );
        expect( await isListening() ).toBe( true );

        await running.stop();
        expect( await isListening() ).toBe( false );
    });

    test( 'stop es idempotente y no explota sin start previo' , async () => {
        const nuncaArrancado = buildServer();
        await expect( nuncaArrancado.stop() ).resolves.toBeUndefined();

        running = buildServer();
        await running.start();
        await wait( 100 );

        await running.stop();
        await expect( running.stop() ).resolves.toBeUndefined();
    });


    describe( 'apagado ordenado' , () => {

        /**
         * `close()` espera a que terminen **todas** las conexiones abiertas. Las dos
         * mitades de ese contrato, que son lo que el watchdog de 10s de `app.ts` existe
         * para acotar.
         */
        test( 'espera al request en vuelo y no lo corta' , async () => {
            let responder : () => void = () => {};

            const routes = Router();
            routes.get( '/lento' , async ( _req , res ) => {
                await new Promise<void>( resolve => { responder = resolve; });
                res.status( 200 ).json({ ok : true });
            });

            running = buildServer( routes );
            await running.start();
            await wait( 100 );

            let respuesta : number | undefined;
            const agent = new http.Agent({ keepAlive : true });
            http.get( { port : PORT , path : '/lento' , agent } , res => {
                respuesta = res.statusCode;
                res.resume();
            });
            await wait( 200 );

            let cerrado = false;
            const cierre = running.stop().then( () => { cerrado = true; });

            await wait( 300 );
            expect( cerrado ).toBe( false );
            expect( respuesta ).toBeUndefined();

            // Al responder, el request termina y el cierre puede completarse: el
            // apagado respetó la request, no la mató.
            responder();
            await cierre;

            expect( cerrado ).toBe( true );
            expect( respuesta ).toBe( 200 );

            agent.destroy();
        } , 15_000 );

        /**
         * La regresión que arregla `closeIdleConnections`: un cliente con keep-alive deja
         * el socket abierto para reusarlo, y Node sólo descarta los que ya estaban
         * ociosos al llamar a `close()`. Sin el barrido repetido, alcanzaba una pestaña
         * abierta en el frontend para que el apagado no terminara nunca.
         */
        test( 'no espera a que el cliente cierre su socket keep-alive' , async () => {
            const routes = Router();
            routes.get( '/rapido' , ( _req , res ) => { res.status( 200 ).json({ ok : true }); });

            running = buildServer( routes );
            await running.start();
            await wait( 100 );

            const agent = new http.Agent({ keepAlive : true });
            await new Promise<void>( resolve => {
                http.get( { port : PORT , path : '/rapido' , agent } , res => {
                    res.resume();
                    res.on( 'end' , () => resolve() );
                });
            });

            // El socket sigue vivo y sin cerrar por parte del cliente.
            await running.stop();

            expect( await isListening() ).toBe( false );

            agent.destroy();
        } , 15_000 );
    });
});
