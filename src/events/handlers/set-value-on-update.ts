/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IProperties } from '../../active-record.interfaces';
import { withoutPropertyValues, withPropertyValue } from '../../internal/properties';
import { BeforeUpdate } from '../before-update';
import { BeforeUpsert } from '../before-upsert';
import type { IEventHandler, IEventHandlersDecorator, IEventValue } from '../events.interfaces';
import { AttributeHandlerProvider } from './attribute-handler-provider';
import { EventHandlers } from './event-handlers.decorator';

/**
 * Sets a value to the properties of a model before it is updated: the properties that exist
 * (`Yiisoft\ActiveRecord\Event\Handler\SetValueOnUpdate`).
 */
export class SetValueOnUpdateHandler extends AttributeHandlerProvider {
    /**
     * @param value the value, or what works it out from the event
     * @param propertyNames the names of the properties
     */
    constructor(protected readonly value: unknown = null, ...propertyNames: string[]) {
        super(...propertyNames);
    }

    getEventHandlers(): IEventHandler[] {
        return [
            this.handler(BeforeUpdate, (event) => this.beforeUpdate(event)),
            this.handler(BeforeUpsert, (event) => this.beforeUpsert(event)),
        ];
    }

    protected beforeUpdate(event: BeforeUpdate): void {
        const model = event.model;
        const value = typeof this.value === 'function' ? (this.value as IEventValue)(event) : this.value;

        for (const propertyName of this.getPropertyNames()) {
            if (model.hasProperty(propertyName) === true) {
                model.set(propertyName, value);
            }
        }
    }

    protected beforeUpsert(event: BeforeUpsert): void {
        if (event.updateProperties !== false) {
            const model = event.model;
            const value = typeof this.value === 'function' ? (this.value as IEventValue)(event) : this.value;
            let updateProperties: IProperties | null = null;

            for (const propertyName of this.getPropertyNames()) {
                if (model.hasProperty(propertyName) === true) {
                    updateProperties ??= event.updateProperties === true
                        ? withoutPropertyValues(event.insertProperties ?? model.newValues(), model.primaryKey())
                        : event.updateProperties;
                    updateProperties = withPropertyValue(updateProperties, propertyName, value);
                }
            }

            if (updateProperties !== null) {
                event.updateProperties = updateProperties;
            }
        }
    }
}

/**
 * A value set to properties each time a model is updated, on the class of a model or on a property:
 *
 *     @SetValueOnUpdate('edited', 'status')
 *     class Article extends MagicActiveRecord { … }
 *
 * @param value the value, or what works it out from the event
 * @param propertyNames the names of the properties; the property itself when declared on one
 */
export function SetValueOnUpdate(value: unknown = null, ...propertyNames: string[]): IEventHandlersDecorator {
    return EventHandlers(new SetValueOnUpdateHandler(value, ...propertyNames));
}
