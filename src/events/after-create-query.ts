/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { ActiveQuery } from '../active-query';
import type { AbstractActiveRecord } from '../active-record';
import { AbstractEvent } from './abstract-event';

/**
 * Dispatched after the query of a model was created (`Yiisoft\ActiveRecord\Event\AfterCreateQuery`). A handler adds
 * to the query what every query of the model carries. Its handlers are not awaited.
 */
export class AfterCreateQuery extends AbstractEvent {
    /**
     * @param model the model the query is for
     * @param query the query created
     */
    constructor(model: AbstractActiveRecord, readonly query: ActiveQuery) {
        super(model);
    }
}
