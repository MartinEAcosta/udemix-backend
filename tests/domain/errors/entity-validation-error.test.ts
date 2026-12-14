import { describe, expect, test } from '@jest/globals';
import { Types } from 'mongoose';

import { EntityValidationError } from '../../../src/domain/errors/entity-validation-error';
import { CustomError } from '../../../src/domain/errors/custom-error';

import { CategoryEntity } from '../../../src/domain/entities/category.entity';
import { CourseEntity } from '../../../src/domain/entities/course.entity';
import { EnrollmentEntity } from '../../../src/domain/entities/enrollment.entity';
import { FileEntity } from '../../../src/domain/entities/file.entity';
import { LessonCommentEntity } from '../../../src/domain/entities/lesson-comment.entity';
import { LessonEntity } from '../../../src/domain/entities/lesson.entity';
import { ModuleEntity } from '../../../src/domain/entities/module.entity';
import { PaymentEntity } from '../../../src/domain/entities/payment.entity';
import { SingleUseTokenEntity } from '../../../src/domain/entities/single-use-token.entity';
import { TeacherRequestEntity } from '../../../src/domain/entities/teacher-request.entity';
import { UserEntity } from '../../../src/domain/entities/user.entity';

const oid = () => new Types.ObjectId().toString();


describe( 'EntityValidationError' , () => {

    test( 'es un Error de verdad: instanceof, stack y message' , () => {
        const error = new EntityValidationError( 'LessonEntity' , 'title' , 'Debes asignar un titulo a la lección.' , 'abc123' );

        expect( error ).toBeInstanceOf( Error );
        expect( error ).toBeInstanceOf( EntityValidationError );
        expect( error.name ).toBe( 'EntityValidationError' );
        expect( error.message ).toBe( 'Debes asignar un titulo a la lección.' );
        expect( typeof error.stack ).toBe( 'string' );
    });

    // Si heredara de CustomError caería en la primera rama de handleError y su message
    // viajaría al cliente, que es exactamente lo que el diseño evita.
    test( 'NO es un CustomError' , () => {
        const error = new EntityValidationError( 'LessonEntity' , 'title' , 'msj' );

        expect( error ).not.toBeInstanceOf( CustomError );
    });

    test( 'source es entidad.campo' , () => {
        expect( new EntityValidationError( 'CourseEntity' , 'price' , 'msj' ).source ).toBe( 'CourseEntity.price' );
    });

    test( 'logLine lleva prefijo, source, id y message' , () => {
        const error = new EntityValidationError( 'CategoryEntity' , 'slug' , 'El slug de la categoria es requerido.' , 'abc123' );

        expect( error.logLine ).toBe(
            '[EntityValidationError] CategoryEntity.slug (id: abc123): El slug de la categoria es requerido.'
        );
    });

    test( 'logLine sin document_id dice desconocido' , () => {
        expect( new EntityValidationError( 'CategoryEntity' , 'slug' , 'msj' ).logLine )
            .toContain( '(id: desconocido)' );
    });
});


/**
 * Una entrada por entidad: un objeto válido y, por cada invariante, el campo que la
 * dispara con el valor que la rompe.
 *
 * El valor que rompe es casi siempre `undefined` porque los chequeos son de presencia.
 * Los que no: `category_ids` (array vacío), `experience_level` y `status` (fuera del
 * enum), `content` (cualquier cosa que no sea string).
 */
