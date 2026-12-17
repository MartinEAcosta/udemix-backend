import { beforeEach, describe, expect, test } from '@jest/globals';
import { Response } from 'express';

import { HandlerResponses } from '../../../src/presentation/helpers/handler-responses';
import { CustomError } from '../../../src/domain/errors/custom-error';
import { EntityValidationError } from '../../../src/domain/errors/entity-validation-error';
import { fakeLogger, FakeLogger } from '../../helpers/fake-logger';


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

    let logger    : FakeLogger;
    let responses : HandlerResponses;

    beforeEach( () => {
        logger    = fakeLogger();
        responses = new HandlerResponses( logger as any );
    });


    describe( 'CustomError' , () => {

        test( 'responde su statusCode y su message' , () => {
            const { res , sent } = mockResponse();

            responses.handleError( CustomError.notFound( 'No se encontró el curso.' ) , res );

            expect( sent.status ).toBe( 404 );
            expect( sent.body ).toEqual({ ok : false , status : 404 , error : 'No se encontró el curso.' });
        });

        // El `source` es exclusivo del error de entidad, y desde el spec 15 no viaja en
        // ninguna rama: no hay forma de que aparezca acá.
        test( 'no trae la clave source' , () => {
            const { res , sent } = mockResponse();

            responses.handleError( CustomError.badRequest( 'Falta el titulo.' ) , res );

            expect( sent.body ).not.toHaveProperty( 'source' );
        });

        test( 'no se loguea: es esperado, no un bug' , () => {
            const { res } = mockResponse();

            responses.handleError( CustomError.forbidden( 'Sin permisos.' ) , res );

            expect( logger.error ).not.toHaveBeenCalled();
            expect( logger.warn ).not.toHaveBeenCalled();
            expect( logger.info ).not.toHaveBeenCalled();
        });
    });


    describe( 'EntityValidationError' , () => {

        const build = () => new EntityValidationError(
            'LessonEntity' , 'title' , 'Debes asignar un titulo a la lección.' , '67f1a2b3c4d5e6f7a8b9c0d1',
        );

        // Spec 15: el body es el mismo 500 genérico que el de cualquier otro error. El
        // origen de la falla se recupera del log, no de la respuesta.
        test( 'responde el 500 genérico, sin source' , () => {
            const { res , sent } = mockResponse();

            responses.handleError( build() , res );

            expect( sent.status ).toBe( 500 );
            expect( sent.body ).toEqual({
                ok     : false,
                status : 500,
                error  : 'Internal Server Error',
            });
            expect( sent.body ).not.toHaveProperty( 'source' );
        });

        // El criterio de exposición, afirmado campo por campo: nada de la excepción sale.
        test( 'no filtra el _id del documento, ni el message, ni el stack' , () => {
            const { res , sent } = mockResponse();
            const error = build();

            responses.handleError( error , res );

            const serialized = JSON.stringify( sent.body );
            expect( serialized ).not.toContain( '67f1a2b3c4d5e6f7a8b9c0d1' );
            expect( serialized ).not.toContain( 'Debes asignar un titulo' );
            expect( serialized ).not.toContain( 'LessonEntity' );
            expect( sent.body ).not.toHaveProperty( 'detail' );
            expect( sent.body ).not.toHaveProperty( 'document_id' );
            expect( sent.body ).not.toHaveProperty( 'stack' );
        });

        test( 'el log sí lleva los cuatro datos y el stack' , () => {
            const { res } = mockResponse();
            const error = build();

            responses.handleError( error , res );

            expect( logger.error ).toHaveBeenCalledTimes( 1 );
            expect( logger.error ).toHaveBeenCalledWith(
                'Debes asignar un titulo a la lección.',
                {
                    source      : 'LessonEntity.title',
                    document_id : '67f1a2b3c4d5e6f7a8b9c0d1',
                    stack       : error.stack,
                },
            );
        });

        test( 'sin document_id el log dice desconocido, no undefined' , () => {
            const { res } = mockResponse();

            responses.handleError( new EntityValidationError( 'CategoryEntity' , 'slug' , 'El slug es requerido.' ) , res );

            const [ , meta ] = logger.error.mock.calls[ 0 ] as [ string , Record<string, unknown> ];
            expect( meta.document_id ).toBe( 'desconocido' );
        });
    });


    describe( 'cualquier otro error' , () => {

        test( 'un TypeError responde el 500 genérico, sin source ni message' , () => {
            const { res , sent } = mockResponse();

            responses.handleError( new TypeError( "Cannot read properties of null (reading 'url')" ) , res );

            expect( sent.status ).toBe( 500 );
            expect( sent.body ).toEqual({ ok : false , status : 500 , error : 'Internal Server Error' });
            expect( JSON.stringify( sent.body ) ).not.toContain( 'Cannot read properties' );
        });

        // Un error de Mongoose o del SDK de Cloudinary puede llevar datos de conexión
        // en el message: por eso la rama genérica nunca lo expone.
        test( 'un Error con datos sensibles en el message tampoco los expone' , () => {
            const { res , sent } = mockResponse();

            responses.handleError( new Error( 'connect ECONNREFUSED mongodb://user:pass@host' ) , res );

            expect( JSON.stringify( sent.body ) ).not.toContain( 'pass@host' );
        });

        test( 'loguea sin message propio: el detalle va en el stack' , () => {
            const { res } = mockResponse();
            const error = new TypeError( 'boom' );

            responses.handleError( error , res );

            expect( logger.error ).toHaveBeenCalledWith( 'Error no controlado' , { stack : error.stack });
        });

        test( 'un string pelado no rompe el handler' , () => {
            const { res , sent } = mockResponse();

            responses.handleError( 'un throw de string a la vieja usanza' , res );

            expect( sent.status ).toBe( 500 );
            expect( sent.body ).toEqual({ ok : false , status : 500 , error : 'Internal Server Error' });
            expect( logger.error ).toHaveBeenCalledWith( 'Error no controlado' , {
                stack : 'un throw de string a la vieja usanza',
            });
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

            responses.handleError( error , res );

            expect( sent.body.ok ).toBe( false );
            expect( sent.body.status ).toBe( sent.status );
            expect( typeof sent.body.error ).toBe( 'string' );
        }
    });
});
