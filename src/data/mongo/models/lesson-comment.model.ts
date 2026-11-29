import mongoose, { Schema, Types } from "mongoose";
import { IUserModel } from "./user.model";

export const COMMENT_AUTHOR_ROLES = [ 'student' , 'instructor' , 'admin' ] as const;

export interface ILessonCommentModel {
    _id                  : Types.ObjectId;
    id_lesson            : Types.ObjectId;
    id_course            : Types.ObjectId;
    id_author            : Types.ObjectId;
    id_parent            : Types.ObjectId | null;
    author_role          : typeof COMMENT_AUTHOR_ROLES[number];
    content              : string;
    replies_count        : number;
    has_instructor_reply : boolean;
    edited_at            : Date | null;
    deleted_at           : Date | null;
    created_at           : Date;
    updated_at           : Date;
}

/** Lo que el populate de `id_author` proyecta del usuario. null si el usuario ya no existe. */
export type ICommentAuthorPopulate = Pick<IUserModel , '_id' | 'first_name' | 'last_name' | 'avatar_url'>;

export interface ILessonCommentPopulateModel extends Omit<ILessonCommentModel , 'id_author'> {
    id_author : ICommentAuthorPopulate | null;
}

const lessonCommentSchema = new mongoose.Schema({

    id_lesson : {
        type     : Schema.Types.ObjectId,
        ref      : 'Lesson',
        required : [ true , 'La lección del comentario es requerida.' ],
    },

    // Copia de lesson.id_course al crear: permite chequear permisos sobre comentarios ya
    // existentes y armar la bandeja del profesor sin leer la lección.
    id_course : {
        type     : Schema.Types.ObjectId,
        ref      : 'Course',
        required : [ true , 'El curso del comentario es requerido.' ],
    },

    id_author : {
        type     : Schema.Types.ObjectId,
        ref      : 'User',
        required : [ true , 'El autor del comentario es requerido.' ],
    },

    // null = pregunta raíz. Las respuestas siempre apuntan a una raíz (un solo nivel).
    id_parent : {
        type    : Schema.Types.ObjectId,
        ref     : 'LessonComment',
        default : null,
    },

    author_role : {
        type     : String,
        enum     : COMMENT_AUTHOR_ROLES,
        required : true,
    },

    content : {
        type      : String,
        required  : [ true , 'El contenido del comentario es requerido.' ],
        trim      : true,
        maxlength : 2000,
    },

    // Sólo significativos en raíces. Los recalcula LessonCommentDatasource.syncThreadStats.
    replies_count : {
        type    : Number,
        default : 0,
    },

    has_instructor_reply : {
        type    : Boolean,
        default : false,
    },

    edited_at : {
        type    : Date,
        default : null,
    },

    deleted_at : {
        type    : Date,
        default : null,
    },

},
{
    timestamps : { createdAt : 'created_at' , updatedAt : 'updated_at' },
});

lessonCommentSchema.index({ id_lesson : 1 , id_parent : 1 , created_at : -1 });
lessonCommentSchema.index({ id_parent : 1 , created_at : 1 });
lessonCommentSchema.index({ id_course : 1 , has_instructor_reply : 1 , created_at : -1 });

export const LessonCommentModel = mongoose.model<ILessonCommentModel>( 'LessonComment' , lessonCommentSchema );
