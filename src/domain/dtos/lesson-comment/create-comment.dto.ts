import { regularExps } from "../../helpers/regular.exp";
import { parseCommentContent } from "./comment-content";

/**
 * Pregunta o respuesta nueva. `target_id` es el id de la lección (pregunta) o del comentario
 * raíz (respuesta) y viene de la ruta. Del body sólo se lee `content`: autor, curso, rol y
 * padre los estampa el use-case.
 */
export class CreateCommentDto {

    private constructor(
        public readonly target_id : string,
        public readonly content   : string,
    ){ }

    static create = ( props : { [ key : string ] : any } ) : [ string? , CreateCommentDto? ] => {
        const { target_id , content } = props ?? {};

        if( typeof target_id !== 'string' || !regularExps.isValidId.test( target_id ) ) {
            return [ 'El id indicado no es válido.' , undefined ];
        }

        const [ contentError , parsedContent ] = parseCommentContent( content );
        if( contentError ) return [ contentError , undefined ];

        return [ undefined , new CreateCommentDto( target_id , parsedContent! ) ];
    }
}
