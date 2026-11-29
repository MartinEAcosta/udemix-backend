import { LessonCommentFilterDto } from "../../dtos/lesson-comment/lesson-comment-filter.dto";
import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { PaginatedResult, PaginationDto } from "../../dtos/shared/pagination.dto";
import { CourseRepository } from "../../repository/course-repository";
import { EnrollmentRepository } from "../../repository/enrollment-repository";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { LessonRepository } from "../../repository/lesson-repository";
import { CommentActor, ResolveLessonAccess } from "./resolve-lesson-access";

export class FindLessonQuestions {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonRepository        : LessonRepository,
        private readonly courseRepository        : CourseRepository,
        private readonly enrollmentRepository    : EnrollmentRepository,
    ) { }

    async execute( id_lesson : string , actor : CommentActor , filter : LessonCommentFilterDto , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        await new ResolveLessonAccess( this.lessonRepository , this.courseRepository , this.enrollmentRepository )
                .execute( id_lesson , actor );

        return this.lessonCommentRepository.findQuestionsByLessonId( id_lesson , filter , pagination );
    }
}
