/**
 * Invariante de dominio violada al hidratar un documento **ya persistido**.
 *
 * No es un `CustomError`: un `CustomError` es un error operacional cuyo mensaje viaja
 * al cliente porque el cliente lo puede corregir. Esto es lo contrario — el cliente no
 * mandó nada mal, el dato en la base está roto — así que cae en la rama genérica de
 * `handleError` y responde el 500 genérico. **Nada de esta clase viaja al cliente**:
 * `source`, `document_id` y el `message` existen para el log, que es donde se busca el
 * documento roto.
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

    /**
     * Entidad y campo en un solo valor, para que los dos caminos de log —`handleError`,
     * cuando el error llega al borde HTTP, y `mapSkippingInvalid`, cuando el item se
     * descarta y por lo tanto nunca llega— emitan el mismo campo `source` y una sola
     * consulta al log encuentre los dos.
     */
    get source() : string {
        return `${ this.entity }.${ this.field }`;
    }
}
