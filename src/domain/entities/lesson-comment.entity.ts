
export type CommentAuthorRole = 'student' | 'instructor' | 'admin';

interface LessonCommentEntityOptions {
    id                   : string;
    id_lesson            : string;
    id_course            : string;
    id_author            : string;
    id_parent            : string | null;
    author_role          : CommentAuthorRole;
    content              : string;
    replies_count        : number;
    has_instructor_reply : boolean;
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
    public author_role          : CommentAuthorRole;
    public content              : string;
    public replies_count        : number;
    public has_instructor_reply : boolean;
    public edited_at            : Date | null;
    public deleted_at           : Date | null;
    public created_at           : Date;

    private constructor( options : LessonCommentEntityOptions ) {
        this.id                   = options.id;
        this.id_lesson            = options.id_lesson;
        this.id_course            = options.id_course;
        this.id_author            = options.id_author;
        this.id_parent            = options.id_parent;
        this.author_role          = options.author_role;
        this.content              = options.content;
        this.replies_count        = options.replies_count;
        this.has_instructor_reply = options.has_instructor_reply;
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
        const { id , id_lesson , id_course , id_author , id_parent , author_role , content ,
                replies_count , has_instructor_reply , edited_at , deleted_at , created_at } = object;

        if( !id ) throw 'El comentario no tiene id.';
        if( !id_lesson ) throw 'El comentario debe pertenecer a una lección.';
        if( !id_course ) throw 'El comentario debe pertenecer a un curso.';
        if( !id_author ) throw 'El comentario debe tener un autor.';
        if( ![ 'student' , 'instructor' , 'admin' ].includes( author_role ) ) throw 'El rol del autor del comentario no es válido.';
        if( typeof content !== 'string' ) throw 'El comentario debe tener contenido.';

        return new LessonCommentEntity({
            id ,
            id_lesson ,
            id_course ,
            id_author ,
            id_parent            : id_parent ?? null,
            author_role ,
            content ,
            replies_count        : replies_count ?? 0,
            has_instructor_reply : has_instructor_reply ?? false,
            edited_at            : edited_at ?? null,
            deleted_at           : deleted_at ?? null,
            created_at ,
        });
    }
}
