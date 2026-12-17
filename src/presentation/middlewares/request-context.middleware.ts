import { NextFunction, Request, Response } from "express";
import { randomUUID } from 'node:crypto';

import { requestContext } from "../../config/request-context";

/**
 * Forma de id, no contenido: el valor llega de afuera y termina en el log, así que uno
 * con saltos de línea partiría una línea de log en dos, y uno de 10KB inflaría cada
 * línea del request.
 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

const isSafeRequestId = ( value : string | undefined ) : value is string =>
    typeof value === 'string' && SAFE_REQUEST_ID.test( value );


export class RequestContextMiddleware {

    /**
     * Abre el contexto del request. Va primero en la cadena, antes que cualquier otro
     * middleware, para que todo lo que pase después —incluido `handleError`— pueda
     * estampar el `request_id`.
     */
    assignRequestId = ( req : Request , res : Response , next : NextFunction ) => {
        const incoming = req.header('x-request-id');

        // Se respeta el header del cliente cuando tiene forma de id, para poder seguir
        // una traza que venga de otro servicio o del front; si no, se genera.
        const request_id = isSafeRequestId( incoming ) ? incoming : randomUUID();

        // Devuelto al cliente para que pueda citarlo al reportar un error.
        res.setHeader( 'x-request-id' , request_id );

        requestContext.run( { request_id } , () => next() );
    }
}
