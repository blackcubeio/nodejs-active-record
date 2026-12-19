/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import type { IProperties } from '../active-record.interfaces';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched before the row of a model is updated (`Yiisoft\ActiveRecord\Event\BeforeUpdate`). A handler can change
 * what is updated; one that prevents it gives the number `update()` returns, `0` without one.
 */
export class BeforeUpdate extends AbstractEvent {
    /**
     * @param model the model being updated
     * @param properties what is updated — names, or values by name — the changed properties when `null`;
     * `update()` takes it as the handlers leave it
     */
    constructor(model: AbstractActiveRecord, public properties: IProperties | null) {
        super(model);
    }
}