const entities = [
    {
        entity : 'CategoryEntity',
        fromObject : CategoryEntity.fromObject,
        valid : () => ({ id : oid() , name : 'Programación' , slug : 'programacion' }),
        cases : [
            { field : 'name' , broken : undefined },
            { field : 'slug' , broken : undefined },
        ],
    },
    {
        entity : 'CourseEntity',
        fromObject : CourseEntity.fromObject,
        valid : () => ({
            id : oid() , title : 'Curso base' , description : 'Descripción base',
            id_category : oid() , category_name : 'Programación' , id_owner : oid() , price : 100,
        }),
        cases : [
            { field : 'title' , broken : undefined },
            { field : 'description' , broken : undefined },
            { field : 'id_owner' , broken : undefined },
            { field : 'id_category' , broken : undefined },
            { field : 'category_name' , broken : undefined },
            { field : 'price' , broken : undefined },
        ],
    },
    {
        entity : 'EnrollmentEntity',
        fromObject : EnrollmentEntity.fromObject,
        valid : () => ({
            id : oid() , id_user : oid() , id_course : oid() ,
            purchaseDate : new Date() , progress : 0 , completed_lessons : [],
        }),
        cases : [
            { field : 'id_user' , broken : undefined },
            { field : 'id_course' , broken : undefined },
        ],
    },
    {
        entity : 'FileEntity',
        fromObject : FileEntity.fromObject,
        valid : () => ({
            id : oid() , public_id : 'folder/abc' , url : 'https://res.cloudinary.com/abc.png',
            folder : 'course' , size : 1024 , extension : 'png' , resource_type : 'image',
        }),
        cases : [
            { field : 'size' , broken : undefined },
        ],
    },
    {
        entity : 'LessonCommentEntity',
        fromObject : LessonCommentEntity.fromObject,
        valid : () => ({
            id : oid() , id_lesson : oid() , id_course : oid() , id_author : oid() ,
            content : '¿Cómo se configura esto?' , created_at : new Date(),
        }),
        cases : [
            { field : 'id' , broken : undefined },
            { field : 'id_lesson' , broken : undefined },
            { field : 'id_course' , broken : undefined },
            { field : 'id_author' , broken : undefined },
            { field : 'content' , broken : undefined },
        ],
    },
    {
        entity : 'LessonEntity',
        fromObject : LessonEntity.fromObject,
        valid : () => ({
            id : oid() , id_course : oid() , id_file : oid() , id_module : oid() ,
            title : 'Bienvenida' , description : 'Intro' , lesson_number : 1 , uploaded_at : new Date(),
        }),
        cases : [
            { field : 'id_course' , broken : undefined },
            { field : 'id_module' , broken : undefined },
            { field : 'title' , broken : undefined },
            { field : 'uploaded_at' , broken : undefined },
        ],
    },
    {
        entity : 'ModuleEntity',
        fromObject : ModuleEntity.fromObject,
        valid : () => ({ id : oid() , title : 'Introducción' , unit : 1 , lessons : [] , id_course : oid() }),
        cases : [
            { field : 'title' , broken : undefined },
            { field : 'unit' , broken : undefined },
            { field : 'id_course' , broken : undefined },
        ],
    },
    {
        entity : 'PaymentEntity',
        fromObject : PaymentEntity.fromObject,
        valid : () => ({
            id : oid() , id_user : oid() , id_courses : [ oid() ] , id_payment : null ,
            amount : 100 , date : new Date() , method : null , status : 'pending',
        }),
        cases : [
            { field : 'id_user' , broken : undefined },
            { field : 'id_courses' , broken : undefined },
            { field : 'amount' , broken : undefined },
            { field : 'date' , broken : undefined },
        ],
    },
    {
        entity : 'SingleUseTokenEntity',
        fromObject : SingleUseTokenEntity.fromObject,
        valid : () => ({
            id : oid() , id_user : oid() , jti : 'uuid-1234' ,
            purpose : 'password_reset' , expires_at : new Date(),
        }),
        cases : [
            { field : 'id_user' , broken : undefined },
            { field : 'jti' , broken : undefined },
            { field : 'purpose' , broken : undefined },
            { field : 'expires_at' , broken : undefined },
        ],
    },
    {
        entity : 'TeacherRequestEntity',
        fromObject : TeacherRequestEntity.fromObject,
        valid : () => ({
            id : oid() , id_user : oid() , status : 'pending' , about_you : 'Doy clases desde 2015.',
            category_ids : [ oid() ] , experience_level : 'teacher' , course_title : 'Angular desde cero',
            course_summary : 'Componentes, servicios y routing.' , created_at : new Date(),
        }),
        cases : [
            { field : 'id_user' , broken : undefined },
            { field : 'about_you' , broken : undefined },
            { field : 'category_ids' , broken : [] },
            { field : 'experience_level' , broken : 'otro' },
            { field : 'course_title' , broken : undefined },
            { field : 'course_summary' , broken : undefined },
            { field : 'created_at' , broken : undefined },
            { field : 'status' , broken : 'invalido' },
        ],
    },
    {
        entity : 'UserEntity',
        fromObject : UserEntity.fromObject,
        valid : () => ({
            id : oid() , first_name : 'Martin' , last_name : 'Acosta' ,
            email : 'martin@udemix.com' , isEmailVerified : true , role : 'student',
        }),
        cases : [
            { field : 'first_name' , broken : undefined },
            { field : 'last_name' , broken : undefined },
            { field : 'email' , broken : undefined },
        ],
    },
];


describe( 'fromObject de las entidades' , () => {

    // Sanidad de las bases: si un objeto "válido" lanzara, los casos de abajo pasarían
    // por el motivo equivocado.
    test.each( entities.map( e => [ e.entity , e ] as const ) )(
        '%s.fromObject no lanza con un documento válido',
        ( _name , { fromObject , valid } ) => {
            expect( () => fromObject( valid() ) ).not.toThrow();
        }
    );

    const all = entities.flatMap( ( { entity , fromObject , valid , cases } ) =>
        cases.map( ( { field , broken } ) => [ `${ entity }.${ field }` , entity , field , broken , fromObject , valid ] as const )
    );

    test( 'hay un caso por cada uno de los 42 throws' , () => {
        expect( all ).toHaveLength( 42 );
    });

    test.each( all )(
        '%s roto lanza EntityValidationError con ese source',
        ( _name , entity , field , broken , fromObject , valid ) => {
            const input : { [ key : string ] : any } = { ...valid() , [ field ] : broken };

            let thrown : unknown;
            try{ fromObject( input ); }
            catch( error ){ thrown = error; }

            expect( thrown ).toBeInstanceOf( EntityValidationError );

            const error = thrown as EntityValidationError;
            expect( error.entity ).toBe( entity );
            expect( error.field ).toBe( field );
            expect( error.source ).toBe( `${ entity }.${ field }` );
            // El id del documento viaja para el log. Vale `undefined` cuando el campo
            // roto ES el id (LessonCommentEntity.id): ahí no hay id que registrar.
            expect( error.document_id ).toBe( input.id );
            expect( error.message.length ).toBeGreaterThan( 0 );
            expect( typeof error.stack ).toBe( 'string' );
        }
    );

    // La regresión que este spec existe para cerrar.
    test( 'ningún fromObject lanza un string pelado' , () => {
        for( const [ _name , _entity , field , broken , fromObject , valid ] of all ){
            let thrown : unknown;
            try{ fromObject( { ...valid() , [ field ] : broken } ); }
            catch( error ){ thrown = error; }

            expect( typeof thrown ).not.toBe( 'string' );
            expect( thrown ).toBeInstanceOf( Error );
        }
    });
});
