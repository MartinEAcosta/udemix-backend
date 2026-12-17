import { beforeEach, describe, expect, test } from '@jest/globals';
import { NextFunction, Request, Response } from 'express';

import { RequestContextMiddleware } from '../../../src/presentation/middlewares/request-context.middleware';
import { currentRequestId } from '../../../src/config/request-context';


const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;


/**
 * El middleware hace tres cosas observables: setea el header de respuesta, abre el
 * contexto y llama a `next`. El helper captura las tres de una.
 */
const run = ( header ?: string ) => {
    const headers : Record<string, string> = {};
    let seenInsideNext : string | undefined;
    let nexted = false;

    const req = {
        header : ( name : string ) => name.toLowerCase() === 'x-request-id' ? header : undefined,
    } as unknown as Request;

    const res = {
        setHeader : ( name : string , value : string ) => { headers[ name ] = value; },
    } as unknown as Response;

    const next = ( () => {
        nexted = true;
        seenInsideNext = currentRequestId();
    }) as NextFunction;

    new RequestContextMiddleware().assignRequestId( req , res , next );

    return { nexted , seenInsideNext , sentHeader : headers['x-request-id'] };
};


describe( 'RequestContextMiddleware.assignRequestId' , () => {

    let result : ReturnType<typeof run>;

    describe( 'sin header del cliente' , () => {

        beforeEach( () => { result = run(); });

        test( 'genera un uuid v4' , () => {
            expect( result.seenInsideNext ).toMatch( UUID_V4 );
        });

        test( 'el contexto está abierto cuando corre el siguiente middleware' , () => {
            expect( result.seenInsideNext ).toBeDefined();
        });

        test( 'lo devuelve en el header de respuesta, para que el cliente pueda citarlo' , () => {
            expect( result.sentHeader ).toBe( result.seenInsideNext );
        });
    });


    describe( 'con header del cliente' , () => {

        // Permite seguir una traza que viene del front o de otro servicio.
        test( 'respeta un id con forma válida' , () => {
            const { seenInsideNext , sentHeader } = run( 'mi-trace_123.AB' );

            expect( seenInsideNext ).toBe( 'mi-trace_123.AB' );
            expect( sentHeader ).toBe( 'mi-trace_123.AB' );
        });

        // El valor viene de afuera y termina en el log: un salto de línea partiría una
        // línea de log en dos y permitiría inyectar una entrada falsa.
        test( 'descarta uno con salto de línea' , () => {
            const { seenInsideNext } = run( 'abc\nlevel=error message=falso' );

            expect( seenInsideNext ).toMatch( UUID_V4 );
        });

        test( 'descarta uno de más de 64 caracteres' , () => {
            const { seenInsideNext } = run( 'a'.repeat( 65 ) );

            expect( seenInsideNext ).toMatch( UUID_V4 );
        });

        test( 'acepta exactamente 64 caracteres' , () => {
            const borderline = 'a'.repeat( 64 );

            expect( run( borderline ).seenInsideNext ).toBe( borderline );
        });

        test( 'descarta un string vacío' , () => {
            expect( run( '' ).seenInsideNext ).toMatch( UUID_V4 );
        });

        test( 'descarta uno con caracteres fuera del set' , () => {
            expect( run( 'id con espacios' ).seenInsideNext ).toMatch( UUID_V4 );
            expect( run( '{"json":true}' ).seenInsideNext ).toMatch( UUID_V4 );
        });
    });


    // Un middleware que no llama a next cuelga el request. Vale para las dos ramas.
    test( 'siempre llama a next' , () => {
        expect( run().nexted ).toBe( true );
        expect( run( 'valido-1' ).nexted ).toBe( true );
        expect( run( 'a'.repeat( 200 ) ).nexted ).toBe( true );
    });

    test( 'dos requests seguidos reciben ids distintos' , () => {
        expect( run().seenInsideNext ).not.toBe( run().seenInsideNext );
    });

    // El contexto es del request, no global: afuera del middleware no queda nada.
    test( 'no deja el contexto abierto una vez que terminó' , () => {
        run();

        expect( currentRequestId() ).toBeUndefined();
    });
});
