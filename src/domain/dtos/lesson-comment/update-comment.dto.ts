import { regularExps } from "../../helpers/regular.exp";
import { parseCommentContent } from "./comment-content";

/**
 * Edición de un comentario. Única capa de validación (findByIdAndUpdate no corre validadores):
 * sólo `content` es editable; el resto del body se ignora.
 */
export class UpdateCommentDto {

    private constructor(
        public readonly id      : string,
        public readonly content : string,
    ){ }

    static create = ( props : { [ key : string ] : any } ) : [ string? , UpdateCommentDto? ] => {
        const { id , content } = props ?? {};

        if( typeof id !== 'string' || !regularExps.isValidId.test( id ) ) {
            return [ 'El id del comentario no es válido.' , undefined ];
        }

        const [ contentError , parsedContent ] = parseCommentContent( content );
        if( contentError ) return [ contentError , undefined ];

        return [ undefined , new UpdateCommentDto( id , parsedContent! ) ];
    }
}
