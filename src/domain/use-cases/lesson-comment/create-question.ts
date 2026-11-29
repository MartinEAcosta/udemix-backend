import { CreateCommentDto } from "../../dtos/lesson-comment/create-comment.dto";
import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { CourseRepository } from "../../repository/course-repository";
import { EnrollmentRepository } from "../../repository/enrollment-repository";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { LessonRepository } from "../../repository/lesson-repository";
import { CommentActor, ResolveLessonAccess } from "./resolve-lesson-access";

/** Crea una pregunta raíz. `createCommentDto.target_id` es el id de la lección. */
export class CreateQuestion {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonRepository        : LessonRepository,
        private readonly courseRepository        : CourseRepository,
        private readonly enrollmentRepository    : EnrollmentRepository,
    ) { }

    async execute( createCommentDto : CreateCommentDto , actor : CommentActor ) : Promise<LessonCommentResponseDto> {
        const { lesson , course , role } = await new ResolveLessonAccess( this.lessonRepository , this.courseRepository , this.enrollmentRepository )
                                                    .execute( createCommentDto.target_id , actor );

        const created = await this.lessonCommentRepository.createComment({
            id_lesson   : lesson.id,
            id_course   : course.id,
            id_author   : actor.id,
            id_parent   : null,
            author_role : role,
            content     : createCommentDto.content,
        });

        const response = await this.lessonCommentRepository.findCommentResponseById( created.id );
        if( !response ) throw new Error( `El comentario ${ created.id } no se encontró después de crearlo.` );

        return response;
    }
}
