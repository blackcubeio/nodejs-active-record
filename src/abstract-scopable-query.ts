/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type BatchQueryResult, type DataReader, Expression, type ICondition, type IParams, isExpression } from '@blackcube/nodejs-query';
import { ActiveQuery } from './active-query';
import type { AbstractActiveRecord } from './active-record';
import { UnknownScopeError } from './active-record.errors';
import type { IActiveRecordConstructor } from './active-record.interfaces';
import { BatchedDataReader } from './batched-data-reader';
import { ScopeParameters } from './scope-parameters';
import type { IFormulaeExpression, IScopableQuery, IScope, IScopeConstructor } from './scope.interfaces';

/**
 * The operators whose operands are conditions.
 */
const GROUPING_OPERATORS = ['and', 'or', 'not'];

/**
 * The query of models of Blackcube (`Blackcube\ActiveRecord\AbstractScopableQuery`). It adds four things to a query
 * of models:
 *
 * - scopes, added by their class and called by their name (`ScopableTrait`):
 *
 *       class ProductQuery extends AbstractScopableQuery<Product> {
 *           active(parameters: { active?: boolean } = {}): this {
 *               return this.scope('active', parameters);
 *           }
 *       }
 *
 *       const products = await new ProductQuery(Product).addScope(ActiveScope).active({ active: false }).all();
 *
 * - columns qualified by the alias of the table, or by its name, in `where()`, `andWhere()` and `orWhere()`
 *   (`QualifyColumnTrait`): `{ active: true }` gives `{{%products}}.[[active]] = TRUE`, a join cannot make it
 *   ambiguous. A column that holds a `.`, a `(` or a `[[`, a condition in a string and an expression are left as
 *   they are;
 * - `buildFormulae()`, an expression computed over a list of columns (`BuildFormulaeTrait`);
 * - `each()` read by batches (`BatchedEachQueryTrait`): the relations asked by `with()` cost one query for each
 *   relation and each batch.
 */
export abstract class AbstractScopableQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends ActiveQuery<TModel> implements IFormulaeExpression {
    /** What the columns are qualified by, once worked out. */
    protected qualifier: string | null = null;

    /** The scopes of the query, by name. */
    protected scopes: Map<string, IScope> = new Map<string, IScope>();

    /** The state the scopes of the query share. */
    protected scopeState: Record<string, unknown> = {};

    /** The table of the model, once asked. */
    protected tableName: string | null = null;

    /**
     * Add a scope under its name; a scope of the same name is replaced.
     */
    addScope(scopeClass: IScopeConstructor): this {
        this.scopes = new Map(this.scopes).set(scopeClass.name(), new scopeClass());

        return this;
    }

    override alias(alias: string): this {
        this.qualifier = null;

        return super.alias(alias);
    }

    override andWhere(condition: ICondition, params: IParams = {}): this {
        return super.andWhere(this.qualifyCondition(condition), params);
    }

    /**
     * An expression computed over columns: what the callback gives for each column, added together.
     *
     * @param callback takes a qualified column (`{{%table}}.[[column]]`) and gives a SQL
     * @param columns the names of the columns
     * @param params the parameters bound in the expression
     */
    buildFormulae(callback: (column: string) => string, columns: string[], params: IParams): Expression {
        this.ensureTableName();

        const qualifier = this.getQualifier();

        return new Expression(columns.map((column) => callback(`${qualifier}.[[${column}]]`)).join(' + '), params);
    }

    /**
     * The models of the query, one after the other, read by batches: the relations asked by `with()` are read once
     * for each batch.
     *
     * @param batchSize the number of models of a batch
     */
    override each<T = TModel>(batchSize = 100): DataReader<T> {
        return new BatchedDataReader<T>(this.batch(batchSize) as unknown as BatchQueryResult<T>);
    }

    /**
     * A value of the state the scopes of the query share.
     *
     * @param defaultValue what is given when the state has no such key
     */
    getState(key: string, defaultValue: unknown = null): unknown {
        return this.scopeState[key] ?? defaultValue;
    }

