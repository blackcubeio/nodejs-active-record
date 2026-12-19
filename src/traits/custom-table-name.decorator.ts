/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import type { ICustomTableName } from './traits.interfaces';

/**
 * Where a model keeps the name of its table.
 */
const TABLE_NAME: unique symbol = Symbol.for('@blackcube/nodejs-active-record.table-name');

/**
 * A model that may keep the name of its table.
 */
interface ITableNamed extends AbstractActiveRecord {
    [TABLE_NAME]?: string;
}

/**
 * A model that takes the table of a name (`Yiisoft\ActiveRecord\Trait\CustomTableNameTrait`). The interface of the
 * same name as the class gives the types:
 *
 *     @CustomTableName()
 *     class Customer extends ActiveRecord {}
 *     interface Customer extends ICustomTableName {}
 *
 *     const archived = new Customer().withTableName('{{%customersArchive}}');
 *     await archived.createQuery().all();          // read from `customersArchive`
 *
 * `withTableName()` gives a copy of the model, the model itself keeps its table. The models a query of the copy
 * reads keep the name. Without a name the table is the one the class gives, kept from the first time it is asked.
 */
export function CustomTableName() {
    return (modelClass: abstract new (...values: never[]) => AbstractActiveRecord): void => {
        const prototype = modelClass.prototype as unknown as ITableNamed & ICustomTableName;
        const inherited = prototype.tableName;

        prototype.tableName = function (this: ITableNamed): string {
            this[TABLE_NAME] ??= inherited.call(this);

            return this[TABLE_NAME];
        };
        prototype.withTableName = function <TModel extends ITableNamed>(this: TModel, tableName: string): TModel {
            const clone = this.clone();

            clone[TABLE_NAME] = tableName;

            return clone;
        };
    };
}
