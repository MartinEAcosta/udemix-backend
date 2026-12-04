import { EnrollmentEntity } from "../../entities/enrollment.entity";
import { UpdateEnrollmentDto } from "../../dtos/enrollment/update-enrollment.dto";
import { CustomError } from "../../errors/custom-error";
import { calculateEnrollmentProgress } from "../../helpers/enrollment-progress";
import { AuthRepository, CourseRepository, EnrollmentRepository, LessonRepository, ModuleRepository } from "../../repository";

interface MarkLessonAsCompletedUseCase {
    execute ( id_course : string , id_lesson : string , id_user : string ) : Promise<EnrollmentEntity>;
}

export class MarkLessonAsCompleted implements MarkLessonAsCompletedUseCase {

    constructor(
        private readonly enrollmentRepository : EnrollmentRepository,
        private readonly courseRepository : CourseRepository,
        private readonly lessonRepository : LessonRepository,
        private readonly moduleRepository : ModuleRepository,
        private readonly userRepository : AuthRepository,
    ) { }

    async execute ( id_course : string , id_lesson : string , id_user : string ) : Promise<EnrollmentEntity> {

        const course = await this.courseRepository.findCourseById(id_course);
        if( !course ) throw CustomError.notFound('El curso que indicas no existe.');

        const lesson = await this.lessonRepository.findLessonById( id_lesson );
        if( !lesson ) throw CustomError.notFound('La lección que quieres marcar como completada no existe.');

        // Sin este guard, el id_lesson de un curso ajeno entraba igual en completed_lessons
        // con sólo estar inscripto en el curso que se manda por id_course.
        if( lesson.id_course != id_course ) throw CustomError.badRequest('La lección no pertenece al curso indicado.');

        const user = await this.userRepository.findUserById( id_user );
        if( !user ) throw CustomError.notFound('El usuario asignado a la inscripción no existe.');

        const enrollment = await this.enrollmentRepository.findEnrollmentByUserIdAndCourseId( id_user , id_course );
        if( !enrollment ) throw CustomError.notFound('No estás inscrito en el curso indicado.');

        if( enrollment.completed_lessons.includes( id_lesson ) ) {
            throw CustomError.badRequest('La lección ya ha sido marcada como completada anteriormente.');
        }

        const modules = await this.moduleRepository.findModulesByCourseId( id_course );
        const { progress , completed_lessons , total , is_course_completed } = calculateEnrollmentProgress(
            [ ...enrollment.completed_lessons , id_lesson ],
            modules,
        );
        // El helper no lanza: el curso sin lecciones es un error sólo en el camino de escritura.
        if( total === 0 ) throw CustomError.badRequest('El curso no tiene lecciones para completar.');

        return await this.enrollmentRepository.updateEnrollment(
            UpdateEnrollmentDto.completionUpdate( enrollment.id , {
                progress,
                completed_lessons,
                last_lesson      : id_lesson,
                last_accessed_at : new Date(),
                completed_at     : is_course_completed ? new Date() : null,
            })
        );
    }

}
