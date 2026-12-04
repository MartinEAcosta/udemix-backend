import { EnrollmentEntity } from "../../entities/enrollment.entity";
import { UpdateEnrollmentDto } from "../../dtos/enrollment/update-enrollment.dto";
import { CustomError } from "../../errors/custom-error";
import { calculateEnrollmentProgress } from "../../helpers/enrollment-progress";
import { AuthRepository, CourseRepository, EnrollmentRepository, LessonRepository, ModuleRepository } from "../../repository";

interface UnmarkLessonAsCompletedUseCase {
    execute ( id_course : string , id_lesson : string , id_user : string ) : Promise<EnrollmentEntity>;
}

export class UnmarkLessonAsCompleted implements UnmarkLessonAsCompletedUseCase {

    constructor(
        private readonly enrollmentRepository : EnrollmentRepository,
        private readonly courseRepository : CourseRepository,
        private readonly lessonRepository : LessonRepository,
        private readonly moduleRepository : ModuleRepository,
        private readonly userRepository : AuthRepository,
    ) { }

    async execute ( id_course : string , id_lesson : string , id_user : string ) : Promise<EnrollmentEntity> {

        const course = await this.courseRepository.findCourseById( id_course );
        if( !course ) throw CustomError.notFound('El curso que indicas no existe.');

        const lesson = await this.lessonRepository.findLessonById( id_lesson );
        if( !lesson ) throw CustomError.notFound('La lección que quieres desmarcar no existe.');

        if( lesson.id_course != id_course ) throw CustomError.badRequest('La lección no pertenece al curso indicado.');

        const user = await this.userRepository.findUserById( id_user );
        if( !user ) throw CustomError.notFound('El usuario asignado a la inscripción no existe.');

        const enrollment = await this.enrollmentRepository.findEnrollmentByUserIdAndCourseId( id_user , id_course );
        if( !enrollment ) throw CustomError.notFound('No estás inscrito en el curso indicado.');

        if( !enrollment.completed_lessons.includes( id_lesson ) ) {
            throw CustomError.badRequest('La lección no está marcada como completada.');
        }

        const modules = await this.moduleRepository.findModulesByCourseId( id_course );
        const { progress , completed_lessons , total , is_course_completed } = calculateEnrollmentProgress(
            enrollment.completed_lessons.filter( completed => completed !== id_lesson ),
            modules,
        );
        if( total === 0 ) throw CustomError.badRequest('El curso no tiene lecciones para completar.');

        return await this.enrollmentRepository.updateEnrollment(
            UpdateEnrollmentDto.completionUpdate( enrollment.id , {
                progress,
                completed_lessons,
                last_lesson      : this.resolveLastLesson( enrollment , id_lesson , completed_lessons ),
                last_accessed_at : new Date(),
                completed_at     : is_course_completed ? ( enrollment.completed_at ?? new Date() ) : null,
            })
        );
    }

    /**
     * Si la lección desmarcada era el puntero, retrocede a la última que queda completada
     * (null si no queda ninguna). Si no era el puntero, no se mueve: el alumno destildó algo
     * del medio y su última actividad sigue siendo la misma.
     */
    private resolveLastLesson = ( enrollment : EnrollmentEntity , id_lesson : string , completed_lessons : string[] ) : string | null => {
        if( enrollment.last_lesson !== id_lesson ) return enrollment.last_lesson;

        return completed_lessons.length > 0 ? completed_lessons[ completed_lessons.length - 1 ]! : null;
    }

}
