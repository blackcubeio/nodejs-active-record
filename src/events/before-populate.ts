/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IRow } from '@blackcube/nodejs-query';
import type { AbstractActiveRecord } from '../active-record';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched before a model is filled with a row (`Yiisoft\ActiveRecord\Event\BeforePopulate`). A handler can change
 * the row. Its handlers are not awaited.
 */
export class BeforePopulate extends AbstractEvent {
    /**
     * @param model the model to fill
     * @param data the values the model is filled with, by name; `populateRecord()` takes them as the handlers leave
     * them
     */
    constructor(model: AbstractActiveRecord, public data: IRow) {
        super(model);
    }
}
