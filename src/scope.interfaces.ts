/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { Expression, IParams } from '@blackcube/nodejs-query';
import type { IActiveQuery, IActiveRecordConstructor } from './active-record.interfaces';

/**
 * The parameters a scope is called with.
 */
export interface IScopeParameters {
    /**
     * The value of a parameter, `null` when it was not given.
     */
    value(propertyName: string): unknown;
}

/**
 * A named scope of a query: it applies its conditions to the query it is given.
 */
export interface IScope {
    process(query: IScopableQuery, modelClass: IActiveRecordConstructor, parameters?: IScopeParameters | null): void;
}

/**
 * A class of scopes. It carries the name of the scope, the one the scope is called by on the query.
 */
export interface IScopeConstructor {
    new (): IScope;

    name(): string;
}

/**
 * A query of models that scopes are added to and removed from.
 */
export interface IScopableQuery extends IActiveQuery {
    /**
     * Add a scope under its name; a scope of the same name is replaced.
     */
    addScope(scopeClass: IScopeConstructor): this;

    /**
     * A value of the state the scopes of the query share.
     *
     * @param defaultValue what is given when the state has no such key, `null` when absent
     */
    getState(key: string, defaultValue?: unknown): unknown;

    hasScope(scopeClass: IScopeConstructor): boolean;

    removeScope(scopeClass: IScopeConstructor): this;

    /**
     * Set a value of the state the scopes of the query share.
     */
    setState(key: string, value: unknown): this;
}

/**
 * A query that builds an expression computed over a list of columns.
 */
export interface IFormulaeExpression {
    /**
     * @param callback takes a qualified column (`{{%table}}.[[column]]`, or a `JSON_VALUE` expression) and gives a SQL
     * @param columns the names of the columns
     * @param params the parameters bound in the expression
     */
    buildFormulae(callback: (column: string) => string, columns: string[], params: IParams): Expression;
}
