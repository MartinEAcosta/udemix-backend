import { Request, Response } from "express";

import { CourseRepository } from "../../domain/repository/course-repository";
import { DeleteCourse, FindAllCourses, FindCourseById, SaveCourse, UpdateCourse } from '../../domain/use-cases';
import { CreateCourseDto , UpdateCourseDto } from "../../domain/dtos";
import { CourseFilterDto } from "../../domain/dtos/course/course-filter.dto";
import { PaginationDto } from "../../domain/dtos/shared/pagination.dto";
import { buildPaginationResponse } from "../helpers/pagination-response";
import { HandlerResponses } from '../helpers/handler-responses';
import { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { CategoryRepository } from "../../domain/repository/category-repository";
import { CustomError } from "../../domain/errors/custom-error";
import { regularExps } from "../../domain/helpers/regular.exp";
import { FindCoursesByIds } from "../../domain/use-cases/course/find-courses-by-ids";
import { FindCourseCurriculum } from "../../domain/use-cases/course/find-course-curriculum";
import { EnrollmentRepository, ModuleRepository } from "../../domain/repository";

const COURSES_BASE_PATH = '/api/courses';

export class CourseController {

    constructor (
        private readonly courseRepository : CourseRepository,
        private readonly categoryRepository : CategoryRepository,
        private readonly moduleRepository : ModuleRepository,
        private readonly enrollmentRepository : EnrollmentRepository,
        private readonly responses : HandlerResponses,
    ){ }

    public findCourseCurriculum = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para ver el contenido de un curso.') , res );

        if( typeof req.params.id_course !== 'string' || !regularExps.isValidId.test( req.params.id_course ) ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id de curso valido.') , res );
        }
        const { id_course } = req.params;

        new FindCourseCurriculum( this.courseRepository , this.moduleRepository , this.enrollmentRepository )
            .execute( id_course , user.id , user.role )
            .then( curriculum => this.responses.handleSuccess( res , curriculum , 200 ) )
            .catch( error => this.responses.handleError( error , res ) );
    }

    public findAllCourses = ( req : Request , res : Response ) => {
        const [ filterError , courseFilter ] = CourseFilterDto.create( req.query );
        if( filterError ) return this.responses.handleError( CustomError.badRequest( filterError ) , res );
        const [ paginationError , pagination ] = PaginationDto.create( req.query );
        if( paginationError ) return this.responses.handleError( CustomError.badRequest( paginationError ) , res );

        new FindAllCourses( this.courseRepository )
            .execute( courseFilter! , pagination! )
            .then( ({ items , total }) => this.responses.handleSuccess(
                                                res,
                                                buildPaginationResponse({
                                                    items,
                                                    total,
                                                    pagination : pagination!,
                                                    basePath   : COURSES_BASE_PATH,
                                                    filters    : courseFilter,
                                                }),
                                                200 ) )
            .catch( error => this.responses.handleError( error , res ));
    }

    public findCoursesByIds = ( req : Request , res : Response ) => {
        const { ids } = req.query;
        if( typeof ids !== 'string' || ids.trim().length === 0 ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar los ids de los cursos a buscar en el parámetro "ids".'), res);
        }

        const id_courses = ids.split(',').map( id => id.trim() ).filter( id => id.length > 0 );
        if( id_courses.length === 0 ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar al menos un id de curso.'), res);
        }

        const invalidIds = id_courses.filter( id => !regularExps.isValidId.test( id ) );
        if( invalidIds.length > 0 ) {
            return this.responses.handleError( CustomError.badRequest(`Los siguientes ids no son válidos: ${ invalidIds.join(', ') }.`), res);
        }

        new FindCoursesByIds( this.courseRepository )
            .execute( id_courses )
            .then( courses => this.responses.handleSuccess( res , courses , 200) )
            .catch( error => this.responses.handleError( error , res ));
    }

    public findCourseById = ( req : Request , res : Response ) => {
        if( typeof req.params.id !== 'string' || !req.params.id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }

        const { id }  = req.params;

        new FindCourseById( this.courseRepository )
            .execute( id )
            .then( course => this.responses.handleSuccess( res, course, 200 ) )
            .catch( error => this.responses.handleError( error , res ));
    }

    public saveCourse = ( req : AuthenticatedRequest , res : Response ) => {
        const [ errorMessage , createCourseDto ] = CreateCourseDto.create( req.body );
        if( errorMessage ) return this.responses.handleError( CustomError.badRequest( errorMessage ) , res );

        new SaveCourse( this.courseRepository , this.categoryRepository )
            .execute( createCourseDto! )
            .then( courseCreated => this.responses.handleSuccess( res, courseCreated , 201 ) )
            .catch( error => this.responses.handleError( error , res ));
    }

    public updateCourse = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para editar un curso.') , res );

        if( typeof req.params.id !== 'string' || !req.params.id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { id } = req.params;

        const [ errorMessage , updateCourseDto ] = UpdateCourseDto.create( id , req.body );
        if( errorMessage ) return this.responses.handleError( CustomError.badRequest( errorMessage ) , res );

        new UpdateCourse( this.courseRepository , this.categoryRepository  )
            .execute( updateCourseDto! , user.id , user.role )
            .then( courseUpdated => this.responses.handleSuccess( res , courseUpdated, 200 ) )
            .catch( error => this.responses.handleError( error , res ) );
    }


    public deleteCourse = ( req : AuthenticatedRequest , res : Response ) => {
        const { user } = req;
        if( !user ) return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para eliminar un curso.') , res );

        if( typeof req.params.id !== 'string' || !req.params.id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { id } = req.params;

        new DeleteCourse( this.courseRepository )
            .execute( id , user.id , user.role )
            .then( hasBeenRemoved => this.responses.handleSuccess( res ,
                                                                            {
                                                                                removed: hasBeenRemoved
                                                                            },
                                                                    200) )
            .catch( error => this.responses.handleError(error , res) );
    }
}
