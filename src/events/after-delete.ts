/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched after the row of a model was deleted (`Yiisoft\ActiveRecord\Event\AfterDelete`).
 */
export class AfterDelete extends AbstractEvent {
    /**
     * @param model the model deleted
     * @param count the number of rows deleted; `delete()` returns it as the handlers leave it
     */
    constructor(model: AbstractActiveRecord, public count: number) {
        super(model);
    }
}
