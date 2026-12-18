/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { QueryError } from '@blackcube/nodejs-query';

/**
 * A method called in the wrong way: `insert()` on a model that is not new, `update()` on a new one
 * (`Yiisoft\Db\Exception\InvalidCallException`).
 */
export class InvalidCallError extends QueryError {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'InvalidCallError';
    }
}

/**
 * A model or a query that is not set as it has to be: a table that does not exist
 * (`Yiisoft\Db\Exception\InvalidConfigException`).
 */
export class InvalidConfigError extends QueryError {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'InvalidConfigError';
    }
}

/**
 * A property a model does not have, read or written (`Yiisoft\ActiveRecord\UnknownPropertyException`).
 */
export class UnknownPropertyError extends QueryError {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'UnknownPropertyError';
    }
}

/**
 * A scope called by a name no scope of the query has (`BadMethodCallException` in the PHP).
 */
export class UnknownScopeError extends Error {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'UnknownScopeError';
    }
}
