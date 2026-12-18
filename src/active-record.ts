/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import {
    type AbstractColumn,
    ColumnType,
    type Connection,
    Expression,
    type ICondition,
    type IKeyedList,
    type IParams,
    type IRow,
    InvalidArgumentError,
    keyedList,
    LogicError,
    type TableSchema,
} from '@blackcube/nodejs-query';
import { ActiveQuery, type IModelSource } from './active-query';
import { InvalidCallError, InvalidConfigError } from './active-record.errors';
import type {
    ILink,
    IPrimaryKeyValue,
    IPrimaryKeyValues,
    IProperties,
    IPropertyValues,
    IUpdateFrom,
} from './active-record.interfaces';
import { ConnectionProvider } from './connection-provider';
import { Typecaster } from './internal/typecaster';
import { ACTIVE_RECORD } from './is-active-record';
import { isOptimisticLock, OptimisticLockError } from './optimistic-lock';

/**
 * Where a model keeps what is not a property: a key no column of a table can have.
 */
const RECORD: unique symbol = Symbol('@blackcube/nodejs-active-record.record');

/**
 * What a model keeps beside its properties.
 */
interface IRecordState {
    /** The values the properties had when the model was read or saved; `null` for a new model. */
    oldValues: IPropertyValues | null;
    /** The relations that hold their models, by name. */
    related: Record<string, IRelatedRecords>;
    /**
     * For each property a relation is linked by, the relations to forget when the property changes: under their
     * name, or without a name for the relation another one goes through.
     */
    relationsDependencies: Record<string, Array<[name: string | null, relation: string]>>;
}

/**
 * What a relation holds: a model or a row, a list of them — by key when the relation is indexed — or nothing.
 */
export type IRelatedRecords = AbstractActiveRecord | IRow | Array<AbstractActiveRecord | IRow> | IKeyedList<AbstractActiveRecord | IRow> | null;

/**
 * The base of the models: a row of a table as an object, whatever holds its properties
 * (`Yiisoft\ActiveRecord\AbstractActiveRecord`). See `ActiveRecord` for the class a model extends.
 */
export abstract class AbstractActiveRecord {
    readonly [ACTIVE_RECORD] = true;

    private [RECORD]: IRecordState = { oldValues: null, related: {}, relationsDependencies: {} };

    /**
     * A query of the models of the class.
     *
     *     const customer = await Customer.query().andWhere({ email }).one();
     *
     * @param modelClass the class or the model the query is for, the class itself when `null`
     */
    static query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ActiveQuery<TModel> {
        return new ActiveQuery<TModel>(modelClass ?? this);
    }

    /**
     * The column of a property.
     */
    abstract column(propertyName: string): AbstractColumn;

    /**
     * Give the properties the default values of their columns.
     *
     * @param skipIfSet only the properties that are `null`
     */
    abstract loadDefaultValues(skipIfSet?: boolean): this;

    /**
     * The names of the properties of the primary key.
     */
    abstract primaryKey(): string[];

    /**
     * The names of the properties of the model: the columns of its table.
     */
    abstract propertyNames(): string[];

    /**
     * Read the schema of the table of the model, through the connection that keeps it. Every method that reads or
     * writes the table does it first; the methods that give no promise read the kept schema.
     *
     * @throws InvalidConfigError when the table does not exist
     */
    abstract readTableSchema(): Promise<TableSchema>;

    /**
     * The schema of the table of the model, as the connection keeps it.
     *
     * @throws InvalidConfigError when the schema was not read yet
     */
    abstract tableSchema(): TableSchema;

    /**
     * Set the old value of a property.
     *
     * @throws InvalidArgumentError when the model has no such property
     */
    assignOldValue(propertyName: string, value: unknown): void {
        const oldValues = this[RECORD].oldValues;
        const isKnown = (oldValues !== null && oldValues[propertyName] !== undefined && oldValues[propertyName] !== null)
            || this.hasProperty(propertyName) === true;

        if (isKnown === false) {
            throw new InvalidArgumentError(`${this.constructor.name} has no property named "${propertyName}".`);
        }

        this[RECORD].oldValues = { ...(oldValues ?? {}), [propertyName]: value };
    }

    /**
     * Set the old values of the model. Without old values the model is new.
     */
    assignOldValues(propertyValues: IPropertyValues | null = null): void {
        this[RECORD].oldValues = propertyValues;
    }

    /**
     * A copy of the model, as `clone` gives it in the PHP: its properties, and old values of its own.
     */
    clone(): this {
        const clone = Object.assign(Object.create(Object.getPrototypeOf(this) as object) as this, this);
        const oldValues = this[RECORD].oldValues;

        clone[RECORD] = {
            oldValues: oldValues === null ? null : { ...oldValues },
            related: { ...this[RECORD].related },
            relationsDependencies: Object.fromEntries(Object.entries(this[RECORD].relationsDependencies).map(([name, relations]) => [name, [...relations]])),
        };

        return clone;
    }

