import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { PaginatedResult, PaginationDto } from "../../dtos/shared/pagination.dto";
import { CourseRepository } from "../../repository/course-repository";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { CommentActor } from "./resolve-lesson-access";

/** Bandeja del profesor: preguntas vivas sin respuesta suya en los cursos de los que es owner, más viejas primero. */
export class FindPendingQuestions {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly courseRepository        : CourseRepository,
    ) { }

    async execute( actor : CommentActor , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        const id_courses = await this.courseRepository.findCourseIdsByOwnerId( actor.id );

        return this.lessonCommentRepository.findPendingQuestionsByCourseIds( id_courses , pagination );
    }
}
