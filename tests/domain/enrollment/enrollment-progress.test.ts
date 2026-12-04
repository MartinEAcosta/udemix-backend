import { describe, expect, test } from '@jest/globals';
import { Types } from 'mongoose';
import { calculateEnrollmentProgress } from '../../../src/domain/helpers/enrollment-progress';
import { ModuleEntity } from '../../../src/domain/entities/module.entity';

const oid = () => new Types.ObjectId().toString();

const moduleWith = ( lessons : string[] ) => ({ lessons } as unknown as ModuleEntity);

describe('calculateEnrollmentProgress' , () => {

    test('cuenta sobre el total de lecciones de todos los módulos' , () => {
        const [ l1 , l2 , l3 , l4 ] = [ oid() , oid() , oid() , oid() ];
        const modules = [ moduleWith([ l1 , l2 ]) , moduleWith([ l3 , l4 ]) ];

        const result = calculateEnrollmentProgress( [ l1 ] , modules );

        expect( result.total ).toBe( 4 );
        expect( result.progress ).toBe( 25 );
        expect( result.completed_lessons ).toEqual([ l1 ]);
        expect( result.is_course_completed ).toBe( false );
    });

    test('is_course_completed cuando las completadas cubren todas las lecciones' , () => {
        const [ l1 , l2 ] = [ oid() , oid() ];
        const result = calculateEnrollmentProgress( [ l2 , l1 ] , [ moduleWith([ l1 , l2 ]) ] );

        expect( result.progress ).toBe( 100 );
        expect( result.is_course_completed ).toBe( true );
    });

    test('descarta las lecciones que ya no pertenecen a ningún módulo' , () => {
        const [ l1 , l2 ] = [ oid() , oid() ];
        const huerfana = oid();

        const result = calculateEnrollmentProgress( [ l1 , huerfana , l2 ] , [ moduleWith([ l1 , l2 ]) ] );

        expect( result.completed_lessons ).toEqual([ l1 , l2 ]);
        expect( result.progress ).toBe( 100 );
        expect( result.is_course_completed ).toBe( true );
    });

    test('conserva el orden original de completed_lessons' , () => {
        const [ l1 , l2 , l3 ] = [ oid() , oid() , oid() ];
        const result = calculateEnrollmentProgress( [ l3 , l1 ] , [ moduleWith([ l1 , l2 , l3 ]) ] );

        expect( result.completed_lessons ).toEqual([ l3 , l1 ]);
    });

    test('un id repetido no infla el progreso' , () => {
        const [ l1 , l2 ] = [ oid() , oid() ];
        const result = calculateEnrollmentProgress( [ l1 , l1 ] , [ moduleWith([ l1 , l2 ]) ] );

        expect( result.completed_lessons ).toEqual([ l1 ]);
        expect( result.progress ).toBe( 50 );
        expect( result.is_course_completed ).toBe( false );
    });

    test('el porcentaje es entero: 1 de 3 es 33' , () => {
        const lessons = [ oid() , oid() , oid() ];
        const result = calculateEnrollmentProgress( [ lessons[0]! ] , [ moduleWith( lessons ) ] );

        expect( result.progress ).toBe( 33 );
    });

    test('el porcentaje es entero: 2 de 3 es 67' , () => {
        const lessons = [ oid() , oid() , oid() ];
        const result = calculateEnrollmentProgress( [ lessons[0]! , lessons[1]! ] , [ moduleWith( lessons ) ] );

        expect( result.progress ).toBe( 67 );
    });

    test('con lecciones pendientes nunca llega a 100' , () => {
        const lessons = Array.from( { length : 200 } , () => oid() );
        const result = calculateEnrollmentProgress( lessons.slice( 0 , 199 ) , [ moduleWith( lessons ) ] );

        expect( result.progress ).toBe( 99 );
        expect( result.is_course_completed ).toBe( false );
    });

    test('curso sin lecciones: progreso 0 y no lanza' , () => {
        const result = calculateEnrollmentProgress( [ oid() ] , [ moduleWith([]) ] );

        expect( result ).toEqual({ progress : 0 , completed_lessons : [] , total : 0 , is_course_completed : false });
    });

    test('curso sin módulos: progreso 0 y no lanza' , () => {
        expect( calculateEnrollmentProgress( [] , [] ) ).toEqual(
            { progress : 0 , completed_lessons : [] , total : 0 , is_course_completed : false }
        );
    });

    test('inscripción sin lecciones completadas' , () => {
        const lessons = [ oid() , oid() ];
        const result = calculateEnrollmentProgress( [] , [ moduleWith( lessons ) ] );

        expect( result.progress ).toBe( 0 );
        expect( result.completed_lessons ).toEqual([]);
        expect( result.is_course_completed ).toBe( false );
    });

    test('la misma lección en dos módulos cuenta una sola vez' , () => {
        const [ l1 , l2 ] = [ oid() , oid() ];
        const result = calculateEnrollmentProgress( [ l1 ] , [ moduleWith([ l1 , l2 ]) , moduleWith([ l1 ]) ] );

        expect( result.total ).toBe( 2 );
        expect( result.progress ).toBe( 50 );
    });
});