    /**
     * Declare a relation to several models.
     *
     *     getOrdersQuery(): ActiveQuery<Order> {
     *         return this.hasMany(Order, { customerId: 'id' });
     *     }
     *
     * @param link the properties of the related model, each with the property of this model it equals
     */
    hasMany<TModel extends AbstractActiveRecord>(modelClass: IModelSource<TModel>, link: ILink): ActiveQuery<TModel> {
        return this.createRelationQuery(modelClass, link, true);
    }

    /**
     * Declare a relation to one model.
     *
     *     getCountryQuery(): ActiveQuery<Country> {
     *         return this.hasOne(Country, { id: 'countryId' });
     *     }
     *
     * @param link the properties of the related model, each with the property of this model it equals
     */
    hasOne<TModel extends AbstractActiveRecord>(modelClass: IModelSource<TModel>, link: ILink): ActiveQuery<TModel> {
        return this.createRelationQuery(modelClass, link, false);
    }

    isRelationPopulated(name: string): boolean {
        return Object.hasOwn(this[RECORD].related, name) === true;
    }

    /**
     * Link a model to this one through a relation: the foreign key is set and its model saved, or a row is inserted
     * into the junction table, or into the table of the relation in between.
     *
     * @param extraColumns more values for the row of the junction table
     * @throws InvalidCallError when the models cannot be linked: new models, a link without a primary key
     */
    async link(relationName: string, linkModel: AbstractActiveRecord, extraColumns: IPropertyValues = {}): Promise<void> {
        await this.readTableSchema();
        await linkModel.readTableSchema();

        const relation = this.relationQuery(relationName);
        const via = relation.getVia();
        const related = this[RECORD].related;

        if (via !== null) {
            if (this.isNew() === true || linkModel.isNew() === true) {
                throw new InvalidCallError('Unable to link models: the models being linked cannot be newly created.');
            }

            const viaRelation = Array.isArray(via) === true ? (via as [string, ActiveQuery, boolean])[1] : via as ActiveQuery;
            const columns: IPropertyValues = {};

            for (const [viaProperty, property] of Object.entries(viaRelation.getLink())) {
                columns[viaProperty] = this.get(property);
            }
            for (const [relatedProperty, viaProperty] of Object.entries(relation.getLink())) {
                columns[viaProperty] = linkModel.get(relatedProperty);
            }
            Object.assign(columns, extraColumns);

            if (Array.isArray(via) === true) {
                const viaModel = viaRelation.getModel();

                // The relation in between is read again the next time, with the new row.
                delete related[(via as [string, ActiveQuery, boolean])[0]];

                for (const [column, value] of Object.entries(columns)) {
                    viaModel.set(column, value);
                }

                await viaModel.insert();
            } else {
                const [viaTable] = viaRelation.getFrom().values();

                if (typeof viaTable === 'string') {
                    await (await this.db().createCommand().insert(viaTable, columns)).execute();
                }
            }
        } else {
            const link = relation.getLink();
            const flipped = Object.fromEntries(Object.entries(link).map(([relatedProperty, property]) => [property, relatedProperty]));
            const isRelatedKey = linkModel.isPrimaryKey(Object.keys(link));
            const isOwnKey = this.isPrimaryKey(Object.values(link));

            if (isRelatedKey === true && isOwnKey === true && this.isNew() === true && linkModel.isNew() === true) {
                throw new InvalidCallError('Unable to link models: at most one model can be newly created.');
            }
            if (isRelatedKey === false && isOwnKey === false) {
                throw new InvalidCallError('Unable to link models: the link defining the relation does not involve any primary key.');
            }

            if ((isRelatedKey === true && isOwnKey === true && this.isNew() === true) || (isRelatedKey === true && isOwnKey === false)) {
                await this.bindModels(flipped, this, linkModel);
            } else {
                await this.bindModels(link, linkModel, this);
            }
        }

        const held = related[relationName];

        if (relation.isMultiple() === false) {
            related[relationName] = linkModel;
        } else if (held instanceof Map) {
            const indexBy = relation.getIndexBy();
            const index = typeof indexBy === 'function' ? indexBy(linkModel as unknown as IRow) : linkModel.get(indexBy as string);

            if (index !== null) {
                held.set(index as string | number, linkModel);
            }
        } else if (Array.isArray(held) === true) {
            (held as Array<AbstractActiveRecord | IRow>).push(linkModel);
        }
    }

