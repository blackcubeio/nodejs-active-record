/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractEvent } from '../abstract-event';
import type { IEventClass, IEventHandler, IEventListener } from '../events.interfaces';

/**
 * The base of what gives a model its handlers of events (`Yiisoft\ActiveRecord\Event\Handler\AttributeHandlerProvider`).
 * A provider is declared on the class of a model, or on one of its properties, by `@EventHandlers(provider)`:
 *
 *     class ResetCacheHandler extends AttributeHandlerProvider {
 *         getEventHandlers(): IEventHandler[] {
 *             return [
 *                 this.handler(AfterInsert, (event) => this.reset(event)),
 *                 this.handler(AfterDelete, (event) => this.reset(event)),
 *             ];
 *         }
 *     }
 *
 *     @EventHandlers(new ResetCacheHandler())
 *     class Customer extends MagicActiveRecord { … }
 */
export abstract class AttributeHandlerProvider {
    /** The names of the properties the handlers apply to. */
    protected propertyNames: string[];

    /**
     * @param propertyNames the names of the properties the handlers apply to
     */
    constructor(...propertyNames: string[]) {
        this.propertyNames = propertyNames;
    }

    /**
     * The handlers, each with the class of the events it handles.
     */
    abstract getEventHandlers(): IEventHandler[];

    /**
     * The names of the properties the handlers apply to.
     */
    getPropertyNames(): string[] {
        return this.propertyNames;
    }

    /**
     * Set the names of the properties the handlers apply to. A provider declared on a property is given the name of
     * that property.
     */
    setPropertyNames(propertyNames: string[]): void {
        this.propertyNames = propertyNames;
    }

    /**
     * A handler with the class of the events it handles.
     */
    protected handler<TEvent extends AbstractEvent>(eventClass: IEventClass<TEvent>, listener: IEventListener<TEvent>): IEventHandler {
        return [eventClass, listener as IEventListener];
    }
}
