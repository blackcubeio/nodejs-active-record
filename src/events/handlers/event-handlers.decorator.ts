/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IEventHandlersDecorator } from '../events.interfaces';
import type { AttributeHandlerProvider } from './attribute-handler-provider';

/**
 * The providers declared on each class of models, in the order they are written.
 */
const declaredOnClasses = new WeakMap<object, AttributeHandlerProvider[]>();

/**
 * The providers declared on the properties of each class of models, with the name of their property.
 */
const declaredOnProperties = new WeakMap<object, Array<[propertyName: string, provider: AttributeHandlerProvider]>>();

/**
 * Declare the handlers of events of a model, on its class or on one of its properties — what an attribute that
 * extends `AttributeHandlerProvider` does in PHP:
 *
 *     @EventHandlers(new ResetCacheHandler())
 *     class Customer extends MagicActiveRecord {
 *         @EventHandlers(new DefaultValueOnInsertHandler('new'))
 *         status: string | null = null;
 *     }
 *
 * Declared on a property, the provider is given the name of that property. The handlers declared on a class are
 * those of that class only, not of the classes that extend it; those declared on a property go with the property to
 * the classes that extend its class.
 */
export function EventHandlers(provider: AttributeHandlerProvider): IEventHandlersDecorator {
    return (target: object, propertyName?: string | symbol): void => {
        if (propertyName === undefined) {
            // The decorators of a class are applied from the last one written to the first.
            declaredOnClasses.set(target, [provider, ...(declaredOnClasses.get(target) ?? [])]);
        } else {
            const modelClass = typeof target === 'function' ? target : target.constructor;
            const declared = declaredOnProperties.get(modelClass) ?? [];
            const name = String(propertyName);
            const position = declared.findIndex(([declaredName]) => declaredName === name);

            provider.setPropertyNames([name]);
            // The decorators of a property too: each goes before the ones already applied to its property.
            declared.splice(position === -1 ? declared.length : position, 0, [name, provider]);
            declaredOnProperties.set(modelClass, declared);
        }
    };
}

/**
 * The providers of a class of models: those declared on the class, then those declared on its properties and on the
 * properties of the classes it extends.
 */
export function eventHandlerProviders(modelClass: object): AttributeHandlerProvider[] {
    const providers = [...(declaredOnClasses.get(modelClass) ?? [])];
    let current: object | null = modelClass;

    while (current !== null && current !== Function.prototype) {
        providers.push(...(declaredOnProperties.get(current) ?? []).map(([, provider]) => provider));
        current = Object.getPrototypeOf(current) as object | null;
    }

    return providers;
}
