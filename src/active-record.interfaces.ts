/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type {
    AbstractColumn,
    Connection,
    ICondition,
    IExpression,
    IKeyedList,
    IParams,
    IRow,
    Query,
    TableSchema,
} from '@blackcube/nodejs-query';

/**
 * The values of the properties of a model, by name.
 */
export type IPropertyValues = Record<string, unknown>;

/**
 * The properties a model writes: their names in a list, or values by name, or both — the one array of the PHP
 * (`['name', 'email' => $email]`): `['name', { email }]`.
 */
export type IProperties = IPropertyValues | Array<string | IPropertyValues>;

/**
 * The value of a primary key of one column.
 */
export type IPrimaryKeyValue = number | string | null;

/**
 * The values of a primary key, by column name.
 */
export type IPrimaryKeyValues = Record<string, IPrimaryKeyValue | boolean>;

/**
 * The link of a relation: the properties of the related model, each with the property of the model it equals.
 *
 *     { customerId: 'id' }
 */
export type ILink = Record<string, string>;

/**
 * What a query of models gives for a row: a model, or the row when the query is asked for arrays.
 */
export type IActiveQueryResult = IActiveRecord | IRow;

/**
 * What a relation holds: a model or a row, a list of them — keyed when the relation is indexed — or nothing.
 */
export type IRelated = IActiveQueryResult | IActiveQueryResult[] | IKeyedList<IActiveQueryResult> | null;

/**
 * The tables of an `UPDATE` that reads other tables, as `Query.from()` takes them.
 */
export type IUpdateFrom = Record<string, unknown> | unknown[] | string | IExpression | null;

/**
 * What sets the query of a relation before it is run.
 */
export type IRelationCallback = (query: IActiveQuery) => void;

/**
 * The relations of a query, in the one array of the PHP (`['orders' => $callback, 'country']`): a name under an
 * index, a callback under the name of its relation.
 */
export type IRelations = IKeyedList<string | IRelationCallback>;

/**
 * Relations as `with()` and `joinWith()` take them: a name, callbacks by name, or a list of both.
 *
 *     'orders'
 *     { orders: (query) => query.andWhere({ status: 1 }) }
 *     ['country', { orders: (query) => query.andWhere({ status: 1 }) }]
 */
export type IWith = string | Record<string, IRelationCallback> | Array<string | Record<string, IRelationCallback>>;

/**
 * The relation a relation goes through: its name, its query and whether it holds several models; or the query of a
 * junction table.
 */
export type IVia = [name: string, query: IActiveQuery, multiple: boolean] | IActiveQuery;

/**
 * A class of models, or a model — what a query or a relation is created for.
 */
export type IModelClass = IActiveRecordConstructor | IActiveRecord;

/**
 * A class of models.
 */
export interface IActiveRecordConstructor<T extends IActiveRecord = IActiveRecord> {
    new (): T;

    /**
     * A query of the models of the class.
     *
     * @param modelClass the class or the model the query is for, the class itself when absent
     */
    query(modelClass?: IModelClass | null): IActiveQuery;
}

/**
 * Relations joined to a query: which ones, which of them are loaded, and how each is joined.
 */
export interface IJoinWith {
    readonly relations: IRelations;

    /**
     * The join of a relation, as it is written in the SQL.
     */
    getJoinType(name: string): string;

    /**
     * The relations to load.
     */
    getWith(): IRelations;

    /**
     * The same relations, none of them loaded.
     */
    withoutEagerLoading(): IJoinWith;
}

/**
 * A row of a table as an object: its properties are the columns of the table
 * (`Yiisoft\ActiveRecord\ActiveRecordInterface`). What reads or writes the table gives a promise. The schema of the
 * table is read once and kept by the connection: what needs it afterwards reads the kept schema, without a promise.
 */
export interface IActiveRecord {
    /**
     * Set the old value of a property.
     *
     * @throws InvalidArgumentError when the model has no such property
     */
    assignOldValue(propertyName: string, value: unknown): void;

    /**
     * Set the old values of the model. Without old values the model is new.
     */
    assignOldValues(propertyValues?: IPropertyValues | null): void;

