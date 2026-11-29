import { LessonRepository } from "../../repository/lesson-repository";
import { CourseRepository } from "../../repository/course-repository";
import { CustomError } from "../../errors/custom-error";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { UnitOfWork } from "../../services/UnitOfWork";

interface DeleteLessonUseCase {
    execute( id : string , id_user : string ) : Promise<boolean>;
}

export class DeleteLesson implements DeleteLessonUseCase {

    constructor(
        private readonly lessonRepository : LessonRepository,
        private readonly courseRepository : CourseRepository,
        private readonly lessonCommentRepository : LessonCommentRepository,
        private readonly unitOfWork : UnitOfWork,
    ) { }


    async execute( id : string , id_user : string ) : Promise<boolean> {
        const lesson = await this.lessonRepository.findLessonById( id );
        if( !lesson ) throw CustomError.notFound("La lección que intentas eliminar no existe.");

        const course = await this.courseRepository.findCourseById( lesson.id_course );
        if( !course ) throw CustomError.notFound("El curso al que pertenece la lección no existe.");

        if( course.id_owner != id_user ) throw CustomError.unauthorized('No puedes eliminar una lección de un curso que no te pertenece.');

        // Los comentarios no tienen sentido sin su lección: se borran (físicamente) en la misma transacción.
        return this.unitOfWork.startTransaction( async ( ts ) => {
            const hasDeleted = await this.lessonRepository.deleteLesson( id , ts );
            if( hasDeleted ) await this.lessonCommentRepository.deleteCommentsByLessonId( id , ts );

            return hasDeleted;
        });
    }


}