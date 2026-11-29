/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractEvent } from './abstract-event';

/**
 * A class of events: `BeforeInsert`, `AfterDelete`, or `AbstractEvent` for all of them.
 */
export type IEventClass<TEvent extends AbstractEvent = AbstractEvent> = abstract new (...values: never[]) => TEvent;

/**
 * What handles an event. A handler of an event of writing — insert, update, save, delete, upsert — can return a
 * promise, which is awaited; a handler of the creation of a query or of the filling of a model cannot.
 */
export type IEventListener<TEvent extends AbstractEvent = AbstractEvent> = (event: TEvent) => void | Promise<void>;

/**
 * A handler with the class of the events it handles.
 */
export type IEventHandler = [eventClass: IEventClass, listener: IEventListener];

/**
 * A value a handler sets, worked out from the event when it is needed.
 */
export type IEventValue = (event: AbstractEvent) => unknown;

/**
 * What declares the handlers of a model: on its class, or on one of its properties.
 */
export type IEventHandlersDecorator = (target: object, propertyName?: string | symbol) => void;

/**
 * What gives an event to its handlers (`Psr\EventDispatcher\EventDispatcherInterface`).
 */
export interface IEventDispatcher {
    /**
     * Give an event to its handlers, one after the other, each awaited.
     */
    dispatch<TEvent extends AbstractEvent>(event: TEvent): Promise<TEvent>;

    /**
     * Give an event to its handlers without awaiting them: for the events dispatched where nothing is awaited, the
     * creation of a query and the filling of a model.
     */
    dispatchSync<TEvent extends AbstractEvent>(event: TEvent): TEvent;
}
