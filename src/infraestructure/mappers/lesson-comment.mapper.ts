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
            is_course_owner      : doc.is_course_owner ?? false,
            content              : doc.content,
            replies_count        : doc.replies_count ?? 0,
            has_owner_reply      : doc.has_owner_reply ?? false,
            edited_at            : doc.edited_at ?? null,
            deleted_at           : doc.deleted_at ?? null,
            created_at           : doc.created_at,
        };
    }

    /**
     * Forma pública. Un comentario borrado conserva su texto en la base (moderación) pero
     * nunca lo expone: sale con `is_deleted: true`, contenido y autor en null e `is_course_owner` en false.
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
                                        role       : author.role,
                                    }
                                    : null,
            is_course_owner      : isDeleted ? false : ( doc.is_course_owner ?? false ),
            replies_count        : doc.replies_count ?? 0,
            has_owner_reply      : doc.has_owner_reply ?? false,
            created_at           : doc.created_at,
            edited_at            : isDeleted ? null : ( doc.edited_at ?? null ),
        };
    }
}
