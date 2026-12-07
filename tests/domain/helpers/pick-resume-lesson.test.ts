import { describe, expect, test } from '@jest/globals';
import { Types } from 'mongoose';
import { pickResumeLesson } from '../../../src/domain/helpers/pick-resume-lesson';

const oid = () => new Types.ObjectId().toString();

describe('pickResumeLesson' , () => {

    const [ l1 , l2 , l3 ] = [ oid() , oid() , oid() ];
    const ordered = [ { id : l1 } , { id : l2 } , { id : l3 } ];

    test('lista vacía → null' , () => {
        expect( pickResumeLesson( [] , [] , null ) ).toBeNull();
        expect( pickResumeLesson( [] , [ l1 ] , l1 ) ).toBeNull();
    });

    test('sin lecciones completadas → la primera de la lista' , () => {
        expect( pickResumeLesson( ordered , [] , null ) ).toEqual(
            { id : l1 , index : 0 , is_course_completed : false }
        );
    });

    test('devuelve la primera pendiente, no la siguiente a la última vista' , () => {
        expect( pickResumeLesson( ordered , [ l1 ] , l1 ) ).toEqual(
            { id : l2 , index : 1 , is_course_completed : false }
        );
    });

    test('el hueco que deja un desmarcado en el medio es la sugerida' , () => {
        // El alumno completó 1, 2 y 3 y después desmarcó la 2.
        expect( pickResumeLesson( ordered , [ l1 , l3 ] , l3 ) ).toEqual(
            { id : l2 , index : 1 , is_course_completed : false }
        );
    });

    test('ignora el orden de completed_lessons: manda el orden del curso' , () => {
        expect( pickResumeLesson( ordered , [ l3 , l1 ] , l1 ) ).toEqual(
            { id : l2 , index : 1 , is_course_completed : false }
        );
    });

    test('curso completo → la última marcada (last_lesson)' , () => {
        expect( pickResumeLesson( ordered , [ l1 , l2 , l3 ] , l2 ) ).toEqual(
            { id : l2 , index : 1 , is_course_completed : true }
        );
    });

    test('curso completo sin last_lesson → la última de la lista' , () => {
        expect( pickResumeLesson( ordered , [ l1 , l2 , l3 ] , null ) ).toEqual(
            { id : l3 , index : 2 , is_course_completed : true }
        );
    });

    test('curso completo con last_lesson que ya no está en el curso → la última de la lista' , () => {
        expect( pickResumeLesson( ordered , [ l1 , l2 , l3 ] , oid() ) ).toEqual(
            { id : l3 , index : 2 , is_course_completed : true }
        );
    });

    test('las completadas que no están en la lista no alcanzan para completar el curso' , () => {
        const huerfana = oid();

        expect( pickResumeLesson( ordered , [ l1 , l2 , huerfana ] , huerfana ) ).toEqual(
            { id : l3 , index : 2 , is_course_completed : false }
        );
    });

    test('un curso de una sola lección, completada' , () => {
        expect( pickResumeLesson( [ { id : l1 } ] , [ l1 ] , l1 ) ).toEqual(
            { id : l1 , index : 0 , is_course_completed : true }
        );
    });
});