    /**
     * Unlink a model from this one: the foreign key is set to `null` and its model saved, or the row that holds it
     * is deleted — the row of the junction table, or of the relation in between, for a relation that goes through
     * one.
     *
     * @param remove delete the row that holds the foreign key
     * @throws InvalidCallError when the link has no primary key
     */
    async unlink(relationName: string, linkedModel: AbstractActiveRecord, remove = false): Promise<void> {
        await this.readTableSchema();
        await linkedModel.readTableSchema();

        const relation = this.relationQuery(relationName);
        const via = relation.getVia();
        const related = this[RECORD].related;
        const link = relation.getLink();

        if (via !== null) {
            const viaRelation = Array.isArray(via) === true ? (via as [string, ActiveQuery, boolean])[1] : via as ActiveQuery;
            const columns: IPropertyValues = {};

            for (const [viaProperty, property] of Object.entries(viaRelation.getLink())) {
                columns[viaProperty] = this.get(property);
            }
            for (const [relatedProperty, viaProperty] of Object.entries(link)) {
                columns[viaProperty] = linkedModel.get(relatedProperty);
            }

            const nulls = Object.fromEntries(Object.keys(columns).map((name) => [name, null]));
            const on = viaRelation.getOn();
            const condition: ICondition = on === null ? columns : ['and', columns, on];

            if (Array.isArray(via) === true) {
                delete related[(via as [string, ActiveQuery, boolean])[0]];
                await this.writeUnlinked(viaRelation.getModel(), null, nulls, condition, remove);
            } else {
                const [viaTable] = viaRelation.getFrom().values();

                await this.writeUnlinked(null, typeof viaTable === 'string' ? viaTable : null, nulls, condition, remove);
            }
        } else if (this.isPrimaryKey(Object.values(link)) === true) {
            if (remove === true) {
                await linkedModel.delete();
            } else {
                for (const relatedProperty of Object.keys(link)) {
                    linkedModel.set(relatedProperty, null);
                }

                await linkedModel.save();
            }
        } else if (linkedModel.isPrimaryKey(Object.keys(link)) === true) {
            for (const [relatedProperty, property] of Object.entries(link)) {
                const values = this.get(property);
                const position = Array.isArray(values) === true ? (values as unknown[]).indexOf(linkedModel.get(relatedProperty)) : -1;

                // A relation by a property that holds a list: the value of the linked model leaves the list.
                this.set(property, Array.isArray(values) === true ? (values as unknown[]).filter((value, index) => index !== position) : null);
            }

            if (remove === true) {
                await this.delete();
            } else {
                await this.save();
            }
        } else {
            throw new InvalidCallError('Unable to unlink models: the link does not involve any primary key.');
        }

        const held = related[relationName];
        const linkedKey = JSON.stringify(Object.entries(linkedModel.primaryKeyValues()));
        const isLinked = (model: AbstractActiveRecord | IRow): boolean => model instanceof AbstractActiveRecord
            && JSON.stringify(Object.entries(model.primaryKeyValues())) === linkedKey;

        if (relation.isMultiple() === false) {
            delete related[relationName];
        } else if (held instanceof Map) {
            for (const [key, model] of held) {
                if (isLinked(model) === true) {
                    held.delete(key);
                }
            }
        } else if (Array.isArray(held) === true) {
            related[relationName] = (held as Array<AbstractActiveRecord | IRow>).filter((model) => isLinked(model) === false);
        }
    }

    /**
     * Unlink every model of a relation: their foreign keys are set to `null`, or their rows deleted — the rows of
     * the junction table, or of the relation in between, for a relation that goes through one.
     *
     * @param remove delete the rows that hold the foreign key
     */
    async unlinkAll(relationName: string, remove = false): Promise<void> {
        await this.readTableSchema();

        const relation = this.relationQuery(relationName);
        const via = relation.getVia();
        const related = this[RECORD].related;
        const isSet = (condition: ICondition | null): condition is ICondition => condition !== null
            && condition !== ''
            && (typeof condition !== 'object' || Object.keys(condition).length > 0);
        const linked = via === null ? relation : Array.isArray(via) === true ? (via as [string, ActiveQuery, boolean])[1] : via as ActiveQuery;
        const [property] = Object.values(relation.getLink());

        if (via === null && remove === false && Object.keys(relation.getLink()).length === 1 && Array.isArray(this.get(property)) === true) {
            // A relation by a property that holds a list.
            this.set(property, []);
            await this.save();
        } else {
            const nulls: IPropertyValues = {};
            const values: IPropertyValues = {};

            for (const [linkedProperty, ownProperty] of Object.entries(linked.getLink())) {
                nulls[linkedProperty] = null;
                values[linkedProperty] = this.get(ownProperty);
            }

            let condition: ICondition = values;

            if (isSet(linked.getWhere()) === true) {
                condition = ['and', condition, linked.getWhere()];
            }
            if (isSet(linked.getOn()) === true) {
                condition = ['and', condition, linked.getOn()];
            }

            if (via === null) {
                await this.writeUnlinked(relation.getModel(), null, nulls, condition, remove);
            } else if (Array.isArray(via) === true) {
                delete related[(via as [string, ActiveQuery, boolean])[0]];
                await this.writeUnlinked(linked.getModel(), null, nulls, condition, remove);
            } else {
                const [viaTable] = linked.getFrom().values();

                await this.writeUnlinked(null, typeof viaTable === 'string' ? viaTable : null, nulls, condition, remove);
            }
        }

        delete related[relationName];
    }

    /**
     * Give a relation its models, without checking the relation exists.
     */
    populateRelation(name: string, records: IRelatedRecords): void {
        this.releaseRelation(name);
        this[RECORD].related[name] = records;
    }

    /**
     * The relations that hold their models, by name.
     */
    relatedRecords(): Record<string, IRelatedRecords> {
        return this[RECORD].related;
    }

