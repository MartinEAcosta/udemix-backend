import { describe, expect, test } from '@jest/globals';
import { Types } from 'mongoose';
import { LessonCommentMapper } from '../../../src/infraestructure/mappers/lesson-comment.mapper';
import { ILessonCommentPopulateModel } from '../../../src/data/mongo/models/lesson-comment.model';

const doc = ( overrides : Partial<ILessonCommentPopulateModel> = {} ) : ILessonCommentPopulateModel => ({
    _id                  : new Types.ObjectId(),
    id_lesson            : new Types.ObjectId(),
    id_course            : new Types.ObjectId(),
    id_author            : { _id : new Types.ObjectId() , first_name : 'Ana' , last_name : 'Pérez' , avatar_url : null , role : 'student' },
    id_parent            : null,
    is_course_owner      : true,
    content              : 'texto original',
    replies_count        : 2,
    has_owner_reply : true,
    edited_at            : new Date( '2026-01-02' ),
    deleted_at           : null,
    created_at           : new Date( '2026-01-01' ),
    updated_at           : new Date( '2026-01-02' ),
    ...overrides,
});

describe('LessonCommentMapper.fromLessonCommentResponse' , () => {

    test('maps a live comment with its author' , () => {
        const source = doc();
        const result = LessonCommentMapper.fromLessonCommentResponse( source );

        expect( result ).toMatchObject({
            id              : source._id.toString(),
            is_deleted      : false,
            content         : 'texto original',
            is_course_owner : true,
            author          : { first_name : 'Ana' , last_name : 'Pérez' , avatar_url : null , role : 'student' },
            replies_count   : 2,
        });
    });

    test('hides content, author and ownership of a deleted comment' , () => {
        const result = LessonCommentMapper.fromLessonCommentResponse( doc({ deleted_at : new Date() }) );

        expect( result.is_deleted ).toBe( true );
        expect( result.content ).toBeNull();
        expect( result.author ).toBeNull();
        expect( result.is_course_owner ).toBe( false );
        expect( result.edited_at ).toBeNull();
        // El hilo sigue siendo navegable.
        expect( result.replies_count ).toBe( 2 );
    });

    test('tolerates an author that no longer exists' , () => {
        expect( LessonCommentMapper.fromLessonCommentResponse( doc({ id_author : null }) ).author ).toBeNull();
    });
});