    /**
     * The column of a property.
     */
    column(propertyName: string): AbstractColumn;

    /**
     * A query of models.
     *
     * @param modelClass the class or the model the query is for, this model when absent
     */
    createQuery(modelClass?: IModelClass | null): IActiveQuery;

    /**
     * The connection of the model.
     */
    db(): Connection;

    /**
     * Delete the row of the model.
     *
     * @returns the number of rows deleted
     * @throws OptimisticLockError when the model has a version and the row has a newer one
     */
    delete(): Promise<number>;

    /**
     * Delete the rows of the table a condition matches — all of them without a condition.
     *
     * @returns the number of rows deleted
     */
    deleteAll(condition?: ICondition): Promise<number>;

    /**
     * Whether a model is the same row of the same table. A new model equals none.
     */
    equals(record: IActiveRecord): boolean;

    /**
     * The value of a property, `null` when it is not set or does not exist.
     */
    get(propertyName: string): unknown;

    /**
     * Declare a relation to several models.
     *
     * @param link the properties of the related model, each with the property of this model it equals
     */
    hasMany(modelClass: IModelClass, link: ILink): IActiveQuery;

    /**
     * Declare a relation to one model.
     *
     * @param link the properties of the related model, each with the property of this model it equals
     */
    hasOne(modelClass: IModelClass, link: ILink): IActiveQuery;

    hasProperty(name: string): boolean;

    /**
     * Insert the model as a new row. An auto-increment key left `null` is given its value.
     *
     * @param properties what is inserted, the changed properties when absent
     * @throws InvalidCallError when the model is not new
     */
    insert(properties?: IProperties | null): Promise<void>;

    /**
     * Whether a property has changed since the model was read or saved.
     */
    isChanged(): boolean;

    /**
     * Whether the model has no row yet: `save()` inserts it.
     */
    isNew(): boolean;

    /**
     * Whether a set of property names is the primary key of the model.
     */
    isPrimaryKey(keys: string[]): boolean;

    /**
     * Whether a property has changed, compared with `!==`.
     */
    isPropertyChanged(name: string): boolean;

    /**
     * Whether a property has changed, compared as the PHP compares with `!=`.
     */
    isPropertyChangedNonStrict(name: string): boolean;

    isRelationPopulated(name: string): boolean;

    /**
     * Link a model to this one through a relation: the foreign key is set and its model saved, or a row is inserted
     * into the junction table.
     *
     * @param extraColumns more values for the row of the junction table
     */
    link(relationName: string, linkModel: IActiveRecord, extraColumns?: IPropertyValues): Promise<void>;

    /**
     * Give the properties the default values of their columns.
     *
     * @param skipIfSet `true` when absent: only the properties that are `null`
     */
    loadDefaultValues(skipIfSet?: boolean): this;

    /**
     * The model has a row: `save()` updates it. Its properties are held unchanged.
     */
    markAsExisting(): void;

    /**
     * The model has no row: `save()` inserts it.
     */
    markAsNew(): void;

    /**
     * Hold a property changed, so that `update()` writes it.
     */
    markPropertyChanged(name: string): void;

    /**
     * The values that have changed since the model was read or saved, compared with `!==`.
     *
     * @param propertyNames the properties to look at, all of them when absent
     */
    newValues(propertyNames?: string[] | null): IPropertyValues;

    /**
     * The value a property had when the model was read or saved, `null` when it had none.
     */
    oldValue(propertyName: string): unknown;

    oldValues(): IPropertyValues;

    /**
     * Set the properties in one go; a value that is not a property of the model is left out.
     */
    populateProperties(values: IPropertyValues): void;

    /**
     * Fill the model with a row read from the table: its values, converted by their columns, are the properties and
     * the old values.
     */
    populateRecord(row: IRow): this;

    /**
     * Give a relation its models, without checking the relation exists.
     */
    populateRelation(name: string, records: IRelated): void;

    /**
     * The names of the properties of the primary key.
     */
    primaryKey(): string[];

