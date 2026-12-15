import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Response } from 'express';

import { HandlerResponses } from '../../../src/presentation/helpers/handler-responses';
import { CustomError } from '../../../src/domain/errors/custom-error';
import { EntityValidationError } from '../../../src/domain/errors/entity-validation-error';


/**
 * `res.status( n ).json( body )`: status devuelve el mismo objeto para poder encadenar,
 * y guardamos lo último que se mandó.
 */
const mockResponse = () => {
    const sent : { status ?: number , body ?: any } = {};

    const res = {
        status : ( code : number ) => { sent.status = code; return res; },
        json   : ( body : any )   => { sent.body = body; return res; },
    };

    return { res : res as unknown as Response , sent };
};


describe( 'HandlerResponses.handleError' , () => {

    let errorSpy : ReturnType<typeof jest.spyOn>;

    beforeEach( () => {
        errorSpy = jest.spyOn( console , 'error' ).mockImplementation( () => {} );
    });

    afterEach( () => {
        errorSpy.mockRestore();
    });


    describe( 'CustomError' , () => {

        test( 'responde su statusCode y su message' , () => {
            const { res , sent } = mockResponse();

            HandlerResponses.handleError( CustomError.notFound( 'No se encontró el curso.' ) , res );

            expect( sent.status ).toBe( 404 );
            expect( sent.body ).toEqual({ ok : false , status : 404 , error : 'No se encontró el curso.' });
        });

        // El `source` es exclusivo del error de entidad: un error operacional no tiene
        // origen interno que reportar.
        test( 'no trae la clave source' , () => {
            const { res , sent } = mockResponse();

            HandlerResponses.handleError( CustomError.badRequest( 'Falta el titulo.' ) , res );

            expect( sent.body ).not.toHaveProperty( 'source' );
        });

        test( 'no se loguea: es esperado, no un bug' , () => {
            const { res } = mockResponse();

            HandlerResponses.handleError( CustomError.forbidden( 'Sin permisos.' ) , res );

            expect( errorSpy ).not.toHaveBeenCalled();
        });
    });


    describe( 'EntityValidationError' , () => {

        const build = () => new EntityValidationError(
            'LessonEntity' , 'title' , 'Debes asignar un titulo a la lección.' , '67f1a2b3c4d5e6f7a8b9c0d1',
        );

        test( 'responde 500 con source' , () => {
            const { res , sent } = mockResponse();

            HandlerResponses.handleError( build() , res );

            expect( sent.status ).toBe( 500 );
            expect( sent.body ).toEqual({
                ok     : false,
                status : 500,
                error  : 'Internal Server Error',
                source : 'LessonEntity.title',
            });
        });

        // El criterio de exposición del spec, afirmado campo por campo: el origen sale,
        // el dato no.
        test( 'no filtra el _id del documento, ni el message, ni el stack' , () => {
            const { res , sent } = mockResponse();
            const error = build();

            HandlerResponses.handleError( error , res );

            const serialized = JSON.stringify( sent.body );
            expect( serialized ).not.toContain( '67f1a2b3c4d5e6f7a8b9c0d1' );
            expect( serialized ).not.toContain( 'Debes asignar un titulo' );
            expect( sent.body ).not.toHaveProperty( 'detail' );
            expect( sent.body ).not.toHaveProperty( 'document_id' );
            expect( sent.body ).not.toHaveProperty( 'stack' );
        });

        test( 'el log sí lleva los cuatro datos y el stack' , () => {
            const { res } = mockResponse();
            const error = build();

            HandlerResponses.handleError( error , res );

            expect( errorSpy ).toHaveBeenCalledWith(
                '[EntityValidationError] LessonEntity.title (id: 67f1a2b3c4d5e6f7a8b9c0d1): Debes asignar un titulo a la lección.',
                error.stack,
            );
        });
    });


    describe( 'cualquier otro error' , () => {

        test( 'un TypeError responde el 500 genérico, sin source ni message' , () => {
            const { res , sent } = mockResponse();

            HandlerResponses.handleError( new TypeError( "Cannot read properties of null (reading 'url')" ) , res );

            expect( sent.status ).toBe( 500 );
            expect( sent.body ).toEqual({ ok : false , status : 500 , error : 'Internal Server Error' });
            expect( JSON.stringify( sent.body ) ).not.toContain( 'Cannot read properties' );
        });

        // Un error de Mongoose o del SDK de Cloudinary puede llevar datos de conexión
        // en el message: por eso la rama genérica nunca lo expone.
        test( 'un Error con datos sensibles en el message tampoco los expone' , () => {
            const { res , sent } = mockResponse();

            HandlerResponses.handleError( new Error( 'connect ECONNREFUSED mongodb://user:pass@host' ) , res );

            expect( JSON.stringify( sent.body ) ).not.toContain( 'pass@host' );
        });

        test( 'un string pelado no rompe el handler' , () => {
            const { res , sent } = mockResponse();

            HandlerResponses.handleError( 'un throw de string a la vieja usanza' , res );

            expect( sent.status ).toBe( 500 );
            expect( sent.body ).toEqual({ ok : false , status : 500 , error : 'Internal Server Error' });
        });
    });


    // El contrato que lee `readApiErrorMessage` del frontend: la clave del mensaje es
    // `error`, y existe en las tres ramas.
    test( 'las tres ramas mandan ok, status y error' , () => {
        const errors : unknown[] = [
            CustomError.notFound( 'No existe.' ),
            new EntityValidationError( 'CourseEntity' , 'price' , 'El precio es requerido.' ),
            new TypeError( 'boom' ),
        ];

        for( const error of errors ){
            const { res , sent } = mockResponse();

            HandlerResponses.handleError( error , res );

            expect( sent.body.ok ).toBe( false );
            expect( sent.body.status ).toBe( sent.status );
            expect( typeof sent.body.error ).toBe( 'string' );
        }
    });
});
