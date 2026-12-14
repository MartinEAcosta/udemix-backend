import { EntityValidationError } from "../errors/entity-validation-error";

interface CategoryOptions {
    id   : string,
    name : string,
    slug : string,
}

export class CategoryEntity {

    public id   : string;
    public name : string; 
    public slug : string;

    private constructor( options : CategoryOptions ){
        const { id , name , slug } = options;
        this.id  = id;
        this.name = name;
        this.slug = slug;
    }

    static fromObject = ( object: { [ key: string ] : any } ) : CategoryEntity => {
        const { id , name , slug } = object;

        if( !name ) throw new EntityValidationError(
            'CategoryEntity' , 'name' , 'El nombre de la categoria es requerido.' , id );
        if( !slug ) throw new EntityValidationError(
            'CategoryEntity' , 'slug' , 'El slug de la categoria es requerido.' , id );

        return new CategoryEntity( { id , name , slug } ); 
    }
}