import { CreateCommentDto } from "../../dtos/lesson-comment/create-comment.dto";
import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { CustomError } from "../../errors/custom-error";
import { CourseRepository } from "../../repository/course-repository";
import { EnrollmentRepository } from "../../repository/enrollment-repository";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { LessonRepository } from "../../repository/lesson-repository";
import { UnitOfWork } from "../../services/UnitOfWork";
import { CommentActor, ResolveLessonAccess } from "./resolve-lesson-access";

/**
 * Responde una pregunta. `createCommentDto.target_id` es el id de la pregunta raíz.
 * Pueden responder todos los que ven la lección; la respuesta del owner queda como `instructor`.
 */
export class ReplyToComment {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonRepository        : LessonRepository,
        private readonly courseRepository        : CourseRepository,
        private readonly enrollmentRepository    : EnrollmentRepository,
        private readonly unitOfWork              : UnitOfWork,
    ) { }

    async execute( createCommentDto : CreateCommentDto , actor : CommentActor ) : Promise<LessonCommentResponseDto> {
        const parent = await this.lessonCommentRepository.findCommentById( createCommentDto.target_id );
        if( !parent ) throw CustomError.notFound( 'El comentario que intentas responder no existe.' );
        if( !parent.isRoot ) throw CustomError.badRequest( 'No se puede responder a una respuesta.' );
        if( parent.isDeleted ) throw CustomError.badRequest( 'No se puede responder a un comentario eliminado.' );

        const { role } = await new ResolveLessonAccess( this.lessonRepository , this.courseRepository , this.enrollmentRepository )
                                .execute( parent.id_lesson , actor );

        const created = await this.unitOfWork.startTransaction( async ( ts ) => {
            const reply = await this.lessonCommentRepository.createComment({
                id_lesson   : parent.id_lesson,
                id_course   : parent.id_course,
                id_author   : actor.id,
                id_parent   : parent.id,
                author_role : role,
                content     : createCommentDto.content,
            } , ts );

            await this.lessonCommentRepository.syncThreadStats( parent.id , ts );
            return reply;
        });

        const response = await this.lessonCommentRepository.findCommentResponseById( created.id );
        if( !response ) throw new Error( `La respuesta ${ created.id } no se encontró después de crearla.` );

        return response;
    }
}
