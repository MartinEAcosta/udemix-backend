import { EntityValidationError } from "../errors/entity-validation-error";

/** Única definición de los roles de usuario. `user.model` y las reglas de acceso la importan de acá. */
export const USER_ROLES = [ 'student' , 'teacher' , 'admin' ] as const;
export type UserRole = typeof USER_ROLES[number];

export interface UserEntityOptions {
    id : string,
    first_name : string,
    last_name : string,
    email : string,
    isEmailVerified : boolean,
    role : UserRole;
    password ?: string | null,
    balance ?: number,
    id_file ?: string,
    avatar_url ?: string | null,
}

export class UserEntity {
    public id : string;
    public first_name : string;
    public last_name : string;
    public email : string;
    public isEmailVerified : boolean;
    public role : UserRole;
    public password : string | null;
    public balance : number;
    public id_file : string | null;
    public avatar_url : string | null;

    private constructor( options : UserEntityOptions ){
        const { id , first_name , last_name , email , isEmailVerified , role , password, balance, id_file, avatar_url } = options;
        this.id = id;
        this.first_name = first_name;
        this.last_name = last_name;
        this.email = email;
        this.isEmailVerified = isEmailVerified ?? false;
        this.role = role ?? 'student';
        this.password = password ?? null;
        this.balance = balance ?? 0;
        this.id_file = id_file ?? null;
        this.avatar_url = avatar_url ?? null;
    }

    static fromObject( object : { [ key : string ] : any } ) {
        const { id , first_name , last_name , email , isEmailVerified , role , password, balance, id_file, avatar_url } = object;

        if( !first_name ) throw new EntityValidationError(
            'UserEntity' , 'first_name' , 'El nombre es requerido.' , id );
        if( !last_name ) throw new EntityValidationError(
            'UserEntity' , 'last_name' , 'El apellido es requerido.' , id );
        if( !email ) throw new EntityValidationError(
            'UserEntity' , 'email' , 'El email es requerido.' , id );

        return new UserEntity(
            {
                id: id,
                first_name,
                last_name,
                email,
                isEmailVerified,
                role,
                password,
                balance,
                id_file,
                avatar_url,
            }
        );
    }
}