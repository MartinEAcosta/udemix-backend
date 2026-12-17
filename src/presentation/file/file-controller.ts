import { Request, Response } from "express";
import { HandlerResponses } from "../helpers/handler-responses";
import { CustomError } from "../../domain/errors/custom-error";
import { FileRepository } from "../../domain/repository/file-repository";
import { CourseRepository } from "../../domain/repository/course-repository";

import { UploadSingle } from "../../domain/use-cases/file/upload-single";
import { DeleteFile } from "../../domain/use-cases/file/delete-file";
import { FindFileById } from "../../domain/use-cases/file/find-file-by-id";
import { DeleteCourseThumbnail } from "../../domain/use-cases/file/delete-course-thumbnail";
import { UploadFileDto } from "../../domain/dtos/file/file.dto";
import { AuthRepository, LessonRepository } from "../../domain/repository";
import { Folders, isValidFolder } from "../../domain/entities/file.entity";
import { AuthenticatedRequest } from "../middlewares";

export class FileController {

    constructor( 
        private readonly fileRepository : FileRepository, 
        private readonly courseRepository : CourseRepository,
        private readonly lessonRepository : LessonRepository,
        private readonly authRepository : AuthRepository,
        private readonly responses : HandlerResponses,
    ) { }

    public uploadFile = ( req : AuthenticatedRequest , res : Response ) => {
        if( !req.user ){
            return this.responses.handleError( CustomError.unauthorized('No puedes subir archivos si no estas logueado.') , res );
        }
        // Propiedad creada automaticamente por el middleware file-upload.
        // req.files;
        // El middleware ya se encargo de validar que haya un archivo existente.

        if( typeof req.params.id_entity !== 'string' || !req.params.id_entity ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { id_entity } = req.params;

        const file = req.body.files.at(0);
        if( !file ) return this.responses.handleError( CustomError.badRequest('Error inesperado al leer el archivo') , res );
        const [ error , fileToUploadDto] = UploadFileDto.create( {
            size      : file.size,
            data      : file.data,
            mimetype  : file.mimetype,
        });
        if( error ) return this.responses.handleError( CustomError.badRequest( error ), res );

        const folder : Folders | undefined = this.obtainFolder( req , res );
        if( !folder ) return;
        
        new UploadSingle( this.fileRepository , this.courseRepository , this.lessonRepository, this.authRepository )
            .execute( fileToUploadDto! , folder , id_entity , req.user.id , req.user.role )
            .then( success => this.responses.handleSuccess( res , success , 201 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }
    
    public uploadMultipleFiles = ( req : Request , res : Response ) => {
        //TODO : devtalles    
    }

    public obtainFolder = ( req : Request , res : Response ) : Folders | undefined=> {
        if( typeof req.params.folder !== 'string' || !req.params.folder ) {
            this.responses.handleError( CustomError.badRequest('Debes indicar un folder valido.') , res );
            return;
        }

        const { folder } = req.params;
        const fol = folder.toLowerCase();
        if( !isValidFolder( fol ) ){
            this.responses.handleError( CustomError.notFound(`La carpeta ${folder} no es valida`), res );
            return;
        }

        return fol;
    }

    public deleteFile = ( req : AuthenticatedRequest , res : Response )  => {
        if( !req.user ){
            return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para borrar archivos.') , res );
        }

        if( typeof req.params.id_entity !== 'string' || !req.params.id_entity ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id de entidad valido.') , res );
        }

        const folder : Folders | undefined = this.obtainFolder( req , res );
        if( !folder ) return;
        const { id_entity } = req.params;

        new DeleteFile( this.fileRepository , this.courseRepository , this.lessonRepository , this.authRepository )
            .execute( folder , id_entity , req.user.id , req.user.role )
            .then( success => this.responses.handleSuccess( res , success , 200 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }

    public deleteCourseThumbnail = ( req : AuthenticatedRequest , res : Response ) => {
        if( !req.user ){
            return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para borrar archivos.') , res );
        }

        if( typeof req.params.course_id !== 'string' || !req.params.course_id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { course_id } = req.params;

        new DeleteCourseThumbnail( this.fileRepository , this.courseRepository )
            .execute( course_id , req.user.id , req.user.role )
            .then( success => this.responses.handleSuccess( res , success , 200 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }

    public findFileById = ( req : AuthenticatedRequest , res : Response ) => {
        if( !req.user ){
            return this.responses.handleError( CustomError.unauthorized('Debes estar autenticado para ver archivos.') , res );
        }

        if( typeof req.params.id !== 'string' || !req.params.id ) {
            return this.responses.handleError( CustomError.badRequest('Debes indicar un id valido.') , res );
        }
        const { id } = req.params;

        new FindFileById( this.fileRepository )
            .execute( id )
            .then( success => this.responses.handleSuccess( res , success , 200 ))
            .catch( error => { console.log(error); return this.responses.handleError( error , res )});
    }
}