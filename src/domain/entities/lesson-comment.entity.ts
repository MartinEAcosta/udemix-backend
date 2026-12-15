import { EntityValidationError } from "../errors/entity-validation-error";

interface LessonCommentEntityOptions {
    id                   : string;
    id_lesson            : string;
    id_course            : string;
    id_author            : string;
    id_parent            : string | null;
    is_course_owner      : boolean;
    content              : string;
    replies_count        : number;
    has_owner_reply : boolean;
    edited_at            : Date | null;
    deleted_at           : Date | null;
    created_at           : Date;
}

/**
 * Comentario de una lección tal como lo ven los use-cases (con autor e ids crudos, incluso si
 * está borrado). Lo que sale por la API es LessonCommentResponseDto, que oculta los borrados.
 */
export class LessonCommentEntity {

    public id                   : string;
    public id_lesson            : string;
    public id_course            : string;
    public id_author            : string;
    public id_parent            : string | null;
    public is_course_owner      : boolean;
    public content              : string;
    public replies_count        : number;
    public has_owner_reply : boolean;
    public edited_at            : Date | null;
    public deleted_at           : Date | null;
    public created_at           : Date;

    private constructor( options : LessonCommentEntityOptions ) {
        this.id                   = options.id;
        this.id_lesson            = options.id_lesson;
        this.id_course            = options.id_course;
        this.id_author            = options.id_author;
        this.id_parent            = options.id_parent;
        this.is_course_owner      = options.is_course_owner;
        this.content              = options.content;
        this.replies_count        = options.replies_count;
        this.has_owner_reply = options.has_owner_reply;
        this.edited_at            = options.edited_at;
        this.deleted_at           = options.deleted_at;
        this.created_at           = options.created_at;
    }

    get isRoot() : boolean {
        return this.id_parent === null;
    }

    get isDeleted() : boolean {
        return this.deleted_at !== null;
    }

    static fromObject( object : { [ key : string ] : any } ) : LessonCommentEntity {
        const { id , id_lesson , id_course , id_author , id_parent , is_course_owner , content ,
                replies_count , has_owner_reply , edited_at , deleted_at , created_at } = object;

        if( !id ) throw new EntityValidationError(
            'LessonCommentEntity' , 'id' , 'El comentario no tiene id.' , id );
        if( !id_lesson ) throw new EntityValidationError(
            'LessonCommentEntity' , 'id_lesson' , 'El comentario debe pertenecer a una lección.' , id );
        if( !id_course ) throw new EntityValidationError(
            'LessonCommentEntity' , 'id_course' , 'El comentario debe pertenecer a un curso.' , id );
        if( !id_author ) throw new EntityValidationError(
            'LessonCommentEntity' , 'id_author' , 'El comentario debe tener un autor.' , id );
        if( typeof content !== 'string' ) throw new EntityValidationError(
            'LessonCommentEntity' , 'content' , 'El comentario debe tener contenido.' , id );

        return new LessonCommentEntity({
            id ,
            id_lesson ,
            id_course ,
            id_author ,
            id_parent            : id_parent ?? null,
            is_course_owner      : is_course_owner ?? false,
            content ,
            replies_count        : replies_count ?? 0,
            has_owner_reply : has_owner_reply ?? false,
            edited_at            : edited_at ?? null,
            deleted_at           : deleted_at ?? null,
            created_at ,
        });
    }
}
