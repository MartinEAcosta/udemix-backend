import { ILessonCommentModel, ILessonCommentPopulateModel } from "../../data/mongo/models/lesson-comment.model";
import { LessonCommentRecordDto, LessonCommentResponseDto } from "../../domain/dtos/lesson-comment/lesson-comment.response.dto";

export class LessonCommentMapper {

    static fromLessonCommentRecord( doc : ILessonCommentModel ) : LessonCommentRecordDto {
        return {
            id                   : doc._id.toString(),
            id_lesson            : doc.id_lesson.toString(),
            id_course            : doc.id_course.toString(),
            id_author            : doc.id_author.toString(),
            id_parent            : doc.id_parent ? doc.id_parent.toString() : null,
            author_role          : doc.author_role,
            content              : doc.content,
            replies_count        : doc.replies_count ?? 0,
            has_instructor_reply : doc.has_instructor_reply ?? false,
            edited_at            : doc.edited_at ?? null,
            deleted_at           : doc.deleted_at ?? null,
            created_at           : doc.created_at,
        };
    }

    /**
     * Forma pública. Un comentario borrado conserva su texto en la base (moderación) pero
     * nunca lo expone: sale con `is_deleted: true` y contenido, autor y rol en null.
     */
    static fromLessonCommentResponse( doc : ILessonCommentPopulateModel ) : LessonCommentResponseDto {
        const isDeleted = doc.deleted_at != null;
        const author = doc.id_author;

        return {
            id                   : doc._id.toString(),
            id_lesson            : doc.id_lesson.toString(),
            id_course            : doc.id_course.toString(),
            id_parent            : doc.id_parent ? doc.id_parent.toString() : null,
            is_deleted           : isDeleted,
            content              : isDeleted ? null : doc.content,
            author               : !isDeleted && author
                                    ? {
                                        id         : author._id.toString(),
                                        first_name : author.first_name,
                                        last_name  : author.last_name,
                                        avatar_url : author.avatar_url ?? null,
                                    }
                                    : null,
            author_role          : isDeleted ? null : doc.author_role,
            replies_count        : doc.replies_count ?? 0,
            has_instructor_reply : doc.has_instructor_reply ?? false,
            created_at           : doc.created_at,
            edited_at            : isDeleted ? null : ( doc.edited_at ?? null ),
        };
    }
}
