import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Types } from 'mongoose';
import { FindCourseCurriculum } from '../../../src/domain/use-cases/course/find-course-curriculum';

const oid = () => new Types.ObjectId().toString();

describe('FindCourseCurriculum UseCase' , () => {

    const id_course = oid();
    const id_owner  = oid();
    const id_user   = oid();
    const [ l1 , l2 , l3 ] = [ oid() , oid() , oid() ];
    const [ m1 , m2 ] = [ oid() , oid() ];

    let courseRepository     : any;
    let moduleRepository     : any;
    let enrollmentRepository : any;
    let useCase              : FindCourseCurriculum;

    const modules = () => [
        { id : m1 , id_course , title : 'Introducción' , unit : 1 , lessons : [ { id : l1 , title : 'Bienvenida' , lesson_number : 1 } , { id : l2 , title : 'Setup' , lesson_number : 2 } ] },
        { id : m2 , id_course , title : 'Avanzado'     , unit : 2 , lessons : [ { id : l3 , title : 'Deploy' , lesson_number : 3 } ] },
    ];

    const enrollment = ( props : Record<string, unknown> = {} ) => ({
        id : oid(),
        id_user,
        id_course,
        completed_lessons : [] as string[],
        last_lesson : null,
        ...props,
    });

    beforeEach( () => {
        courseRepository     = { findCourseById : jest.fn<any>().mockResolvedValue({ id : id_course , id_owner , title : 'Curso' }) };
        moduleRepository     = { findModulesByCourseIdPopulated : jest.fn<any>().mockResolvedValue( modules() ) };
        enrollmentRepository = { findEnrollmentByUserIdAndCourseId : jest.fn<any>().mockResolvedValue( enrollment() ) };

        useCase = new FindCourseCurriculum( courseRepository , moduleRepository , enrollmentRepository );
    });

    test('404 si el curso no existe' , async() => {
        courseRepository.findCourseById.mockResolvedValue( null );
        await expect( useCase.execute( id_course , id_user , 'student' ) ).rejects.toMatchObject({ statusCode : 404 });
    });

    test('401 si el usuario no es dueño, ni admin, ni está inscripto' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( null );
        await expect( useCase.execute( id_course , id_user , 'student' ) ).rejects.toMatchObject({ statusCode : 401 });
    });

    test('el dueño sin inscripción ve el árbol completo sin progreso' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( null );

        const result = await useCase.execute( id_course , id_owner , 'teacher' );

        expect( result.total_lessons ).toBe( 3 );
        expect( result.completed_count ).toBe( 0 );
        expect( result.progress ).toBe( 0 );
        expect( result.is_course_completed ).toBe( false );
        expect( result.resume_lesson_id ).toBe( l1 );
        expect( result.modules.flatMap( m => m.lessons ).every( lesson => lesson.is_completed === false ) ).toBe( true );
    });

    test('un admin sin inscripción también accede' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( null );

        const result = await useCase.execute( id_course , oid() , 'admin' );

        expect( result.modules ).toHaveLength( 2 );
    });

    test('devuelve módulos por unit y lecciones por lesson_number, con position global contigua' , async() => {
        const result = await useCase.execute( id_course , id_user , 'student' );

        expect( result.modules.map( m => m.unit ) ).toEqual([ 1 , 2 ]);
        expect( result.modules.flatMap( m => m.lessons ).map( lesson => lesson.position ) ).toEqual([ 0 , 1 , 2 ]);
        expect( result.modules.flatMap( m => m.lessons ).map( lesson => lesson.id ) ).toEqual([ l1 , l2 , l3 ]);
    });

    test('marca is_completed y calcula el progreso del inscripto' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ l1 ] , last_lesson : l1 }) );

        const result = await useCase.execute( id_course , id_user , 'student' );

        expect( result.completed_count ).toBe( 1 );
        expect( result.progress ).toBe( 33 );
        expect( result.modules[0]!.lessons[0]!.is_completed ).toBe( true );
        expect( result.modules[0]!.lessons[1]!.is_completed ).toBe( false );
        expect( result.resume_lesson_id ).toBe( l2 );
    });

    test('resume_lesson_id apunta al hueco que dejó un desmarcado' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ l1 , l3 ] , last_lesson : l3 }) );

        const result = await useCase.execute( id_course , id_user , 'student' );

        expect( result.resume_lesson_id ).toBe( l2 );
        expect( result.is_course_completed ).toBe( false );
        expect( result.progress ).toBe( 67 );
    });

    test('curso completo: progreso 100 y resume en la última marcada' , async() => {
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ l1 , l2 , l3 ] , last_lesson : l2 }) );

        const result = await useCase.execute( id_course , id_user , 'student' );

        expect( result.progress ).toBe( 100 );
        expect( result.is_course_completed ).toBe( true );
        expect( result.resume_lesson_id ).toBe( l2 );
    });

    test('una lección completada fuera de los módulos no cuenta' , async() => {
        const huerfana = oid();
        enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue( enrollment({ completed_lessons : [ l1 , huerfana ] , last_lesson : huerfana }) );

        const result = await useCase.execute( id_course , id_user , 'student' );

        expect( result.total_lessons ).toBe( 3 );
        expect( result.completed_count ).toBe( 1 );
        expect( result.modules.flatMap( m => m.lessons ).some( lesson => lesson.id === huerfana ) ).toBe( false );
    });

    test('curso sin módulos: 200 con progreso 0 y resume null' , async() => {
        moduleRepository.findModulesByCourseIdPopulated.mockResolvedValue([]);

        const result = await useCase.execute( id_course , id_user , 'student' );

        expect( result.modules ).toEqual([]);
        expect( result.total_lessons ).toBe( 0 );
        expect( result.progress ).toBe( 0 );
        expect( result.resume_lesson_id ).toBeNull();
    });

    test('un módulo sin lecciones se devuelve con lessons vacío y no corta la numeración' , async() => {
        const vacio = { id : oid() , id_course , title : 'En construcción' , unit : 3 , lessons : [] };
        moduleRepository.findModulesByCourseIdPopulated.mockResolvedValue([ ...modules() , vacio ]);

        const result = await useCase.execute( id_course , id_user , 'student' );

        expect( result.modules ).toHaveLength( 3 );
        expect( result.modules[2]!.lessons ).toEqual([]);
        expect( result.total_lessons ).toBe( 3 );
        expect( result.modules.flatMap( m => m.lessons ).map( lesson => lesson.position ) ).toEqual([ 0 , 1 , 2 ]);
    });
});
