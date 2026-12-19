/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IEventHandlersDecorator } from '../events.interfaces';
import { EventHandlers } from './event-handlers.decorator';
import { SetValueOnUpdateHandler } from './set-value-on-update';

/**
 * Sets the date of the moment to the properties of a model before it is updated: the properties that exist,
 * `updated_at` unless names are given (`Yiisoft\ActiveRecord\Event\Handler\SetDateTimeOnUpdate`).
 */
export class SetDateTimeOnUpdateHandler extends SetValueOnUpdateHandler {
    /**
     * @param value the value, or what works it out from the event; the date of the moment when `null`
     * @param propertyNames the names of the properties, `updated_at` without any
     */
    constructor(value: unknown = null, ...propertyNames: string[]) {
        super(value ?? ((): Date => new Date()), ...(propertyNames.length === 0 ? ['updated_at'] : propertyNames));
    }
}

/**
 * The date of the moment set to properties each time a model is updated, on the class of a model or on a property:
 *
 *     @SetDateTimeOnUpdate(null, 'dateUpdate')
 *     class Content extends MagicActiveRecord { … }
 *
 * @param value the value, or what works it out from the event; the date of the moment when `null`
 * @param propertyNames the names of the properties, `updated_at` without any; the property itself when declared on
 * one
 */
export function SetDateTimeOnUpdate(value: unknown = null, ...propertyNames: string[]): IEventHandlersDecorator {
    return EventHandlers(new SetDateTimeOnUpdateHandler(value, ...propertyNames));
}
