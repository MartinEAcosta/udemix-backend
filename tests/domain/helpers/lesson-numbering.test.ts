import { describe, expect, test } from '@jest/globals';
import { FIRST_LESSON_NUMBER, nextLessonNumber } from '../../../src/domain/helpers/lesson-numbering';
import { parsePositiveInteger } from '../../../src/domain/helpers/number-parsers';
import { UpdateLessonDto } from '../../../src/domain/dtos/lesson/update-lesson.dto';
import { Types } from 'mongoose';

describe('nextLessonNumber' , () => {

    test('un curso sin lecciones arranca en 1' , () => {
        expect( nextLessonNumber( [] ) ).toBe( 1 );
        expect( FIRST_LESSON_NUMBER ).toBe( 1 );
    });

    test('sigue al máximo, no al último elemento del array' , () => {
        expect( nextLessonNumber([ { lesson_number : 1 } , { lesson_number : 5 } , { lesson_number : 3 } ]) ).toBe( 6 );
    });

    test('tolera huecos en la numeración (lección borrada)' , () => {
        expect( nextLessonNumber([ { lesson_number : 1 } , { lesson_number : 4 } ]) ).toBe( 5 );
    });

    test('un curso con lecciones base 0 (creadas antes de este spec) sigue desde el máximo' , () => {
        expect( nextLessonNumber([ { lesson_number : 0 } , { lesson_number : 1 } ]) ).toBe( 2 );
    });

    test('un curso cuya única lección es la 0 no vuelve a numerar 1 por debajo' , () => {
        expect( nextLessonNumber([ { lesson_number : 0 } ]) ).toBe( 1 );
    });
});

describe('parsePositiveInteger' , () => {

    test('acepta enteros >= 1, en número y en string' , () => {
        expect( parsePositiveInteger( 1 ) ).toBe( 1 );
        expect( parsePositiveInteger( '7' ) ).toBe( 7 );
    });

    test('rechaza 0, negativos, decimales y lo que isNaN deja pasar' , () => {
        [ 0 , '0' , -1 , 1.5 , '' , '   ' , true , [] , {} , null , undefined ].forEach( value => {
            expect( parsePositiveInteger( value ) ).toBeUndefined();
        });
    });
});

describe('UpdateLessonDto.create — lesson_number' , () => {

    const id = new Types.ObjectId().toString();

    test('acepta un lesson_number >= 1' , () => {
        const [ error , dto ] = UpdateLessonDto.create({ id , lesson_number : 3 });

        expect( error ).toBeUndefined();
        expect( dto!.lesson_number ).toBe( 3 );
    });

    test('rechaza lesson_number 0' , () => {
        const [ error , dto ] = UpdateLessonDto.create({ id , lesson_number : 0 });

        expect( error ).toBe('El número de lección debe ser un entero mayor o igual a 1.');
        expect( dto ).toBeUndefined();
    });
});
