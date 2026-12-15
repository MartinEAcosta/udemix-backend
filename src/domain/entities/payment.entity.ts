import { EntityValidationError } from "../errors/entity-validation-error";

interface PaymentEntityOptions {
    id : string;
    id_user : string;
    id_courses : string[];
    id_payment : string | null;
    amount     : number;
    date       : Date;
    method     : string | null;
    status     : string;
}


export class PaymentEntity {

    public id : string;
    public id_user : string;
    public id_courses : string[];
    public id_payment : string | null;
    public amount     : number;
    public date       : Date;
    public method     : string | null;
    public status     : string;

    private constructor( options : PaymentEntityOptions ) {
        const { id , id_user, id_courses, id_payment, amount, date, method, status } = options;
        this.id = id;
        this.id_user = id_user;
        this.id_courses = id_courses;
        this.id_payment = id_payment;
        this.amount = amount;
        this.date = date;
        this.method = method;
        this.status = status; 
    }

    static fromObject = ( object: { [ key: string ] : any } ) : PaymentEntity => {
        const { id , id_user, id_courses, id_payment, amount, date, method, status } = object;

        if( !id_user ) throw new EntityValidationError(
            'PaymentEntity' , 'id_user' , 'El id_user es requerido.' , id );
        if( !id_courses ) throw new EntityValidationError(
            'PaymentEntity' , 'id_courses' , 'El id de el/los curso/s son requeridos.' , id );
        if( !amount ) throw new EntityValidationError(
            'PaymentEntity' , 'amount' , 'El monto de la transacción es requerido.' , id );
        if( !date ) throw new EntityValidationError(
            'PaymentEntity' , 'date' , 'La fecha de la transacción es requerida.' , id );

        return new PaymentEntity(
            {
                id, 
                id_user,
                id_courses,
                id_payment,
                amount,
                date,
                method,
                status
            }
        )
        
    }
}