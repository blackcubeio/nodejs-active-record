/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import type { IProperties } from '../active-record.interfaces';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched before a model is inserted, or the row that holds its unique values updated
 * (`Yiisoft\ActiveRecord\Event\BeforeUpsert`). A handler can change what is inserted and what is updated.
 */
export class BeforeUpsert extends AbstractEvent {
    /**
     * @param model the model being inserted or updated
     * @param insertProperties what is inserted — names, or values by name — the changed properties when `null`
     * @param updateProperties what is updated when the row exists: `true` the inserted values, `false` nothing;
     * `upsert()` takes both as the handlers leave them
     */
    constructor(
        model: AbstractActiveRecord,
        public insertProperties: IProperties | null,
        public updateProperties: IProperties | boolean,
    ) {
        super(model);
    }
}
