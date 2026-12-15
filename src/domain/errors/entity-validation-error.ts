/**
 * Invariante de dominio violada al hidratar un documento **ya persistido**.
 *
 * No es un `CustomError`: un `CustomError` es un error operacional cuyo mensaje viaja
 * al cliente porque el cliente lo puede corregir. Esto es lo contrario — el cliente no
 * mandó nada mal, el dato en la base está roto — así que cae en la rama genérica de
 * `handleError` y su `message` NO se expone. Lo único que viaja es `source`.
 *
 * `entity` se pasa como string literal y no se deriva de `this.constructor.name`:
 * `fromObject` es estático y el valor tiene que sobrevivir a una minificación.
 *
 * `document_id` es `unknown` a propósito: puede ser un `ObjectId`, un string o nada.
 * Se interpola en el log, nunca se compara ni se serializa hacia el cliente.
 */
export class EntityValidationError extends Error {

    constructor(
        public readonly entity      : string,
        public readonly field       : string,
        message : string,
        public readonly document_id ?: unknown,
    ){
        super( message );
        this.name = 'EntityValidationError';
    }

    /** Lo único de esta clase que se expone hacia afuera. */
    get source() : string {
        return `${ this.entity }.${ this.field }`;
    }

    /**
     * Línea de log, definida acá y no en cada llamador: la usan `handleError` —cuando el
     * error llega al borde HTTP— y `mapSkippingInvalid` —cuando el item se descarta y
     * por lo tanto nunca llega—. Dos formatos distintos para el mismo error harían que
     * un grep por el prefijo encontrara sólo la mitad de los casos.
     *
     * Al revés que `source`, esto NO se expone al cliente: lleva el `_id` del documento
     * y el mensaje de la invariante.
     */
    get logLine() : string {
        return `[EntityValidationError] ${ this.source } (id: ${ this.document_id ?? 'desconocido' }): ${ this.message }`;
    }
}
