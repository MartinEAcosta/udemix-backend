import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { ResetPassword } from '../../../src/domain/use-cases/auth/reset-password';
import { ValidateEmail } from '../../../src/domain/use-cases/auth/validate-email';
import { SingleTokenUseIsValid } from '../../../src/domain/use-cases/auth/single-token-use-is-valid';
import { ResetPasswordDto } from '../../../src/domain/dtos/auth/reset-password.dto';
import { AuthRepository } from '../../../src/domain/repository/auth-repository';
import { SingleUseTokenRepository } from '../../../src/domain/repository/single-use-token-repository';
import { TokenManager } from '../../../src/domain/services/TokenManager';
import { Encrypter } from '../../../src/domain/services/Encrypter';
import { CustomError } from '../../../src/domain/errors/custom-error';

const INVALID_TOKEN_MSG = 'El token no es valido o ya fue utilizado.';

const tokenRow = ( purpose : string ) => ({
    id : 'token-id', id_user : 'user-id', jti : 'jti-1', purpose, expires_at : new Date( Date.now() + 60_000 ),
});

const user = ( overrides : Record<string, any> = {} ) => ({
    id : 'user-id', email : 'test@test.com', isEmailVerified : false, ...overrides,
});

const expectUnauthorized = async ( promise : Promise<unknown> ) => {
    const error = await promise.then( () => null , e => e );
    expect( error ).toBeInstanceOf( CustomError );
    expect( error.statusCode ).toBe( 401 );
    expect( error.message ).toBe( INVALID_TOKEN_MSG );
};

