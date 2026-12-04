export interface CompletionUpdateOptions {
    progress          : number;
    completed_lessons : string[];
    last_lesson       : string | null;
    last_accessed_at  : Date;
    completed_at      : Date | null;
}

export class UpdateEnrollmentDto {

    private constructor(
        public readonly id                 : string,
        public readonly progress          ?: number,
        public readonly completed_lessons ?: string[],
        public readonly last_lesson       ?: string | null,
        public readonly last_accessed_at  ?: Date,
        public readonly completed_at      ?: Date | null,
    ) { }

    /** Uso interno (MarkLessonAsCompleted / UnmarkLessonAsCompleted). */
    static completionUpdate = ( id : string , options : CompletionUpdateOptions ) : UpdateEnrollmentDto => {
        const { progress , completed_lessons , last_lesson , last_accessed_at , completed_at } = options;

        return new UpdateEnrollmentDto( id , progress , completed_lessons , last_lesson , last_accessed_at , completed_at );
    }
}