    /**
     * The old value of the primary key.
     *
     * @throws LogicError when the model has no primary key, or one of several columns
     */
    primaryKeyOldValue(): IPrimaryKeyValue;

    /**
     * The old values of the primary key, by property name.
     *
     * @throws LogicError when the model has no primary key
     */
    primaryKeyOldValues(): IPrimaryKeyValues;

    /**
     * The value of the primary key.
     *
     * @throws LogicError when the model has no primary key, or one of several columns
     */
    primaryKeyValue(): IPrimaryKeyValue;

    /**
     * The values of the primary key, by property name.
     *
     * @throws LogicError when the model has no primary key
     */
    primaryKeyValues(): IPrimaryKeyValues;

    /**
     * The names of the properties of the model: the columns of its table.
     */
    propertyNames(): string[];

    /**
     * The values of the properties, by name.
     *
     * @param names the properties to give, all of them when absent
     * @param except the properties to leave out
     */
    propertyValues(names?: string[] | null, except?: string[]): IPropertyValues;

    /**
     * Read the schema of the table of the model, through the connection that keeps it. Every method that reads or
     * writes the table does it first.
     *
     * @throws InvalidConfigError when the table does not exist
     */
    readTableSchema(): Promise<TableSchema>;

    /**
     * The relations that hold their models, by name.
     */
    relatedRecords(): Record<string, IRelated>;

    /**
     * The models of a relation, read from the table when the relation does not hold them yet.
     */
    relation(name: string): Promise<IRelated>;

    /**
     * The query of a relation.
     *
     * @throws InvalidArgumentError when the model has no such relation
     */
    relationQuery(name: string): IActiveQuery;

    /**
     * Forget the models of a relation.
     */
    resetRelation(name: string): void;

    /**
     * Insert the model when it is new, update it otherwise.
     *
     * @param properties what is saved, the changed properties when absent
     */
    save(properties?: IProperties | null): Promise<void>;

    /**
     * Set the value of a property.
     */
    set(propertyName: string, value: unknown): void;

    /**
     * The name of the table of the model.
     */
    tableName(): string;

    /**
     * The schema of the table of the model.
     *
     * @throws InvalidConfigError when the table does not exist
     */
    tableSchema(): TableSchema;

    /**
     * Unlink a model from this one: the foreign key is set to `null` and its model saved, or its row deleted.
     *
     * @param remove `false` when absent; `true` deletes the row that holds the foreign key
     */
    unlink(relationName: string, linkedModel: IActiveRecord, remove?: boolean): Promise<void>;

    /**
     * Unlink every model of a relation.
     *
     * @param remove `false` when absent; `true` deletes the rows that hold the foreign key
     */
    unlinkAll(relationName: string, remove?: boolean): Promise<void>;

    /**
     * Update the row of the model.
     *
     * @param properties what is updated, the changed properties when absent
     * @returns the number of rows updated, `0` when nothing has changed
     * @throws InvalidCallError when the model is new
     * @throws OptimisticLockError when the model has a version and the row has a newer one
     */
    update(properties?: IProperties | null): Promise<number>;

    /**
     * Update the rows of the table a condition matches — all of them without a condition.
     *
     * @returns the number of rows updated
     */
    updateAll(propertyValues: IPropertyValues, condition?: ICondition, from?: IUpdateFrom, params?: IParams): Promise<number>;

    /**
     * Add to the counters of the rows a condition matches.
     *
     * @param counters what is added to each property, a negative number to subtract
     * @returns the number of rows updated
     */
    updateAllCounters(counters: Record<string, number>, condition?: ICondition, from?: IUpdateFrom, params?: IParams): Promise<number>;

    /**
     * Add to the counters of the row of the model.
     *
     * @param counters what is added to each property, a negative number to subtract
     */
    updateCounters(counters: Record<string, number>): Promise<void>;

    /**
     * Insert the model, or update the row that holds the same unique values; the model is filled with the row as the
     * table holds it.
     *
     * @param insertProperties what is inserted, the changed properties when absent
     * @param updateProperties what is updated when the row exists: `true` (when absent) the inserted values, `false`
     * nothing
     */
    upsert(insertProperties?: IProperties | null, updateProperties?: IProperties | boolean): Promise<void>;
}

