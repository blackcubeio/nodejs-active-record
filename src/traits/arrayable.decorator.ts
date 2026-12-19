/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import { UnknownPropertyError } from '../active-record.errors';
import { composeMethods, isArrayValue } from '../internal/traits';
import { MagicActiveRecord } from '../magic-active-record';
import { ARRAYABLE, isArrayable } from './is-arrayable';
import type { IArrayable, IFields } from './traits.interfaces';

/**
 * What the PHP holds in an array: a list, rows by key, or an object written `{ … }`.
 */
type IArrayValue = unknown[] | Map<unknown, unknown> | Record<string, unknown>;

/**
 * The items of an array value, by key.
 */
function items(value: IArrayValue): Map<string, unknown> {
    let pairs: Array<[string, unknown]>;

    if (Array.isArray(value) === true) {
        pairs = value.map((item, index) => [String(index), item]);
    } else if (value instanceof Map) {
        pairs = [...value].map(([key, item]) => [String(key), item]);
    } else {
        pairs = Object.entries(value);
    }

    return new Map(pairs);
}

/**
 * A member of a model by its name, `null` when it holds no value. A name a `MagicActiveRecord` does not know gives
 * the error its properties give in the PHP.
 *
 * @throws UnknownPropertyError for a name a `MagicActiveRecord` does not know
 */
function member(model: AbstractActiveRecord, name: string): unknown {
    const value = (model as unknown as Record<string, unknown>)[name];

    if (value === undefined && model instanceof MagicActiveRecord && (name in model) === false) {
        throw new UnknownPropertyError(`Getting unknown property or relation: ${model.constructor.name}::${name}`);
    }

    return value ?? null;
}

/**
 * The first names of fields written `item.field.sub-field`: `item`. None when one of them is `*`.
 */
function rootFields(fields: string[]): string[] {
    const roots = fields.map((field) => field.split('.')[0]);

    return roots.includes('*') === true ? [] : [...new Set(roots)];
}

/**
 * The fields asked under a first name: `id` for `item.id` under `item`.
 */
function fieldsUnder(fields: string[], root: string): string[] {
    const prefix = `${root}.`;

    return [...new Set(fields.filter((field) => field.startsWith(prefix) === true).map((field) => field.slice(prefix.length)))];
}

/**
 * The fields `toArray()` gives: those of `fields()` that are asked — all of them when none is —, and those of
 * `extraFields()` that are asked to be expanded.
 */
function selectedFields(model: IArrayable, fields: string[], expand: string[]): IFields {
    const asked = rootFields(fields);
    const expanded = rootFields(expand);
    const selected: IFields = {};

    for (const [field, definition] of Object.entries(model.fields())) {
        if (asked.length === 0 || asked.includes(field) === true) {
            selected[field] = definition;
        }
    }

    if (expanded.length > 0) {
        for (const [field, definition] of Object.entries(model.extraFields())) {
            if (expanded.includes(field) === true) {
                selected[field] = definition;
            }
        }
    }

    return selected;
}

/**
 * The value of a field with the fields asked under it: what converts itself is converted with them, an array value
 * keeps the keys they name.
 */
function narrowed(value: unknown, fields: string[], expand: string[], field: string): unknown {
    const nestedFields = fieldsUnder(fields, field);
    const nestedExpand = fieldsUnder(expand, field);
    let result = value;

    if (isArrayable(value) === true) {
        result = value.toArray(nestedFields, nestedExpand);
    } else if (isArrayValue(value) === true && (nestedExpand.length > 0 || nestedFields.length > 0)) {
        result = filtered(value, nestedFields, nestedExpand);
    }

    return result;
}

/**
 * The keys of an array value that the fields name, each with the fields asked under it.
 */
function filtered(value: IArrayValue, fields: string[], expand: string[]): Record<string, unknown> {
    const held = items(value);
    const data: Record<string, unknown> = {};

    for (const field of [...rootFields(fields), ...rootFields(expand)]) {
        if (held.has(field) === true) {
            data[field] = narrowed(held.get(field), fields, expand, field);
        }
    }

    return data;
}

/**
 * A value with every object in it converted (`Yiisoft\Arrays\ArrayHelper::toArray()`): what converts itself by its
 * `toArray()`, any other object by its own properties.
 */
function converted(value: unknown): unknown {
    let result = value;

    if (Array.isArray(value) === true) {
        result = value.map(converted);
    } else if (value instanceof Map) {
        result = Object.fromEntries([...value].map(([key, item]) => [String(key), converted(item)]));
    } else if (isArrayValue(value) === true) {
        result = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, converted(item)]));
    } else if (isArrayable(value) === true) {
        result = converted(value.toArray([], [], true));
    } else if (typeof value === 'object' && value !== null) {
        result = converted(Object.fromEntries(Object.entries(value)));
    }

    return result;
}

const methods = {
    [ARRAYABLE]: true,

    /**
     * The fields `toArray()` gives when they are asked to be expanded: the relations that hold their models.
     */
    extraFields(this: AbstractActiveRecord): IFields {
        return Object.fromEntries(Object.keys(this.relatedRecords()).map((name) => [name, name]));
    },

    /**
     * The fields `toArray()` gives: the properties of the model.
     */
    fields(this: AbstractActiveRecord): IFields {
        return Object.fromEntries(this.propertyNames().map((name) => [name, name]));
    },

    /**
     * The model as an object of values.
     *
     * @param fields the fields asked, all those of `fields()` when empty or with `*`; `item.field` asks a field of
     * what a field holds
     * @param expand the fields of `extraFields()` to add, written the same way
     * @param recursive whether what the fields hold is converted too
     * @throws UnknownPropertyError when a field names a member a `MagicActiveRecord` does not know
     */
    toArray(this: AbstractActiveRecord & IArrayable, fields: string[] = [], expand: string[] = [], recursive = true): Record<string, unknown> {
        const data: Record<string, unknown> = {};

        for (const [field, definition] of Object.entries(selectedFields(this, fields, expand))) {
            const value = typeof definition === 'string' ? member(this, definition) : definition(this, field);

            data[field] = recursive === true ? narrowed(value, fields, expand, field) : value;
        }

        return recursive === true ? converted(data) as Record<string, unknown> : data;
    },
};

/**
 * A model that converts itself to an object of values (`Yiisoft\ActiveRecord\Trait\ArrayableTrait`). The interface
 * of the same name as the class gives the types:
 *
 *     @Arrayable()
 *     class Customer extends MagicActiveRecord {}
 *     interface Customer extends IArrayable {}
 *
 *     customer.toArray();                                     // every property
 *     customer.toArray(['name', 'email']);                    // these two
 *     customer.toArray(['name', 'profile.city'], ['profile']); // with a relation that holds its model
 *
 * A class writes its own `fields()` and `extraFields()` to give other fields: a name, or a function for each.
 * A field named by a string is read as a member of the model: a relation is one on a `MagicActiveRecord` only, and
 * it has to hold its models already (`await relation(name)`).
 */
export function Arrayable() {
    return (modelClass: abstract new (...values: never[]) => AbstractActiveRecord): void => {
        composeMethods(modelClass.prototype as object, methods);
    };
}
