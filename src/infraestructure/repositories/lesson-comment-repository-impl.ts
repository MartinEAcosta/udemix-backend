import { LessonCommentDatasource } from "../../domain/datasources/lesson-comment-datasource";
import { LessonCommentFilterDto } from "../../domain/dtos/lesson-comment/lesson-comment-filter.dto";
import { LessonCommentResponseDto, NewLessonCommentData } from "../../domain/dtos/lesson-comment/lesson-comment.response.dto";
import { UpdateCommentDto } from "../../domain/dtos/lesson-comment/update-comment.dto";
import { PaginatedResult, PaginationDto } from "../../domain/dtos/shared/pagination.dto";
import { LessonCommentEntity } from "../../domain/entities/lesson-comment.entity";
import { LessonCommentRepository } from "../../domain/repository/lesson-comment-repository";
import { TransactionSession } from "../../domain/services/UnitOfWork";

export class LessonCommentRepositoryImpl implements LessonCommentRepository {

    constructor(
        private readonly lessonCommentDatasource : LessonCommentDatasource,
    ) { }

    async createComment( data : NewLessonCommentData , ts ?: TransactionSession ) : Promise<LessonCommentEntity> {
        const created = await this.lessonCommentDatasource.createComment( data , ts );
        return LessonCommentEntity.fromObject( created );
    }

    async findCommentById( id : string ) : Promise<LessonCommentEntity | null> {
        const comment = await this.lessonCommentDatasource.findCommentById( id );
        return comment ? LessonCommentEntity.fromObject( comment ) : null;
    }

    async findCommentResponseById( id : string ) : Promise<LessonCommentResponseDto | null> {
        return this.lessonCommentDatasource.findCommentResponseById( id );
    }

    async findQuestionsByLessonId( id_lesson : string , filter : LessonCommentFilterDto , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        return this.lessonCommentDatasource.findQuestionsByLessonId( id_lesson , filter , pagination );
    }

    async findRepliesByParentId( id_parent : string , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        return this.lessonCommentDatasource.findRepliesByParentId( id_parent , pagination );
    }

    async findPendingQuestionsByCourseIds( id_courses : string[] , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        return this.lessonCommentDatasource.findPendingQuestionsByCourseIds( id_courses , pagination );
    }

    async updateCommentContent( updateDto : UpdateCommentDto ) : Promise<LessonCommentEntity | null> {
        const updated = await this.lessonCommentDatasource.updateCommentContent( updateDto );
        return updated ? LessonCommentEntity.fromObject( updated ) : null;
    }

    async softDeleteComment( id : string , ts ?: TransactionSession ) : Promise<boolean> {
        return this.lessonCommentDatasource.softDeleteComment( id , ts );
    }

    async syncThreadStats( id_root : string , ts ?: TransactionSession ) : Promise<void> {
        return this.lessonCommentDatasource.syncThreadStats( id_root , ts );
    }

    async deleteCommentsByLessonId( id_lesson : string , ts ?: TransactionSession ) : Promise<number> {
        return this.lessonCommentDatasource.deleteCommentsByLessonId( id_lesson , ts );
    }
}
