import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { mapSkippingInvalid } from '../../../src/infraestructure/helpers/map-skipping-invalid';
import { EntityValidationError } from '../../../src/domain/errors/entity-validation-error';


describe( 'mapSkippingInvalid' , () => {

    let errorSpy : ReturnType<typeof jest.spyOn>;

    beforeEach( () => {
        errorSpy = jest.spyOn( console , 'error' ).mockImplementation( () => {} );
    });

    afterEach( () => {
        errorSpy.mockRestore();
    });


    const double = ( item : { id : string , value : number } ) => ({ id : item.id , value : item.value * 2 });

    const breakOn = ( brokenId : string ) => ( item : { id : string , value : number } ) => {
        if( item.id === brokenId ) throw new EntityValidationError(
            'CategoryEntity' , 'slug' , 'El slug de la categoria es requerido.' , item.id );
        return double( item );
    };


    test( 'sin fallos devuelve todo y no loguea' , () => {
        const items = [ { id : 'a' , value : 1 } , { id : 'b' , value : 2 } ];

        expect( mapSkippingInvalid( items , double , 'findAllCategories' ) ).toEqual(
            [ { id : 'a' , value : 2 } , { id : 'b' , value : 4 } ]
        );
        expect( errorSpy ).not.toHaveBeenCalled();
    });

    test( 'descarta el item roto y conserva el resto, en orden' , () => {
        const items = [ { id : 'a' , value : 1 } , { id : 'roto' , value : 2 } , { id : 'c' , value : 3 } ];

        expect( mapSkippingInvalid( items , breakOn( 'roto' ) , 'findAllCategories' ) ).toEqual(
            [ { id : 'a' , value : 2 } , { id : 'c' , value : 6 } ]
        );
    });

    test( 'lista vacía devuelve lista vacía' , () => {
        expect( mapSkippingInvalid( [] , double , 'findAllCategories' ) ).toEqual( [] );
    });

    test( 'todos rotos devuelve lista vacía, con una línea de log por item' , () => {
        const items = [ { id : 'x' , value : 1 } , { id : 'y' , value : 2 } ];
        const alwaysBroken = () => { throw new EntityValidationError( 'CategoryEntity' , 'name' , 'msj' ); };

        expect( mapSkippingInvalid( items , alwaysBroken , 'findAllCategories' ) ).toEqual( [] );
        expect( errorSpy ).toHaveBeenCalledTimes( 2 );
    });


    describe( 'log del descarte' , () => {

        // Es el único rastro que queda: hacia afuera la respuesta se ve normal.
        test( 'un EntityValidationError lleva el contexto y el prefijo con source e id' , () => {
            const items = [ { id : 'roto' , value : 1 } ];

            mapSkippingInvalid( items , breakOn( 'roto' ) , 'findAllCategories' );

            expect( errorSpy ).toHaveBeenCalledWith(
                'findAllCategories: documento descartado. [EntityValidationError] CategoryEntity.slug (id: roto): El slug de la categoria es requerido.',
                expect.any( String ),
            );
        });

        // La regresión que arregla este spec: los datasources devuelven salida de mapper,
        // que trae `id` y no `_id`, así que leer sólo `_id` dejaba el log en 'desconocido'.
        test( 'un fallo que no es de entidad lee el id del item' , () => {
            const items = [ { id : 'abc123' , value : 1 } ];
            const boom = () => { throw new TypeError( 'boom' ); };

            mapSkippingInvalid( items , boom , 'findAllModules' );

            expect( errorSpy ).toHaveBeenCalledWith(
                'findAllModules: documento descartado (id: abc123).',
                expect.any( TypeError ),
            );
        });

        test( 'un item con _id y sin id también se identifica' , () => {
            const items = [ { _id : 'raw456' } ];
            const boom = () => { throw new TypeError( 'boom' ); };

            mapSkippingInvalid( items , boom , 'findAllModules' );

            expect( errorSpy ).toHaveBeenCalledWith(
                'findAllModules: documento descartado (id: raw456).',
                expect.any( TypeError ),
            );
        });

        test( 'un item sin ninguna de las dos claves dice desconocido' , () => {
            const boom = () => { throw new TypeError( 'boom' ); };

            mapSkippingInvalid( [ { value : 1 } ] , boom , 'findAllModules' );

            expect( errorSpy ).toHaveBeenCalledWith(
                'findAllModules: documento descartado (id: desconocido).',
                expect.any( TypeError ),
            );
        });

        test( 'un item null no rompe el helper' , () => {
            const boom = () => { throw new TypeError( 'boom' ); };

            expect( () => mapSkippingInvalid( [ null ] , boom , 'findAllModules' ) ).not.toThrow();
            expect( errorSpy ).toHaveBeenCalledWith(
                'findAllModules: documento descartado (id: desconocido).',
                expect.any( TypeError ),
            );
        });
    });
});
