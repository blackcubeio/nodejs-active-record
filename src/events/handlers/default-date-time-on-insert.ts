/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IEventHandlersDecorator } from '../events.interfaces';
import { DefaultValueOnInsertHandler } from './default-value-on-insert';
import { EventHandlers } from './event-handlers.decorator';

/**
 * Gives the date of the moment to the properties of a model before it is inserted: the properties that exist and are
 * `null`, `created_at` and `updated_at` unless names are given
 * (`Yiisoft\ActiveRecord\Event\Handler\DefaultDateTimeOnInsert`).
 */
export class DefaultDateTimeOnInsertHandler extends DefaultValueOnInsertHandler {
    /**
     * @param value the value, or what works it out from the event; the date of the moment when `null`
     * @param propertyNames the names of the properties, `created_at` and `updated_at` without any
     */
    constructor(value: unknown = null, ...propertyNames: string[]) {
        super(value ?? ((): Date => new Date()), ...(propertyNames.length === 0 ? ['created_at', 'updated_at'] : propertyNames));
    }
}

/**
 * The date of the moment for the properties a model leaves `null` when it is inserted, on the class of a model or on
 * a property:
 *
 *     @DefaultDateTimeOnInsert(null, 'dateCreate')
 *     @DefaultDateTimeOnInsert(null, 'dateUpdate')
 *     class Content extends MagicActiveRecord { … }
 *
 * @param value the value, or what works it out from the event; the date of the moment when `null`
 * @param propertyNames the names of the properties, `created_at` and `updated_at` without any; the property itself
 * when declared on one
 */
export function DefaultDateTimeOnInsert(value: unknown = null, ...propertyNames: string[]): IEventHandlersDecorator {
    return EventHandlers(new DefaultDateTimeOnInsertHandler(value, ...propertyNames));
}
