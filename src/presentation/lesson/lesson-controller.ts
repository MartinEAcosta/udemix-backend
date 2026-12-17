import { Request, Response } from "express";

import { LessonRepository } from "../../domain/repository/lesson-repository";
import { HandlerResponses } from "../helpers/handler-responses";
import { CustomError } from "../../domain/errors/custom-error";

import { CreateLesson } from "../../domain/use-cases/lesson/create-lesson";
import { CreateLessonDto } from "../../domain/dtos/lesson/create-lesson.dto";
import { FindAllLessonsFromCourse } from "../../domain/use-cases/lesson/find-all-lessons-from-course";
import { DeleteLesson } from "../../domain/use-cases/lesson/delete-lesson";
import { FindLessonById } from "../../domain/use-cases/lesson/find-lesson-by-id";
import { CourseRepository } from "../../domain/repository/course-repository";
import { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { UpdateLessonDto } from "../../domain/dtos/lesson/update-lesson.dto";
import { UpdateLesson } from "../../domain/use-cases/lesson/update-lesson";
import { ModuleRepository } from "../../domain/repository/module-repository";
import { UnitOfWork } from "../../domain/services/UnitOfWork";
import { EnrollmentRepository } from "../../domain/repository";
import { FindLessonPopulatedById } from "../../domain/use-cases/lesson/find-lesson-populated-by-id";
import { LessonCommentRepository } from "../../domain/repository/lesson-comment-repository";


export class LessonController {

    constructor( 
        private readonly lessonRepository : LessonRepository,
        private readonly moduleRepository : ModuleRepository,
        private readonly courseRepository : CourseRepository,
        private readonly enrollmentRepository : EnrollmentRepository,
        private readonly unitOfWork       : UnitOfWork,
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly responses : HandlerResponses,
    ) { }

    public createLesson = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) throw this.responses.handleError( CustomError.unauthorized( 'Debes estar autenticado para crear una lección.' ), res );
        const [ error, lessonRequestDto ] = CreateLessonDto.create(req.body);
        if( error ) throw this.responses.handleError( CustomError.badRequest( error ), res );

        new CreateLesson( this.lessonRepository , this.moduleRepository , this.courseRepository , this.unitOfWork )
                .execute( lessonRequestDto! , user.id  )
                .then( success => this.responses.handleSuccess( res , success , 201 ))
                .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }

    public updateLesson = ( req : AuthenticatedRequest , res : Response ) =>{
        const { id } = req.params;
        if( !id ) return this.responses.handleError( CustomError.badRequest('Debes indicar un id para realizar el borrado.'), res );

        const { user } = req;
        if( !user ) throw this.responses.handleError( CustomError.unauthorized( 'Debes estar autenticado para actualizar una lección.' ), res );
        // El id manda desde la ruta: antes se validaba el de params y después se usaba el del
        // body, así que el :id de la URL se descartaba.
        const [ error , lessonRequestDto ] = UpdateLessonDto.create( { ...req.body , id } );
        if( error ) return this.responses.handleError( CustomError.badRequest( error ), res );


        new UpdateLesson( this.courseRepository , this.lessonRepository )
                .execute( lessonRequestDto! , user.id )
                .then( success => this.responses.handleSuccess( res , success , 200 ))
                .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }

    public deleteLesson = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para eliminar una lección.') , res );

        if( typeof req.params.id !== 'string' || !req.params.id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { id } = req.params;

        new DeleteLesson( this.lessonRepository , this.courseRepository , this.lessonCommentRepository , this.unitOfWork )
            .execute( id , user.id )
            .then( success => this.responses.handleSuccess( res , success , 200 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});

    }

    public findAllLessonsFromCourse = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para ver las lecciones de un curso.') , res );

        if( typeof req.params.course_id !== 'string' || !req.params.course_id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id de curso valido.') , res );
        }
        const { course_id } = req.params;

        new FindAllLessonsFromCourse( this.courseRepository , this.lessonRepository , this.enrollmentRepository )
            .execute( course_id , user.id , user.role )
            .then( success => this.responses.handleSuccess( res , success , 200 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});

    }

    public findLessonById = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para ver esta lección.') , res );

        if( typeof req.params.id !== 'string' || !req.params.id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { id } = req.params;

        new FindLessonById( this.lessonRepository , this.courseRepository , this.enrollmentRepository )
            .execute( id , user.id , user.role )
            .then( success => this.responses.handleSuccess( res , success , 200 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }

    public findLessonPopulatedById = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para ver esta lección.') , res );

        if( typeof req.params.id !== 'string' || !req.params.id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { id } = req.params;

        new FindLessonPopulatedById( this.lessonRepository , this.courseRepository , this.enrollmentRepository )
            .execute( id , user.id , user.role )
            .then( success => this.responses.handleSuccess( res , success , 200 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }

}