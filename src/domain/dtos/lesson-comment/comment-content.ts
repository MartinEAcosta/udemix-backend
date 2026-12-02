export const COMMENT_MAX_LENGTH = 2000;

/** Valida y normaliza el contenido de un comentario. Devuelve [error] o [undefined, contenido]. */
export const parseCommentContent = ( content : unknown ) : [ string? , string? ] => {
    if( typeof content !== 'string' || content.trim().length === 0 ) {
        return [ 'El comentario no puede estar vacío.' , undefined ];
    }
    const trimmed = content.trim();
    if( trimmed.length > COMMENT_MAX_LENGTH ) {
        return [ `El comentario no puede superar los ${ COMMENT_MAX_LENGTH } caracteres.` , undefined ];
    }
    return [ undefined , trimmed ];
}
