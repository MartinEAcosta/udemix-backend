import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { CustomError } from '../../../src/domain/errors/custom-error';
import { LessonCommentEntity } from '../../../src/domain/entities/lesson-comment.entity';
import { CreateCommentDto } from '../../../src/domain/dtos/lesson-comment/create-comment.dto';
import { UpdateCommentDto } from '../../../src/domain/dtos/lesson-comment/update-comment.dto';
import { PaginationDto } from '../../../src/domain/dtos/shared/pagination.dto';
import { LessonCommentFilterDto } from '../../../src/domain/dtos/lesson-comment/lesson-comment-filter.dto';
import { CourseRepository } from '../../../src/domain/repository/course-repository';
import { EnrollmentRepository } from '../../../src/domain/repository/enrollment-repository';
import { LessonRepository } from '../../../src/domain/repository/lesson-repository';
import { LessonCommentRepository } from '../../../src/domain/repository/lesson-comment-repository';
import { UnitOfWork } from '../../../src/domain/services/UnitOfWork';
import { Actor, LessonAccessPolicy } from '../../../src/domain/policies/lesson-access-policy';
import { CreateQuestion } from '../../../src/domain/use-cases/lesson-comment/create-question';
import { ReplyToComment } from '../../../src/domain/use-cases/lesson-comment/reply-to-comment';
import { UpdateComment } from '../../../src/domain/use-cases/lesson-comment/update-comment';
import { DeleteComment } from '../../../src/domain/use-cases/lesson-comment/delete-comment';
import { FindCommentReplies } from '../../../src/domain/use-cases/lesson-comment/find-comment-replies';
import { FindLessonQuestions } from '../../../src/domain/use-cases/lesson-comment/find-lesson-questions';
import { FindPendingQuestions } from '../../../src/domain/use-cases/lesson-comment/find-pending-questions';
import { DeleteLesson } from '../../../src/domain/use-cases/lesson/delete-lesson';

const LESSON_ID  = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const COURSE_ID  = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const ROOT_ID    = 'cccccccccccccccccccccccc';
const REPLY_ID   = 'dddddddddddddddddddddddd';
const OWNER_ID   = 'owner';
const STUDENT_ID = 'student';

const owner    : Actor = { id : OWNER_ID , role : 'teacher' };
const student  : Actor = { id : STUDENT_ID , role : 'student' };
const admin    : Actor = { id : 'admin' , role : 'admin' };
const outsider : Actor = { id : 'outsider' , role : 'student' };
const otherStudent : Actor = { id : 'other-student' , role : 'student' };

const lesson = { id : LESSON_ID , id_course : COURSE_ID };
const course = { id : COURSE_ID , id_owner : OWNER_ID };

const comment = ( overrides : Record<string, any> = {} ) => LessonCommentEntity.fromObject({
    id : ROOT_ID , id_lesson : LESSON_ID , id_course : COURSE_ID , id_author : STUDENT_ID ,
    id_parent : null , is_course_owner : false , content : 'pregunta' , replies_count : 0 ,
    has_owner_reply : false , edited_at : null , deleted_at : null , created_at : new Date() ,
    ...overrides,
});

const expectError = async ( promise : Promise<unknown> , statusCode : number ) => {
    const error = await promise.then( () => null , e => e );
    expect( error ).toBeInstanceOf( CustomError );
    expect( error.statusCode ).toBe( statusCode );
};

