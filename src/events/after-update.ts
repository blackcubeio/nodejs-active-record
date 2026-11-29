/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched after the row of a model was updated (`Yiisoft\ActiveRecord\Event\AfterUpdate`).
 */
export class AfterUpdate extends AbstractEvent {
    /**
     * @param model the model updated
     * @param count the number of rows updated; `update()` returns it as the handlers leave it
     */
    constructor(model: AbstractActiveRecord, public count: number) {
        super(model);
    }
}
