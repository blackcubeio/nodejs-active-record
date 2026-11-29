/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AbstractEvent } from './abstract-event';

/**
 * Dispatched before the row of a model is deleted (`Yiisoft\ActiveRecord\Event\BeforeDelete`). A handler that
 * prevents it gives the number `delete()` returns, `0` without one.
 */
export class BeforeDelete extends AbstractEvent {
}
