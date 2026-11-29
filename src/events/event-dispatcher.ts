/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidCallError } from '../active-record.errors';
import type { AbstractEvent } from './abstract-event';
import type { IEventClass, IEventDispatcher, IEventHandler, IEventListener } from './events.interfaces';

/**
 * Gives an event to the handlers of its class, then to those of the classes it extends, in the order they were
 * added (`Yiisoft\EventDispatcher\Dispatcher\Dispatcher` with its `Provider`). A handler that stops the propagation
 * leaves out the ones that follow.
 */
export class EventDispatcher implements IEventDispatcher {
    protected readonly listeners = new Map<IEventClass, IEventListener[]>();

    /**
     * @param handlers the handlers, each with the class of the events it handles
     */
    constructor(handlers: IEventHandler[] = []) {
        for (const [eventClass, listener] of handlers) {
            this.add(eventClass, listener);
        }
    }

    /**
     * Add a handler of a class of events.
     */
    add<TEvent extends AbstractEvent>(eventClass: IEventClass<TEvent>, listener: IEventListener<TEvent>): this {
        const listeners = this.listeners.get(eventClass) ?? [];

        listeners.push(listener as IEventListener);
        this.listeners.set(eventClass, listeners);

        return this;
    }

    async dispatch<TEvent extends AbstractEvent>(event: TEvent): Promise<TEvent> {
        const listeners = this.getListenersForEvent(event);

        for (let index = 0; index < listeners.length && event.isPropagationStopped() === false; index += 1) {
            await listeners[index](event);
        }

        return event;
    }

    /**
     * @throws InvalidCallError when a handler returns a promise
     */
    dispatchSync<TEvent extends AbstractEvent>(event: TEvent): TEvent {
        const listeners = this.getListenersForEvent(event);

        for (let index = 0; index < listeners.length && event.isPropagationStopped() === false; index += 1) {
            if (listeners[index](event) instanceof Promise) {
                throw new InvalidCallError(`The handlers of ${event.constructor.name} are not awaited: a handler that returns a promise cannot handle it.`);
            }
        }

        return event;
    }

    /**
     * The handlers of an event: those of its class, then those of each class it extends.
     */
    protected getListenersForEvent(event: AbstractEvent): IEventListener[] {
        const listeners: IEventListener[] = [];
        let prototype = Object.getPrototypeOf(event) as { constructor: IEventClass } | null;

        while (prototype !== null && prototype !== Object.prototype) {
            listeners.push(...(this.listeners.get(prototype.constructor) ?? []));
            prototype = Object.getPrototypeOf(prototype) as { constructor: IEventClass } | null;
        }

        return listeners;
    }
}
