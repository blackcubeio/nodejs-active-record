/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { PHP_ASCII_SPACE, phpStrtoupper } from '@blackcube/nodejs-php-compat';
import { Expression, type ICondition, type IExpression, type IParams, isExpression, keyedList, type SortDirection } from '@blackcube/nodejs-query';
import type { AbstractElasticActiveRecord } from './abstract-elastic-active-record';
import { AbstractScopableQuery } from './abstract-scopable-query';
import type { AbstractActiveRecord } from './active-record';
import type { IElasticModel } from './elastic/elastic';
import type { IElasticQuery } from './elastic/elastic.interfaces';

/**
 * The operators whose first operand is a column.
 */
const COLUMN_OPERATORS = ['BETWEEN', 'NOT BETWEEN', 'IN', 'NOT IN', 'LIKE', 'NOT LIKE', 'OR LIKE', 'OR NOT LIKE', '>', '<', '>=', '<=', '=', '!=', '<>'];

/**
 * The operators whose operands are conditions.
 */
const LOGICAL_OPERATORS = ['AND', 'OR', 'NOT'];

/**
 * A column written after its table: `{{%products}}.sku`.
 */
const TABLE_AND_COLUMN = new RegExp(`^${PHP_ASCII_SPACE}*([^.]+)\\.([\\w-]+)${PHP_ASCII_SPACE}*$`);

/**
 * The name a column ends with.
 */
const LAST_NAME = new RegExp(`${PHP_ASCII_SPACE}*([\\w-]+)${PHP_ASCII_SPACE}*$`);

/**
 * What a query takes for its sorts.
 */
type ISorts = Record<string, SortDirection> | unknown[] | string | IExpression;

/**
 * The query of the models with elastic properties (`Blackcube\ActiveRecord\AbstractElasticQuery`,
 * `BaseElasticQueryTrait`, `BuildElasticFormulaeTrait`): where a column is expected, a name that is not a column of
 * the table is an elastic property, read in the JSON column.
 *
 *     Product.query().where({ sku: 'A-12' }).orderBy({ price: SortDirection.DESC })
 *     // WHERE JSON_VALUE({{%products}}.[[_extras]], '$.sku') = 'A-12'
 *     // ORDER BY JSON_VALUE({{%products}}.[[_extras]], '$.price') DESC
 *
 * It is done in the conditions — the keys of a hash, the column of an operator, each operand of an `and`, an `or` or
 * a `not` — and in the sorts given by column. A condition in a string and an expression are left as they are, and so
 * are `select()`, `groupBy()` and `having()`.
 *
 * The columns of the table are those of its schema, as the connection keeps it: the schema is read before the
 * conditions are given (`await model.readTableSchema()`, or any reading or writing of the table).
 */
export abstract class AbstractElasticQuery<TModel extends AbstractActiveRecord & Pick<IElasticModel, 'elasticColumn'> = AbstractElasticActiveRecord> extends AbstractScopableQuery<TModel> implements IElasticQuery {
    override addOrderBy(columns: ISorts): this {
        return super.addOrderBy(this.buildOrderBy(columns));
    }

    override andWhere(condition: ICondition, params: IParams = {}): this {
        return super.andWhere(this.buildVirtualCondition(condition), params);
    }

    /**
     * An expression computed over columns: an elastic property is given to the callback as its reading in the JSON
     * column.
     */
    override buildFormulae(callback: (column: string) => string, columns: string[], params: IParams): Expression {
        const elasticParts: string[] = [];
        const regularColumns: string[] = [];

        for (const column of columns) {
            if (this.isVirtualColumn(column) === true) {
                elasticParts.push(callback(String(this.buildVirtualColumn(column))));
            } else {
                regularColumns.push(column);
            }
        }

        if (regularColumns.length > 0) {
            elasticParts.push(String(super.buildFormulae(callback, regularColumns, params)));
        }

        return new Expression(elasticParts.join(' + '), params);
    }

    /**
     * The names of the columns of the table of the model: any other name is an elastic property.
     *
     * @throws InvalidConfigError when the schema of the table was not read yet
     */
    getRealAttributes(): string[] {
        return this.getModel().tableSchema().getColumnNames();
    }

    override orderBy(columns: ISorts): this {
        return super.orderBy(this.buildOrderBy(columns));
    }

    override orWhere(condition: ICondition, params: IParams = {}): this {
        return super.orWhere(this.buildVirtualCondition(condition), params);
    }

    override setWhere(condition: ICondition | null, params: IParams = {}): this {
        return super.setWhere(this.buildVirtualCondition(condition), params);
    }

    override where(condition: ICondition | null, params: IParams = {}): this {
        return super.where(this.buildVirtualCondition(condition), params);
    }

    /**
     * Sorts with their elastic properties read in the JSON column; a sort given without a column is left as it is.
     */
    protected buildOrderBy(columns: ISorts): ISorts {
        let built = columns;

        if (typeof columns === 'object' && isExpression(columns) === false) {
            built = [...keyedList(columns)].map(([column, direction]) => (typeof column === 'number' ? direction : { [String(this.buildVirtualColumn(column))]: direction }));
        }

        return built;
    }

    /**
     * A column, or the reading of an elastic property in the JSON column.
     */
    protected buildVirtualColumn(column: unknown): unknown {
        let built = column;

        if (this.isVirtualColumn(column) === true) {
            this.ensureTableName();

            built = new Expression(`JSON_VALUE(${this.getQualifier()}.[[${this.getModel().elasticColumn()}]], '$.${this.getVirtualColumn(column as string)}')`);
        }

        return built;
    }

    /**
     * A condition with its elastic properties read in the JSON column.
     */
    protected buildVirtualCondition<TCondition extends ICondition | null>(condition: TCondition): TCondition {
        let built: unknown = condition;

        if (Array.isArray(condition) === true) {
            const [first, column] = condition as unknown[];
            const operator = phpStrtoupper(String(first ?? ''));

            if (COLUMN_OPERATORS.includes(operator) === true) {
                built = (condition as unknown[]).map((operand, position) => (position === 1 ? this.buildVirtualColumn(column) : operand));
            } else if (LOGICAL_OPERATORS.includes(operator) === true) {
                built = (condition as unknown[]).map((operand, position) => (position > 0 && typeof operand === 'object' ? this.buildVirtualCondition(operand as ICondition) : operand));
            }
        } else if (typeof condition === 'object' && condition !== null && isExpression(condition) === false) {
            built = Object.fromEntries(Object.entries(condition).map(([column, value]) => [String(this.buildVirtualColumn(column)), value]));
        }

        return built as TCondition;
    }

    /**
     * The name of an elastic property, without the table it is written after.
     */
    protected getVirtualColumn(column: string): string {
        return TABLE_AND_COLUMN.exec(column)?.[2] ?? column;
    }

    /**
     * Whether a column is an elastic property: a name, alone or after the table of the model, that is not a column
     * of the table.
     */
    protected isVirtualColumn(column: unknown): boolean {
        let isVirtual = false;

        if (typeof column === 'string') {
            const matches = TABLE_AND_COLUMN.exec(column);
            const modelTable = this.getModel().tableName();
            const isOwnTable = matches === null || matches[1] === modelTable || matches[1] === `{{%${modelTable.replace(/^[{}%]+|[{}%]+$/g, '')}}}`;
            const name = LAST_NAME.exec(matches === null ? column : matches[2]);

            if (isOwnTable === true && name !== null) {
                isVirtual = this.getRealAttributes().includes(name[1]) === false;
            }
        }

        return isVirtual;
    }
}
