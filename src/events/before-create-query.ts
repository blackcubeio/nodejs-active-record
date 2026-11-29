/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AbstractEvent } from './abstract-event';

/**
 * Dispatched before the query of a model is created (`Yiisoft\ActiveRecord\Event\BeforeCreateQuery`). A handler that
 * prevents it gives the query `query()` returns. Its handlers are not awaited.
 */
export class BeforeCreateQuery extends AbstractEvent {
}
