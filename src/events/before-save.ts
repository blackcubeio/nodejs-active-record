/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import type { IProperties } from '../active-record.interfaces';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched before a model is saved, inserted or updated (`Yiisoft\ActiveRecord\Event\BeforeSave`). A handler can
 * change what is saved.
 */
export class BeforeSave extends AbstractEvent {
    /**
     * @param model the model being saved
     * @param properties what is saved — names, or values by name — the changed properties when `null`; `save()`
     * takes it as the handlers leave it
     */
    constructor(model: AbstractActiveRecord, public properties: IProperties | null) {
        super(model);
    }
}
