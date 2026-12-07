
export interface CurriculumLessonDto {
    id    : string;
    title : string;
    lesson_number : number;
    is_completed  : boolean;
    /** Índice 0-based en la lista aplanada del curso: el front hace next/prev con ±1. */
    position : number;
}

export interface CurriculumModuleDto {
    id    : string;
    title : string;
    unit  : number;
    lessons : CurriculumLessonDto[];
}

export interface CourseCurriculumResponseDto {
    id_course       : string;
    total_lessons   : number;
    completed_count : number;
    progress        : number;
    is_course_completed : boolean;
    /** Misma lección que devuelve GET /api/enrollments/:id/resume. `null` si el curso no tiene lecciones. */
    resume_lesson_id : string | null;
    modules : CurriculumModuleDto[];
}
