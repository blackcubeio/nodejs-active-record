/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

/**
 * Give a class the methods of a trait. A method the class writes itself stays: the method of a class goes before the
 * one of a trait in the PHP.
 */
export function composeMethods(prototype: object, methods: object): void {
    for (const name of Reflect.ownKeys(methods)) {
        if (Object.hasOwn(prototype, name) === false) {
            Object.defineProperty(prototype, name, {
                configurable: true,
                enumerable: false,
                value: (methods as Record<string | symbol, unknown>)[name],
                writable: true,
            });
        }
    }
}

/**
 * Whether a value is what the PHP holds in an array: a list, rows by key, or an object written `{ … }`.
 */
export function isArrayValue(value: unknown): value is unknown[] | Map<unknown, unknown> | Record<string, unknown> {
    let isArray = Array.isArray(value) === true || value instanceof Map;

    if (isArray === false && typeof value === 'object' && value !== null) {
        const prototype = Object.getPrototypeOf(value) as object | null;

        isArray = prototype === null || prototype === Object.prototype;
    }

    return isArray;
}
