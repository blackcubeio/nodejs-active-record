/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IProperties, IPropertyValues } from '../active-record.interfaces';

/**
 * Whether the properties a model writes hold a value under a name: the `isset($properties[$name])` of the PHP, false
 * for a name given without a value and for a `null`.
 */
export function hasPropertyValue(properties: IProperties | null, name: string): boolean {
    let holders: IPropertyValues[] = [];

    if (Array.isArray(properties) === true) {
        holders = properties.filter((item): item is IPropertyValues => typeof item !== 'string');
    } else if (properties !== null) {
        holders = [properties];
    }

    return holders.some((values) => (values[name] ?? null) !== null);
}

/**
 * The properties a model writes with a value under a name: the `$properties[$name] = $value` of the PHP. A value the
 * name already has is replaced where it is; a new one goes last.
 */
export function withPropertyValue(properties: IProperties, name: string, value: unknown): IProperties {
    let result: IProperties;

    if (Array.isArray(properties) === true) {
        const position = properties.findIndex((item) => typeof item !== 'string' && Object.hasOwn(item, name) === true);

        result = position === -1
            ? [...properties, { [name]: value }]
            : properties.map((item, index) => (index === position ? { ...(item as IPropertyValues), [name]: value } : item));
    } else {
        result = { ...properties, [name]: value };
    }

    return result;
}

/**
 * The properties a model writes without the values held under some names: the `array_diff_key()` of the PHP. A name
 * given without a value stays.
 */
export function withoutPropertyValues(properties: IProperties, names: string[]): IProperties {
    const without = (values: IPropertyValues): IPropertyValues => Object.fromEntries(Object.entries(values).filter(([name]) => names.includes(name) === false));

    return Array.isArray(properties) === true
        ? properties
            .map((item) => (typeof item === 'string' ? item : without(item)))
            .filter((item) => typeof item === 'string' || Object.keys(item).length > 0)
        : without(properties);
}
