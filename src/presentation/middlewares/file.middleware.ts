import { NextFunction, Request, Response } from "express";
import { CustomError } from "../../domain/errors/custom-error";
import { HandlerResponses } from "../helpers/handler-responses";

export class FileMiddleware {

    constructor(
        private readonly responses : HandlerResponses,
    ) { }

    // Utilizado para el estandarizado de respuesta, dado que Clodinary retorna un objeto cuando se sube un solo archivo y
    // un array cuando se se suben varios arhivos.
     containFiles = ( req : Request , res: Response , next : NextFunction )  => {
        if (!req.body) req.body = {};

        if( !req.files || Object.keys(req.files).length === 0 ) {
            return this.responses.handleError( CustomError.badRequest('No se han seleccionado archivos.') , res );
        }

        // `req.files` se indexa por nombre del campo del form, y el contrato con el
        // controlador es el campo `files`: `uploadFile` hace `req.body.files.at(0)`.
        // Leer otra clave acá dejaba el array anidado cuando venía más de un archivo.
        const uploaded = req.files.files;
        if( !uploaded ) {
            return this.responses.handleError( CustomError.badRequest('Los archivos deben enviarse en el campo "files".') , res );
        }

        req.body.files = Array.isArray( uploaded ) ? uploaded : [ uploaded ];

        next();
    }


}
