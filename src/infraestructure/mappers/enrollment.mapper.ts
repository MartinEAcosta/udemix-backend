import { IEnrollmentDetailedModel, IEnrollmentModel } from "../../data";
import { EnrollmentDetailedResponseDTO, EnrollmentResponseDTO } from "../../domain/dtos/enrollment/enrollment.response.dto";

export class EnrollmentMapper {

    static fromEnrollmentResponseDTO = ( enrollmentDoc : IEnrollmentModel ) : EnrollmentResponseDTO => {
        return {
            id : enrollmentDoc._id.toString(),
            id_user : enrollmentDoc.id_user.toString(),
            id_course : enrollmentDoc.id_course.toString(),
            purchaseDate : enrollmentDoc.purchaseDate,
            progress : enrollmentDoc.progress ?? 0,
            last_lesson : enrollmentDoc.last_lesson ? enrollmentDoc.last_lesson.toString() : null,
            last_accessed_at: enrollmentDoc.last_accessed_at ?? null,
            completed_lessons : enrollmentDoc.completed_lessons.map( id_lesson => id_lesson.toString() ) ?? [],
            // null explícito, no undefined: "no completado" tiene que verse en la respuesta,
            // porque el estado de completitud ahora se apaga al desmarcar una lección.
            completed_at : enrollmentDoc.completed_at ?? null,
        }
    }

    static fromEnrollmentDetailedResponseDTO = ( enrollmentDoc : IEnrollmentDetailedModel ) : EnrollmentDetailedResponseDTO => {
        return {
            id : enrollmentDoc._id.toString(),
            id_user : enrollmentDoc.id_user.toString(),
            course : {
                _id : enrollmentDoc.id_course._id.toString(),
                title : enrollmentDoc.id_course.title,
                id_owner : enrollmentDoc.id_course.id_owner.toString(),
                thumbnail_url : enrollmentDoc.id_course.thumbnail_url,
            },
            purchaseDate : enrollmentDoc.purchaseDate,
            progress : enrollmentDoc.progress ?? 0,
            completed_lessons : enrollmentDoc.completed_lessons.map( id_lesson => id_lesson.toString() ) ?? [],
        }
    }
}