    /**
     * Whether the query has the scope of a class.
     */
    hasScope(scopeClass: IScopeConstructor): boolean {
        return this.scopes.has(scopeClass.name()) === true;
    }

    override orWhere(condition: ICondition, params: IParams = {}): this {
        return super.orWhere(this.qualifyCondition(condition), params);
    }

    /**
     * Remove the scope of a class.
     */
    removeScope(scopeClass: IScopeConstructor): this {
        const scopes = new Map(this.scopes);

        scopes.delete(scopeClass.name());
        this.scopes = scopes;

        return this;
    }

    /**
     * Apply a scope of the query, by its name. A class of queries declares a method for each of its scopes, which
     * calls this one.
     *
     * @param parameters what the scope is called with; the scope is given `null` without any
     * @throws UnknownScopeError when the query has no scope of that name
     */
    scope(name: string, parameters: Record<string, unknown> | null = null): this {
        const scope = this.scopes.get(name);

        if (scope === undefined) {
            throw new UnknownScopeError(`Unknown scope or method: ${this.constructor.name}::${name}()`);
        }

        scope.process(
            this as unknown as IScopableQuery,
            this.getModel().constructor as unknown as IActiveRecordConstructor,
            parameters !== null && Object.keys(parameters).length > 0 ? new ScopeParameters(parameters) : null,
        );

        return this;
    }

    /**
     * Set a value of the state the scopes of the query share.
     */
    setState(key: string, value: unknown): this {
        this.scopeState = { ...this.scopeState, [key]: value };

        return this;
    }

    override where(condition: ICondition | null, params: IParams = {}): this {
        return super.where(this.qualifyCondition(condition), params);
    }

    /**
     * Ask the model for the name of its table, once.
     */
    protected ensureTableName(): void {
        this.tableName ??= this.getModel().tableName();
    }

    /**
     * What the columns are qualified by: the alias of the first table of the query, or the table of the model. It
     * is worked out once; `alias()` has it worked out again.
     */
    protected getQualifier(): string {
        if (this.qualifier === null) {
            const [first] = this.getFrom();

            if (first !== undefined && typeof first[0] === 'string') {
                this.qualifier = first[0];
            } else {
                this.ensureTableName();
                this.qualifier = this.tableName;
            }
        }

        return this.qualifier as string;
    }

    /**
     * Whether a column is a name alone: no table, no function, no quoting.
     */
    protected isSimpleColumn(column: string): boolean {
        return column.includes('.') === false && column.includes('(') === false && column.includes('[[') === false;
    }

    /**
     * A condition with its columns qualified: the keys of a hash, the column of an operator, each operand of an
     * `and`, an `or` or a `not`.
     */
    protected qualifyCondition<TCondition extends ICondition | null>(condition: TCondition): TCondition {
        let qualified: unknown = condition;

        if (typeof condition === 'object' && condition !== null && isExpression(condition) === false) {
            this.ensureTableName();

            const qualifier = this.getQualifier();

            if (Array.isArray(condition) === false) {
                qualified = Object.fromEntries(Object.entries(condition).map(([column, value]) => [
                    this.isSimpleColumn(column) === true ? `${qualifier}.[[${column}]]` : column,
                    value,
                ]));
            } else {
                const [operator, column] = condition as unknown[];

                if (typeof operator === 'string' && GROUPING_OPERATORS.includes(operator.toLowerCase()) === true) {
                    qualified = (condition as unknown[]).map((operand, position) => (position === 0 ? operand : this.qualifyCondition(operand as ICondition)));
                } else if (typeof operator === 'string' && typeof column === 'string' && this.isSimpleColumn(column) === true) {
                    qualified = (condition as unknown[]).map((operand, position) => (position === 1 ? `${qualifier}.[[${column}]]` : operand));
                }
            }
        }

        return qualified as TCondition;
    }
}
