import { CourseEntity } from "../../entities/course.entity";
import { LessonEntity } from "../../entities/lesson.entity";
import { CommentAuthorRole } from "../../entities/lesson-comment.entity";
import { CustomError } from "../../errors/custom-error";
import { CourseRepository } from "../../repository/course-repository";
import { EnrollmentRepository } from "../../repository/enrollment-repository";
import { LessonRepository } from "../../repository/lesson-repository";

/** Lo mínimo del usuario autenticado que necesitan los use-cases de comentarios. */
export interface CommentActor {
    id   : string;
    role : string;
}

export interface LessonAccess {
    lesson : LessonEntity;
    course : CourseEntity;
    /** Con qué rol participa el usuario en esta lección. El owner del curso es `instructor` aunque sea admin. */
    role   : CommentAuthorRole;
}

/**
 * Misma regla que FindLessonById para ver una lección (owner del curso, admin o inscripto),
 * pero devolviendo además el rol con el que el usuario participa. Responde 403 (no 401, que
 * es lo que usa FindLessonById) cuando el usuario está autenticado pero no tiene acceso.
 */
export class ResolveLessonAccess {

    constructor(
        private readonly lessonRepository     : LessonRepository,
        private readonly courseRepository     : CourseRepository,
        private readonly enrollmentRepository : EnrollmentRepository,
    ) { }

    async execute( id_lesson : string , actor : CommentActor ) : Promise<LessonAccess> {
        const lesson = await this.lessonRepository.findLessonById( id_lesson );
        if( !lesson ) throw CustomError.notFound( 'No se ha encontrado la lección indicada.' );

        const course = await this.courseRepository.findCourseById( lesson.id_course );
        if( !course ) throw CustomError.notFound( 'El curso al que pertenece la lección no existe.' );

        if( course.id_owner === actor.id ) return { lesson , course , role : 'instructor' };
        if( actor.role === 'admin' ) return { lesson , course , role : 'admin' };

        const enrollment = await this.enrollmentRepository.findEnrollmentByUserIdAndCourseId( actor.id , course.id );
        if( !enrollment ) throw CustomError.forbidden( 'Debes estar inscrito en el curso para participar en los comentarios.' );

        return { lesson , course , role : 'student' };
    }
}
