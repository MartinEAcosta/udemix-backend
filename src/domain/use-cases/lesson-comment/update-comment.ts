import { LessonCommentResponseDto } from "../../dtos/lesson-comment/lesson-comment.response.dto";
import { UpdateCommentDto } from "../../dtos/lesson-comment/update-comment.dto";
import { CustomError } from "../../errors/custom-error";
import { LessonCommentRepository } from "../../repository/lesson-comment-repository";
import { CommentActor } from "./resolve-lesson-access";

/** Sólo el autor edita, y sólo el contenido. Un comentario borrado no se puede editar. */
export class UpdateComment {

    constructor(
        private readonly lessonCommentRepository : LessonCommentRepository,
    ) { }

    async execute( updateCommentDto : UpdateCommentDto , actor : CommentActor ) : Promise<LessonCommentResponseDto> {
        const comment = await this.lessonCommentRepository.findCommentById( updateCommentDto.id );
        if( !comment || comment.isDeleted ) throw CustomError.notFound( 'El comentario que intentas editar no existe.' );
        if( comment.id_author !== actor.id ) throw CustomError.forbidden( 'Sólo el autor puede editar este comentario.' );

        const updated = await this.lessonCommentRepository.updateCommentContent( updateCommentDto );
        // Se borró entre la lectura y la escritura.
        if( !updated ) throw CustomError.notFound( 'El comentario que intentas editar no existe.' );

        const response = await this.lessonCommentRepository.findCommentResponseById( updated.id );
        if( !response ) throw CustomError.notFound( 'El comentario que intentas editar no existe.' );

        return response;
    }
}
