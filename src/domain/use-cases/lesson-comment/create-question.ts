import { CreateCommentDto } from "../../dtos/lesson-comment/create-comment.dto";
import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { Actor, LessonAccessPolicy } from "../../policies/lesson-access-policy";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";

/** Crea una pregunta raíz. `createCommentDto.target_id` es el id de la lección. */
export class CreateQuestion {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonAccessPolicy      : LessonAccessPolicy,
    ) { }

    async execute( createCommentDto : CreateCommentDto , actor : Actor ) : Promise<LessonCommentResponseDto> {
        const { lesson , course , is_course_owner } = await this.lessonAccessPolicy.assertCanParticipate( createCommentDto.target_id , actor );

        const created = await this.lessonCommentRepository.createComment({
            id_lesson : lesson.id,
            id_course : course.id,
            id_author : actor.id,
            id_parent : null,
            is_course_owner,
            content   : createCommentDto.content,
        });

        const response = await this.lessonCommentRepository.findCommentResponseById( created.id );
        if( !response ) throw new Error( `El comentario ${ created.id } no se encontró después de crearlo.` );

        return response;
    }
}
