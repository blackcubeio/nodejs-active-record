/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type Connection, InvalidArgumentError } from '@blackcube/nodejs-query';

/**
 * The connections of the models, by name (`Yiisoft\Db\Connection\ConnectionProvider`). A model takes the default
 * one unless its `db()` says otherwise.
 *
 *     ConnectionProvider.set(new Connection({ url: process.env.DB_URL }));
 */
export class ConnectionProvider {
    static readonly DEFAULT = 'default';

    private static readonly connections = new Map<string, Connection>();

    /**
     * All the connections, by name.
     */
    static all(): Record<string, Connection> {
        return Object.fromEntries(ConnectionProvider.connections);
    }

    /**
     * Forget all the connections.
     */
    static clear(): void {
        ConnectionProvider.connections.clear();
    }

    /**
     * The connection of a name.
     *
     * @throws InvalidArgumentError when there is no such connection
     */
    static get(name = ConnectionProvider.DEFAULT): Connection {
        const connection = ConnectionProvider.connections.get(name);

        if (connection === undefined) {
            throw new InvalidArgumentError(`Connection with name '${name}' does not exist.`);
        }

        return connection;
    }

    static has(name = ConnectionProvider.DEFAULT): boolean {
        return ConnectionProvider.connections.has(name);
    }

    /**
     * Forget the connection of a name.
     */
    static remove(name = ConnectionProvider.DEFAULT): void {
        ConnectionProvider.connections.delete(name);
    }

    static set(connection: Connection, name = ConnectionProvider.DEFAULT): void {
        ConnectionProvider.connections.set(name, connection);
    }
}