    /**
     * The models of a relation, read from the table when the relation does not hold them yet.
     */
    async relation(name: string): Promise<IRelatedRecords> {
        const related = this[RECORD].related;

        return Object.hasOwn(related, name) === true ? related[name] : await this.retrieveRelation(name);
    }

    /**
     * The query of a relation. A model declares its relations by overriding it, or extends `MagicActiveRecord` and
     * writes a `get<Name>Query()` method for each.
     *
     * @throws InvalidArgumentError when the model has no such relation
     */
    relationQuery(name: string): ActiveQuery {
        throw new InvalidArgumentError(`${this.constructor.name} has no relation named "${name}".`);
    }

    /**
     * Forget the models of a relation.
     */
    resetRelation(name: string): void {
        this.releaseRelation(name);
        delete this[RECORD].related[name];
    }

    /**
     * A query of models.
     *
     * @param modelClass the class or the model the query is for, this model when `null`
     */
    createQuery<TModel extends AbstractActiveRecord = this>(modelClass: IModelSource<TModel> | null = null): ActiveQuery<TModel> {
        const source = (modelClass ?? this) as IModelSource<TModel>;
        const modelConstructor = (typeof source === 'function' ? source : source.constructor) as unknown as {
            query(modelClass: IModelSource<TModel>): ActiveQuery<TModel>;
        };

        return modelConstructor.query(source);
    }

    /**
     * The connection of the model.
     */
    db(): Connection {
        return ConnectionProvider.get();
    }

    /**
     * Delete the row of the model.
     *
     * @returns the number of rows deleted
     * @throws OptimisticLockError when the model holds a version and the row has another one
     */
    async delete(): Promise<number> {
        await this.readTableSchema();

        return await this.deleteInternal();
    }

    /**
     * Delete the rows of the table a condition matches — all of them without a condition.
     *
     * @returns the number of rows deleted
     */
    async deleteAll(condition: ICondition = '', params: IParams = {}): Promise<number> {
        return await this.db().createCommand().delete(this.tableName(), condition, params).execute();
    }

    /**
     * Whether a model is the same row of the same table. A new model equals none.
     */
    equals(record: AbstractActiveRecord): boolean {
        let isEqual = false;

        if (this.isNew() === false && record.isNew() === false && this.tableName() === record.tableName()) {
            const own = Object.entries(this.primaryKeyValues());
            const other = Object.entries(record.primaryKeyValues());

            isEqual = own.length === other.length
                && own.every(([name, value], index) => other[index][0] === name && other[index][1] === value);
        }

        return isEqual;
    }

    /**
     * The value of a property, `null` when it is not set or does not exist.
     */
    get(propertyName: string): unknown {
        return this.propertyValuesInternal()[propertyName] ?? null;
    }

    hasProperty(name: string): boolean {
        return this.propertyNames().includes(name) === true;
    }

    /**
     * Insert the model as a new row. An auto-increment key left `null` is given its value.
     *
     * @param properties what is inserted — names, or values by name — the changed properties when `null`
     * @throws InvalidCallError when the model is not new
     */
    async insert(properties: IProperties | null = null): Promise<void> {
        await this.readTableSchema();
        await this.insertInternal(properties);
    }

    /**
     * Whether a property has changed since the model was read or saved. A new model has changed as soon as a
     * property is set.
     */
    isChanged(): boolean {
        return Object.keys(this.newValues()).length > 0;
    }

    /**
     * Whether the model has no row yet: `save()` inserts it.
     */
    isNew(): boolean {
        return this[RECORD].oldValues === null;
    }

    /**
     * Whether a set of property names is the primary key of the model.
     */
    isPrimaryKey(keys: string[]): boolean {
        const primaryKeys = this.primaryKey();

        return keys.length === primaryKeys.length
            && keys.filter((key) => primaryKeys.includes(key) === true).length === primaryKeys.length;
    }

    /**
     * Whether a property has changed, compared with `!==`.
     */
    isPropertyChanged(name: string): boolean {
        const values = this.propertyValuesInternal();
        const oldValues = this[RECORD].oldValues ?? {};
        const hasValue = Object.hasOwn(values, name);
        let isChanged = hasValue;

        if (Object.hasOwn(oldValues, name) === true) {
            isChanged = hasValue === false || values[name] !== oldValues[name];
        }

        return isChanged;
    }

    /**
     * The model has a row: `save()` updates it. Its properties are held unchanged.
     */
    markAsExisting(): void {
        this[RECORD].oldValues = this.propertyValuesInternal();
    }

    /**
     * The model has no row: `save()` inserts it.
     */
    markAsNew(): void {
        this[RECORD].oldValues = null;
    }

    /**
     * Hold a property changed, so that `update()` writes it.
     */
    markPropertyChanged(name: string): void {
        const oldValues = this[RECORD].oldValues;

        if (oldValues !== null) {
            delete oldValues[name];
        }
    }

