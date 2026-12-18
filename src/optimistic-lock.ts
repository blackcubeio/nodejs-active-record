/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { QueryError } from '@blackcube/nodejs-query';

/**
 * A model that holds the version of its row (`Yiisoft\ActiveRecord\OptimisticLockInterface`): `update()` and
 * `delete()` write only when the row still has the version the model has read, and raise `OptimisticLockError`
 * otherwise. The column of the version is a `BIGINT DEFAULT 0`.
 */
export interface IOptimisticLock {
    /**
     * The name of the property that holds the version of the row.
     */
    optimisticLockPropertyName(): string;
}

/**
 * Whether a model holds the version of its row — `instanceof OptimisticLockInterface` in the PHP.
 */
export function isOptimisticLock(model: unknown): model is IOptimisticLock {
    return typeof model === 'object'
        && model !== null
        && typeof (model as Partial<IOptimisticLock>).optimisticLockPropertyName === 'function';
}

/**
 * A row that was written by someone else since the model has read it
 * (`Yiisoft\ActiveRecord\OptimisticLockException`).
 */
export class OptimisticLockError extends QueryError {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'OptimisticLockError';
    }
}
