import { LessonResponsePopulateDto } from "../lesson/lesson.response.dto";

export interface ResumeLessonResponseDto {
    lesson : LessonResponsePopulateDto;
    is_course_completed : boolean;
    /** Posición de la lección en la lista aplanada del curso, para que el front se ubique sin recalcular. */
    position : {
        index : number;
        total : number;
    };
}
