
/** Lo único que el cálculo necesita de un módulo: los ids de sus lecciones. */
export interface ModuleLessons {
    lessons : string[];
}

export interface EnrollmentProgress {
    progress          : number;
    /** `completed_lessons` filtrado: sólo las lecciones que siguen perteneciendo a un módulo del curso. */
    completed_lessons : string[];
    /** Total de lecciones del curso según sus módulos. */
    total             : number;
    is_course_completed : boolean;
}

/**
 * Única fuente de verdad del progreso de una inscripción.
 *
 * El total y el orden salen de los módulos del curso no de la colección de lecciones: una lección
 * que no pertenece a ningún módulo es invisible para el alumno, así que no cuenta ni se persiste.
 * Intersectar en lugar de contar a ciegas es lo que reemplaza al viejo `Math.min( 100 , … )`, que
 * tapaba el síntoma de las lecciones huérfanas en vez de descartarlas.
 *
 * No lanza con un curso sin lecciones (`total === 0`): devuelve progreso 0. El 400 lo tiran los
 * use-cases de escritura, porque la lectura del curriculum necesita responder un curso vacío.
 */
export const calculateEnrollmentProgress = ( completed_lessons : string[] , modules : ModuleLessons[] ) : EnrollmentProgress => {

    const courseLessons = new Set( modules.flatMap( module => module.lessons ) );
    const total = courseLessons.size;

    if( total === 0 ) {
        return { progress : 0 , completed_lessons : [] , total : 0 , is_course_completed : false };
    }

    // Set de salida además de filtrar: un id repetido en el array no puede inflar el progreso.
    const seen = new Set<string>();
    const filtered = completed_lessons.filter( id_lesson => {
        if( !courseLessons.has( id_lesson ) || seen.has( id_lesson ) ) return false;
        seen.add( id_lesson );
        return true;
    });

    const is_course_completed = filtered.length === total;

    // Porcentaje entero. El techo de 99 evita el caso molesto de un curso que muestra 100%
    // con lecciones pendientes (199/200 = 99.5): el 100 queda reservado al curso completo.
    const progress = is_course_completed
                        ? 100
                        : Math.min( 99 , Math.round( ( filtered.length / total ) * 100 ) );

    return {
        progress,
        completed_lessons : filtered,
        total,
        is_course_completed,
    };
}
