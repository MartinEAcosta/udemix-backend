import { describe, expect, test } from '@jest/globals';

import { currentRequestId, requestContext } from '../../src/config/request-context';


describe( 'requestContext' , () => {

    test( 'currentRequestId devuelve el id dentro del run' , () => {
        requestContext.run( { request_id : 'abc-123' } , () => {
            expect( currentRequestId() ).toBe( 'abc-123' );
        });
    });

    // Es el caso de las líneas de arranque, apagado, scripts y tests: no hay request,
    // y el format de winston tiene que poder omitir el campo en vez de inventarlo.
    test( 'fuera de un run devuelve undefined' , () => {
        expect( currentRequestId() ).toBeUndefined();
    });

    test( 'sobrevive a un await: el contexto acompaña la cadena asíncrona' , async () => {
        await requestContext.run( { request_id : 'async-1' } , async () => {
            await new Promise( resolve => setTimeout( resolve , 1 ) );
            expect( currentRequestId() ).toBe( 'async-1' );
        });
    });

    // La razón de ser del correlation id: sin AsyncLocalStorage, dos requests
    // concurrentes se pisarían el id y las líneas quedarían mal atribuidas.
    test( 'dos runs concurrentes no se pisan' , async () => {
        const observe = ( request_id : string , delayMs : number ) =>
            requestContext.run( { request_id } , async () => {
                await new Promise( resolve => setTimeout( resolve , delayMs ) );
                return currentRequestId();
            });

        const [ first , second ] = await Promise.all([
            observe( 'req-lento' , 10 ),
            observe( 'req-rapido' , 1 ),
        ]);

        expect( first ).toBe( 'req-lento' );
        expect( second ).toBe( 'req-rapido' );
    });

    test( 'runs anidados: el de adentro gana y al salir vuelve el de afuera' , () => {
        requestContext.run( { request_id : 'afuera' } , () => {
            requestContext.run( { request_id : 'adentro' } , () => {
                expect( currentRequestId() ).toBe( 'adentro' );
            });

            expect( currentRequestId() ).toBe( 'afuera' );
        });
    });
});
