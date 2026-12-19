/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidArgumentError } from '@blackcube/nodejs-query';
import type { AbstractActiveRecord, IRelatedRecords } from '../active-record';
import { composeMethods, isArrayValue } from '../internal/traits';
import { isActiveRecord } from '../is-active-record';

/**
 * The model as an object of members read by their names.
 */
function members(model: AbstractActiveRecord): Record<string, unknown> {
    return model as unknown as Record<string, unknown>;
}

const methods = {
    /**
     * Whether a name holds a value: a property of the model, then a member of the object, then a relation that
     * holds its models.
     */
    offsetExists(this: AbstractActiveRecord, offset: string): boolean {
        let exists = false;

        if (this.hasProperty(offset) === true) {
            exists = this.get(offset) !== null;
        } else if (Object.hasOwn(this, offset) === true) {
            exists = (members(this)[offset] ?? null) !== null;
        } else if (this.isRelationPopulated(offset) === true) {
            exists = this.relatedRecords()[offset] !== null;
        }

        return exists;
    },

    /**
     * The value of a name: a property of the model, then a member of the object, then the models of a relation,
     * read from the table when the relation does not hold them yet.
     *
     * @throws InvalidArgumentError when the name is none of them
     */
    async offsetGet(this: AbstractActiveRecord, offset: string): Promise<unknown> {
        await this.readTableSchema();

        let value: unknown;

        if (this.hasProperty(offset) === true) {
            value = this.get(offset);
        } else if (Object.hasOwn(this, offset) === true) {
            value = members(this)[offset] ?? null;
        } else {
            value = await this.relation(offset);
        }

        return value;
    },

    /**
     * Write a name: a property of the model, then a member of the object; under any other name a model, rows or
     * `null` are the models of a relation.
     *
     * @throws InvalidArgumentError for any other value under any other name
     */
    offsetSet(this: AbstractActiveRecord, offset: string, value: unknown): void {
        if (this.hasProperty(offset) === true) {
            this.set(offset, value);
        } else if (Object.hasOwn(this, offset) === true) {
            members(this)[offset] = value;
        } else if (value === null || isActiveRecord(value) === true || isArrayValue(value) === true) {
            this.populateRelation(offset, value as IRelatedRecords);
        } else {
            throw new InvalidArgumentError(`Setting unknown property: ${this.constructor.name}::${offset}`);
        }
    },

    /**
     * Remove a name: a property of the model or a member of the object is left without a value, as a property that
     * is unset in the PHP; any other name is a relation that forgets its models.
     */
    offsetUnset(this: AbstractActiveRecord, offset: string): void {
        if (this.hasProperty(offset) === true || Object.hasOwn(this, offset) === true) {
            this.set(offset, null);
            members(this)[offset] = undefined;
        } else {
            this.resetRelation(offset);
        }
    },
};

/**
 * A model whose properties and relations are read, written, tested and removed by their names
 * (`Yiisoft\ActiveRecord\Trait\ArrayAccessTrait`). The interface of the same name as the class gives the types:
 *
 *     @ArrayAccess()
 *     class Customer extends ActiveRecord {}
 *     interface Customer extends IArrayAccess {}
 *
 *     customer.offsetSet('name', 'Qiang');
 *     customer.offsetExists('name');               // true
 *     await customer.offsetGet('orders');          // the models of the relation, read from the table
 *     customer.offsetUnset('orders');
 *
 * `model['name']` is `model.name` in JavaScript: it is not these methods. `offsetGet()` is a promise, as reading a
 * relation takes a query; the three others need the schema of the table to be read (`await readTableSchema()`, or
 * a model read from the table).
 */
export function ArrayAccess() {
    return (modelClass: abstract new (...values: never[]) => AbstractActiveRecord): void => {
        composeMethods(modelClass.prototype as object, methods);
    };
}
