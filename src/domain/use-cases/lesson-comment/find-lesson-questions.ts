import { LessonCommentFilterDto } from "../../dtos/lesson-comment/lesson-comment-filter.dto";
import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { PaginatedResult, PaginationDto } from "../../dtos/shared/pagination.dto";
import { Actor, LessonAccessPolicy } from "../../policies/lesson-access-policy";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";

export class FindLessonQuestions {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonAccessPolicy      : LessonAccessPolicy,
    ) { }

    async execute( id_lesson : string , actor : Actor , filter : LessonCommentFilterDto , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        await this.lessonAccessPolicy.assertCanParticipate( id_lesson , actor );

        return this.lessonCommentRepository.findQuestionsByLessonId( id_lesson , filter , pagination );
    }
}
