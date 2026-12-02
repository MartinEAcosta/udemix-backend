import { CourseEntity } from "../entities/course.entity";
import { LessonEntity } from "../entities/lesson.entity";
import { UserRole } from "../entities/user.entity";
import { CustomError } from "../errors/custom-error";
import { CourseRepository } from "../repository/course-repository";
import { EnrollmentRepository } from "../repository/enrollment-repository";
import { LessonRepository } from "../repository/lesson-repository";

/** Lo mínimo del usuario autenticado que necesitan las reglas de acceso. */
export interface Actor {
    id   : string;
    role : UserRole;
}

export interface LessonAccess {
    lesson          : LessonEntity;
    course          : CourseEntity;
    /** true si el usuario es el owner del curso de la lección (aunque además sea admin). */
    is_course_owner : boolean;
}

/**
 * Regla de dominio "¿quién puede participar en una lección?": el owner del curso, un admin o
 * un usuario inscripto. Es la misma regla que FindLessonById, pero responde 403 (no 401) a
 * un usuario autenticado sin acceso.
 *
 * No es un use-case: no orquesta nada, sólo decide acceso. Se inyecta por constructor en los
 * use-cases que la necesitan (ver dependency-container), así la dependencia queda explícita.
 */
export class LessonAccessPolicy {

    constructor(
        private readonly lessonRepository     : LessonRepository,
        private readonly courseRepository     : CourseRepository,
        private readonly enrollmentRepository : EnrollmentRepository,
    ) { }

    async assertCanParticipate( id_lesson : string , actor : Actor ) : Promise<LessonAccess> {
        const lesson = await this.lessonRepository.findLessonById( id_lesson );
        if( !lesson ) throw CustomError.notFound( 'No se ha encontrado la lección indicada.' );

        const course = await this.courseRepository.findCourseById( lesson.id_course );
        if( !course ) throw CustomError.notFound( 'El curso al que pertenece la lección no existe.' );

        if( course.id_owner === actor.id ) return { lesson , course , is_course_owner : true };
        if( actor.role === 'admin' ) return { lesson , course , is_course_owner : false };

        const enrollment = await this.enrollmentRepository.findEnrollmentByUserIdAndCourseId( actor.id , course.id );
        if( !enrollment ) throw CustomError.forbidden( 'Debes estar inscrito en el curso para participar en los comentarios.' );

        return { lesson , course , is_course_owner : false };
    }
}