describe('Single-use token use-cases' , () => {

    let authRepository  : jest.Mocked<Pick<AuthRepository, 'findUserByEmail' | 'updateUserPassword' | 'updateUser'>>;
    let tokenRepository : jest.Mocked<Pick<SingleUseTokenRepository, 'findValidByJti' | 'claim'>>;
    let tokenManager    : jest.Mocked<Pick<TokenManager, 'validateToken'>>;
    let encrypter       : jest.Mocked<Pick<Encrypter, 'hash'>>;

    beforeEach( () => {
        authRepository = {
            findUserByEmail    : jest.fn<any>(),
            updateUserPassword : jest.fn<any>(),
            updateUser         : jest.fn<any>(),
        };
        tokenRepository = {
            findValidByJti : jest.fn<any>(),
            claim          : jest.fn<any>(),
        };
        tokenManager = { validateToken : jest.fn<any>() };
        encrypter    = { hash : jest.fn<any>() };
    });

    describe('ResetPassword' , () => {

        const build = () => new ResetPassword(
            authRepository as unknown as AuthRepository,
            tokenRepository as unknown as SingleUseTokenRepository,
            tokenManager as unknown as TokenManager,
            encrypter as unknown as Encrypter,
        );
        const dto = () => ResetPasswordDto.create({ token : 'jwt', password : 'newpass123' })[1]!;

        test('claims the token before writing the new password' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com', jti : 'jti-1' });
            tokenRepository.claim.mockResolvedValue( tokenRow('password_reset') as any );
            authRepository.findUserByEmail.mockResolvedValue( user() as any );
            encrypter.hash.mockResolvedValue( 'hashed' as never );
            authRepository.updateUserPassword.mockResolvedValue( user() as any );

            await expect( build().execute( dto() ) ).resolves.toBe( true );

            expect( tokenRepository.claim ).toHaveBeenCalledWith( 'jti-1' , 'password_reset' );
            expect( authRepository.updateUserPassword ).toHaveBeenCalledWith( 'user-id' , 'hashed' );
            expect( tokenRepository.claim.mock.invocationCallOrder[0] )
                .toBeLessThan( authRepository.updateUserPassword.mock.invocationCallOrder[0] );
        });

        test('rejects an invalid or expired JWT' , async () => {
            tokenManager.validateToken.mockResolvedValue( null as any );
            await expectUnauthorized( build().execute( dto() ) );
            expect( tokenRepository.claim ).not.toHaveBeenCalled();
        });

        test('rejects a payload without jti' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com' } as any );
            await expectUnauthorized( build().execute( dto() ) );
            expect( tokenRepository.claim ).not.toHaveBeenCalled();
        });

        test('rejects a token already claimed and never writes' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com', jti : 'jti-1' });
            tokenRepository.claim.mockResolvedValue( null );

            await expectUnauthorized( build().execute( dto() ) );
            expect( authRepository.updateUserPassword ).not.toHaveBeenCalled();
        });

        test('only one of two concurrent redemptions succeeds' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com', jti : 'jti-1' });
            // Simula el findOneAndDelete atómico: solo la primera llamada recibe la fila.
            tokenRepository.claim
                .mockResolvedValueOnce( tokenRow('password_reset') as any )
                .mockResolvedValueOnce( null );
            authRepository.findUserByEmail.mockResolvedValue( user() as any );
            encrypter.hash.mockResolvedValue( 'hashed' as never );
            authRepository.updateUserPassword.mockResolvedValue( user() as any );

            const results = await Promise.allSettled([ build().execute( dto() ) , build().execute( dto() ) ]);

            expect( results.filter( r => r.status === 'fulfilled' ) ).toHaveLength( 1 );
            expect( results.filter( r => r.status === 'rejected' ) ).toHaveLength( 1 );
            expect( authRepository.updateUserPassword ).toHaveBeenCalledTimes( 1 );
        });

        test('returns 404 when no user matches the email' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com', jti : 'jti-1' });
            tokenRepository.claim.mockResolvedValue( tokenRow('password_reset') as any );
            authRepository.findUserByEmail.mockResolvedValue( null as any );

            await expect( build().execute( dto() ) ).rejects.toMatchObject({ statusCode : 404 });
            expect( authRepository.updateUserPassword ).not.toHaveBeenCalled();
        });

    });

    describe('ValidateEmail' , () => {

        const build = () => new ValidateEmail(
            authRepository as unknown as AuthRepository,
            tokenManager as unknown as TokenManager,
            tokenRepository as unknown as SingleUseTokenRepository,
        );

        beforeEach( () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com', jti : 'jti-1' });
            tokenRepository.findValidByJti.mockResolvedValue( tokenRow('email_verification') as any );
        });

        test('claims the token before marking the email as verified' , async () => {
            authRepository.findUserByEmail.mockResolvedValue( user() as any );
            tokenRepository.claim.mockResolvedValue( tokenRow('email_verification') as any );
            authRepository.updateUser.mockResolvedValue( user({ isEmailVerified : true }) as any );

            await expect( build().execute( 'jwt' ) ).resolves.toBe( true );

            expect( tokenRepository.claim ).toHaveBeenCalledWith( 'jti-1' , 'email_verification' );
            expect( authRepository.updateUser ).toHaveBeenCalledWith(
                expect.objectContaining({ id : 'user-id', isEmailVerified : true })
            );
            expect( tokenRepository.claim.mock.invocationCallOrder[0] )
                .toBeLessThan( authRepository.updateUser.mock.invocationCallOrder[0] );
        });

        test('rejects an invalid JWT' , async () => {
            tokenManager.validateToken.mockResolvedValue( null as any );
            await expectUnauthorized( build().execute( 'jwt' ) );
        });

        test('rejects a payload without jti' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com' } as any );
            await expectUnauthorized( build().execute( 'jwt' ) );
        });

        test('rejects a token that no longer exists' , async () => {
            tokenRepository.findValidByJti.mockResolvedValue( null );
            await expectUnauthorized( build().execute( 'jwt' ) );
            expect( tokenRepository.claim ).not.toHaveBeenCalled();
        });

        test('rejects with 400 and keeps the token when the user is already verified' , async () => {
            authRepository.findUserByEmail.mockResolvedValue( user({ isEmailVerified : true }) as any );

            await expect( build().execute( 'jwt' ) ).rejects.toMatchObject({ statusCode : 400 });
            expect( tokenRepository.claim ).not.toHaveBeenCalled();
            expect( authRepository.updateUser ).not.toHaveBeenCalled();
        });

        test('loses the race when another request claimed the token first' , async () => {
            authRepository.findUserByEmail.mockResolvedValue( user() as any );
            tokenRepository.claim.mockResolvedValue( null );

            await expectUnauthorized( build().execute( 'jwt' ) );
            expect( authRepository.updateUser ).not.toHaveBeenCalled();
        });

    });

    describe('SingleTokenUseIsValid' , () => {

        const build = () => new SingleTokenUseIsValid(
            tokenManager as unknown as TokenManager,
            tokenRepository as unknown as SingleUseTokenRepository,
        );

        test('is true when the JWT is valid and the row exists, and never claims' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com', jti : 'jti-1' });
            tokenRepository.findValidByJti.mockResolvedValue( tokenRow('password_reset') as any );

            await expect( build().execute( 'jwt' , 'password_reset' ) ).resolves.toBe( true );
            expect( tokenRepository.findValidByJti ).toHaveBeenCalledWith( 'jti-1' , 'password_reset' );
            expect( tokenRepository.claim ).not.toHaveBeenCalled();
        });

        test('is false when the row was already used' , async () => {
            tokenManager.validateToken.mockResolvedValue({ email : 'test@test.com', jti : 'jti-1' });
            tokenRepository.findValidByJti.mockResolvedValue( null );

            await expect( build().execute( 'jwt' , 'password_reset' ) ).resolves.toBe( false );
        });

        test('is false for an invalid JWT or a payload without jti' , async () => {
            tokenManager.validateToken.mockResolvedValueOnce( null as any );
            await expect( build().execute( 'jwt' , 'password_reset' ) ).resolves.toBe( false );

            tokenManager.validateToken.mockResolvedValueOnce({ email : 'test@test.com' } as any );
            await expect( build().execute( 'jwt' , 'password_reset' ) ).resolves.toBe( false );

            expect( tokenRepository.findValidByJti ).not.toHaveBeenCalled();
        });

    });

});
