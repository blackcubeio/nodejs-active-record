/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';

/**
 * The base of the events of a model (`Yiisoft\ActiveRecord\Event\AbstractEvent`). A handler of a `Before…` event can
 * prevent the method that dispatched it, and give what the method returns instead:
 *
 *     event.preventDefault();
 *     event.returnValue(0);
 */
export abstract class AbstractEvent {
    /** Whether the method that dispatched the event is prevented. */
    protected defaultPrevented = false;

    /** Whether the handlers that follow are left out. */
    protected propagationStopped = false;

    /** What the method returns when it is prevented. */
    protected value: unknown = null;

    /**
     * @param model the model the event is about
     */
    constructor(readonly model: AbstractActiveRecord) {
    }

    /**
     * What the method that dispatched the event returns when it is prevented.
     */
    getReturnValue(): unknown {
        return this.value;
    }

    /**
     * Whether the method that dispatched the event is prevented.
     */
    isDefaultPrevented(): boolean {
        return this.defaultPrevented;
    }

    /**
     * Whether the handlers that follow are left out.
     */
    isPropagationStopped(): boolean {
        return this.propagationStopped;
    }

    /**
     * Prevent the method that dispatched the event.
     */
    preventDefault(): void {
        this.defaultPrevented = true;
    }

    /**
     * Give what the method that dispatched the event returns when it is prevented.
     */
    returnValue(returnValue: unknown): void {
        this.value = returnValue;
    }

    /**
     * Leave out the handlers that follow.
     */
    stopPropagation(): void {
        this.propagationStopped = true;
    }
}
