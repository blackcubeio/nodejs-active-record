/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { hasPropertyValue, withPropertyValue } from '../../internal/properties';
import { BeforeInsert } from '../before-insert';
import { BeforeUpsert } from '../before-upsert';
import type { IEventHandler, IEventHandlersDecorator, IEventValue } from '../events.interfaces';
import { AttributeHandlerProvider } from './attribute-handler-provider';
import { EventHandlers } from './event-handlers.decorator';

/**
 * Gives a default value to the properties of a model before it is inserted: the properties that exist and are
 * `null` (`Yiisoft\ActiveRecord\Event\Handler\DefaultValueOnInsert`).
 */
export class DefaultValueOnInsertHandler extends AttributeHandlerProvider {
    /**
     * @param value the value, or what works it out from the event
     * @param propertyNames the names of the properties
     */
    constructor(protected readonly value: unknown = null, ...propertyNames: string[]) {
        super(...propertyNames);
    }

    getEventHandlers(): IEventHandler[] {
        return [
            this.handler(BeforeInsert, (event) => this.beforeInsert(event)),
            this.handler(BeforeUpsert, (event) => this.beforeUpsert(event)),
        ];
    }

    protected beforeInsert(event: BeforeInsert): void {
        const model = event.model;
        const value = typeof this.value === 'function' ? (this.value as IEventValue)(event) : this.value;

        for (const propertyName of this.getPropertyNames()) {
            if (model.hasProperty(propertyName) === true && model.get(propertyName) === null) {
                model.set(propertyName, value);
            }
        }
    }

    protected beforeUpsert(event: BeforeUpsert): void {
        const model = event.model;
        const value = typeof this.value === 'function' ? (this.value as IEventValue)(event) : this.value;

        for (const propertyName of this.getPropertyNames()) {
            if (
                model.hasProperty(propertyName) === true
                && model.get(propertyName) === null
                && hasPropertyValue(event.insertProperties, propertyName) === false
            ) {
                event.insertProperties = withPropertyValue(event.insertProperties ?? Object.keys(model.newValues()), propertyName, value);
            }
        }
    }
}

/**
 * A default value for the properties a model leaves `null` when it is inserted, on the class of a model or on a
 * property:
 *
 *     @DefaultValueOnInsert('draft', 'status')
 *     class Article extends MagicActiveRecord { … }
 *
 * @param value the value, or what works it out from the event
 * @param propertyNames the names of the properties; the property itself when declared on one
 */
export function DefaultValueOnInsert(value: unknown = null, ...propertyNames: string[]): IEventHandlersDecorator {
    return EventHandlers(new DefaultValueOnInsertHandler(value, ...propertyNames));
}
