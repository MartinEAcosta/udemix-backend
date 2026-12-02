import { UserRole } from "../../entities/user.entity";

export interface CommentAuthorResponseDto {
    id         : string,
    first_name : string,
    last_name  : string,
    avatar_url : string | null,
    role       : UserRole,
}

/**
 * Forma pública de un comentario. Un comentario borrado sólo llega acá cuando es una pregunta
 * con respuestas: `is_deleted: true` y `content`/`author` en null, `is_course_owner` en false.
 */
export interface LessonCommentResponseDto {
    id                   : string,
    id_lesson            : string,
    id_course            : string,
    id_parent            : string | null,
    is_deleted           : boolean,
    content              : string | null,
    author               : CommentAuthorResponseDto | null,
    is_course_owner      : boolean,
    replies_count        : number,
    has_owner_reply      : boolean,
    created_at           : Date,
    edited_at            : Date | null,
}

/** Datos con los que un use-case crea un comentario. Nada de esto sale de req.body salvo `content`. */
export interface NewLessonCommentData {
    id_lesson   : string,
    id_course   : string,
    id_author   : string,
    id_parent   : string | null,
    is_course_owner : boolean,
    content     : string,
}

/** Comentario crudo (con autor e ids, aunque esté borrado). Lo que el datasource entrega para armar la entidad. */
export interface LessonCommentRecordDto {
    id                   : string,
    id_lesson            : string,
    id_course            : string,
    id_author            : string,
    id_parent            : string | null,
    is_course_owner      : boolean,
    content              : string,
    replies_count        : number,
    has_owner_reply      : boolean,
    edited_at            : Date | null,
    deleted_at           : Date | null,
    created_at           : Date,
}
