/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type BatchQueryResult, DataReader, type IRow, LogicError } from '@blackcube/nodejs-query';

/**
 * The models of a query read by batches, given one after the other (`Blackcube\ActiveRecord\BatchedDataReader`): the
 * relations asked by `with()` are read once for each batch, not once for each model.
 *
 *     for await (const owner of Owner.query().with('details').each(20)) { … }
 *
 * The reader only goes through the models: it has no count, no index and no result callback.
 */
export class BatchedDataReader<T = IRow> extends DataReader<T> {
    /**
     * @param batchResult the batches the models are read from
     */
    constructor(protected readonly batchResult: BatchQueryResult<T>) {
        super(async () => await Promise.resolve([]));
    }

    /**
     * @throws LogicError always
     */
    override async count(): Promise<number> {
        return await Promise.reject(new LogicError('count() is not supported on a batched data reader.'));
    }

    /**
     * The models with their position, counted over all the batches.
     */
    override async *entries(): AsyncGenerator<[string | number, T]> {
        let key = 0;

        for await (const batch of this.batchResult) {
            for (const model of batch.values()) {
                yield [key, model];
                key += 1;
            }
        }
    }

    /**
     * @throws LogicError always
     */
    override indexBy(): this {
        throw new LogicError('indexBy() is not supported on a batched data reader.');
    }

    /**
     * @throws LogicError always
     */
    override resultCallback<R = T>(): DataReader<R> {
        throw new LogicError('resultCallback() is not supported on a batched data reader.');
    }
}
