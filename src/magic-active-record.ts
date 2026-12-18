/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type IRow, InvalidArgumentError } from '@blackcube/nodejs-query';
import { ActiveQuery, type IModelSource } from './active-query';
import { type AbstractActiveRecord, ActiveRecord } from './active-record';
import { InvalidCallError, UnknownPropertyError } from './active-record.errors';
import type { IProperties } from './active-record.interfaces';
import { AfterCreateQuery } from './events/after-create-query';
import { AfterDelete } from './events/after-delete';
import { AfterInsert } from './events/after-insert';
import { AfterPopulate } from './events/after-populate';
import { AfterSave } from './events/after-save';
import { AfterUpdate } from './events/after-update';
import { AfterUpsert } from './events/after-upsert';
import { BeforeCreateQuery } from './events/before-create-query';
import { BeforeDelete } from './events/before-delete';
import { BeforeInsert } from './events/before-insert';
import { BeforePopulate } from './events/before-populate';
import { BeforeSave } from './events/before-save';
import { BeforeUpdate } from './events/before-update';
import { BeforeUpsert } from './events/before-upsert';
import { EventDispatcherProvider } from './events/event-dispatcher-provider';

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
 * A model whose relations are its `get<Name>Query()` methods, whose getters, setters, columns and loaded relations
 * are read and written as properties, and whose life dispatches events (`Yiisoft\ActiveRecord\Trait\MagicRelationsTrait`,
 * `MagicPropertiesTrait` and `EventsTrait`):
 *
 *     @DefaultDateTimeOnInsert(null, 'dateCreate')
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
 *
 * `insert()`, `update()`, `save()`, `delete()` and `upsert()` dispatch an event before and after, to the handlers
 * declared on the class of the model and on its properties; each handler is awaited. `query()` and
 * `populateRecord()` do too, without awaiting their handlers. A handler of a `Before…` event can prevent the method.
 */
export class MagicActiveRecord extends ActiveRecord {
    constructor() {
        super();

        return MagicActiveRecord.proxied(this);
    }

    /**
     * A query of the models of the class, between `BeforeCreateQuery` and `AfterCreateQuery`.
     *
     * @param modelClass the class or the model the query is for, the class itself when `null`
     * @throws TypeError when a handler prevents the creation of the query without giving one
     */
    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ActiveQuery<TModel> {
        const source: IModelSource<TModel> = modelClass ?? this;
        const model = typeof source === 'function' ? new source() : source;
        const eventDispatcher = EventDispatcherProvider.get(model.constructor);
        const event = eventDispatcher.dispatchSync(new BeforeCreateQuery(model));
        let query: ActiveQuery<TModel>;

        if (event.isDefaultPrevented() === true) {
            const given = event.getReturnValue();

            if (given instanceof ActiveQuery === false) {
                throw new TypeError(`${model.constructor.name}.query(): a handler that prevents the creation of the query must give one.`);
            }

            query = given as ActiveQuery<TModel>;
        } else {
            query = super.query.call(this, model) as ActiveQuery<TModel>;
            eventDispatcher.dispatchSync(new AfterCreateQuery(model, query as unknown as ActiveQuery));
        }

        return query;
    }

