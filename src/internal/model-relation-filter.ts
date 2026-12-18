/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpNumber } from '@blackcube/nodejs-php-compat';
import {
    ColumnType,
    In,
    isExpression,
    type IRow,
    JsonOverlaps,
    LogicError,
} from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../active-query';
import type { AbstractActiveRecord } from '../active-record';
import { isActiveRecord } from '../is-active-record';

/**
 * The condition that keeps, in the query of a relation, the models linked to a set of models
 * (`Yiisoft\ActiveRecord\Internal\ModelRelationFilter`).
 */
export class ModelRelationFilter {
    /**
     * Add to the query the condition of its link, for the values the models have. Without a value the query reads
     * nothing: its execution is emulated.
     *
     * @param models the models, or the rows, the relation starts from
     */
    static apply(query: ActiveQuery, models: Array<AbstractActiveRecord | IRow>): void {
        const link = query.getLink();
        const columnNames = ModelRelationFilter.qualifyColumnNames(query, Object.keys(link));

        if (columnNames.length === 1) {
            const [linkedProperty] = Object.values(link);
            const values = ModelRelationFilter.unique(models.flatMap((model) => {
                const value = ModelRelationFilter.value(model, linkedProperty);

                return value === null || value === undefined ? [] : value;
            }));

            if (values.length === 0) {
                query.emulateExecution();
                query.andWhere('1=0');
            } else {
                const [propertyName] = Object.keys(link);
                const column = query.getModel().column(propertyName);

                query.andWhere(column.getType() === ColumnType.JSON ? new JsonOverlaps(columnNames[0], values) : new In(columnNames[0], values));
            }
        } else {
            const properties = Object.values(link);
            const rows = models
                .map((model) => properties.map((property) => ModelRelationFilter.value(model, property)))
                .filter((values) => values.some((value) => value !== undefined) === true)
                .map((values) => Object.fromEntries(columnNames.map((name, position) => [name, values[position] ?? null])));

            if (rows.length === 0) {
                query.emulateExecution();
                query.andWhere('1=0');
            } else {
                query.andWhere(new In(columnNames, rows));
            }
        }
    }

    /**
     * The columns of the link, with the alias of the table of the query when the query joins others.
     *
     * @throws LogicError when the table is an expression without an alias
     */
    protected static qualifyColumnNames(query: ActiveQuery, columnNames: string[]): string[] {
        let qualified = columnNames;

        if (query.getJoins().length > 0 || query.getJoinsWith().length > 0) {
            const [first] = query.getFrom();
            const [key, table] = first ?? ['', query.getModel().tableName()];

            if (typeof key !== 'string' && isExpression(table) === true) {
                throw new LogicError('Alias must be set for a table specified by an expression.');
            }

            const alias = typeof key === 'string' && key !== '' ? key : table as string;

            qualified = columnNames.map((name) => `${alias}.${name}`);
        }

        return qualified;
    }

    /**
     * Values without the ones that repeat: a number, a string and a boolean are compared as the strings the PHP
     * casts them to; any other value comes after them, as it is.
     */
    protected static unique(values: unknown[]): unknown[] {
        const scalars = new Map<string, unknown>();
        const others: unknown[] = [];

        for (const value of values) {
            let key: string | null = null;

            if (typeof value === 'number') {
                key = phpNumber(value);
            } else if (typeof value === 'boolean') {
                key = value === true ? '1' : '';
            } else if (typeof value === 'string' || typeof value === 'bigint') {
                key = String(value);
            }

            if (key === null) {
                others.push(value);
            } else if (scalars.has(key) === false) {
                scalars.set(key, value);
            }
        }

        return [...scalars.values(), ...others];
    }

    /**
     * The value a model or a row has for a property, `undefined` when it does not have the property.
     */
    protected static value(model: AbstractActiveRecord | IRow, property: string): unknown {
        return (isActiveRecord(model) === true ? model.propertyValues([property]) : model as IRow)[property];
    }
}
