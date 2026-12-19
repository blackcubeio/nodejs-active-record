/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AbstractEvent } from './abstract-event';

/**
 * Dispatched after a model was inserted, or the row that holds its unique values updated
 * (`Yiisoft\ActiveRecord\Event\AfterUpsert`).
 */
export class AfterUpsert extends AbstractEvent {
}
