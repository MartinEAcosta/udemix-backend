import { Response } from "express";

import { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { HandlerResponses } from "../helpers/handler-responses";
import { buildPaginationResponse } from "../helpers/pagination-response";
import { CustomError } from "../../domain/errors/custom-error";
import { regularExps } from "../../domain/helpers/regular.exp";

import { CourseRepository } from "../../domain/repository/course-repository";
import { EnrollmentRepository } from "../../domain/repository/enrollment-repository";
import { LessonCommentRepository } from "../../domain/repository/lesson-comment-repository";
import { LessonRepository } from "../../domain/repository/lesson-repository";
import { UnitOfWork } from "../../domain/services/UnitOfWork";

import { CreateCommentDto } from "../../domain/dtos/lesson-comment/create-comment.dto";
import { UpdateCommentDto } from "../../domain/dtos/lesson-comment/update-comment.dto";
import { LessonCommentFilterDto } from "../../domain/dtos/lesson-comment/lesson-comment-filter.dto";
import { PaginationDto } from "../../domain/dtos/shared/pagination.dto";

import { CreateQuestion } from "../../domain/use-cases/lesson-comment/create-question";
import { DeleteComment } from "../../domain/use-cases/lesson-comment/delete-comment";
import { FindCommentReplies } from "../../domain/use-cases/lesson-comment/find-comment-replies";
import { FindLessonQuestions } from "../../domain/use-cases/lesson-comment/find-lesson-questions";
import { FindPendingQuestions } from "../../domain/use-cases/lesson-comment/find-pending-questions";
import { ReplyToComment } from "../../domain/use-cases/lesson-comment/reply-to-comment";
import { UpdateComment } from "../../domain/use-cases/lesson-comment/update-comment";

export const COMMENTS_BASE_PATH = '/api/comments';

const isValidId = ( value : unknown ) : value is string => typeof value === 'string' && regularExps.isValidId.test( value );

export class LessonCommentController {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly lessonRepository        : LessonRepository,
        private readonly courseRepository        : CourseRepository,
        private readonly enrollmentRepository    : EnrollmentRepository,
        private readonly unitOfWork              : UnitOfWork,
    ) { }

    public findLessonQuestions = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return HandlerResponses.handleError( CustomError.unauthorized( 'Debes estar autenticado para ver los comentarios.' ) , res );

        const { id_lesson } = req.params;
        if( !isValidId( id_lesson ) ) return HandlerResponses.handleError( CustomError.badRequest( 'El id de la lección no es válido.' ) , res );

        const [ filterError , filter ] = LessonCommentFilterDto.create( req.query );
        if( filterError ) return HandlerResponses.handleError( CustomError.badRequest( filterError ) , res );

        const [ paginationError , pagination ] = PaginationDto.create( req.query );
        if( paginationError ) return HandlerResponses.handleError( CustomError.badRequest( paginationError ) , res );

        new FindLessonQuestions( this.lessonCommentRepository , this.lessonRepository , this.courseRepository , this.enrollmentRepository )
            .execute( id_lesson , user , filter! , pagination! )
            .then( ({ items , total }) => HandlerResponses.handleSuccess(
                                                res,
                                                buildPaginationResponse({
                                                    items,
                                                    total,
                                                    pagination : pagination!,
                                                    basePath   : `${ COMMENTS_BASE_PATH }/lesson/${ id_lesson }`,
                                                    filters    : filter,
                                                }),
                                                200 ) )
            .catch( error => HandlerResponses.handleError( error , res ) );
    }

    public findCommentReplies = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return HandlerResponses.handleError( CustomError.unauthorized( 'Debes estar autenticado para ver los comentarios.' ) , res );

        const { id } = req.params;
        if( !isValidId( id ) ) return HandlerResponses.handleError( CustomError.badRequest( 'El id del comentario no es válido.' ) , res );

        const [ paginationError , pagination ] = PaginationDto.create( req.query );
        if( paginationError ) return HandlerResponses.handleError( CustomError.badRequest( paginationError ) , res );

        new FindCommentReplies( this.lessonCommentRepository , this.lessonRepository , this.courseRepository , this.enrollmentRepository )
            .execute( id , user , pagination! )
            .then( ({ items , total }) => HandlerResponses.handleSuccess(
                                                res,
                                                buildPaginationResponse({
                                                    items,
                                                    total,
                                                    pagination : pagination!,
                                                    basePath   : `${ COMMENTS_BASE_PATH }/${ id }/replies`,
                                                }),
                                                200 ) )
            .catch( error => HandlerResponses.handleError( error , res ) );
    }

    public findPendingQuestions = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return HandlerResponses.handleError( CustomError.unauthorized( 'Debes estar autenticado para ver tus preguntas pendientes.' ) , res );

        const [ paginationError , pagination ] = PaginationDto.create( req.query );
        if( paginationError ) return HandlerResponses.handleError( CustomError.badRequest( paginationError ) , res );

        new FindPendingQuestions( this.lessonCommentRepository , this.courseRepository )
            .execute( user , pagination! )
            .then( ({ items , total }) => HandlerResponses.handleSuccess(
                                                res,
                                                buildPaginationResponse({
                                                    items,
                                                    total,
                                                    pagination : pagination!,
                                                    basePath   : `${ COMMENTS_BASE_PATH }/teacher/pending`,
                                                }),
                                                200 ) )
            .catch( error => HandlerResponses.handleError( error , res ) );
    }

    public createQuestion = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return HandlerResponses.handleError( CustomError.unauthorized( 'Debes estar autenticado para comentar.' ) , res );

        // Del body sólo se toma content; el destino sale de la ruta.
        const [ error , createCommentDto ] = CreateCommentDto.create({ content : req.body?.content , target_id : req.params.id_lesson });
        if( error ) return HandlerResponses.handleError( CustomError.badRequest( error ) , res );

        new CreateQuestion( this.lessonCommentRepository , this.lessonRepository , this.courseRepository , this.enrollmentRepository )
            .execute( createCommentDto! , user )
            .then( comment => HandlerResponses.handleSuccess( res , comment , 201 ) )
            .catch( error => HandlerResponses.handleError( error , res ) );
    }

    public replyToComment = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return HandlerResponses.handleError( CustomError.unauthorized( 'Debes estar autenticado para comentar.' ) , res );

        const [ error , createCommentDto ] = CreateCommentDto.create({ content : req.body?.content , target_id : req.params.id });
        if( error ) return HandlerResponses.handleError( CustomError.badRequest( error ) , res );

        new ReplyToComment( this.lessonCommentRepository , this.lessonRepository , this.courseRepository , this.enrollmentRepository , this.unitOfWork )
            .execute( createCommentDto! , user )
            .then( comment => HandlerResponses.handleSuccess( res , comment , 201 ) )
            .catch( error => HandlerResponses.handleError( error , res ) );
    }

    public updateComment = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return HandlerResponses.handleError( CustomError.unauthorized( 'Debes estar autenticado para editar un comentario.' ) , res );

        const [ error , updateCommentDto ] = UpdateCommentDto.create({ content : req.body?.content , id : req.params.id });
        if( error ) return HandlerResponses.handleError( CustomError.badRequest( error ) , res );

        new UpdateComment( this.lessonCommentRepository )
            .execute( updateCommentDto! , user )
            .then( comment => HandlerResponses.handleSuccess( res , comment , 200 ) )
            .catch( error => HandlerResponses.handleError( error , res ) );
    }

    public deleteComment = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return HandlerResponses.handleError( CustomError.unauthorized( 'Debes estar autenticado para eliminar un comentario.' ) , res );

        const { id } = req.params;
        if( !isValidId( id ) ) return HandlerResponses.handleError( CustomError.badRequest( 'El id del comentario no es válido.' ) , res );

        new DeleteComment( this.lessonCommentRepository , this.courseRepository , this.unitOfWork )
            .execute( id , user )
            .then( deleted => HandlerResponses.handleSuccess( res , deleted , 200 ) )
            .catch( error => HandlerResponses.handleError( error , res ) );
    }
}
