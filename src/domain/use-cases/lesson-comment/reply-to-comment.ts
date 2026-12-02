import { CreateCommentDto } from "../../dtos/lesson-comment/create-comment.dto";
import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { CustomError } from "../../errors/custom-error";
import { Actor, LessonAccessPolicy } from "../../policies/lesson-access-policy";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { UnitOfWork } from "../../services/UnitOfWork";

/**
 * Responde una pregunta. `createCommentDto.target_id` es el id de la pregunta raíz.
 * Pueden responder todos los que ven la lección; la respuesta del owner del curso queda con `is_course_owner: true`.
 */
export class ReplyToComment {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonAccessPolicy      : LessonAccessPolicy,
        private readonly unitOfWork              : UnitOfWork,
    ) { }

    async execute( createCommentDto : CreateCommentDto , actor : Actor ) : Promise<LessonCommentResponseDto> {
        const parent = await this.lessonCommentRepository.findCommentById( createCommentDto.target_id );
        if( !parent ) throw CustomError.notFound( 'El comentario que intentas responder no existe.' );
        if( !parent.isRoot ) throw CustomError.badRequest( 'No se puede responder a una respuesta.' );
        if( parent.isDeleted ) throw CustomError.badRequest( 'No se puede responder a un comentario eliminado.' );

        const { is_course_owner } = await this.lessonAccessPolicy.assertCanParticipate( parent.id_lesson , actor );

        const created = await this.unitOfWork.startTransaction( async ( ts ) => {
            const reply = await this.lessonCommentRepository.createComment({
                id_lesson : parent.id_lesson,
                id_course : parent.id_course,
                id_author : actor.id,
                id_parent : parent.id,
                is_course_owner,
                content   : createCommentDto.content,
            } , ts );

            await this.lessonCommentRepository.syncThreadStats( parent.id , ts );
            return reply;
        });

        const response = await this.lessonCommentRepository.findCommentResponseById( created.id );
        if( !response ) throw new Error( `La respuesta ${ created.id } no se encontró después de crearla.` );

        return response;
    }
}
