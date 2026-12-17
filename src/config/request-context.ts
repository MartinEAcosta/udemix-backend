import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Contexto que acompaña a un request a lo largo de toda su cadena asíncrona, para que
 * cada línea de log sepa de qué request salió. Sin esto, dos requests concurrentes
 * intercalan sus líneas y no hay forma de separarlas.
 *
 * Vive en `config/` y no en `presentation/` porque lo leen los dos extremos: el
 * middleware que lo setea y el `WinstonAdapter` que lo estampa en cada línea. `domain/`
 * no se entera: `LoggerPlugin` no sabe que existen los requests, y por eso el id no es
 * un parámetro de `logger.error( message , meta )` — si lo fuera, cada llamador tendría
 * que acordarse de pasarlo.
 */
export interface RequestContext {
    request_id : string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

/** `undefined` fuera de un request: arranque, apagado, scripts y tests. */
export const currentRequestId = () : string | undefined => {
    return requestContext.getStore()?.request_id;
}
