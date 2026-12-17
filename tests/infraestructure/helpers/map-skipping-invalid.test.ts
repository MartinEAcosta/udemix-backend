import { beforeEach, describe, expect, test } from '@jest/globals';

import { mapSkippingInvalid } from '../../../src/infraestructure/helpers/map-skipping-invalid';
import { EntityValidationError } from '../../../src/domain/errors/entity-validation-error';
import { fakeLogger, FakeLogger } from '../../helpers/fake-logger';


describe( 'mapSkippingInvalid' , () => {

    let logger : FakeLogger;

    beforeEach( () => {
        logger = fakeLogger();
    });


    const double = ( item : { id : string , value : number } ) => ({ id : item.id , value : item.value * 2 });

    const breakOn = ( brokenId : string ) => ( item : { id : string , value : number } ) => {
        if( item.id === brokenId ) throw new EntityValidationError(
            'CategoryEntity' , 'slug' , 'El slug de la categoria es requerido.' , item.id );
        return double( item );
    };

    const metaOf = ( call : number ) => logger.error.mock.calls[ call ][ 1 ] as Record<string, unknown>;


    test( 'sin fallos devuelve todo y no loguea' , () => {
        const items = [ { id : 'a' , value : 1 } , { id : 'b' , value : 2 } ];

        expect( mapSkippingInvalid( items , double , 'findAllCategories' , logger as any ) ).toEqual(
            [ { id : 'a' , value : 2 } , { id : 'b' , value : 4 } ]
        );
        expect( logger.error ).not.toHaveBeenCalled();
    });

    test( 'descarta el item roto y conserva el resto, en orden' , () => {
        const items = [ { id : 'a' , value : 1 } , { id : 'roto' , value : 2 } , { id : 'c' , value : 3 } ];

        expect( mapSkippingInvalid( items , breakOn( 'roto' ) , 'findAllCategories' , logger as any ) ).toEqual(
            [ { id : 'a' , value : 2 } , { id : 'c' , value : 6 } ]
        );
    });

    test( 'lista vacía devuelve lista vacía' , () => {
        expect( mapSkippingInvalid( [] , double , 'findAllCategories' , logger as any ) ).toEqual( [] );
    });

    test( 'todos rotos devuelve lista vacía, con una línea de log por item' , () => {
        const items = [ { id : 'x' , value : 1 } , { id : 'y' , value : 2 } ];
        const alwaysBroken = () => { throw new EntityValidationError( 'CategoryEntity' , 'name' , 'msj' ); };

        expect( mapSkippingInvalid( items , alwaysBroken , 'findAllCategories' , logger as any ) ).toEqual( [] );
        expect( logger.error ).toHaveBeenCalledTimes( 2 );
    });


    describe( 'log del descarte' , () => {

        // Es el único rastro que queda: hacia afuera la respuesta se ve normal.
        test( 'un EntityValidationError lleva el context, el source y el id' , () => {
            const items = [ { id : 'roto' , value : 1 } ];

            mapSkippingInvalid( items , breakOn( 'roto' ) , 'findAllCategories' , logger as any );

            expect( logger.error ).toHaveBeenCalledTimes( 1 );
            expect( logger.error.mock.calls[ 0 ][ 0 ] ).toBe( 'Documento descartado del listado.' );
            expect( metaOf( 0 ) ).toMatchObject({
                context     : 'findAllCategories',
                source      : 'CategoryEntity.slug',
                document_id : 'roto',
                detail      : 'El slug de la categoria es requerido.',
            });
            expect( typeof metaOf( 0 ).stack ).toBe( 'string' );
        });

        // La regresión que arregla el spec 14: los datasources devuelven salida de mapper,
        // que trae `id` y no `_id`, así que leer sólo `_id` dejaba el log en 'desconocido'.
        test( 'un fallo que no es de entidad lee el id del item' , () => {
            const items = [ { id : 'abc123' , value : 1 } ];
            const boom = () => { throw new TypeError( 'boom' ); };

            mapSkippingInvalid( items , boom , 'findAllModules' , logger as any );

            expect( metaOf( 0 ) ).toMatchObject({
                context     : 'findAllModules',
                document_id : 'abc123',
            });
            // Sin `source`: la rama genérica no sabe de qué entidad ni de qué campo salió.
            expect( metaOf( 0 ) ).not.toHaveProperty( 'source' );
        });

        test( 'un item con _id y sin id también se identifica' , () => {
            const items = [ { _id : 'raw456' } ];
            const boom = () => { throw new TypeError( 'boom' ); };

            mapSkippingInvalid( items , boom , 'findAllModules' , logger as any );

            expect( metaOf( 0 ) ).toMatchObject({ document_id : 'raw456' });
        });

        test( 'un item sin ninguna de las dos claves dice desconocido' , () => {
            const boom = () => { throw new TypeError( 'boom' ); };

            mapSkippingInvalid( [ { value : 1 } ] , boom , 'findAllModules' , logger as any );

            expect( metaOf( 0 ) ).toMatchObject({ document_id : 'desconocido' });
        });

        test( 'un item null no rompe el helper' , () => {
            const boom = () => { throw new TypeError( 'boom' ); };

            expect( () => mapSkippingInvalid( [ null ] , boom , 'findAllModules' , logger as any ) ).not.toThrow();
            expect( metaOf( 0 ) ).toMatchObject({ document_id : 'desconocido' });
        });
    });
});
