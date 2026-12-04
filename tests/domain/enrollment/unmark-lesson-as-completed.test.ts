import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Types } from 'mongoose';
import { UnmarkLessonAsCompleted } from '../../../src/domain/use-cases/enrollment/unmark-lesson-as-completed';

const oid = () => new Types.ObjectId().toString();

describe('UnmarkLessonAsCompleted UseCase' , () => {

    const id_course     = oid();
    const id_user       = oid();
    const id_enrollment = oid();
    const [ l1 , l2 , l3 ] = [ oid() , oid() , oid() ];

    let enrollmentRepository : any;
    let courseRepository     : any;
    let lessonRepository     : any;
    let moduleRepository     : any;
    let authRepository       : any;
    let useCase              : UnmarkLessonAsCompleted;

    const enrollment = ( props : Record<string, unknown> = {} ) => ({
        id : id_enrollment,
        id_user,
        id_course,
        completed_lessons : [ l1 , l2 , l3 ],
        progress : 100,
        last_lesson : l3,
        last_accessed_at : new Date( '2026-11-01T10:00:00.000Z' ),
        completed_at : new Date( '2026-11-01T10:00:00.000Z' ),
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

        useCase = new UnmarkLessonAsCompleted( enrollmentRepository , courseRepository , lessonRepository ,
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
        lessonRepository.findLessonById.mockResolvedValue({ id : l2 , id_course : oid() , lesson_number : 2 });

        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 400 });
        expect( enrollmentRepository.findEnrollmentByUserIdAndCourseId ).not.toHaveBeenCalled();
        expect( enrollmentRepository.updateEnrollment ).not.toHaveBeenCalled();
    });

    test('404 si el usuario no está inscripto en el curso' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( null );
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('400 si la lección no estaba marcada como completada' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ l1 ] , last_lesson : l1 , completed_at : null , progress : 33 }) );

        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 400 });
        expect( enrollmentRepository.updateEnrollment ).not.toHaveBeenCalled();
    });

    test('saca la lección del array, baja el progreso y limpia completed_at' , async() => {
        const result : any = await useCase.execute( id_course , l2 , id_user );

        expect( result.completed_lessons ).toEqual([ l1 , l3 ]);
        expect( result.progress ).toBe( 67 );
        expect( result.completed_at ).toBeNull();
        expect( result.last_accessed_at ).toBeInstanceOf( Date );
    });

    test('no mueve last_lesson si la desmarcada no era el puntero' , async() => {
        const result : any = await useCase.execute( id_course , l2 , id_user );

        expect( result.last_lesson ).toBe( l3 );
    });

    test('retrocede last_lesson a la última que queda cuando se desmarca el puntero' , async() => {
        lessonRepository.findLessonById.mockResolvedValue({ id : l3 , id_course , lesson_number : 3 });

        const result : any = await useCase.execute( id_course , l3 , id_user );

        expect( result.completed_lessons ).toEqual([ l1 , l2 ]);
        expect( result.last_lesson ).toBe( l2 );
    });

    test('last_lesson queda en null si no queda ninguna lección completada' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue(
            enrollment({ completed_lessons : [ l2 ] , last_lesson : l2 , progress : 33 , completed_at : null })
        );

        const result : any = await useCase.execute( id_course , l2 , id_user );

        expect( result.completed_lessons ).toEqual([]);
        expect( result.progress ).toBe( 0 );
        expect( result.last_lesson ).toBeNull();
    });

    test('400 si el curso no tiene lecciones en sus módulos' , async() => {
        moduleRepository.findModulesByCourseId.mockResolvedValue([]);
        await expect( useCase.execute( id_course , l2 , id_user ) ).rejects.toMatchObject({ statusCode : 400 });
    });

    test('la inscripción que se actualiza es la del usuario autenticado' , async() => {
        await useCase.execute( id_course , l2 , id_user );

        expect( enrollmentRepository.findEnrollmentByUserIdAndCourseId ).toHaveBeenCalledWith( id_user , id_course );
        expect( enrollmentRepository.updateEnrollment ).toHaveBeenCalledWith( expect.objectContaining({ id : id_enrollment }) );
    });
});
