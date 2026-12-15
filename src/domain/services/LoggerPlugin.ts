
export const LOG_LEVELS = [ 'error', 'warn', 'info', 'debug' ] as const;
export const LOG_FORMATS = [ 'json', 'pretty' ] as const;

export type LogLevel  = typeof LOG_LEVELS[ number ];
export type LogFormat = typeof LOG_FORMATS[ number ];
export type LogMeta   = Record<string, unknown>;

export abstract class LoggerPlugin {

    abstract log ( message : string , meta ?: LogMeta ) : void;
    abstract error ( message : string , meta ?: LogMeta ) : void;
    abstract warn ( message : string , meta ?: LogMeta ) : void;
    abstract info ( message : string , meta ?: LogMeta ) : void;
    abstract debug ( message : string , meta ?: LogMeta ) : void;
}