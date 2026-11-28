/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { ActiveRecord } from './active-record';

/**
 * What sets a property of a model where the model holds it.
 */
type IPopulateProperty = (this: ActiveRecord, name: string, value: unknown) => void;

/**
 * A model whose properties are set through their setters (`Blackcube\ActiveRecord\PopulatePropertyTrait`): a row
 * read from the table fills `name` by `setName()` when the model has one, and sets the property otherwise. For the
 * models that declare their properties `protected`, with getters and setters.
 *
 *     @PopulateProperty()
 *     class Customer extends ActiveRecord {
 *         protected name: string | null = null;
 *
 *         setName(name: string | null): void {
 *             this.name = name;
 *         }
 *     }
 */
export function PopulateProperty() {
    return <TClass extends abstract new (...args: never[]) => ActiveRecord>(modelClass: TClass, _context: ClassDecoratorContext<TClass>): void => {
        const prototype = modelClass.prototype as unknown as { populateProperty: IPopulateProperty };
        const inherited = prototype.populateProperty;

        prototype.populateProperty = function (this: ActiveRecord, name: string, value: unknown): void {
            const setter = (this as unknown as Record<string, unknown>)[`set${name.charAt(0).toUpperCase()}${name.slice(1)}`];

            if (typeof setter === 'function') {
                setter.call(this, value);
            } else {
                inherited.call(this, name, value);
            }
        };
    };
}
