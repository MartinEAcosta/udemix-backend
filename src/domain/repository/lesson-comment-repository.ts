import { LessonCommentFilterDto } from "../dtos/lesson-comment/lesson-comment-filter.dto";
import { LessonCommentResponseDto, NewLessonCommentData } from "../dtos/lesson-comment/lesson-comment.response.dto";
import { UpdateCommentDto } from "../dtos/lesson-comment/update-comment.dto";
import { LessonCommentEntity } from "../entities/lesson-comment.entity";
import { PaginatedResult, PaginationDto } from "../dtos/shared/pagination.dto";
import { TransactionSession } from "../services/UnitOfWork";

export abstract class LessonCommentRepository {

    abstract createComment( data : NewLessonCommentData , ts ?: TransactionSession ) : Promise<LessonCommentEntity>;
    abstract findCommentById( id : string ) : Promise<LessonCommentEntity | null>;
    abstract findCommentResponseById( id : string ) : Promise<LessonCommentResponseDto | null>;
    abstract findQuestionsByLessonId( id_lesson : string , filter : LessonCommentFilterDto , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>>;
    abstract findRepliesByParentId( id_parent : string , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>>;
    abstract findPendingQuestionsByCourseIds( id_courses : string[] , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>>;
    abstract updateCommentContent( updateDto : UpdateCommentDto ) : Promise<LessonCommentEntity | null>;
    abstract softDeleteComment( id : string , ts ?: TransactionSession ) : Promise<boolean>;
    abstract syncThreadStats( id_root : string , ts ?: TransactionSession ) : Promise<void>;
    abstract deleteCommentsByLessonId( id_lesson : string , ts ?: TransactionSession ) : Promise<number>;

}
