/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IActiveRecord, IPropertyValues } from '../active-record.interfaces';

/**
 * Converts the values read from a table to the types of its columns (`Yiisoft\ActiveRecord\Internal\Typecaster`).
 */
export class Typecaster {
    /**
     * The values with the ones of a column converted by it; a value that is not a column is left as it is.
     *
     * @param model a model of the table the values come from
     */
    static cast(values: IPropertyValues, model: Pick<IActiveRecord, 'tableSchema'>): IPropertyValues {
        const columns = model.tableSchema().getColumns();
        const typed: IPropertyValues = { ...values };

        for (const [name, value] of Object.entries(values)) {
            const column = columns.get(name);

            if (column !== undefined) {
                typed[name] = column.phpTypecast(value);
            }
        }

        return typed;
    }
}
