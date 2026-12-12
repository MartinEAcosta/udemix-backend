/**
 * Mapea una lista descartando los items que fallen, en vez de dejar que el primer
 * fallo tire abajo toda la respuesta.
 *
 * Existe por el `fromObject` de las entidades: valida invariantes de documentos ya
 * persistidos, y corriendo dentro de un `.map()` un solo documento inconsistente
 * hace que una lista entera conteste 500. Para un listado es peor devolver nada que
 * devolver el resto: el usuario no puede hacer nada con el documento roto, pero sí
 * con los demás.
 *
 * El item descartado **no se silencia**: se loguea con su `_id` para poder arreglar
 * el dato. Es la única forma de enterarse, porque hacia afuera la respuesta se ve
 * normal.
 *
 * NO usar cuando los items componen un total que el cliente va a leer —las lecciones
 * o los módulos de un curso—: ahí descartar uno no devuelve una respuesta parcial,
 * devuelve una **incorrecta** (un `total_lessons` de 9 sobre 10 corre todos los
 * porcentajes de progreso sin que nadie lo note). En esos casos fallar fuerte es lo
 * correcto.
 */
export const mapSkippingInvalid = <TSource, TResult>(
    items   : TSource[],
    mapItem : ( item : TSource ) => TResult,
    context : string,
) : TResult[] => {
    const mapped : TResult[] = [];

    for( const item of items ){
        try{
            mapped.push( mapItem( item ) );
        }
        catch( error ){
            const id = ( item as { _id ?: unknown } )?._id;
            console.error( `${ context }: documento descartado (_id: ${ id ?? 'desconocido' }).` , error );
        }
    }

    return mapped;
};
