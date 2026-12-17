import { jest } from '@jest/globals';

import { LoggerPlugin, LogMeta } from '../../src/domain/services';


export type FakeLogger = {
    [ K in 'log' | 'error' | 'warn' | 'info' | 'debug' ] : jest.Mock<( message : string , meta ?: LogMeta ) => void>;
};

/**
 * Doble del contrato de dominio, no de winston: los tests afirman qué se loguea
 * —`message` y campos—, no cómo lo serializa el adapter.
 */
export const fakeLogger = () : FakeLogger & LoggerPlugin => ({
    log   : jest.fn< ( message : string , meta ?: LogMeta ) => void >(),
    error : jest.fn< ( message : string , meta ?: LogMeta ) => void >(),
    warn  : jest.fn< ( message : string , meta ?: LogMeta ) => void >(),
    info  : jest.fn< ( message : string , meta ?: LogMeta ) => void >(),
    debug : jest.fn< ( message : string , meta ?: LogMeta ) => void >(),
}) as FakeLogger & LoggerPlugin;
