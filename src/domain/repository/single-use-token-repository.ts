import { SingleUseTokenEntity, SingleUseTokenPurpose } from '../entities/single-use-token.entity';

export abstract class SingleUseTokenRepository {

    abstract create( id_user : string , jti : string , purpose : SingleUseTokenPurpose , expires_at : Date ) : Promise<SingleUseTokenEntity>;
    abstract findValidByJti( jti : string , purpose : SingleUseTokenPurpose ) : Promise<SingleUseTokenEntity | null>;
    /** Reclama y borra el token en una sola operación atómica. Solo una llamada concurrente recibe la entidad; el resto recibe null. */
    abstract claim( jti : string , purpose : SingleUseTokenPurpose ) : Promise<SingleUseTokenEntity | null>;

}
