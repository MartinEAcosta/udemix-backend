import { ResumeLessonResponseDto } from "../../dtos/enrollment/resume-lesson.response.dto";
import { CustomError } from "../../errors/custom-error";
import { pickResumeLesson } from "../../helpers/pick-resume-lesson";
import { EnrollmentRepository, LessonRepository, ModuleRepository } from "../../repository";

interface FindResumeLessonForEnrollmentUseCase {
    execute ( id_enrollment : string , id_user : string ) : Promise<ResumeLessonResponseDto>;
}

/**
 * Dónde retoma el alumno un curso. Reemplaza a FindNextLessonForEnrollment, que deducía la
 * posición del último elemento de `completed_lessons` y hacía `lesson_number + 1`: con un
 * desmarcado en el medio la lección del hueco quedaba inalcanzable, y sobre un hueco de
 * numeración devolvía 404.
 */
export class FindResumeLessonForEnrollment implements FindResumeLessonForEnrollmentUseCase {

    constructor(
        private readonly enrollmentRepository : EnrollmentRepository,
        private readonly moduleRepository     : ModuleRepository,
        private readonly lessonRepository     : LessonRepository,
    ){ }

    async execute( id_enrollment : string , id_user : string ) : Promise<ResumeLessonResponseDto> {

        const enrollment = await this.enrollmentRepository.findEnrollmentById( id_enrollment );
        if( !enrollment ) throw CustomError.notFound('No se encontró la inscripción asociada al id.');
        if( enrollment.id_user !== id_user ) throw CustomError.unauthorized('No puedes reanudar una inscripción que no te pertenece.');

        // Lista ordenada desde los módulos (unit asc, lesson_number asc). Una lección que no
        // pertenece a ningún módulo no entra: el alumno no la ve, así que no se le puede sugerir.
        const modules = await this.moduleRepository.findModulesByCourseIdPopulated( enrollment.id_course );
        const orderedLessons = modules.flatMap( module => module.lessons );
        if( orderedLessons.length === 0 ) throw CustomError.notFound('El curso no tiene lecciones.');

        const resume = pickResumeLesson( orderedLessons , enrollment.completed_lessons , enrollment.last_lesson );
        if( !resume ) throw CustomError.notFound('El curso no tiene lecciones.');

        const lesson = await this.lessonRepository.findLessonPopulatedById( resume.id );
        if( !lesson ) throw CustomError.notFound('No se encontró la lección a reanudar.');

        return {
            lesson,
            is_course_completed : resume.is_course_completed,
            position : {
                index : resume.index,
                total : orderedLessons.length,
            },
        };
    }

}
