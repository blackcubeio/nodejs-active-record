/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AfterPopulate } from '../after-populate';
import type { IEventHandler, IEventHandlersDecorator, IEventValue } from '../events.interfaces';
import { AttributeHandlerProvider } from './attribute-handler-provider';
import { EventHandlers } from './event-handlers.decorator';

/**
 * Gives a default value to the properties of a model once it is filled with a row: the properties that exist and are
 * `null` (`Yiisoft\ActiveRecord\Event\Handler\DefaultValue`).
 */
export class DefaultValueHandler extends AttributeHandlerProvider {
    /**
     * @param value the value, or what works it out from the event
     * @param propertyNames the names of the properties
     */
    constructor(protected readonly value: unknown = null, ...propertyNames: string[]) {
        super(...propertyNames);
    }

    getEventHandlers(): IEventHandler[] {
        return [
            this.handler(AfterPopulate, (event) => this.afterPopulate(event)),
        ];
    }

    protected afterPopulate(event: AfterPopulate): void {
        const model = event.model;
        const value = typeof this.value === 'function' ? (this.value as IEventValue)(event) : this.value;

        for (const propertyName of this.getPropertyNames()) {
            if (model.hasProperty(propertyName) === true && model.get(propertyName) === null) {
                model.set(propertyName, value);
            }
        }
    }
}

/**
 * A default value for the properties a row leaves `null`, on the class of a model or on a property:
 *
 *     @DefaultValue('draft', 'status')
 *     class Article extends MagicActiveRecord { … }
 *
 * @param value the value, or what works it out from the event
 * @param propertyNames the names of the properties; the property itself when declared on one
 */
export function DefaultValue(value: unknown = null, ...propertyNames: string[]): IEventHandlersDecorator {
    return EventHandlers(new DefaultValueHandler(value, ...propertyNames));
}
