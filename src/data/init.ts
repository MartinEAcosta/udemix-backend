import mongoose, { Connection } from "mongoose";

interface ConnectionOptions {
    dbUrl : string,
    dbName?: string,
}

/**
 * El default de mongoose es 30s, y es demasiado para el camino de un request: con la base
 * caída, cada endpoint se queda medio minuto colgado antes de contestar su 500. Eso es
 * malo para el usuario y, además, es exactamente la forma de request que cuelga el
 * apagado ordenado y hace saltar el watchdog de 10s de `app.ts`.
 *
 * 10s queda por encima de un failover normal de Atlas —que son unos pocos segundos, así
 * que un hipo no se convierte en error— y muy por debajo de los 30s originales. Como
 * efecto secundario, los 5 reintentos de arranque de `app.ts` tardan ~60s en rendirse en
 * vez de ~130s, que era lo medido.
 */
const SERVER_SELECTION_TIMEOUT_MS = 10_000;

export class MongoDatabase {

    static connection : Connection;

    static async connect( options : ConnectionOptions ) : Promise<boolean> {
        const { dbUrl , dbName } = options;

        try{
            this.connection = (await mongoose.connect( dbUrl , {
                dbName,
                serverSelectionTimeoutMS : SERVER_SELECTION_TIMEOUT_MS,
            })).connection;
            return true;
        }
        catch( error ){
            throw error;
        }
    }

}