/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IIndexBy, IKeyedList, IRow } from '@blackcube/nodejs-query';
import type { AbstractActiveRecord } from '../active-record';
import { isActiveRecord } from '../is-active-record';

/**
 * A model, or a row of a query that gives arrays.
 */
type IModelOrRow = AbstractActiveRecord | IRow;

/**
 * Reads models and rows the same way (`Yiisoft\ActiveRecord\Internal\ArArrayHelper`).
 */
export class ArArrayHelper {
    /**
     * A value of a row by its key, or of a model by the name of a property; the default value when there is none.
     * A key written `x.y.z` goes down the rows and the models, unless the row has that very key.
     *
     * @throws Error when a key goes down something that is neither a row nor a model
     */
    static getValueByPath(source: IModelOrRow, key: string, defaultValue: unknown = null): unknown {
        const position = key.lastIndexOf('.');
        let value = defaultValue;

        if (isActiveRecord(source) === true && source.hasProperty(key) === true) {
            value = source.get(key);
        } else if (Object.hasOwn(source, key) === true) {
            value = (source as IRow)[key];
        } else if (key !== '' && position !== -1) {
            const parent = ArArrayHelper.getValueByPath(source, key.slice(0, position), defaultValue);

            if (typeof parent !== 'object' || parent === null) {
                throw new Error('Trying to get property of non-array or non-ActiveRecordInterface instance.');
            }

            value = ArArrayHelper.getValueByPath(parent as IModelOrRow, key.slice(position + 1), defaultValue);
        }

        return value;
    }

    /**
     * The rows by key: the value of a column or of a property, in a string, or what a function gives for each row.
     * A list without an index.
     */
    static index<T extends IModelOrRow>(rows: T[], indexBy: IIndexBy | null = null): T[] | IKeyedList<T> {
        let indexed: T[] | IKeyedList<T> = rows;

        if (typeof indexBy === 'function') {
            indexed = new Map(rows.map((row) => [indexBy(row as IRow), row]));
        } else if (indexBy !== null) {
            indexed = new Map(rows.map((row) => [String(ArArrayHelper.getValueByPath(row, indexBy)), row]));
        }

        return indexed;
    }

    /**
     * The values of a model by name, or the row itself.
     */
    static toArray(source: IModelOrRow): IRow {
        return isActiveRecord(source) === true ? source.propertyValues() : source;
    }
}
