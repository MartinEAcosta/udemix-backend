import { CourseRepository } from '../../domain/repository/course-repository';
import { CourseDatasource } from '../../domain/datasources/course-datasource';

import { CourseEntity } from '../../domain/entities/course.entity';
import { CourseFilterDto } from '../../domain/dtos/course/course-filter.dto';
import { CreateCourseDto } from '../../domain/dtos/course/create-course.dto';
import { UpdateCourseDto } from '../../domain/dtos/course/update-course.dto';
import { SetCourseThumbnailDto } from '../../domain/dtos/course/set-course-thumbnail.dto';
import { PaginatedResult, PaginationDto } from '../../domain/dtos/shared/pagination.dto';
import { mapSkippingInvalid } from '../helpers/map-skipping-invalid';
import { LoggerPlugin } from '../../domain/services';

export class CourseRepositoryImpl implements CourseRepository{

    constructor(
        private readonly courseDatasource : CourseDatasource,
        private readonly logger : LoggerPlugin,
    ){ }
    
    async findAllCourses( filter : CourseFilterDto , pagination : PaginationDto ) : Promise<PaginatedResult<CourseEntity[]>> {
        try{
            const { items , total } = await this.courseDatasource.findAllCourses( filter , pagination );

            // `total` viene del `countDocuments` de Mongo, así que puede quedar un
            // punto arriba de los items si se descartó alguno. Es a propósito: es el
            // total real de la query, y la paginación se calcula con él.
            return {
                items : mapSkippingInvalid( items , CourseEntity.fromObject , 'findAllCourses' , this.logger ),
                total,
            }
        }
        catch( error ){
            throw error;
        }
    }

    async findCoursesByIds( id_courses : string[] ) : Promise<CourseEntity[]> {
        try{
            const courses = await this.courseDatasource.findCoursesByIds( id_courses );

            // Sin tolerancia a propósito: el contrato es "dame exactamente estos ids",
            // y `find-courses-by-ids.ts:19` rechaza la request si faltan. Descartar un
            // item acá sólo cambiaría el 500 por un 400 que miente ("no se ha
            // encontrado" cuando en realidad existe pero está inconsistente).
            return courses.map( CourseEntity.fromObject );
        }
        catch( error ){
            throw error;
        }
    }

    async findCourseById( id: string ) : Promise<CourseEntity | null> {
        try{
            const course = await this.courseDatasource.findCourseById(id);
            return course ? CourseEntity.fromObject( course ) : null;
        }
        catch( error ){
            throw error;
        }
    }

    async findCourseIdsByOwnerId( id_owner : string ) : Promise<string[]> {
        try{
            return await this.courseDatasource.findCourseIdsByOwnerId( id_owner );
        }
        catch( error ){
            throw error;
        }
    }

    async findCourseWithOwnerById( id: string ) : Promise<CourseEntity | null> {
        try{
            const course = await this.courseDatasource.findCourseWithOwnerById(id);
            return course ? CourseEntity.fromObject( course ) : null;
        }
        catch( error ){
            throw error;
        }
    }

    async saveCourse( createCourseDto : CreateCourseDto ) : Promise<CourseEntity> {
        try{
            const courseSaved = await this.courseDatasource.saveCourse( createCourseDto );
            return CourseEntity.fromObject( courseSaved );
        }
        catch( error ){
            throw error;
        }
            
    }

    async updateCourse( updateCourseDto : UpdateCourseDto ) : Promise<CourseEntity> {
        try{
            const courseUpdated = await this.courseDatasource.updateCourse( updateCourseDto );

            return CourseEntity.fromObject(courseUpdated);
        }
        catch( error ){
            throw error;
        }
    }

    async setCourseThumbnail( thumbnailDto : SetCourseThumbnailDto ) : Promise<CourseEntity> {
        try{
            const courseUpdated = await this.courseDatasource.setCourseThumbnail( thumbnailDto );

            return CourseEntity.fromObject(courseUpdated);
        }
        catch( error ){
            throw error;
        }
    }

    async deleteCourse( id: string ) : Promise<boolean> {
        try{
            const removed =  await this.courseDatasource.deleteCourse( id );
    
            return removed;
        }
        catch( error ){
            throw error;
        }
    }
    

}
