import { CreateLessonDto } from "../dtos/lesson/create-lesson.dto";
import { LessonResponseDto, LessonResponsePopulateDto } from '../dtos/lesson/lesson.response.dto';
import { UpdateLessonDto } from "../dtos/lesson/update-lesson.dto";
import { SetLessonFileDto } from "../dtos/lesson/set-lesson-file.dto";
import { TransactionSession } from "../services/UnitOfWork";


export abstract class LessonDatasource {

    abstract createLesson( lessonRequestDto : CreateLessonDto , ts ?: TransactionSession ) : Promise<LessonResponseDto>;
    abstract updateLesson( lessonRequestDto : UpdateLessonDto ) : Promise<LessonResponseDto>;
    abstract setLessonFile( fileDto : SetLessonFileDto ) : Promise<LessonResponseDto>;
    abstract deleteLesson( id : string , ts ?: TransactionSession ) : Promise<boolean>;
    abstract findAllLessonsByCourseId( id_course : string ) : Promise<LessonResponseDto[]>;
    abstract findAllLessonsPopulatedByCourseId( id_course : string ) : Promise<LessonResponsePopulateDto[]>;
    abstract findLessonById( id : string ) : Promise<LessonResponseDto | null>;
    abstract findLessonPopulatedById( id : string ) : Promise<LessonResponsePopulateDto | null>;
    abstract findLessonByLessonNumber( id_course : string , lesson_number : number ) : Promise<LessonResponsePopulateDto | null>;
    
}