/**
 * A query that gives models: the ones of a class, or the ones a relation links to a model
 * (`Yiisoft\ActiveRecord\ActiveQueryInterface`). It is a `Query` of `@blackcube/nodejs-query`.
 */
export interface IActiveQuery extends Query {
    /**
     * Set the alias of the table of the model in the query.
     */
    alias(alias: string): this;

    /**
     * Add a condition to the `ON` of the relation, with `AND`.
     */
    andOn(condition: ICondition, params?: IParams): this;

    /**
     * Give rows instead of models.
     *
     * @param value `true` when absent
     */
    asArray(value?: boolean | null): this;

    /**
     * The model of a primary key, `null` when there is none.
     *
     * @param values the value of the key, or its values in the order of its columns
     */
    findByPk(values: IPrimaryKeyValue[] | number | string): Promise<IActiveQueryResult | null>;

    getInverseOf(): string | null;

    getJoinsWith(): IJoinWith[];

    getLink(): ILink;

    /**
     * A model of the class of the query.
     */
    getModel(): IActiveRecord;

    getOn(): ICondition | null;

    /**
     * The model the relation starts from.
     */
    getPrimaryModel(): IActiveRecord | null;

    getSql(): string | null;

    getVia(): IVia | null;

    getWith(): IRelations;

    /**
     * Join relations with `INNER JOIN`.
     *
     * @param eagerLoading `true` when absent: the relations are loaded too
     */
    innerJoinWith(relations: IWith, eagerLoading?: string[] | boolean): this;

    /**
     * The relation of the related models that goes back to the model: it is given the model, without a query.
     */
    inverseOf(relationName: string): this;

    isAsArray(): boolean | null;

    /**
     * Whether the relation holds several models.
     */
    isMultiple(): boolean;

    /**
     * Join relations: their tables are joined from their links.
     *
     * @param relations a name, with an alias after it when the table needs one (`books b`)
     * @param eagerLoading `true` when absent: the relations are loaded too; a list of names loads these only
     * @param joinType `LEFT JOIN` when absent; by relation name to give each its own
     */
    joinWith(relations: IWith, eagerLoading?: string[] | boolean, joinType?: Record<string, string> | string): this;

    /**
     * The link of the relation: the properties of the related model, each with the property of the model it equals.
     */
    link(value: ILink): this;

    multiple(value: boolean): this;

    /**
     * Set the `ON` of the relation: it is the condition of the join when the relation is joined, a condition of the
     * `WHERE` otherwise.
     */
    on(condition: ICondition, params?: IParams): this;

    /**
     * Add a condition to the `ON` of the relation, with `OR`.
     */
    orOn(condition: ICondition, params?: IParams): this;

    /**
     * Turn the rows read from the table into what the query gives: models, or rows converted by their columns.
     */
    populate(rows: IRow[]): Promise<IActiveQueryResult[]>;

    /**
     * Read the models of the relation for a set of models, and give each of them its own.
     *
     * @returns the related models
     */
    populateRelation(name: string, primaryModels: IActiveQueryResult[]): Promise<IActiveQueryResult[]>;

    primaryModel(value: IActiveRecord | null): this;

    /**
     * The models of the relation, for its primary model.
     */
    relatedRecords(): Promise<IRelated>;

    resetJoinsWith(): void;

    resetVia(): this;

    /**
     * Forget the relations to load; the joins stay.
     */
    resetWith(): this;

    /**
     * The SQL the query runs in place of the one it builds.
     */
    sql(value: string | null): this;

    /**
     * Go through another relation of the primary model.
     *
     * @param callable sets the query of that relation
     */
    via(relationName: string, callable?: IRelationCallback | null): this;

    /**
     * Go through a junction table.
     *
     * @param link the columns of the junction table, each with the property of the primary model it equals
     * @param callable sets the query of the junction table
     */
    viaTable(tableName: string, link: ILink, callable?: IRelationCallback | null): this;

    /**
     * The relations to load with the models: one query for each relation.
     */
    with(...relations: IWith[]): this;
}
