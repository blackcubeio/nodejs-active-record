/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { Connection } from '@blackcube/nodejs-query';
import type { AbstractActiveRecord } from '../active-record';
import { ConnectionProvider } from '../connection-provider';
import type { ICustomConnection } from './traits.interfaces';

/**
 * Where a model keeps the name of its connection.
 */
const CONNECTION_NAME: unique symbol = Symbol.for('@blackcube/nodejs-active-record.connection-name');

/**
 * A model that may keep the name of its connection.
 */
interface IConnectionNamed extends AbstractActiveRecord {
    [CONNECTION_NAME]?: string;
}

/**
 * A model that takes the connection of a name (`Yiisoft\ActiveRecord\Trait\CustomConnectionTrait`). The interface of
 * the same name as the class gives the types:
 *
 *     @CustomConnection()
 *     class Customer extends ActiveRecord {}
 *     interface Customer extends ICustomConnection {}
 *
 *     ConnectionProvider.set(archive, 'archive');
 *
 *     const archived = new Customer().withConnectionName('archive');
 *     await archived.createQuery().all();          // read through the connection `archive`
 *
 * `withConnectionName()` gives a copy of the model, the model itself keeps its connection. The models a query of
 * the copy reads keep the name. Without a name — or with an empty one — the connection is the one the class gives.
 */
export function CustomConnection() {
    return (modelClass: abstract new (...values: never[]) => AbstractActiveRecord): void => {
        const prototype = modelClass.prototype as unknown as IConnectionNamed & ICustomConnection;
        const inherited = prototype.db;

        prototype.db = function (this: IConnectionNamed): Connection {
            const connectionName = this[CONNECTION_NAME] ?? '';

            // What the PHP holds as empty: no name, and the name `0`.
            return connectionName === '' || connectionName === '0' ? inherited.call(this) : ConnectionProvider.get(connectionName);
        };
        prototype.withConnectionName = function <TModel extends IConnectionNamed>(this: TModel, connectionName: string): TModel {
            const clone = this.clone();

            clone[CONNECTION_NAME] = connectionName;

            return clone;
        };
    };
}
