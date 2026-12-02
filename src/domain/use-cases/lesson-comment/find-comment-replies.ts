import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { PaginatedResult, PaginationDto } from "../../dtos/shared/pagination.dto";
import { CustomError } from "../../errors/custom-error";
import { Actor, LessonAccessPolicy } from "../../policies/lesson-access-policy";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";

export class FindCommentReplies {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonAccessPolicy      : LessonAccessPolicy,
    ) { }

    async execute( id_comment : string , actor : Actor , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        const root = await this.lessonCommentRepository.findCommentById( id_comment );
        // Una pregunta borrada sin respuestas tampoco aparece en el listado: para el cliente no existe.
        if( !root || ( root.isDeleted && root.replies_count === 0 ) ) throw CustomError.notFound( 'El comentario indicado no existe.' );
        if( !root.isRoot ) throw CustomError.badRequest( 'Sólo las preguntas tienen respuestas.' );

        await this.lessonAccessPolicy.assertCanParticipate( root.id_lesson , actor );

        return this.lessonCommentRepository.findRepliesByParentId( root.id , pagination );
    }
}
