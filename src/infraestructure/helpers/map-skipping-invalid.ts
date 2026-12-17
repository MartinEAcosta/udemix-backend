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
import { EntityValidationError } from "../../domain/errors/entity-validation-error";
import { LoggerPlugin } from "../../domain/services";

export const mapSkippingInvalid = <TSource, TResult>(
    items   : TSource[],
    mapItem : ( item : TSource ) => TResult,
    context : string,
    logger  : LoggerPlugin,
) : TResult[] => {
    const mapped : TResult[] = [];

    for( const item of items ){
        try{
            mapped.push( mapItem( item ) );
        }
        catch( error ){
            // Un item descartado nunca llega a `handleError`, así que esta es la única
            // línea de log que va a existir. El `context` va como campo y no concatenado
            // al mensaje para poder filtrar por call site, y `source` es el mismo campo
            // que emite el borde HTTP: una sola consulta cubre los dos caminos.
            if( error instanceof EntityValidationError ){
                logger.error( 'Documento descartado del listado.' , {
                    context,
                    source      : error.source,
                    document_id : String( error.document_id ?? 'desconocido' ),
                    detail      : error.message,
                    stack       : error.stack,
                });
                continue;
            }

            // Cualquier otro fallo del mapeo (un `TypeError` del propio `mapItem`) no
            // sabe de qué documento salió, así que el id se lee del item. `id` primero
            // y `_id` como red: los datasources devuelven salida de mapper y los mappers
            // emiten `id`, pero este helper es genérico y no puede asumirlo.
            const { id , _id } = ( item ?? {} ) as { id ?: unknown , _id ?: unknown };
            logger.error( 'Documento descartado del listado.' , {
                context,
                document_id : String( id ?? _id ?? 'desconocido' ),
                stack       : error instanceof Error ? error.stack : String( error ),
            });
        }
    }

    return mapped;
};