    /**
     * The values that have changed since the model was read or saved, compared with `!==`: the ones the model had
     * not, then the ones that differ.
     *
     * @param propertyNames the properties to look at, all of them when `null`
     */
    newValues(propertyNames: string[] | null = null): IPropertyValues {
        const values = this.propertyValues(propertyNames);
        const oldValues = this[RECORD].oldValues;
        let result = values;

        if (oldValues !== null) {
            const added = Object.entries(values).filter(([name]) => Object.hasOwn(oldValues, name) === false);
            const changed = Object.entries(values).filter(([name, value]) => Object.hasOwn(oldValues, name) === true && value !== oldValues[name]);

            result = Object.fromEntries([...added, ...changed]);
        }

        return result;
    }

    /**
     * The value a property had when the model was read or saved, `null` when it had none.
     */
    oldValue(propertyName: string): unknown {
        return this[RECORD].oldValues?.[propertyName] ?? null;
    }

    oldValues(): IPropertyValues {
        return this[RECORD].oldValues ?? {};
    }

    /**
     * Set the properties in one go; a value that is not a property of the model is left out.
     */
    populateProperties(values: IPropertyValues): void {
        const names = this.propertyNames();

        for (const [name, value] of Object.entries(values)) {
            if (names.includes(name) === true) {
                this.populateProperty(name, value);
            }
        }
    }

    /**
     * Fill the model with a row read from the table: its values are the properties and the old values.
     */
    populateRecord(row: IRow): this {
        for (const [name, value] of Object.entries(row)) {
            const oldValues = this[RECORD].oldValues ?? {};

            this.populateProperty(name, value);
            oldValues[name] = value;
            this[RECORD].oldValues = oldValues;
        }

        this[RECORD].related = {};
        this[RECORD].relationsDependencies = {};

        return this;
    }

    /**
     * The old value of the primary key.
     *
     * @throws LogicError when the model has no primary key, or one of several columns
     */
    primaryKeyOldValue(): IPrimaryKeyValue {
        const [name] = this.definedPrimaryKey('primaryKeyOldValues');

        return (this[RECORD].oldValues?.[name] ?? null) as IPrimaryKeyValue;
    }

    /**
     * The old values of the primary key, by property name.
     *
     * @throws LogicError when the model has no primary key
     */
    primaryKeyOldValues(): IPrimaryKeyValues {
        const oldValues = this[RECORD].oldValues;

        return Object.fromEntries(this.definedPrimaryKey().map((name) => [name, (oldValues?.[name] ?? null) as IPrimaryKeyValue]));
    }

    /**
     * The value of the primary key.
     *
     * @throws LogicError when the model has no primary key, or one of several columns
     */
    primaryKeyValue(): IPrimaryKeyValue {
        const [name] = this.definedPrimaryKey('primaryKeyValues');

        return this.get(name) as IPrimaryKeyValue;
    }

    /**
     * The values of the primary key, by property name.
     *
     * @throws LogicError when the model has no primary key
     */
    primaryKeyValues(): IPrimaryKeyValues {
        return Object.fromEntries(this.definedPrimaryKey().map((name) => [name, this.get(name) as IPrimaryKeyValue]));
    }

    /**
     * The values of the properties, by name.
     *
     * @param names the properties to give, all of them when `null`
     * @param except the properties to leave out
     */
    propertyValues(names: string[] | null = null, except: string[] = []): IPropertyValues {
        const given = (names ?? this.propertyNames()).filter((name) => except.includes(name) === false);

        return Object.fromEntries(Object.entries(this.propertyValuesInternal()).filter(([name]) => given.includes(name) === true));
    }

    /**
     * Fill the model again with its row, as the table holds it now.
     *
     * @returns whether the row still exists; the model is left as it is when it does not
     */
    async refresh(): Promise<boolean> {
        await this.readTableSchema();

        return this.refreshInternal(await this.createQuery().findByPk(this.primaryKeyOldValues()));
    }

    /**
     * Insert the model when it is new, update it otherwise.
     *
     * @param properties what is saved — names, or values by name — the changed properties when `null`
     */
    async save(properties: IProperties | null = null): Promise<void> {
        if (this.isNew() === true) {
            await this.insert(properties);
        } else {
            await this.update(properties);
        }
    }

    /**
     * Set the value of a property. The relations linked by the property are forgotten when its value changes.
     */
    set(propertyName: string, value: unknown): void {
        if (this.hasDependentRelations(propertyName) === true && (value === null || this.get(propertyName) !== value)) {
            this.resetDependentRelations(propertyName);
        }

        this.populateProperty(propertyName, value);
    }

    /**
     * The name of the table of the model: the name of the class in snake case, with the prefix of the connection,
     * unless the model gives its own.
     */
    tableName(): string {
        const name = this.constructor.name.replace(/[A-Z]([A-Z](?![a-z]))*/g, '_$&').replace(/^_+/, '').toLowerCase();

        return `{{%${name}}}`;
    }

    /**
     * Update the row of the model.
     *
     * @param properties what is updated — names, or values by name — the changed properties when `null`
     * @returns the number of rows updated, `0` when nothing has changed
     * @throws InvalidCallError when the model is new
     * @throws OptimisticLockError when the model holds a version and the row has another one
     */
    async update(properties: IProperties | null = null): Promise<number> {
        await this.readTableSchema();

        return await this.updateInternal(properties);
    }

