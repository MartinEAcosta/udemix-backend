import { Response } from "express";
import { CustomError } from "../../domain/errors/custom-error";
import { EntityValidationError } from "../../domain/errors/entity-validation-error";
import { AuthSuccessResponseDto } from "../../domain/dtos/auth/auth.responses.dto";
import { LoggerPlugin } from "../../domain/services";


export class HandlerResponses {

    constructor ( private readonly logger : LoggerPlugin ) { }

    /**
     * Único punto de traducción de un error a HTTP, y por lo tanto el único lugar que
     * decide qué información sale del server. Agregar una clave acá es exponerla:
     * tiene que ser una decisión consciente, no un descuido.
     *
     * Las dos ramas de 500 mandan exactamente el mismo body. La rama de
     * `EntityValidationError` existe sólo para enriquecer el log: la entidad, el campo
     * y el `_id` del documento roto son lo que hace falta para encontrarlo, y nada de
     * eso viaja al cliente.
     */
    handleError = ( error : unknown , res : Response ) => {
        if( error instanceof CustomError ) {
            return res.status( error.statusCode ).json({
                ok     : false,
                status : error.statusCode,
                error  : error.message,
            });
        }

        if( error instanceof EntityValidationError ) {
            this.logger.error( error.message , {
                source      : error.source,
                document_id : String( error.document_id ?? 'desconocido' ),
                stack       : error.stack,
            });
        } else {
            this.logger.error( 'Error no controlado' , {
                stack : error instanceof Error ? error.stack : String( error ),
            });
        }

        return res.status( 500 ).json({
            ok     : false,
            status : 500,
            error  : 'Internal Server Error',
        });
    }

    handleSuccess = ( res : Response , data : unknown , statusCode : number = 200  ) => {
        return res.status(statusCode).json({
            ok   : true,
            data : data,
        });
    }

    handleAuthSuccess = ( res : Response , authResponse : AuthSuccessResponseDto , statusCode : number = 200 ) => {
        return res.status(statusCode).json({
            ok: true,
            user: authResponse.user,
            token: authResponse.token,
        });
    }
}
