import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Types } from 'mongoose';
import { MarkLessonAsCompleted } from '../../../src/domain/use-cases/enrollment/mark-lesson-as-completed';

const oid = () => new Types.ObjectId().toString();

describe('MarkLessonAsCompleted UseCase' , () => {

    const id_course     = oid();
    const id_user       = oid();
    const id_enrollment = oid();
    const [ l1 , l2 , l3 ] = [ oid() , oid() , oid() ];

    let enrollmentRepository : any;
    let courseRepository     : any;
    let lessonRepository     : any;
    let moduleRepository     : any;
    let authRepository       : any;
    let useCase              : MarkLessonAsCompleted;

    const enrollment = ( props : Record<string, unknown> = {} ) => ({
        id : id_enrollment,
        id_user,
        id_course,
        completed_lessons : [] as string[],
        progress : 0,
        last_lesson : null,
        last_accessed_at : null,
        completed_at : null,
        ...props,
    });

    beforeEach( () => {
        courseRepository = { findCourseById : jest.fn<any>().mockResolvedValue({ id : id_course , id_owner : oid() }) };
        lessonRepository = { findLessonById : jest.fn<any>().mockResolvedValue({ id : l2 , id_course , lesson_number : 2 }) };
        authRepository   = { findUserById : jest.fn<any>().mockResolvedValue({ id : id_user }) };
        moduleRepository = { findModulesByCourseId : jest.fn<any>().mockResolvedValue([ { lessons : [ l1 , l2 , l3 ] } ]) };
        enrollmentRepository = {
            findEnrollmentByUserIdAndCourseId : jest.fn<any>().mockResolvedValue( enrollment() ),
            updateEnrollment : jest.fn<any>().mockImplementation( async ( dto : any ) => dto ),
        };

        useCase = new MarkLessonAsCompleted( enrollmentRepository , courseRepository , lessonRepository ,
                                                moduleRepository , authRepository );
    });

    test('404 si el curso no existe' , async() => {
        courseRepository.findCourseById.mockResolvedValue( null );
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
        expect( enrollmentRepository.updateEnrollment ).not.toHaveBeenCalled();
    });

    test('404 si la lección no existe' , async() => {
        lessonRepository.findLessonById.mockResolvedValue( null );
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('400 si la lección pertenece a otro curso, sin tocar la inscripción' , async() => {
        lessonRepository.findLessonById.mockResolvedValue({ id : l2 , id_course : oid() , lesson_number : 1 });

        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 400 });
        expect( enrollmentRepository.findEnrollmentByUserIdAndCourseId ).not.toHaveBeenCalled();
        expect( enrollmentRepository.updateEnrollment ).not.toHaveBeenCalled();
    });

    test('404 si el usuario no existe' , async() => {
        authRepository.findUserById.mockResolvedValue( null );
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('404 si el usuario no está inscripto en el curso' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( null );
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('400 si la lección ya estaba marcada como completada' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ l2 ] }) );
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 400 });
        expect( enrollmentRepository.updateEnrollment ).not.toHaveBeenCalled();
    });

    test('400 si el curso no tiene lecciones en sus módulos' , async() => {
        moduleRepository.findModulesByCourseId.mockResolvedValue([ { lessons : [] } ]);
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 400 });
        expect( enrollmentRepository.updateEnrollment ).not.toHaveBeenCalled();
    });

    test('marca la lección, recalcula el progreso y mueve el puntero' , async() => {
        const result : any = await useCase.execute( id_course , l2 , id_user );

        expect( result.id ).toBe( id_enrollment );
        expect( result.completed_lessons ).toEqual([ l2 ]);
        expect( result.progress ).toBe( 33 );
        expect( result.last_lesson ).toBe( l2 );
        expect( result.last_accessed_at ).toBeInstanceOf( Date );
        expect( result.completed_at ).toBeNull();
    });

    test('completar la última lección pendiente sella completed_at' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ l1 , l3 ] }) );

        const result : any = await useCase.execute( id_course , l2 , id_user );

        expect( result.progress ).toBe( 100 );
        expect( result.completed_at ).toBeInstanceOf( Date );
    });

    test('una lección completada que ya no está en ningún módulo no se persiste ni cuenta' , async() => {
        const huerfana = oid();
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ huerfana ] }) );

        const result : any = await useCase.execute( id_course , l2 , id_user );

        expect( result.completed_lessons ).toEqual([ l2 ]);
        expect( result.progress ).toBe( 33 );
    });
});
