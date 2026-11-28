/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidArgumentError } from '@blackcube/query';
import { ActiveQuery } from './active-query';
import { ActiveRecord } from './active-record';

/**
 * A relation getter: `getOrdersQuery` for the relation `orders`.
 */
const RELATION_GETTER = /^get(.+)Query$/;

/**
 * A model whose relations are its `get<Name>Query()` methods (`Yiisoft\ActiveRecord\Trait\MagicRelationsTrait`):
 *
 *     class Customer extends MagicActiveRecord {
 *         getOrdersQuery(): ActiveQuery<Order> {
 *             return this.hasMany(Order, { customerId: 'id' });
 *         }
 *     }
 *
 *     const orders = await customer.relation('orders');
 *     const customers = await Customer.query().with('orders').all();
 */
export class MagicActiveRecord extends ActiveRecord {
    /**
     * The query of a relation: what its getter gives. The name of a relation is case-sensitive.
     *
     * @throws InvalidArgumentError when the model has no such relation, or when its getter gives no query of models
     */
    override relationQuery(name: string): ActiveQuery {
        const getter = `get${name.charAt(0).toUpperCase()}${name.slice(1)}Query`;
        const method = (this as unknown as Record<string, unknown>)[getter];
        const realName = `${name.charAt(0).toLowerCase()}${name.slice(1)}`;

        if (typeof method !== 'function') {
            throw new InvalidArgumentError(`${this.constructor.name} has no relation named "${name}".`);
        }
        if (realName !== name) {
            throw new InvalidArgumentError(`Relation names are case sensitive. ${this.constructor.name} has a relation named "${realName}" instead of "${name}".`);
        }

        const query: unknown = method.call(this);

        if (query instanceof ActiveQuery === false) {
            throw new InvalidArgumentError(`Relation query method "${this.constructor.name}::${getter}()" should return type "ActiveQuery".`);
        }

        return query as ActiveQuery;
    }

    /**
     * The names of the relations of the model: one for each `get<Name>Query()` method.
     */
    relationNames(): string[] {
        const names: string[] = [];
        let prototype = Object.getPrototypeOf(this) as object | null;

        while (prototype !== null && prototype !== Object.prototype) {
            for (const method of Object.getOwnPropertyNames(prototype)) {
                const relation = RELATION_GETTER.exec(method)?.[1];

                if (relation !== undefined) {
                    names.push(`${relation.charAt(0).toLowerCase()}${relation.slice(1)}`);
                }
            }

            prototype = Object.getPrototypeOf(prototype) as object | null;
        }

        return [...new Set(names)];
    }
}
