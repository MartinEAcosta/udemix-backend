import { Response } from "express";
import { CustomError } from "../../domain/errors/custom-error";
import { EntityValidationError } from "../../domain/errors/entity-validation-error";
import { AuthSuccessResponseDto } from "../../domain/dtos/auth/auth.responses.dto";


export class HandlerResponses {

    /**
     * Único punto de traducción de un error a HTTP, y por lo tanto el único lugar que
     * decide qué información sale del server. Agregar una clave acá es exponerla:
     * tiene que ser una decisión consciente, no un descuido.
     */
    static handleError = ( error : unknown , res : Response) => {
        if( error instanceof CustomError ) {
            return res.status( error.statusCode ).json({
                ok: false,
                status : error.statusCode,
                error: error.message,
            });
        }

        // Documento persistido que viola una invariante de dominio. Es un bug de datos,
        // no un error del cliente, así que el status es 500 y el `message` se queda en
        // el log: lo único que viaja es `source`, que es un nombre de clase y un nombre
        // de campo del esquema —no un dato de nadie—.
        if( error instanceof EntityValidationError ) {
            console.error( error.logLine , error.stack );

            return res.status(500).json({
                ok: false,
                status: 500,
                error: 'Internal Server Error',
                source: error.source,
            });
        }

        console.error( error );
        return res.status(500).json({
            ok: false,
            status: 500,
            error: 'Internal Server Error',
        });
    }

    static handleSuccess = ( res : Response , data : unknown , statusCode : number = 200  ) => {
        return res.status(statusCode).json({
            ok   : true,
            data : data,
        });
    }

    static handleAuthSuccess = ( res : Response , authResponse : AuthSuccessResponseDto , statusCode : number = 200 ) => {
        return res.status(statusCode).json({
            ok: true,
            user: authResponse.user,
            token: authResponse.token,
        });
    }
}