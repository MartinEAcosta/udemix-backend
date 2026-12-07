import { CourseCurriculumResponseDto, CurriculumModuleDto } from "../../dtos/course/course-curriculum.response.dto";
import { CustomError } from "../../errors/custom-error";
import { calculateEnrollmentProgress } from "../../helpers/enrollment-progress";
import { pickResumeLesson } from "../../helpers/pick-resume-lesson";
import { CourseRepository, EnrollmentRepository, ModuleRepository } from "../../repository";

interface FindCourseCurriculumUseCase {
    execute ( id_course : string , id_user : string , role : string ) : Promise<CourseCurriculumResponseDto>;
}

/**
 * El árbol del curso con el progreso del alumno, en una sola llamada: con esto el front calcula
 * next/prev como índice ±1 sobre `position` y no vuelve a pedir nada para moverse.
 *
 * El orden y el conteo salen de los módulos, igual que `calculateEnrollmentProgress`, y la lección
 * sugerida sale de `pickResumeLesson`, el mismo helper que usa el endpoint de resume: así los dos
 * endpoints nunca sugieren lecciones distintas.
 */
export class FindCourseCurriculum implements FindCourseCurriculumUseCase {

    constructor(
        private readonly courseRepository     : CourseRepository,
        private readonly moduleRepository     : ModuleRepository,
        private readonly enrollmentRepository : EnrollmentRepository,
    ) { }

    async execute ( id_course : string , id_user : string , role : string ) : Promise<CourseCurriculumResponseDto> {

        const course = await this.courseRepository.findCourseById( id_course );
        if( !course ) throw CustomError.notFound('El curso del que buscas el contenido no existe.');

        // Misma regla de acceso que FindAllLessonsFromCourse: dueño, admin o inscripto (401).
        const enrollment = await this.enrollmentRepository.findEnrollmentByUserIdAndCourseId( id_user , id_course );
        const isPrivileged = role === 'admin' || course.id_owner == id_user;
        if( !enrollment && !isPrivileged ) {
            throw CustomError.unauthorized('Debes estar inscrito en el curso para ver este contenido.');
        }

        const modules = await this.moduleRepository.findModulesByCourseIdPopulated( id_course );
        const orderedLessons = modules.flatMap( module => module.lessons );

        const completed = enrollment?.completed_lessons ?? [];
        const { progress , completed_lessons , total , is_course_completed } = calculateEnrollmentProgress(
            completed,
            modules.map( module => ({ lessons : module.lessons.map( lesson => lesson.id ) }) ),
        );

        const resume = pickResumeLesson( orderedLessons , completed , enrollment?.last_lesson ?? null );

        // La posición es el índice en el aplanado, así que se asigna recorriendo en el mismo orden.
        const completedIds = new Set( completed_lessons );
        let position = 0;
        const curriculumModules : CurriculumModuleDto[] = modules.map( module => ({
            id    : module.id,
            title : module.title,
            unit  : module.unit,
            lessons : module.lessons.map( lesson => ({
                id    : lesson.id,
                title : lesson.title,
                lesson_number : lesson.lesson_number,
                is_completed  : completedIds.has( lesson.id ),
                position      : position++,
            })),
        }));

        return {
            id_course       : course.id,
            total_lessons   : total,
            completed_count : completed_lessons.length,
            progress,
            is_course_completed,
            resume_lesson_id : resume?.id ?? null,
            modules : curriculumModules,
        };
    }

}
