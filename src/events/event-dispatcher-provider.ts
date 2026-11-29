/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { EventDispatcher } from './event-dispatcher';
import type { IEventDispatcher, IEventHandler } from './events.interfaces';
import { eventHandlerProviders } from './handlers/event-handlers.decorator';

/**
 * The dispatcher of events of each class of models (`Yiisoft\ActiveRecord\Event\EventDispatcherProvider`). The
 * dispatcher of a class is created the first time it is asked for, with the handlers declared on the class and on
 * its properties, and kept.
 */
export class EventDispatcherProvider {
    protected static dispatchers = new Map<object, IEventDispatcher>();

    /**
     * The dispatcher of a class of models.
     */
    static get(targetClass: object): IEventDispatcher {
        let dispatcher = this.dispatchers.get(targetClass);

        if (dispatcher === undefined) {
            dispatcher = new EventDispatcher(this.getListenersFromDecorators(targetClass));
            this.dispatchers.set(targetClass, dispatcher);
        }

        return dispatcher;
    }

    /**
     * Forget every dispatcher: each is created again when asked for.
     */
    static reset(): void {
        this.dispatchers = new Map<object, IEventDispatcher>();
    }

    /**
     * Give the dispatcher of a class of models.
     */
    static set(targetClass: object, dispatcher: IEventDispatcher): void {
        this.dispatchers.set(targetClass, dispatcher);
    }

    /**
     * The handlers declared on a class of models and on its properties, each with the class of the events it
     * handles.
     */
    protected static getListenersFromDecorators(targetClass: object): IEventHandler[] {
        return eventHandlerProviders(targetClass).flatMap((provider) => provider.getEventHandlers());
    }
}
