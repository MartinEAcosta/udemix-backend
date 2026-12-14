import { CourseOwnerResponseDto } from "../dtos/course/course.responses";
import { EntityValidationError } from "../errors/entity-validation-error";

interface CourseEntityOptions {
    id : string;
    title : string ;
    description : string;
    id_category : string;
    category_name : string;
    thumbnail_url ?: string;
    id_file ?: string;
    id_owner : string;
    price : number;
    capacity ?: number;
    current_enrolled ?: number;
    owner ?: CourseOwnerResponseDto | null;
}


export class CourseEntity {
    public id : string;
    public title : string;
    public description : string;
    public id_category : string;
    public category_name : string;
    public thumbnail_url : string | null;
    public id_file  : string | null;
    public id_owner : string;
    public price : number;
    public capacity ?: number;
    public current_enrolled : number;
    public spots_remaining : number | null;
    /**
     * Projection de sólo lectura del profesor dueño del curso (nombre + avatar), resuelta por
     * $lookup. Como spots_remaining, nunca se persiste en el documento del curso.
     * null cuando el curso no se leyó por un camino que traiga el owner, o cuando ya no existe.
     */
    public owner : CourseOwnerResponseDto | null;


    /** Cupo disponible. null = ilimitado. Nunca se persiste: se deriva de capacity y current_enrolled. */
    static calculateSpotsRemaining = ( capacity ?: number | null , current_enrolled ?: number | null ) : number | null => {
        if( capacity === null || capacity === undefined ) return null;
        return Math.max( 0 , capacity - ( current_enrolled ?? 0 ) );
    }


    private constructor ( options : CourseEntityOptions){
        const { id , title , description , id_category , category_name , thumbnail_url, id_file, id_owner , price , capacity , current_enrolled , owner } = options;
        this.id = id;       
        this.title = title;
        this.description = description;
        this.id_category = id_category;
        this.category_name = category_name;
        this.thumbnail_url = thumbnail_url ?? null;
        this.id_file = id_file ?? null;
        this.id_owner = id_owner;
        this.price = price;
        this.capacity = capacity;
        this.current_enrolled = current_enrolled ?? 0;
        this.spots_remaining = CourseEntity.calculateSpotsRemaining( this.capacity , this.current_enrolled );
        this.owner = owner ?? null;
    }


    static fromObject = ( object: { [ key: string ] : any } ): CourseEntity => {
        const { id , title, description, id_category, category_name, thumbnail_url, id_file,
                 id_owner , price , capacity = undefined , current_enrolled = 0 , owner = null } = object;

        if( !title ) throw new EntityValidationError(
            'CourseEntity' , 'title' , 'El titulo es requerido.' , id );
        if( !description ) throw new EntityValidationError(
            'CourseEntity' , 'description' , 'La descripción es requerida.' , id );
        if( !id_owner ) throw new EntityValidationError(
            'CourseEntity' , 'id_owner' , 'El creador del curso es requerido.' , id );
        if( !id_category ) throw new EntityValidationError(
            'CourseEntity' , 'id_category' , 'La categoría es requerida.' , id );
        if( !category_name ) throw new EntityValidationError(
            'CourseEntity' , 'category_name' , 'El nombre de la categoría es requerido.' , id );
        if( price === null || price === undefined ) throw new EntityValidationError(
            'CourseEntity' , 'price' , 'El precio es requerido.' , id );
    
        return new CourseEntity(
            { 
                id ,
                title,
                description,
                id_category,
                category_name, 
                thumbnail_url,
                id_file, 
                id_owner, 
                price,
                capacity,
                current_enrolled,
                owner,
            }
        );
    }


}