    /**
     * The model behind what reads and writes the names it does not have as members. A method is not written over by
     * its name: the value would hide the method on the model without reaching an elastic property of that name,
     * which `set()` writes and `get()` reads.
     *
     * @throws InvalidCallError when the name of a method is written as a property
     */
    protected static proxied<TModel extends MagicActiveRecord>(model: TModel): TModel {
        const isMember = (target: TModel, property: string | symbol): boolean => typeof property === 'symbol' || property in target;
        const writeMember = (target: TModel, property: string | symbol, value: unknown, receiver: unknown): boolean => {
            if (typeof property === 'string' && Object.hasOwn(target, property) === false && target.method(property) !== null) {
                throw new InvalidCallError(`Setting a method: ${target.constructor.name}::${property}`);
            }

            return Reflect.set(target, property, value, receiver);
        };

        return new Proxy(model, {
            deleteProperty: (target, property) => (isMember(target, property) === true ? Reflect.deleteProperty(target, property) : target.magicUnset(property as string)),
            get: (target, property, receiver) => (isMember(target, property) === true ? Reflect.get(target, property, receiver) : (receiver as TModel).magicGet(property as string)),
            has: (target, property) => isMember(target, property) === true || target.magicIsset(property as string),
            set: (target, property, value, receiver) => (isMember(target, property) === true ? writeMember(target, property, value, receiver) : (receiver as TModel).magicSet(property as string, value)),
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
     * Delete the row of the model, between `BeforeDelete` and `AfterDelete`.
     *
     * @returns the number of rows deleted; what the handler gives, or `0`, when a handler prevents it
     */
    override async delete(): Promise<number> {
        await this.readTableSchema();

        const eventDispatcher = EventDispatcherProvider.get(this.constructor);
        const event = await eventDispatcher.dispatch(new BeforeDelete(this));
        let result: number;

        if (event.isDefaultPrevented() === true) {
            result = (event.getReturnValue() as number | null) ?? 0;
        } else {
            result = (await eventDispatcher.dispatch(new AfterDelete(this, await super.delete()))).count;
        }

        return result;
    }

    /**
     * Whether the model has a `get<Name>Query()` method for a relation.
     */
    hasRelationQuery(name: string): boolean {
        return this.method(`get${ucfirst(name)}Query`) !== null;
    }

    /**
     * Insert the model as a new row, between `BeforeInsert` and `AfterInsert`.
     */
    override async insert(properties: IProperties | null = null): Promise<void> {
        await this.readTableSchema();

        const eventDispatcher = EventDispatcherProvider.get(this.constructor);
        const event = await eventDispatcher.dispatch(new BeforeInsert(this, properties));

        if (event.isDefaultPrevented() === false) {
            await super.insert(event.properties);
            await eventDispatcher.dispatch(new AfterInsert(this));
        }
    }

    /**
     * Whether a name is a property of the model: a getter, a setter, a relation, a member or a column.
     */
    isProperty(name: string, checkVars = true): boolean {
        return this.canGetProperty(name, checkVars) === true || this.canSetProperty(name, checkVars) === true;
    }

    /**
     * Fill the model with a row read from the table, between `BeforePopulate` and `AfterPopulate`. The handlers of
     * both are not awaited.
     */
    override populateRecord(row: IRow): this {
        const eventDispatcher = EventDispatcherProvider.get(this.constructor);
        const event = eventDispatcher.dispatchSync(new BeforePopulate(this, { ...row }));

        if (event.isDefaultPrevented() === false) {
            super.populateRecord(event.data);
            eventDispatcher.dispatchSync(new AfterPopulate(this, event.data));
        }

        return this;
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
     * Insert the model when it is new, update it otherwise, between `BeforeSave` and `AfterSave`.
     */
    override async save(properties: IProperties | null = null): Promise<void> {
        await this.readTableSchema();

        const eventDispatcher = EventDispatcherProvider.get(this.constructor);
        const event = await eventDispatcher.dispatch(new BeforeSave(this, properties));

        if (event.isDefaultPrevented() === false) {
            await super.save(event.properties);
            await eventDispatcher.dispatch(new AfterSave(this));
        }
    }

    /**
     * Update the row of the model, between `BeforeUpdate` and `AfterUpdate`.
     *
     * @returns the number of rows updated; what the handler gives, or `0`, when a handler prevents it
     */
    override async update(properties: IProperties | null = null): Promise<number> {
        await this.readTableSchema();

        const eventDispatcher = EventDispatcherProvider.get(this.constructor);
        const event = await eventDispatcher.dispatch(new BeforeUpdate(this, properties));
        let result: number;

        if (event.isDefaultPrevented() === true) {
            result = (event.getReturnValue() as number | null) ?? 0;
        } else {
            result = (await eventDispatcher.dispatch(new AfterUpdate(this, await super.update(event.properties)))).count;
        }

        return result;
    }

    /**
     * Insert the model, or update the row that holds the same unique values, between `BeforeUpsert` and
     * `AfterUpsert`.
     */
    override async upsert(insertProperties: IProperties | null = null, updateProperties: IProperties | boolean = true): Promise<void> {
        await this.readTableSchema();

        const eventDispatcher = EventDispatcherProvider.get(this.constructor);
        const event = await eventDispatcher.dispatch(new BeforeUpsert(this, insertProperties, updateProperties));

        if (event.isDefaultPrevented() === false) {
            await super.upsert(event.insertProperties, event.updateProperties);
            await eventDispatcher.dispatch(new AfterUpsert(this));
        }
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
            // The model holds no value under the name of this column: reading it again would come back here.
            value = null;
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
