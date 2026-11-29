/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';
import { composeMethods } from '../internal/traits';
import type { IArrayIterator } from './traits.interfaces';

const methods = {
    [Symbol.iterator](this: AbstractActiveRecord & IArrayIterator): IterableIterator<[string, unknown]> {
        return this.getIterator();
    },

    /**
     * The properties of the model, each as its name and its value.
     */
    getIterator(this: AbstractActiveRecord): IterableIterator<[string, unknown]> {
        return Object.entries(this.propertyValues())[Symbol.iterator]();
    },
};

/**
 * A model whose properties are gone through one after the other (`Yiisoft\ActiveRecord\Trait\ArrayIteratorTrait`).
 * The interface of the same name as the class gives the types:
 *
 *     @ArrayIterator()
 *     class Customer extends ActiveRecord {}
 *     interface Customer extends IArrayIterator {}
 *
 *     for (const [name, value] of customer) {
 *         // …
 *     }
 */
export function ArrayIterator() {
    return (modelClass: abstract new (...values: never[]) => AbstractActiveRecord): void => {
        composeMethods(modelClass.prototype as object, methods);
    };
}