    /**
     * Update the rows of the table a condition matches — all of them without a condition.
     *
     * @returns the number of rows updated
     */
    async updateAll(propertyValues: IPropertyValues, condition: ICondition = '', from: IUpdateFrom = null, params: IParams = {}): Promise<number> {
        const command = await this.db().createCommand().update(this.tableName(), propertyValues, condition, from, params);

        return await command.execute();
    }

    /**
     * Add to the counters of the rows a condition matches.
     *
     * @param counters what is added to each property, a negative number to subtract
     * @returns the number of rows updated
     */
    async updateAllCounters(counters: Record<string, number>, condition: ICondition = '', from: IUpdateFrom = null, params: IParams = {}): Promise<number> {
        const expressions = Object.fromEntries(Object.entries(counters).map(([name, value], index) => [
            name,
            new Expression(`[[${name}]]+:bp${index}`, { [`:bp${index}`]: value }),
        ]));
        const command = await this.db().createCommand().update(this.tableName(), expressions, condition, from, params);

        return await command.execute();
    }

    /**
     * Add to the counters of the row of the model.
     *
     * @param counters what is added to each property, a negative number to subtract
     * @throws LogicError when the model is new
     */
    async updateCounters(counters: Record<string, number>): Promise<void> {
        if (this.isNew() === true) {
            throw new LogicError('Updating counters is not possible for new records.');
        }

        await this.readTableSchema();
        await this.updateAllCounters(counters, this.primaryKeyOldValues());

        for (const [name, added] of Object.entries(counters)) {
            const value = added + Number(this.get(name) ?? 0);

            this.populateProperty(name, value);
            this[RECORD].oldValues = { ...(this[RECORD].oldValues ?? {}), [name]: value };
        }
    }

    /**
     * Insert the model, or update the row that holds the same unique values; the model is filled with the row as the
     * table holds it.
     *
     * @param insertProperties what is inserted, the changed properties when `null`
     * @param updateProperties what is updated when the row exists: `true` the inserted values, `false` nothing
     * @throws InvalidCallError when the model is not new
     */
    async upsert(insertProperties: IProperties | null = null, updateProperties: IProperties | boolean = true): Promise<void> {
        await this.readTableSchema();
        await this.upsertInternal(insertProperties, updateProperties);
    }

    /**
     * Insert the model, whatever holds its properties.
     */
    protected abstract insertInternal(properties: IProperties | null): Promise<void>;

    /**
     * Set the value of a property where the model holds it.
     */
    protected abstract populateProperty(name: string, value: unknown): void;

    /**
     * The values of the properties the model holds, by name.
     */
    protected abstract propertyValuesInternal(): IPropertyValues;

    /**
     * Insert or update the model, whatever holds its properties.
     */
    protected abstract upsertInternal(insertProperties: IProperties | null, updateProperties: IProperties | boolean): Promise<void>;

    /**
     * The names of the properties of the primary key.
     *
     * @param valuesMethod the method to call for a key of several columns, when the caller takes one column only
     * @throws LogicError when the model has no primary key, or several columns where one is taken
     */
    protected definedPrimaryKey(valuesMethod: string | null = null): string[] {
        const keys = this.primaryKey();

        if (keys.length === 0) {
            throw new LogicError(`${this.constructor.name} does not have a primary key. You should either define a primary key for ${this.tableName()} table or override the primaryKey() method.`);
        }
        if (valuesMethod !== null && keys.length > 1) {
            throw new LogicError(`${this.constructor.name} has multiple primary keys. Use ${valuesMethod}() method instead.`);
        }

        return keys;
    }

    /**
     * Delete the row of the model; the model is new again.
     */
    protected async deleteInternal(): Promise<number> {
        const condition: IPropertyValues = this.primaryKeyOldValues();
        let result: number;

        if (isOptimisticLock(this) === true) {
            const lock = this.optimisticLockPropertyName();

            condition[lock] = this.get(lock);
            result = await this.deleteAll(condition);

            if (result === 0) {
                throw new OptimisticLockError('The object being deleted is outdated.');
            }
        } else {
            result = await this.deleteAll(condition);
        }

        this.assignOldValues();

        return result;
    }

    /**
     * The changed values of the properties to write: the values given by name are set first.
     *
     * @param properties names, or values by name; all the changed properties when `null`
     */
    protected newPropertyValues(properties: IProperties | null = null): IPropertyValues {
        const names: string[] = [];

        for (const [key, item] of properties === null ? [] : keyedList(properties)) {
            if (typeof key === 'number') {
                names.push(item as string);
            } else {
                this.set(key, item);
                names.push(key);
            }
        }

        return this.newValues(properties === null ? null : names);
    }

    /**
     * Take the properties and the old values of a model read again from the table.
     *
     * @param record the model read again; a row or `null` leaves the model as it is
     * @returns whether the model was filled
     */
    protected refreshInternal(record: AbstractActiveRecord | IRow | null = null): boolean {
        const isRefreshed = record instanceof AbstractActiveRecord;

        if (record instanceof AbstractActiveRecord) {
            for (const name of this.propertyNames()) {
                this.populateProperty(name, record.get(name));
            }

            this[RECORD].oldValues = record.oldValues();
            this[RECORD].related = {};
            this[RECORD].relationsDependencies = {};
        }

        return isRefreshed;
    }

