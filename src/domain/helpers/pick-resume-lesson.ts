
export interface ResumeLesson {
    id    : string;
    index : number;
    is_course_completed : boolean;
}

/**
 * Qué lección abrir cuando el alumno retoma un curso.
 *
 * `orderedLessons` es el aplanado de los módulos (módulos por `unit`, lecciones por `lesson_number`),
 * así que la decisión es siempre una posición en esa lista y nunca aritmética sobre `lesson_number`:
 * la numeración puede arrancar en 0 o en 1 y tener huecos.
 *
 * Lo usan los dos endpoints de navegación (el resume y el `resume_lesson_id` del curriculum), para
 * que no puedan sugerir lecciones distintas.
 */
export const pickResumeLesson = (
    orderedLessons    : { id : string }[],
    completed_lessons : string[],
    last_lesson       : string | null,
) : ResumeLesson | null => {

    if( orderedLessons.length === 0 ) return null;

    const completed = new Set( completed_lessons );

    // Primera pendiente. Cubre la inscripción nueva (devuelve la primera) y el hueco que deja
    // un desmarcado en el medio: con [1, 3] completadas, la sugerida es la 2.
    const firstPending = orderedLessons.findIndex( lesson => !completed.has( lesson.id ) );
    if( firstPending !== -1 ) {
        return { id : orderedLessons[ firstPending ]!.id , index : firstPending , is_course_completed : false };
    }

    // Curso terminado: se vuelve a la última lección que el alumno marcó, para que repasar
    // no lo mande al principio. Si ese puntero no sirve (null, o apunta a una lección que ya
    // no está en el curso), se cae a la última de la lista.
    const lastLessonIndex = last_lesson ? orderedLessons.findIndex( lesson => lesson.id === last_lesson ) : -1;
    const index = lastLessonIndex !== -1 ? lastLessonIndex : orderedLessons.length - 1;

    return { id : orderedLessons[ index ]!.id , index , is_course_completed : true };
}
