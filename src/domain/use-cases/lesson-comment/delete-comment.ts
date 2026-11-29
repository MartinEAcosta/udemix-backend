import { CustomError } from "../../errors/custom-error";
import { CourseRepository } from "../../repository/course-repository";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { UnitOfWork } from "../../services/UnitOfWork";
import { CommentActor } from "./resolve-lesson-access";

/**
 * Borrado lógico. Puede borrar el autor; el owner del curso y los admin, como moderación.
 * Si es una respuesta, se recalculan los contadores de la pregunta en la misma transacción.
 */
export class DeleteComment {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly courseRepository        : CourseRepository,
        private readonly unitOfWork              : UnitOfWork,
    ) { }

    async execute( id_comment : string , actor : CommentActor ) : Promise<boolean> {
        const comment = await this.lessonCommentRepository.findCommentById( id_comment );
        if( !comment || comment.isDeleted ) throw CustomError.notFound( 'El comentario que intentas eliminar no existe.' );

        if( comment.id_author !== actor.id && actor.role !== 'admin' ) {
            const course = await this.courseRepository.findCourseById( comment.id_course );
            if( !course || course.id_owner !== actor.id ) {
                throw CustomError.forbidden( 'No tienes permisos para eliminar este comentario.' );
            }
        }

        return this.unitOfWork.startTransaction( async ( ts ) => {
            const deleted = await this.lessonCommentRepository.softDeleteComment( comment.id , ts );
            if( !deleted ) throw CustomError.notFound( 'El comentario que intentas eliminar no existe.' );

            if( comment.id_parent ) await this.lessonCommentRepository.syncThreadStats( comment.id_parent , ts );
            return true;
        });
    }
}
