import { optionalBoolean, parseQueryParams } from "../../helpers/query-parsers";

/**
 * Filtro del listado de preguntas de una lección. Los nombres coinciden con los query params
 * porque los links de paginación reconstruyen la query a partir del DTO.
 */
export class LessonCommentFilterDto {

    private constructor(
        public readonly unanswered ?: boolean,
    ){ }

    static create = ( props : { [ key : string ] : any } = {} ) : [ string? , LessonCommentFilterDto? ] => {
        return parseQueryParams( () => {
            const unanswered = optionalBoolean( props.unanswered , 'El filtro unanswered debe ser true o false.' );
            return new LessonCommentFilterDto( unanswered );
        });
    }
}
