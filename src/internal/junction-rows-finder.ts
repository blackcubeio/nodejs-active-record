/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IRow } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../active-query';
import type { AbstractActiveRecord } from '../active-record';
import { ModelRelationFilter } from './model-relation-filter';

/**
 * Reads the rows of a junction table for a set of models (`Yiisoft\ActiveRecord\Internal\JunctionRowsFinder`).
 */
export class JunctionRowsFinder {
    /**
     * The rows of the junction table linked to the models.
     *
     * @param query the query of the junction table, set by `viaTable()`
     * @param models the models, or the rows, the relation starts from
     */
    static async find(query: ActiveQuery, models: Array<AbstractActiveRecord | IRow>): Promise<IRow[]> {
        await query.getModel().readTableSchema();
        ModelRelationFilter.apply(query, models);

        return await query.asArray().all<IRow>() as IRow[];
    }
}
