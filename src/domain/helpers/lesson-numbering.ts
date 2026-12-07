
/** Primer número de lección de un curso. Base 1: es lo que espera un humano ("Lección 1"). */
export const FIRST_LESSON_NUMBER = 1;

/**
 * Única autoridad del `lesson_number` de una lección nueva. La usan CreateLesson y el seed, que
 * antes numeraban distinto (la API desde 0, el seed desde 1) y dejaban el dato inconsistente.
 *
 * Toma el máximo y no el último elemento, así que no depende de que la lista venga ordenada ni
 * de que la numeración sea contigua (borrar una lección deja huecos y eso es aceptable).
 */
export const nextLessonNumber = ( lessons : { lesson_number : number }[] ) : number => {
    if( lessons.length === 0 ) return FIRST_LESSON_NUMBER;

    const highest = lessons.reduce( ( max , lesson ) => Math.max( max , lesson.lesson_number ) , 0 );

    return Math.max( highest + 1 , FIRST_LESSON_NUMBER );
}
