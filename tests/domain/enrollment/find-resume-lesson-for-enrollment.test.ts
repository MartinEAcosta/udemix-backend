import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Types } from 'mongoose';
import { FindResumeLessonForEnrollment } from '../../../src/domain/use-cases/enrollment/find-resume-lesson-for-enrollment';

const oid = () => new Types.ObjectId().toString();

describe('FindResumeLessonForEnrollment UseCase' , () => {

    const id_enrollment = oid();
    const id_course     = oid();
    const id_user       = oid();
    const [ l1 , l2 , l3 ] = [ oid() , oid() , oid() ];

    let enrollmentRepository : any;
    let moduleRepository     : any;
    let lessonRepository     : any;
    let useCase              : FindResumeLessonForEnrollment;

    const enrollment = ( props : Record<string, unknown> = {} ) => ({
        id : id_enrollment,
        id_user,
        id_course,
        completed_lessons : [] as string[],
        last_lesson : null,
        ...props,
    });

    // Dos módulos: el primero con las lecciones 1 y 2, el segundo con la 3.
    const modules = [
        { id : oid() , title : 'Introducción' , unit : 1 , lessons : [ { id : l1 , title : 'Bienvenida' , lesson_number : 1 } , { id : l2 , title : 'Setup' , lesson_number : 2 } ] },
        { id : oid() , title : 'Avanzado'     , unit : 2 , lessons : [ { id : l3 , title : 'Deploy' , lesson_number : 3 } ] },
    ];

    beforeEach( () => {
        enrollmentRepository = { findEnrollmentById : jest.fn<any>().mockResolvedValue( enrollment() ) };
        moduleRepository     = { findModulesByCourseIdPopulated : jest.fn<any>().mockResolvedValue( modules ) };
        lessonRepository     = { findLessonPopulatedById : jest.fn<any>().mockImplementation( async ( id : string ) => ({ id , id_course , title : 'x' , lesson_number : 1 }) ) };

        useCase = new FindResumeLessonForEnrollment( enrollmentRepository , moduleRepository , lessonRepository );
    });

    test('404 si la inscripción no existe' , async() => {
        enrollmentRepository.findEnrollmentById.mockResolvedValue( null );
        await expect( useCase.execute( id_enrollment , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('401 si la inscripción es de otro usuario' , async() => {
        await expect( useCase.execute( id_enrollment , oid() ) ).rejects.toMatchObject({ statusCode : 401 });
        expect( moduleRepository.findModulesByCourseIdPopulated ).not.toHaveBeenCalled();
    });

    test('404 si el curso no tiene lecciones en sus módulos' , async() => {
        moduleRepository.findModulesByCourseIdPopulated.mockResolvedValue([ { id : oid() , title : 'Vacío' , unit : 1 , lessons : [] } ]);
        await expect( useCase.execute( id_enrollment , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('404 si el curso no tiene módulos' , async() => {
        moduleRepository.findModulesByCourseIdPopulated.mockResolvedValue([]);
        await expect( useCase.execute( id_enrollment , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('sin lecciones completadas devuelve la primera del curso' , async() => {
        const result = await useCase.execute( id_enrollment , id_user );

        expect( result.lesson.id ).toBe( l1 );
        expect( result.is_course_completed ).toBe( false );
        expect( result.position ).toEqual({ index : 0 , total : 3 });
    });

    test('devuelve la primera pendiente, cruzando el límite de módulo' , async() => {
        enrollmentRepository.findEnrollmentById.mockResolvedValue( enrollment({ completed_lessons : [ l1 , l2 ] , last_lesson : l2 }) );

        const result = await useCase.execute( id_enrollment , id_user );

        expect( result.lesson.id ).toBe( l3 );
        expect( result.position ).toEqual({ index : 2 , total : 3 });
    });

    test('con un hueco por desmarcado devuelve la lección del hueco' , async() => {
        // Completó 1, 2 y 3 y después desmarcó la 2.
        enrollmentRepository.findEnrollmentById.mockResolvedValue( enrollment({ completed_lessons : [ l1 , l3 ] , last_lesson : l3 }) );

        const result = await useCase.execute( id_enrollment , id_user );

        expect( result.lesson.id ).toBe( l2 );
        expect( result.is_course_completed ).toBe( false );
        expect( result.position ).toEqual({ index : 1 , total : 3 });
    });

    test('curso completo devuelve la última lección marcada' , async() => {
        enrollmentRepository.findEnrollmentById.mockResolvedValue( enrollment({ completed_lessons : [ l1 , l2 , l3 ] , last_lesson : l2 }) );

        const result = await useCase.execute( id_enrollment , id_user );

        expect( result.lesson.id ).toBe( l2 );
        expect( result.is_course_completed ).toBe( true );
        expect( result.position ).toEqual({ index : 1 , total : 3 });
    });

    test('curso completo sin last_lesson devuelve la última del curso' , async() => {
        enrollmentRepository.findEnrollmentById.mockResolvedValue( enrollment({ completed_lessons : [ l1 , l2 , l3 ] , last_lesson : null }) );

        const result = await useCase.execute( id_enrollment , id_user );

        expect( result.lesson.id ).toBe( l3 );
        expect( result.is_course_completed ).toBe( true );
    });

    test('una lección completada fuera de los módulos no se sugiere ni completa el curso' , async() => {
        const huerfana = oid();
        enrollmentRepository.findEnrollmentById.mockResolvedValue(
            enrollment({ completed_lessons : [ l1 , l2 , l3 , huerfana ] , last_lesson : huerfana })
        );

        const result = await useCase.execute( id_enrollment , id_user );

        expect( result.lesson.id ).toBe( l3 );
        expect( result.is_course_completed ).toBe( true );
        expect( lessonRepository.findLessonPopulatedById ).toHaveBeenCalledWith( l3 );
    });

    test('404 si la lección elegida ya no existe' , async() => {
        lessonRepository.findLessonPopulatedById.mockResolvedValue( null );
        await expect( useCase.execute( id_enrollment , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });
});