    /**
     * Set the foreign key of a model to the primary key of another, and save it. A foreign key that holds a list
     * takes one more value.
     *
     * @param link the properties of the foreign key, each with the property of the primary key it takes
     * @throws InvalidCallError when the primary key has no value
     */
    protected async bindModels(link: ILink, foreignModel: AbstractActiveRecord, primaryModel: AbstractActiveRecord): Promise<void> {
        for (const [foreignKey, primaryKey] of Object.entries(link)) {
            const value = primaryModel.get(primaryKey);
            const held = foreignModel.get(foreignKey);

            if (value === null) {
                throw new InvalidCallError(`Unable to link active record: the primary key of ${primaryModel.constructor.name} is null.`);
            }

            foreignModel.set(foreignKey, Array.isArray(held) === true ? [...held as unknown[], value] : value);
        }

        await foreignModel.save();
    }

    /**
     * Write what unlinks models: the rows a condition matches are deleted, or their link is set to `null` — in the
     * table of a model, or in a junction table.
     */
    protected async writeUnlinked(model: AbstractActiveRecord | null, table: string | null, nulls: IPropertyValues, condition: ICondition, remove: boolean): Promise<void> {
        if (model !== null && remove === true) {
            await model.deleteAll(condition);
        } else if (model !== null) {
            await model.updateAll(nulls, condition);
        } else if (table !== null && remove === true) {
            await this.db().createCommand().delete(table, condition).execute();
        } else if (table !== null) {
            await (await this.db().createCommand().update(table, nulls, condition)).execute();
        }
    }

    /**
     * The query of a relation to one or several models of a class.
     */
    protected createRelationQuery<TModel extends AbstractActiveRecord>(modelClass: IModelSource<TModel>, link: ILink, multiple: boolean): ActiveQuery<TModel> {
        return this.createQuery(modelClass).primaryModel(this).link(link).multiple(multiple);
    }

    /**
     * Whether a relation that holds its models is linked by a property.
     */
    protected hasDependentRelations(propertyName: string): boolean {
        return Object.hasOwn(this[RECORD].relationsDependencies, propertyName) === true;
    }

    /**
     * Take a relation out of the ones to forget when a property changes.
     */
    protected releaseRelation(name: string): void {
        const dependencies = this[RECORD].relationsDependencies;

        for (const [propertyName, relations] of Object.entries(dependencies)) {
            dependencies[propertyName] = relations.filter(([relationName]) => relationName !== name);
        }
    }

    /**
     * Forget the models of the relations linked by a property.
     */
    protected resetDependentRelations(propertyName: string): void {
        for (const [, relation] of this[RECORD].relationsDependencies[propertyName]) {
            delete this[RECORD].related[relation];
        }

        delete this[RECORD].relationsDependencies[propertyName];
    }

    /**
     * Read the models of a relation and keep them.
     */
    protected async retrieveRelation(name: string): Promise<IRelatedRecords> {
        const query = this.relationQuery(name);

        this.setRelationDependencies(name, query);

        const records = await query.relatedRecords();

        this[RECORD].related[name] = records;

        return records;
    }

    /**
     * Note the properties a relation is linked by: the relation is forgotten when one of them changes.
     *
     * @param viaRelationName the relation it goes through, forgotten with it
     */
    protected setRelationDependencies(name: string, relation: ActiveQuery, viaRelationName: string | null = null): void {
        const via = relation.getVia();
        const dependencies = this[RECORD].relationsDependencies;

        if (via === null) {
            for (const propertyName of Object.values(relation.getLink())) {
                const relations = (dependencies[propertyName] ?? []).filter(([relationName]) => relationName !== name);
                const position = (dependencies[propertyName] ?? []).findIndex(([relationName]) => relationName === name);

                relations.splice(position === -1 ? relations.length : position, 0, [name, name]);

                if (viaRelationName !== null) {
                    relations.push([null, viaRelationName]);
                }

                dependencies[propertyName] = relations;
            }
        } else if (Array.isArray(via) === true) {
            const [viaName, viaQuery] = via as [string, ActiveQuery, boolean];

            this.setRelationDependencies(name, viaQuery, viaName);
        } else {
            this.setRelationDependencies(name, via as ActiveQuery);
        }
    }

    /**
     * Update the row of the model with its changed values.
     */
    protected async updateInternal(properties: IProperties | null = null): Promise<number> {
        if (this.isNew() === true) {
            throw new InvalidCallError('The record is new and cannot be updated.');
        }

        const values = this.newPropertyValues(properties);
        let rows = 0;

        if (Object.keys(values).length > 0) {
            const condition: IPropertyValues = this.primaryKeyOldValues();

            if (isOptimisticLock(this) === true) {
                const lock = this.optimisticLockPropertyName();
                const lockValue = this.get(lock) as number;

                condition[lock] = lockValue;
                values[lock] = lockValue + 1;
                rows = await this.updateAll(values, condition);

                if (rows === 0) {
                    throw new OptimisticLockError('The object being updated is outdated.');
                }

                this.populateProperty(lock, lockValue + 1);
            } else {
                rows = await this.updateAll(values, condition);
            }

            this[RECORD].oldValues = { ...(this[RECORD].oldValues ?? {}), ...values };
        }

        return rows;
    }
}

