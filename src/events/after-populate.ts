/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IRow } from '@blackcube/nodejs-query';
import type { AbstractActiveRecord } from '../active-record';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched after a model was filled with a row (`Yiisoft\ActiveRecord\Event\AfterPopulate`). Its handlers are not
 * awaited.
 */
export class AfterPopulate extends AbstractEvent {
    /**
     * @param model the model filled
     * @param data the row the model was filled with
     */
    constructor(model: AbstractActiveRecord, readonly data: IRow) {
        super(model);
    }
}
