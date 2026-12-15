import 'dotenv/config';
import { get } from 'env-var';

export const envs = {
   
    PORT: get('PORT').required().asPortNumber(),
    DB_CON: get('DB_CON').required().asString(),
    DB_NAME: get('DB_NAME').required().asString(),
    SECRET_JWT_SEED: get('SECRET_JWT_SEED').required().asString(),
 
    CLOUDINARY_CLOUD_NAME: get('CLOUDINARY_CLOUD_NAME').required().asString(),
    CLOUDINARY_API_KEY: get('CLOUDINARY_API_KEY').required().asString(),
    CLOUDINARY_API_SECRET: get('CLOUDINARY_API_SECRET').required().asString(),

    MERCADOPAGO_ACCESS_TOKEN: get('MERCADOPAGO_ACCESS_TOKEN').required().asString(),
    MERCADOPAGO_WEBHOOK_SECRET_KEY: get('MERCADOPAGO_WEBHOOK_SECRET_KEY').required().asString(),

    MAILER_SERVICE: get('MAILER_SERVICE').required().asString(),
    MAILER_EMAIL: get('MAILER_EMAIL').required().asString(),
    MAILER_SECRET_KEY: get('MAILER_SECRET_KEY').required().asString(),
    FRONTEND_BASE_URL: get('FRONTEND_BASE_URL').required().asString(),
    WEBSERVICE_URL: get('WEBSERVICE_URL').required().asString(),

    GOOGLE_AUTH_CLIENT_ID: get('GOOGLE_AUTH_CLIENT_ID').required().asString(),
    GOOGLE_AUTH_SECRET: get('GOOGLE_AUTH_SECRET').required().asString(),

    LOG_LEVEL  : get('LOG_LEVEL').default('info').asEnum([ 'error', 'warn', 'info', 'debug' ]),
    LOG_FORMAT : get('LOG_FORMAT').default('json').asEnum([ 'json', 'pretty' ]),

}