/**
 * A model: a row of a table as an object, its properties held by the object itself
 * (`Yiisoft\ActiveRecord\ActiveRecord`). A class extends it and names its table:
 *
 *     class Customer extends ActiveRecord {
 *         id?: number;
 *         name: string | null = null;
 *
 *         tableName(): string {
 *             return '{{%customers}}';
 *         }
 *     }
 *
 *     const customer = new Customer();
 *     customer.name = 'Qiang';
 *     await customer.save();   // a new row is inserted into the table
 *
 * A property that is `undefined` is one the model does not have yet, as a property that is not initialized in the
 * PHP: it is not written.
 */
export class ActiveRecord extends AbstractActiveRecord {
    column(propertyName: string): AbstractColumn {
        return this.tableSchema().getColumn(propertyName)
            ?? this.db().getColumnFactory().fromType(ColumnType.STRING, { name: propertyName });
    }

    override get(propertyName: string): unknown {
        return (this as unknown as IPropertyValues)[propertyName] ?? null;
    }

    loadDefaultValues(skipIfSet = true): this {
        for (const [name, column] of this.tableSchema().getColumns()) {
            if (column.getDefaultValue() !== null && (skipIfSet === false || this.get(name) === null)) {
                this.set(name, column.getDefaultValue());
            }
        }

        return this;
    }

    /**
     * Fill the model with a row read from the table: its values, converted by their columns, are the properties and
     * the old values.
     */
    override populateRecord(row: IRow): this {
        return super.populateRecord(Typecaster.cast(row, this));
    }

    primaryKey(): string[] {
        return this.tableSchema().getPrimaryKey();
    }

    propertyNames(): string[] {
        return this.tableSchema().getColumnNames();
    }

    async readTableSchema(): Promise<TableSchema> {
        const tableSchema = await this.db().getTableSchema(this.tableName());

        if (tableSchema === null) {
            throw new InvalidConfigError(`The table does not exist: ${this.tableName()}`);
        }

        return tableSchema;
    }

    tableSchema(): TableSchema {
        const tableSchema = this.db().getSchema().getCachedTableSchema(this.tableName());

        if (tableSchema === null) {
            throw new InvalidConfigError(`The schema of the table was not read yet: ${this.tableName()}. Await readTableSchema(), or a method that reads or writes the table, first.`);
        }

        return tableSchema;
    }

    protected async insertInternal(properties: IProperties | null = null): Promise<void> {
        if (this.isNew() === false) {
            throw new InvalidCallError('The record is not new and cannot be inserted.');
        }

        const values = this.newPropertyValues(properties);
        const primaryKeys = await this.db().createCommand().insertReturningPks(this.tableName(), values);

        this.populateRawValues(primaryKeys, values);
    }

    protected populateProperty(name: string, value: unknown): void {
        (this as unknown as IPropertyValues)[name] = value;
    }

    /**
     * Set the values the table returns for a row that was written: converted by their columns, they are the
     * properties and, with the values written, the old values.
     */
    protected populateRawValues(rawValues: IPropertyValues, oldValues: IPropertyValues = {}): void {
        const values = Typecaster.cast(rawValues, this);

        for (const [name, value] of Object.entries(values)) {
            this.set(name, value);
        }

        this.assignOldValues({ ...oldValues, ...values });
    }

    protected propertyValuesInternal(): IPropertyValues {
        return Object.fromEntries(Object.entries(this).filter(([, value]) => value !== undefined));
    }

    protected async upsertInternal(insertProperties: IProperties | null = null, updateProperties: IProperties | boolean = true): Promise<void> {
        if (this.isNew() === false) {
            throw new InvalidCallError('The record is not new and cannot be inserted.');
        }

        const insertValues = this.newPropertyValues(insertProperties);
        const returnProperties = insertProperties === null ? null : [...this.primaryKey(), ...Object.keys(insertValues)];
        let updateValues: IPropertyValues | boolean;

        if (typeof updateProperties === 'boolean') {
            updateValues = updateProperties;
        } else {
            const entries = [...keyedList(updateProperties)];
            const updateNames = entries.filter(([key]) => typeof key === 'number').map(([, name]) => name as string);
            const given = Object.fromEntries(entries.filter(([key]) => typeof key === 'string'));

            const changed = updateNames.length === 0 ? [] : Object.entries(this.newValues(updateNames));

            updateValues = { ...given, ...Object.fromEntries(changed.filter(([name]) => Object.hasOwn(given, name) === false)) };
            returnProperties?.push(...Object.keys(updateValues));
        }

        const returnedValues = await this.db().createCommand().upsertReturning(this.tableName(), insertValues, updateValues, returnProperties);

        this.populateRawValues(returnedValues);
    }
}
