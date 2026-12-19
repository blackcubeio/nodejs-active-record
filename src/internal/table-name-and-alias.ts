/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { isExpression, type IExpression, LogicError } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../active-query';

/**
 * A table written with its alias after it: `user u`, `{{user}} {{u}}`.
 */
const TABLE_WITH_ALIAS = /^(.*?)\s+({{\w+}}|\w+)$/;

/**
 * The table of a query of models and its alias (`Yiisoft\ActiveRecord\Internal\TableNameAndAliasResolver`): the
 * first table of the query, the table of the model without one. The alias is the key the table is given under, or
 * what is written after its name, or the name itself.
 *
 * @throws LogicError when the table is an expression without an alias
 */
export function tableNameAndAlias(query: ActiveQuery): [tableName: string | IExpression, alias: string] {
    const [first] = query.getFrom();
    const [key, table] = first ?? [0, query.getModel().tableName()];
    let alias: string;

    if (typeof key === 'string') {
        alias = key;
    } else if (isExpression(table) === true) {
        throw new LogicError('Alias must be set for a table specified by an expression.');
    } else {
        alias = TABLE_WITH_ALIAS.exec(table as string)?.[2] ?? table as string;
    }

    return [table, alias];
}
