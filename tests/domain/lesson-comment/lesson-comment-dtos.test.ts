import { describe, expect, test } from '@jest/globals';
import { CreateCommentDto } from '../../../src/domain/dtos/lesson-comment/create-comment.dto';
import { UpdateCommentDto } from '../../../src/domain/dtos/lesson-comment/update-comment.dto';
import { LessonCommentFilterDto } from '../../../src/domain/dtos/lesson-comment/lesson-comment-filter.dto';
import { COMMENT_MAX_LENGTH } from '../../../src/domain/dtos/lesson-comment/comment-content';

const VALID_ID = '64b7f0c2a1b2c3d4e5f60718';

describe('CreateCommentDto' , () => {

    test('trims the content and keeps only content and target_id' , () => {
        const [ error , dto ] = CreateCommentDto.create({
            target_id : VALID_ID, content : '  ¿Cómo instalo node?  ',
            id_author : 'otro', author_role : 'instructor', id_course : VALID_ID,
        });

        expect( error ).toBeUndefined();
        expect( dto ).toEqual({ target_id : VALID_ID , content : '¿Cómo instalo node?' });
    });

    test.each([
        [ 'missing' , undefined ],
        [ 'empty' , '' ],
        [ 'whitespace only' , '   ' ],
        [ 'not a string' , 123 ],
        [ 'an array' , [ 'hola' ] ],
    ])( 'rejects content that is %s' , ( _ , content ) => {
        const [ error , dto ] = CreateCommentDto.create({ target_id : VALID_ID , content });
        expect( error ).toBe( 'El comentario no puede estar vacío.' );
        expect( dto ).toBeUndefined();
    });

    test('accepts exactly the max length and rejects one more' , () => {
        expect( CreateCommentDto.create({ target_id : VALID_ID , content : 'a'.repeat( COMMENT_MAX_LENGTH ) })[0] ).toBeUndefined();
        expect( CreateCommentDto.create({ target_id : VALID_ID , content : 'a'.repeat( COMMENT_MAX_LENGTH + 1 ) })[0] )
            .toBe( `El comentario no puede superar los ${ COMMENT_MAX_LENGTH } caracteres.` );
    });

    test('rejects an invalid target id' , () => {
        expect( CreateCommentDto.create({ target_id : 'abc' , content : 'hola' })[0] ).toBe( 'El id indicado no es válido.' );
    });
});

describe('UpdateCommentDto' , () => {

    test('only carries id and content' , () => {
        const [ error , dto ] = UpdateCommentDto.create({ id : VALID_ID , content : ' nuevo ' , id_author : 'x' , deleted_at : null });
        expect( error ).toBeUndefined();
        expect( dto ).toEqual({ id : VALID_ID , content : 'nuevo' });
    });

    test('rejects empty content and invalid ids' , () => {
        expect( UpdateCommentDto.create({ id : VALID_ID , content : '' })[0] ).toBe( 'El comentario no puede estar vacío.' );
        expect( UpdateCommentDto.create({ id : '123' , content : 'hola' })[0] ).toBe( 'El id del comentario no es válido.' );
    });
});

describe('LessonCommentFilterDto' , () => {

    test('defaults to no filter' , () => {
        expect( LessonCommentFilterDto.create({})[1]?.unanswered ).toBeUndefined();
    });

    test('parses unanswered from the query string' , () => {
        expect( LessonCommentFilterDto.create({ unanswered : 'true' })[1]?.unanswered ).toBe( true );
        expect( LessonCommentFilterDto.create({ unanswered : 'false' })[1]?.unanswered ).toBe( false );
    });

    test('rejects anything else' , () => {
        expect( LessonCommentFilterDto.create({ unanswered : 'yes' })[0] ).toBe( 'El filtro unanswered debe ser true o false.' );
    });
});
