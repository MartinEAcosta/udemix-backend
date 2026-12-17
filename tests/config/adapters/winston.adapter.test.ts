import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { WinstonAdapter } from '../../../src/config/adapters/winston.adapter';
import { requestContext } from '../../../src/config/request-context';


/**
 * El `request_id` lo estampa un format de winston leyendo el `AsyncLocalStorage`, no
 * `HandlerResponses` ni ningún llamador. Por eso el único lugar donde se puede afirmar
 * que viaja es la salida real del adapter: un doble del `LoggerPlugin` nunca lo vería.
 *
 * El transport Console de winston escribe por `console._stdout` / `console._stderr`
 * cuando existen y, si no, cae en `console.log` / `console.error`. Bajo Jest la consola
 * global está reemplazada por la suya, así que se capturan los cuatro caminos y da igual
 * cuál use: lo que importa es la línea emitida. `stderrLevels : ['error']` manda los
 * errores por el canal de error y el resto por el de salida.
 */
const captureOutput = () => {
    const lines : string[] = [];
    const collect = ( ( chunk : any ) => { lines.push( String( chunk ).trimEnd() ); return true; }) as any;

    const spies = [
        jest.spyOn( console , 'log' ).mockImplementation( collect ),
        jest.spyOn( console , 'error' ).mockImplementation( collect ),
    ];

    const consoleStreams = console as unknown as { _stdout ?: NodeJS.WriteStream , _stderr ?: NodeJS.WriteStream };
    for( const stream of [ consoleStreams._stdout , consoleStreams._stderr ] ){
        if( stream ) spies.push( jest.spyOn( stream , 'write' ).mockImplementation( collect ) );
    }

    return {
        lines,
        restore : () => { for( const spy of spies ) spy.mockRestore(); },
    };
};

const parsed = ( lines : string[] ) => lines.map( line => JSON.parse( line ) );


describe( 'WinstonAdapter' , () => {

    let output : ReturnType<typeof captureOutput>;

    beforeEach( () => { output = captureOutput(); });
    afterEach( () => { output.restore(); });


    describe( 'request_id' , () => {

        test( 'dentro de un request, cada línea lo lleva' , () => {
            const logger = WinstonAdapter.createInstance( 'info' , 'json' );

            requestContext.run( { request_id : 'req-abc-123' } , () => {
                logger.error( 'Algo falló.' , { source : 'CourseEntity.price' });
                logger.info( 'Algo pasó.' );
            });

            const events = parsed( output.lines );
            expect( events ).toHaveLength( 2 );
            expect( events[0] ).toMatchObject({
                level      : 'error',
                message    : 'Algo falló.',
                source     : 'CourseEntity.price',
                request_id : 'req-abc-123',
            });
            expect( events[1].request_id ).toBe( 'req-abc-123' );
        });

        // Arranque, apagado y scripts: no hay request, y el campo se omite en vez de
        // salir en `undefined` o inventado.
        test( 'fuera de un request la clave no aparece' , () => {
            const logger = WinstonAdapter.createInstance( 'info' , 'json' );

            logger.info( 'Servidor escuchando.' , { port : 4201 });

            const [ event ] = parsed( output.lines );
            expect( event ).toMatchObject({ message : 'Servidor escuchando.' , port : 4201 });
            expect( event ).not.toHaveProperty( 'request_id' );
        });

        /**
         * La forma exacta de un controlador: `new UseCase().execute().then().catch()`.
         * Es el caso que importa de verdad — si el contexto no sobreviviera el salto de
         * microtask hasta el `.catch`, el `request_id` faltaría justo en la línea del
         * error, que es la única que se va a leer.
         */
        test( 'sobrevive hasta el .catch de una cadena de promesas' , async () => {
            const logger = WinstonAdapter.createInstance( 'info' , 'json' );

            await requestContext.run( { request_id : 'req-cadena' } , async () => {
                await Promise.reject( new Error( 'boom' ) )
                    .then( () => {} )
                    .catch( ( error : Error ) => {
                        logger.error( 'Error no controlado' , { stack : error.stack });
                    });
            });

            const [ event ] = parsed( output.lines );
            expect( event.request_id ).toBe( 'req-cadena' );
            expect( event.message ).toBe( 'Error no controlado' );
        });

        test( 'dos requests concurrentes no se mezclan los ids' , async () => {
            const logger = WinstonAdapter.createInstance( 'info' , 'json' );

            const emit = ( request_id : string , delayMs : number ) =>
                requestContext.run( { request_id } , async () => {
                    await new Promise( resolve => setTimeout( resolve , delayMs ) );
                    logger.info( 'linea' , { request_id_esperado : request_id });
                });

            await Promise.all([ emit( 'req-lento' , 10 ) , emit( 'req-rapido' , 1 ) ]);

            for( const event of parsed( output.lines ) ){
                expect( event.request_id ).toBe( event.request_id_esperado );
            }
        });
    });


    describe( 'formato y niveles' , () => {

        test( 'json emite una línea parseable con timestamp y level' , () => {
            WinstonAdapter.createInstance( 'info' , 'json' ).warn( 'Ojo.' );

            const [ event ] = parsed( output.lines );
            expect( event.level ).toBe( 'warn' );
            expect( event.message ).toBe( 'Ojo.' );
            expect( typeof event.timestamp ).toBe( 'string' );
        });

        test( 'pretty no es JSON: lleva el stack como traza al final' , () => {
            const logger = WinstonAdapter.createInstance( 'info' , 'pretty' );

            logger.error( 'Rompió.' , { source : 'LessonEntity.title' , stack : 'Error: Rompió.\n    at algo' });

            const line = output.lines.join( '' );
            expect( () => JSON.parse( line ) ).toThrow();
            expect( line ).toContain( 'Rompió.' );
            expect( line ).toContain( 'LessonEntity.title' );
            expect( line ).toContain( 'at algo' );
        });

        // El nivel filtra de verdad: con `info`, un debug no tiene que salir.
        test( 'respeta el nivel configurado' , () => {
            const logger = WinstonAdapter.createInstance( 'info' , 'json' );

            logger.debug( 'no debería salir' );
            logger.info( 'sí debería salir' );

            const events = parsed( output.lines );
            expect( events ).toHaveLength( 1 );
            expect( events[0].message ).toBe( 'sí debería salir' );
        });

        test( 'con level error, warn e info quedan afuera' , () => {
            const logger = WinstonAdapter.createInstance( 'error' , 'json' );

            logger.info( 'no' );
            logger.warn( 'tampoco' );
            logger.error( 'sí' );

            const events = parsed( output.lines );
            expect( events ).toHaveLength( 1 );
            expect( events[0].message ).toBe( 'sí' );
        });
    });
});
