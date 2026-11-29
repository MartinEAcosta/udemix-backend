import { FilterQuery } from "mongoose";

import { LessonCommentDatasource } from "../../domain/datasources/lesson-comment-datasource";
import { LessonCommentFilterDto } from "../../domain/dtos/lesson-comment/lesson-comment-filter.dto";
import { LessonCommentRecordDto, LessonCommentResponseDto, NewLessonCommentData } from "../../domain/dtos/lesson-comment/lesson-comment.response.dto";
import { UpdateCommentDto } from "../../domain/dtos/lesson-comment/update-comment.dto";
import { PaginatedResult, PaginationDto } from "../../domain/dtos/shared/pagination.dto";
import { TransactionSession } from "../../domain/services/UnitOfWork";
import { ILessonCommentModel, ILessonCommentPopulateModel, LessonCommentModel } from "../../data/mongo/models/lesson-comment.model";
import { LessonCommentMapper } from "../mappers/lesson-comment.mapper";

const AUTHOR_FIELDS = '_id first_name last_name avatar_url';

export class LessonCommentDatasourceImpl implements LessonCommentDatasource {

    async createComment( data : NewLessonCommentData , ts ?: TransactionSession ) : Promise<LessonCommentRecordDto> {
        const session = ts?.getSession();
        // Campo por campo: nada que no sea parte de NewLessonCommentData llega al documento.
        const [ comment ] = await LessonCommentModel.create([{
            id_lesson   : data.id_lesson,
            id_course   : data.id_course,
            id_author   : data.id_author,
            id_parent   : data.id_parent,
            author_role : data.author_role,
            content     : data.content,
        }] , { session } );

        return LessonCommentMapper.fromLessonCommentRecord( comment );
    }

    async findCommentById( id : string ) : Promise<LessonCommentRecordDto | null> {
        const comment = await LessonCommentModel.findById( id ).lean<ILessonCommentModel | null>();
        if( !comment ) return null;

        return LessonCommentMapper.fromLessonCommentRecord( comment );
    }

    async findCommentResponseById( id : string ) : Promise<LessonCommentResponseDto | null> {
        const comment = await LessonCommentModel.findById( id )
                                                .populate( 'id_author' , AUTHOR_FIELDS )
                                                .lean<ILessonCommentPopulateModel | null>();
        if( !comment ) return null;

        return LessonCommentMapper.fromLessonCommentResponse( comment );
    }

    async findQuestionsByLessonId( id_lesson : string , filter : LessonCommentFilterDto , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        const query : FilterQuery<ILessonCommentModel> = {
            id_lesson,
            id_parent : null,
            // Una pregunta borrada sólo se muestra si todavía tiene respuestas visibles.
            $or : [ { deleted_at : null } , { replies_count : { $gt : 0 } } ],
        };
        if( filter.unanswered === true ) query.has_instructor_reply = false;
        if( filter.unanswered === false ) query.has_instructor_reply = true;

        return this.paginate( query , { created_at : -1 } , pagination );
    }

    async findRepliesByParentId( id_parent : string , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        return this.paginate( { id_parent , deleted_at : null } , { created_at : 1 } , pagination );
    }

    async findPendingQuestionsByCourseIds( id_courses : string[] , pagination : PaginationDto ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        if( id_courses.length === 0 ) return { items : [] , total : 0 };

        return this.paginate(
            { id_course : { $in : id_courses } , id_parent : null , deleted_at : null , has_instructor_reply : false },
            { created_at : 1 },
            pagination,
        );
    }

    async updateCommentContent( updateDto : UpdateCommentDto ) : Promise<LessonCommentRecordDto | null> {
        // Whitelist explícita: sólo content (y la marca de edición) llegan al $set.
        const updated = await LessonCommentModel.findOneAndUpdate(
                                                    { _id : updateDto.id , deleted_at : null },
                                                    { $set : { content : updateDto.content , edited_at : new Date() } },
                                                    { new : true },
                                                ).lean<ILessonCommentModel | null>();
        if( !updated ) return null;

        return LessonCommentMapper.fromLessonCommentRecord( updated );
    }

    async softDeleteComment( id : string , ts ?: TransactionSession ) : Promise<boolean> {
        const result = await LessonCommentModel.updateOne(
                                                    { _id : id , deleted_at : null },
                                                    { $set : { deleted_at : new Date() } },
                                                    { session : ts?.getSession() },
                                                );
        return result.modifiedCount === 1;
    }

    /**
     * Recalcula replies_count y has_instructor_reply de una raíz a partir de sus respuestas vivas.
     * Se recalcula en vez de usar $inc para que el resultado no dependa de cuántas veces se llame
     * ni del orden: borrar la única respuesta del profesor vuelve a dejar la pregunta "sin responder".
     */
    async syncThreadStats( id_root : string , ts ?: TransactionSession ) : Promise<void> {
        const session = ts?.getSession();
        const liveReplies = { id_parent : id_root , deleted_at : null };

        const [ replies_count , instructorReply ] = await Promise.all([
            LessonCommentModel.countDocuments( liveReplies ).session( session ?? null ),
            LessonCommentModel.exists({ ...liveReplies , author_role : 'instructor' }).session( session ?? null ),
        ]);

        await LessonCommentModel.updateOne(
            { _id : id_root },
            { $set : { replies_count , has_instructor_reply : instructorReply !== null } },
            { session },
        );
    }

    async deleteCommentsByLessonId( id_lesson : string , ts ?: TransactionSession ) : Promise<number> {
        const result = await LessonCommentModel.deleteMany( { id_lesson } , { session : ts?.getSession() } );

        return result.deletedCount ?? 0;
    }

    private async paginate(
        query      : FilterQuery<ILessonCommentModel>,
        sort       : Record<string , 1 | -1>,
        pagination : PaginationDto,
    ) : Promise<PaginatedResult<LessonCommentResponseDto[]>> {
        const [ comments , total ] = await Promise.all([
            LessonCommentModel.find( query )
                              .sort( sort )
                              .skip( pagination.skip )
                              .limit( pagination.limit )
                              .populate( 'id_author' , AUTHOR_FIELDS )
                              .lean<ILessonCommentPopulateModel[]>(),
            LessonCommentModel.countDocuments( query ),
        ]);

        return {
            items : comments.map( LessonCommentMapper.fromLessonCommentResponse ),
            total,
        };
    }
}
