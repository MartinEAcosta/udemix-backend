import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { PaginatedResult, PaginationDto } from "../../dtos/shared/pagination.dto";
import { CustomError } from "../../errors/custom-error";
import { CourseRepository } from "../../repository/course-repository";
import { EnrollmentRepository } from "../../repository/enrollment-repository";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { LessonRepository } from "../../repository/lesson-repository";
import { CommentActor, ResolveLessonAccess } from "./resolve-lesson-access";

export class FindCommentReplies {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonRepository        : LessonRepository,
        private readonly courseRepository        : CourseRepository,
        private readonly enrollmentRepository    : EnrollmentRepository,
    ) { }

    async execute( id_comment : string , actor : CommentActor , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        const root = await this.lessonCommentRepository.findCommentById( id_comment );
        // Una pregunta borrada sin respuestas tampoco aparece en el listado: para el cliente no existe.
        if( !root || ( root.isDeleted && root.replies_count === 0 ) ) throw CustomError.notFound( 'El comentario indicado no existe.' );
        if( !root.isRoot ) throw CustomError.badRequest( 'Sólo las preguntas tienen respuestas.' );

        await new ResolveLessonAccess( this.lessonRepository , this.courseRepository , this.enrollmentRepository )
                .execute( root.id_lesson , actor );

        return this.lessonCommentRepository.findRepliesByParentId( root.id , pagination );
    }
}