describe('Lesson comment use-cases' , () => {

    let lessonRepository     : jest.Mocked<Pick<LessonRepository, 'findLessonById' | 'deleteLesson'>>;
    let courseRepository     : jest.Mocked<Pick<CourseRepository, 'findCourseById' | 'findCourseIdsByOwnerId'>>;
    let enrollmentRepository : jest.Mocked<Pick<EnrollmentRepository, 'findEnrollmentByUserIdAndCourseId'>>;
    let commentRepository    : jest.Mocked<Pick<LessonCommentRepository,
                                    'createComment' | 'findCommentById' | 'findCommentResponseById' | 'findQuestionsByLessonId' |
                                    'findRepliesByParentId' | 'findPendingQuestionsByCourseIds' | 'updateCommentContent' |
                                    'softDeleteComment' | 'syncThreadStats' | 'deleteCommentsByLessonId'>>;
    let unitOfWork : UnitOfWork;
    const ts = { commit : jest.fn<any>() , abort : jest.fn<any>() , getSession : () => 'session' };

    const policy = () => new LessonAccessPolicy(
        lessonRepository as unknown as LessonRepository,
        courseRepository as unknown as CourseRepository,
        enrollmentRepository as unknown as EnrollmentRepository,
    );
    const repos = () => [ commentRepository as unknown as LessonCommentRepository , policy() ] as const;

    beforeEach( () => {
        lessonRepository = { findLessonById : jest.fn<any>().mockResolvedValue( lesson ) , deleteLesson : jest.fn<any>() };
        courseRepository = { findCourseById : jest.fn<any>().mockResolvedValue( course ) , findCourseIdsByOwnerId : jest.fn<any>() };
        enrollmentRepository = { findEnrollmentByUserIdAndCourseId : jest.fn<any>().mockResolvedValue( null ) };
        commentRepository = {
            createComment                   : jest.fn<any>(),
            findCommentById                 : jest.fn<any>(),
            findCommentResponseById         : jest.fn<any>().mockResolvedValue({ id : 'response' }),
            findQuestionsByLessonId         : jest.fn<any>().mockResolvedValue({ items : [] , total : 0 }),
            findRepliesByParentId           : jest.fn<any>().mockResolvedValue({ items : [] , total : 0 }),
            findPendingQuestionsByCourseIds : jest.fn<any>().mockResolvedValue({ items : [] , total : 0 }),
            updateCommentContent            : jest.fn<any>(),
            softDeleteComment               : jest.fn<any>().mockResolvedValue( true ),
            syncThreadStats                 : jest.fn<any>().mockResolvedValue( undefined ),
            deleteCommentsByLessonId        : jest.fn<any>().mockResolvedValue( 3 ),
        };
        unitOfWork = { startTransaction : ( operations : any ) => operations( ts ) } as UnitOfWork;
    });

    describe('LessonAccessPolicy' , () => {

        const build = () => ({ execute : ( id : string , actor : Actor ) => policy().assertCanParticipate( id , actor ) });

        test('the course owner participates as owner, without an enrollment' , async () => {
            await expect( build().execute( LESSON_ID , owner ) ).resolves.toMatchObject({ is_course_owner : true });
            expect( enrollmentRepository.findEnrollmentByUserIdAndCourseId ).not.toHaveBeenCalled();
        });

        test('an owner who is also admin is still the owner' , async () => {
            await expect( build().execute( LESSON_ID , { id : OWNER_ID , role : 'admin' } ) ).resolves.toMatchObject({ is_course_owner : true });
        });

        test('an admin participates without an enrollment, not as owner' , async () => {
            await expect( build().execute( LESSON_ID , admin ) ).resolves.toMatchObject({ is_course_owner : false });
            expect( enrollmentRepository.findEnrollmentByUserIdAndCourseId ).not.toHaveBeenCalled();
        });

        test('an enrolled user participates, not as owner' , async () => {
            enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue({ id : 'enrollment' } as any );
            await expect( build().execute( LESSON_ID , student ) ).resolves.toMatchObject({ is_course_owner : false });
            expect( enrollmentRepository.findEnrollmentByUserIdAndCourseId ).toHaveBeenCalledWith( STUDENT_ID , COURSE_ID );
        });

        test('a teacher enrolled in someone else\'s course is not the owner' , async () => {
            enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue({ id : 'enrollment' } as any );
            await expect( build().execute( LESSON_ID , { id : 'other-teacher' , role : 'teacher' } ) ).resolves.toMatchObject({ is_course_owner : false });
        });

        test('a user who is not enrolled gets 403' , async () => {
            await expectError( build().execute( LESSON_ID , outsider ) , 403 );
        });

        test('a missing lesson or course gets 404' , async () => {
            lessonRepository.findLessonById.mockResolvedValueOnce( null );
            await expectError( build().execute( LESSON_ID , owner ) , 404 );

            courseRepository.findCourseById.mockResolvedValueOnce( null );
            await expectError( build().execute( LESSON_ID , owner ) , 404 );
        });
    });

    describe('FindLessonQuestions' , () => {

        test('checks access before listing' , async () => {
            const filter = LessonCommentFilterDto.create({})[1]!;
            const pagination = PaginationDto.create({})[1]!;

            await expectError( new FindLessonQuestions( ...repos() ).execute( LESSON_ID , outsider , filter , pagination ) , 403 );
            expect( commentRepository.findQuestionsByLessonId ).not.toHaveBeenCalled();

            await new FindLessonQuestions( ...repos() ).execute( LESSON_ID , owner , filter , pagination );
            expect( commentRepository.findQuestionsByLessonId ).toHaveBeenCalledWith( LESSON_ID , filter , pagination );
        });
    });

    describe('CreateQuestion' , () => {

        const dto = () => CreateCommentDto.create({ target_id : LESSON_ID , content : '¿Duda?' })[1]!;

        test('stamps lesson, course, author and ownership on the server' , async () => {
            enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue({ id : 'enrollment' } as any );
            commentRepository.createComment.mockResolvedValue( comment() );

            await expect( new CreateQuestion( ...repos() ).execute( dto() , student ) ).resolves.toEqual({ id : 'response' });

            expect( commentRepository.createComment ).toHaveBeenCalledWith({
                id_lesson : LESSON_ID , id_course : COURSE_ID , id_author : STUDENT_ID ,
                id_parent : null , is_course_owner : false , content : '¿Duda?',
            });
        });

        test('a user who is not enrolled cannot ask' , async () => {
            await expectError( new CreateQuestion( ...repos() ).execute( dto() , outsider ) , 403 );
            expect( commentRepository.createComment ).not.toHaveBeenCalled();
        });
    });

    describe('ReplyToComment' , () => {

        const build = () => new ReplyToComment( ...repos() , unitOfWork );
        const dto = ( target_id = ROOT_ID ) => CreateCommentDto.create({ target_id , content : 'Respuesta' })[1]!;

        test('the owner reply is marked as owner and the thread stats are synced in the same transaction' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment() );
            commentRepository.createComment.mockResolvedValue( comment({ id : REPLY_ID , id_parent : ROOT_ID }) );

            await build().execute( dto() , owner );

            expect( commentRepository.createComment ).toHaveBeenCalledWith({
                id_lesson : LESSON_ID , id_course : COURSE_ID , id_author : OWNER_ID ,
                id_parent : ROOT_ID , is_course_owner : true , content : 'Respuesta',
            } , ts );
            expect( commentRepository.syncThreadStats ).toHaveBeenCalledWith( ROOT_ID , ts );
        });

        test('other enrolled students can reply too' , async () => {
            enrollmentRepository.findEnrollmentByUserIdAndCourseId.mockResolvedValue({ id : 'enrollment' } as any );
            commentRepository.findCommentById.mockResolvedValue( comment() );
            commentRepository.createComment.mockResolvedValue( comment({ id : REPLY_ID , id_parent : ROOT_ID }) );

            await build().execute( dto() , otherStudent );
            expect( commentRepository.createComment.mock.calls[0][0].is_course_owner ).toBe( false );
        });

        test('cannot reply to a reply (one level only)' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment({ id : REPLY_ID , id_parent : ROOT_ID }) );
            await expectError( build().execute( dto( REPLY_ID ) , owner ) , 400 );
            expect( commentRepository.createComment ).not.toHaveBeenCalled();
        });

        test('cannot reply to a deleted question' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment({ deleted_at : new Date() }) );
            await expectError( build().execute( dto() , owner ) , 400 );
        });

        test('a missing question gets 404 and a non-enrolled user gets 403' , async () => {
            commentRepository.findCommentById.mockResolvedValueOnce( null );
            await expectError( build().execute( dto() , owner ) , 404 );

            commentRepository.findCommentById.mockResolvedValueOnce( comment() );
            await expectError( build().execute( dto() , outsider ) , 403 );
            expect( commentRepository.createComment ).not.toHaveBeenCalled();
        });
    });

    describe('UpdateComment' , () => {

        const build = () => new UpdateComment( commentRepository as unknown as LessonCommentRepository );
        const dto = () => UpdateCommentDto.create({ id : ROOT_ID , content : 'editado' })[1]!;

        test('the author can edit' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment() );
            commentRepository.updateCommentContent.mockResolvedValue( comment({ content : 'editado' }) );

            await expect( build().execute( dto() , student ) ).resolves.toEqual({ id : 'response' });
            expect( commentRepository.updateCommentContent ).toHaveBeenCalledWith( dto() );
        });

        test('nobody else can edit, not even the owner or an admin' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment() );
            await expectError( build().execute( dto() , owner ) , 403 );
            await expectError( build().execute( dto() , admin ) , 403 );
            expect( commentRepository.updateCommentContent ).not.toHaveBeenCalled();
        });

        test('a deleted comment cannot be edited' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment({ deleted_at : new Date() }) );
            await expectError( build().execute( dto() , student ) , 404 );
        });
    });

    describe('DeleteComment' , () => {

        const build = () => new DeleteComment(
            commentRepository as unknown as LessonCommentRepository,
            courseRepository as unknown as CourseRepository,
            unitOfWork,
        );

        test.each([
            [ 'the author' , student ],
            [ 'the course owner' , owner ],
            [ 'an admin' , admin ],
        ])( '%s can delete' , async ( _ , actor ) => {
            commentRepository.findCommentById.mockResolvedValue( comment() );
            await expect( build().execute( ROOT_ID , actor ) ).resolves.toBe( true );
            expect( commentRepository.softDeleteComment ).toHaveBeenCalledWith( ROOT_ID , ts );
        });

        test('another student cannot delete' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment() );
            await expectError( build().execute( ROOT_ID , otherStudent ) , 403 );
            expect( commentRepository.softDeleteComment ).not.toHaveBeenCalled();
        });

        test('deleting a reply re-syncs the question stats; deleting a question does not' , async () => {
            commentRepository.findCommentById.mockResolvedValueOnce( comment({ id : REPLY_ID , id_parent : ROOT_ID }) );
            await build().execute( REPLY_ID , student );
            expect( commentRepository.syncThreadStats ).toHaveBeenCalledWith( ROOT_ID , ts );

            commentRepository.syncThreadStats.mockClear();
            commentRepository.findCommentById.mockResolvedValueOnce( comment() );
            await build().execute( ROOT_ID , student );
            expect( commentRepository.syncThreadStats ).not.toHaveBeenCalled();
        });

        test('an already deleted comment gets 404' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment({ deleted_at : new Date() }) );
            await expectError( build().execute( ROOT_ID , student ) , 404 );
        });
    });

    describe('FindCommentReplies' , () => {

        const pagination = () => PaginationDto.create({})[1]!;

        test('lists the replies of a question the user can see' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment({ replies_count : 2 }) );
            await new FindCommentReplies( ...repos() ).execute( ROOT_ID , owner , pagination() );
            expect( commentRepository.findRepliesByParentId ).toHaveBeenCalledWith( ROOT_ID , pagination() );
        });

        test('a deleted question with replies is still navigable; without replies it is 404' , async () => {
            commentRepository.findCommentById.mockResolvedValueOnce( comment({ deleted_at : new Date() , replies_count : 1 }) );
            await new FindCommentReplies( ...repos() ).execute( ROOT_ID , owner , pagination() );

            commentRepository.findCommentById.mockResolvedValueOnce( comment({ deleted_at : new Date() , replies_count : 0 }) );
            await expectError( new FindCommentReplies( ...repos() ).execute( ROOT_ID , owner , pagination() ) , 404 );
        });

        test('a reply has no replies' , async () => {
            commentRepository.findCommentById.mockResolvedValue( comment({ id : REPLY_ID , id_parent : ROOT_ID }) );
            await expectError( new FindCommentReplies( ...repos() ).execute( REPLY_ID , owner , pagination() ) , 400 );
        });
    });

    describe('FindPendingQuestions' , () => {

        test('looks up questions only in the courses the user owns' , async () => {
            courseRepository.findCourseIdsByOwnerId.mockResolvedValue([ COURSE_ID ]);
            const pagination = PaginationDto.create({})[1]!;

            await new FindPendingQuestions(
                commentRepository as unknown as LessonCommentRepository,
                courseRepository as unknown as CourseRepository,
            ).execute( owner , pagination );

            expect( courseRepository.findCourseIdsByOwnerId ).toHaveBeenCalledWith( OWNER_ID );
            expect( commentRepository.findPendingQuestionsByCourseIds ).toHaveBeenCalledWith([ COURSE_ID ] , pagination );
        });
    });

    describe('DeleteLesson cascade' , () => {

        const build = () => new DeleteLesson(
            lessonRepository as unknown as LessonRepository,
            courseRepository as unknown as CourseRepository,
            commentRepository as unknown as LessonCommentRepository,
            unitOfWork,
        );

        test('deletes the lesson comments in the same transaction' , async () => {
            lessonRepository.deleteLesson.mockResolvedValue( true );
            await expect( build().execute( LESSON_ID , OWNER_ID ) ).resolves.toBe( true );

            expect( lessonRepository.deleteLesson ).toHaveBeenCalledWith( LESSON_ID , ts );
            expect( commentRepository.deleteCommentsByLessonId ).toHaveBeenCalledWith( LESSON_ID , ts );
        });

        test('does not touch comments if the lesson was not deleted' , async () => {
            lessonRepository.deleteLesson.mockResolvedValue( false );
            await expect( build().execute( LESSON_ID , OWNER_ID ) ).resolves.toBe( false );
            expect( commentRepository.deleteCommentsByLessonId ).not.toHaveBeenCalled();
        });
    });
});
