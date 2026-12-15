import winston, { Logger } from "winston";
import { LogFormat, LoggerPlugin, LogLevel, LogMeta } from "../../domain/services";

const { combine , timestamp , json , colorize , printf } = winston.format;

// Para máquinas: una línea JSON por evento, con los metadatos como campos.
const jsonFormat = combine(
    timestamp(),
    json(),
);

// Para personas: hora, nivel coloreado y mensaje; los metadatos al final y el stack abajo.
const prettyFormat = combine(
    colorize(),
    timestamp({ format : 'HH:mm:ss' }),
    printf( ({ timestamp , level , message , stack , ...meta }) => {
        const extra = Object.keys( meta ).length > 0 ? ` ${ JSON.stringify( meta ) }` : '';
        const trace = stack ? `\n${ stack }` : '';
        return `${ timestamp } ${ level }: ${ message }${ extra }${ trace }`;
    }),
);

export class WinstonAdapter implements LoggerPlugin {

    private constructor(
        private readonly logger : Logger,
    ) { }


    static createInstance( level : LogLevel , format : LogFormat ) : WinstonAdapter {
        const logger = winston.createLogger({
            level,
            format : format === 'pretty' ? prettyFormat : jsonFormat,
            transports : [
                new winston.transports.Console({ stderrLevels : [ 'error' ] }),
            ],
        });
        return new WinstonAdapter(logger);
    }

    log   = ( message : string , meta ?: LogMeta ) : void => { this.logger.log( 'info' , message , meta ); }
    error = ( message : string , meta ?: LogMeta ) : void => { this.logger.error( message , meta ); }
    warn  = ( message : string , meta ?: LogMeta ) : void => { this.logger.warn( message , meta ); }
    info  = ( message : string , meta ?: LogMeta ) : void => { this.logger.info( message , meta ); }
    debug = ( message : string , meta ?: LogMeta ) : void => { this.logger.debug( message , meta ); }



}