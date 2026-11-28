/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidArgumentError } from '@blackcube/query';
import { ActiveQuery } from './active-query';
import { ActiveRecord } from './active-record';
import { InvalidCallError, UnknownPropertyError } from './active-record.errors';

/**
 * A relation getter: `getOrdersQuery` for the relation `orders`.
 */
const RELATION_GETTER = /^get(.+)Query$/;

/**
 * A name with its first letter in upper case: `name` → `Name`.
 */
function ucfirst(name: string): string {
    return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/**
 * A model whose relations are its `get<Name>Query()` methods, and whose getters, setters, columns and loaded
 * relations are read and written as properties (`Yiisoft\ActiveRecord\Trait\MagicRelationsTrait` and
 * `MagicPropertiesTrait`):
 *
 *     class Customer extends MagicActiveRecord {
 *         protected name: string | null = null;
 *
 *         getDisplayName(): string {
 *             return `Customer ${this.name}`;
 *         }
 *
 *         getOrdersQuery(): ActiveQuery<Order> {
 *             return this.hasMany(Order, { customerId: 'id' });
 *         }
 *     }
 *
 *     customer.displayName;                               // getDisplayName()
 *     const orders = await customer.relation('orders');   // read from the table
 *     customer.orders;                                    // the same models, once read
 *
 * A name the model does not have as a member is looked for in this order: a `get<Name>()` method, a column of the
 * table, a relation that holds its models. A relation that was not read yet gives an error: reading it takes a
 * query, `await model.relation(name)`. Any other name is `undefined`, as on any object; writing it gives an error.
 */
export class MagicActiveRecord extends ActiveRecord {
    constructor() {
        super();

        return MagicActiveRecord.proxied(this);
    }

    /**
     * The model behind what reads and writes the names it does not have as members.
     */
    protected static proxied<TModel extends MagicActiveRecord>(model: TModel): TModel {
        const isMember = (target: TModel, property: string | symbol): boolean => typeof property === 'symbol' || property in target;

        return new Proxy(model, {
            deleteProperty: (target, property) => (isMember(target, property) === true ? Reflect.deleteProperty(target, property) : target.magicUnset(property as string)),
            get: (target, property, receiver) => (isMember(target, property) === true ? Reflect.get(target, property, receiver) : (receiver as TModel).magicGet(property as string)),
            has: (target, property) => isMember(target, property) === true || target.magicIsset(property as string),
            set: (target, property, value, receiver) => (isMember(target, property) === true ? Reflect.set(target, property, value, receiver) : (receiver as TModel).magicSet(property as string, value)),
        });
    }

    /**
     * Whether a name can be read: a getter, a relation, a member or a column.
     */
    canGetProperty(name: string, checkVars = true): boolean {
        return this.method(`get${ucfirst(name)}`) !== null
            || this.hasRelationQuery(name) === true
            || (checkVars === true && Object.hasOwn(this, name) === true)
            || this.isColumn(name) === true;
    }

    /**
     * Whether a name can be written: a setter, a member or a column.
     */
    canSetProperty(name: string, checkVars = true): boolean {
        return this.method(`set${ucfirst(name)}`) !== null
            || (checkVars === true && Object.hasOwn(this, name) === true)
            || this.isColumn(name) === true;
    }

    override clone(): this {
        return MagicActiveRecord.proxied(super.clone());
    }

    /**
     * Whether the model has a `get<Name>Query()` method for a relation.
     */
    hasRelationQuery(name: string): boolean {
        return this.method(`get${ucfirst(name)}Query`) !== null;
    }

    /**
     * Whether a name is a property of the model: a getter, a setter, a relation, a member or a column.
     */
    isProperty(name: string, checkVars = true): boolean {
        return this.canGetProperty(name, checkVars) === true || this.canSetProperty(name, checkVars) === true;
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

    /**
     * The query of a relation: what its getter gives. The name of a relation is case-sensitive.
     *
     * @throws InvalidArgumentError when the model has no such relation, or when its getter gives no query of models
     */
    override relationQuery(name: string): ActiveQuery {
        const getter = `get${ucfirst(name)}Query`;
        const method = this.method(getter);
        const realName = `${name.charAt(0).toLowerCase()}${name.slice(1)}`;

        if (method === null) {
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
     * Whether a name is a column of the table of the model, as far as the schema of the table was read.
     */
    protected isColumn(name: string): boolean {
        let isColumn = false;

        try {
            isColumn = (this.db().getSchema().getCachedTableSchema(this.tableName())?.getColumn(name) ?? null) !== null;
        } catch (error: unknown) {
            // A model without a connection has no column to tell.
            isColumn = false;
        }

        return isColumn;
    }

    /**
     * What a name the model does not have as a member gives: its getter, the value of its column, or the models of
     * its relation.
     *
     * @throws InvalidCallError for a relation that was not read, and for a name that has a setter only
     */
    protected magicGet(name: string): unknown {
        const getter = this.method(`get${ucfirst(name)}`);
        let value: unknown;

        if (getter !== null) {
            value = getter.call(this);
        } else if (this.isColumn(name) === true) {
            value = this.get(name);
        } else if (this.isRelationPopulated(name) === true) {
            value = this.relatedRecords()[name];
        } else if (this.hasRelationQuery(name) === true) {
            throw new InvalidCallError(`Getting a relation that was not read: ${this.constructor.name}::${name}. Await relation('${name}') first.`);
        } else if (this.method(`set${ucfirst(name)}`) !== null) {
            throw new InvalidCallError(`Getting write-only property: ${this.constructor.name}::${name}`);
        }

        return value;
    }

    /**
     * Whether a name the model does not have as a member gives a value.
     */
    protected magicIsset(name: string): boolean {
        let isSet = false;

        try {
            const value = this.magicGet(name);

            isSet = value !== null && value !== undefined;
        } catch (error: unknown) {
            if (error instanceof InvalidCallError === false) {
                throw error;
            }
        }

        return isSet;
    }

    /**
     * Write a name the model does not have as a member: by its setter, or as the value of its column.
     *
     * @throws InvalidCallError for a name that has a getter only, and for a relation
     * @throws UnknownPropertyError for any other name
     */
    protected magicSet(name: string, value: unknown): boolean {
        const setter = this.method(`set${ucfirst(name)}`);

        if (setter !== null) {
            setter.call(this, value);
        } else if (this.isColumn(name) === true) {
            this.set(name, value);
        } else if (this.method(`get${ucfirst(name)}`) !== null || this.hasRelationQuery(name) === true) {
            throw new InvalidCallError(`Setting read-only property: ${this.constructor.name}::${name}`);
        } else {
            throw new UnknownPropertyError(`Setting unknown property: ${this.constructor.name}::${name}`);
        }

        return true;
    }

    /**
     * Forget a name the model does not have as a member: the relations linked by a column, or the models of a
     * relation.
     */
    protected magicUnset(name: string): boolean {
        if (this.isColumn(name) === true && this.hasDependentRelations(name) === true) {
            this.resetDependentRelations(name);
        } else if (this.isRelationPopulated(name) === true) {
            this.resetRelation(name);
        }

        return true;
    }

    /**
     * A method of the model by its name, `null` when it has none. It is looked for where the methods are, without
     * going through what reads the names the model does not have.
     */
    protected method(name: string): ((this: MagicActiveRecord, ...values: unknown[]) => unknown) | null {
        const candidate = (Object.getPrototypeOf(this) as Record<string, unknown>)[name];

        return typeof candidate === 'function' ? candidate as (this: MagicActiveRecord, ...values: unknown[]) => unknown : null;
    }

    /**
     * Set the value of a property on the model itself, whatever its name.
     */
    protected override populateProperty(name: string, value: unknown): void {
        Object.defineProperty(this, name, { configurable: true, enumerable: true, value, writable: true });
    }
}
