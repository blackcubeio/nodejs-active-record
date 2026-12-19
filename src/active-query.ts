/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import {
    type BatchQueryResult,
    type Command,
    DataReader,
    type ICondition,
    type IExpression,
    type IKeyedList,
    type IParams,
    type IResultCallback,
    type IRow,
    InvalidArgumentError,
    keyedList,
    Query,
    type QueryBuilder,
} from '@blackcube/nodejs-query';
import type { AbstractActiveRecord, IRelatedRecords } from './active-record';
import { InvalidCallError, InvalidConfigError } from './active-record.errors';
import type { ILink } from './active-record.interfaces';
import { ArArrayHelper } from './internal/ar-array-helper';
import { JunctionRowsFinder } from './internal/junction-rows-finder';
import { ModelRelationFilter } from './internal/model-relation-filter';
import { RelationPopulator } from './internal/relation-populator';
import { tableNameAndAlias } from './internal/table-name-and-alias';
import { Typecaster } from './internal/typecaster';
import { isActiveRecord } from './is-active-record';
import { JoinWith } from './join-with';
import { JoinsWithBuilder } from './internal/joins-with-builder';

/**
 * What a query of models is created for: a class of models, or a model.
 */
export type IModelSource<TModel extends AbstractActiveRecord = AbstractActiveRecord> = TModel | (new () => TModel);

/**
 * What sets the query of a relation before it is run.
 */
export type IRelationSetter = (query: ActiveQuery) => void;

/**
 * The relations to load with the models of a query, in the one array of the PHP (`['orders' => $callback,
 * 'country']`): a name under an index, what sets the query of a relation under its name.
 */
export type IWithRelations = IKeyedList<string | IRelationSetter | null>;

/**
 * The relation a relation goes through: its name, its query and whether a function has set that query; or the query
 * of a junction table.
 */
export type IViaRelation = [name: string, query: ActiveQuery, isSet: boolean] | ActiveQuery;

/**
 * What a query of models keeps beside the parts of its SQL.
 */
interface IActiveQueryState {
    /** Whether the query gives rows instead of models; `null` when it was not said. */
    asArray: boolean | null;
    /** The name of the relation of the related models that goes back to the primary model. */
    inverseOf: string | null;
    joinsWith: JoinWith[];
    /** The properties of the related model, each with the property of the primary model it equals. */
    link: ILink;
    /** Whether the relation holds several models. */
    multiple: boolean;
    /** The condition of the relation: the `ON` of its join, a condition of its `WHERE` otherwise. */
    on: ICondition | null;
    /** The model the relation starts from; `null` for a query that is not a relation. */
    primaryModel: AbstractActiveRecord | null;
    /** The SQL the query runs in place of the one it builds. */
    sql: string | null;
    via: IViaRelation | null;
    /** The models of the relation in between, read before the query is built. */
    viaModels: Array<AbstractActiveRecord | IRow> | null;
    with: IWithRelations;
}

/**
 * A query that gives models (`Yiisoft\ActiveRecord\ActiveQuery`): a `Query` of `@blackcube/nodejs-query` on the table of
 * a model, whose rows fill models of its class.
 *
 *     const customers = await Customer.query().andWhere({ active: 1 }).orderBy('name').all();
 *     const customer = await Customer.query().findByPk(12);
 *
 *     for await (const customer of Customer.query().with('orders').each()) { … }
 *
 * It is also the query of a relation: the models a model is linked to, declared by `hasOne()` and `hasMany()`.
 *
 * Before it runs, the query reads the schema of the table of its model, which the connection keeps, and the models
 * of the relation it goes through.
 */
export class ActiveQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends Query {
    private readonly model: TModel;

    private state: IActiveQueryState = ActiveQuery.initialState();

    /**
     * @param modelClass the class of the models the query gives, or a model of that class
     */
    constructor(modelClass: IModelSource<TModel>) {
        const model = typeof modelClass === 'function' ? new modelClass() : modelClass;

        super(model.db());
        this.model = model;
    }

    /**
     * The state of a query that is not a relation and builds its own SQL.
     */
    protected static initialState(): IActiveQueryState {
        return {
            asArray: null,
            inverseOf: null,
            joinsWith: [],
            link: {},
            multiple: false,
            on: null,
            primaryModel: null,
            sql: null,
            via: null,
            viaModels: null,
            with: new Map(),
        };
    }

    /**
     * Set the alias of the table of the model in the query: the alias of its only table, or the one of the table of
     * the model among several.
     */
    alias(alias: string): this {
        const from = [...this.getFrom()];

        if (from.length < 2) {
            const [tableName] = tableNameAndAlias(this);

            this.from({ [alias]: tableName });
        } else {
            const tableName = this.getPrimaryTableName();
            const kept = from.filter(([, table]) => table !== tableName).map(([key, table]) => (typeof key === 'number' ? table : { [key]: table }));
            const hasTable = kept.length < from.length;

            this.from(hasTable === true ? [...kept, { [alias]: tableName }] : kept);
        }

        return this;
    }

    override async all<T = TModel>(): Promise<T[] | IKeyedList<T>> {
        return await super.all<T>();
    }

    /**
     * Add a condition to the one of the relation, with `AND`.
     */
    andOn(condition: ICondition, params: IParams = {}): this {
        const on = this.state.on;

        this.state = { ...this.state, on: on === null ? condition : ['and', on, condition] };

        return this.addParams(params);
    }

    /**
     * Give rows instead of models: the values of each row, converted by their columns.
     */
    asArray(value: boolean | null = true): this {
        this.state = { ...this.state, asArray: value };

        return this;
    }

    /**
     * The models of the query, read by batches: each batch is filled in one go, then indexed.
     */
    override batch(batchSize = 100): BatchQueryResult {
        const callback = (async (rows: IRow[]) => await this.index(rows)) as unknown as IResultCallback;

        return super.batch(batchSize).indexBy(null).resultCallback(callback);
    }

    /**
     * Read what the query needs before it is built: the schema of the table of the model, by whose columns the rows
     * are converted, and the models of the relation in between for a relation that goes through another.
     */
    override async beforeExecution(): Promise<void> {
        const { primaryModel, via } = this.state;

        await this.model.readTableSchema();

        if (primaryModel !== null && via !== null) {
            this.state = { ...this.state, viaModels: await this.readViaModels(primaryModel, via) };
        }
    }

    override createCommand(): Command {
        const sql = this.state.sql;

        return sql === null ? super.createCommand() : this.connection().createCommand(sql, this.getParams());
    }

    /**
     * The models of the query, read one after the other, each one filled alone.
     */
    override each<T = TModel>(): DataReader<T> {
        const reader = new DataReader(async () => await (await this.command()).queryAll());

        return reader
            .indexBy(this.getIndexBy())
            .resultCallback<T>(async (row: IRow) => (await this.populate([row]))[0] as T);
    }

    /**
     * The model of a primary key, `null` when there is none.
     *
     * @param values the value of the key, or its values in the order of its columns
     * @throws InvalidConfigError when the model has no primary key
     * @throws InvalidArgumentError when the values are not as many as the columns of the key
     */
    async findByPk(values: unknown[] | Record<string, unknown> | number | string): Promise<TModel | IRow | null> {
        await this.model.readTableSchema();

        const given = typeof values === 'object' ? Object.values(values) : [values];
        const model = this.getModel();
        const primaryKey = model.primaryKey();

        if (primaryKey.length === 0) {
            throw new InvalidConfigError(`${model.constructor.name} must have a primary key.`);
        }
        if (primaryKey.length !== given.length) {
            throw new InvalidArgumentError(`The primary key has ${primaryKey.length} columns, but ${given.length} values are passed.`);
        }

        const tableName = model.tableName();
        const isJoined = this.getJoins().length > 0 || this.state.joinsWith.length > 0;
        const names = isJoined === false ? primaryKey : primaryKey.map((name) => `${tableName}.${name}`);

        return await this.clone().andWhere(Object.fromEntries(names.map((name, position) => [name, given[position]]))).one<TModel | IRow>();
    }

    getInverseOf(): string | null {
        return this.state.inverseOf;
    }

    getJoinsWith(): JoinWith[] {
        return this.state.joinsWith;
    }

    getLink(): ILink {
        return this.state.link;
    }

    /**
     * A model of the class of the query: a copy of the one the query was created with.
     */
    getModel(): TModel {
        return this.model.clone();
    }

    getOn(): ICondition | null {
        return this.state.on;
    }

    /**
     * The model the relation starts from.
     */
    getPrimaryModel(): AbstractActiveRecord | null {
        return this.state.primaryModel;
    }

    getSql(): string | null {
        return this.state.sql;
    }

    override getTablesUsedInFrom(): Map<string, string | IExpression> {
        return this.getFrom().size === 0
            ? this.connection().getQuoter().cleanUpTableNames([this.getPrimaryTableName()])
            : super.getTablesUsedInFrom();
    }

    getVia(): IViaRelation | null {
        return this.state.via;
    }

    getWith(): IWithRelations {
        return this.state.with;
    }

    /**
     * The relation of the related models that goes back to the primary model: it is given the primary model,
     * without a query.
     */
    inverseOf(relationName: string): this {
        this.state = { ...this.state, inverseOf: relationName };

        return this;
    }

    isAsArray(): boolean | null {
        return this.state.asArray;
    }

    /**
     * Whether the relation holds several models.
     */
    isMultiple(): boolean {
        return this.state.multiple;
    }

    /**
     * Join relations with `INNER JOIN`.
     *
     * @param eagerLoading whether the relations are loaded with the models, or the names of the ones that are
     */
    innerJoinWith(relations: unknown, eagerLoading: string[] | boolean = true): this {
        return this.joinWith(relations, eagerLoading, 'INNER JOIN');
    }

    /**
     * Join relations: the table of each is joined by its link, with its condition, its `WHERE` and its sorts.
     *
     *     Order.query().joinWith('customer').andWhere({ 'customer.name': 'Alpha' })
     *     Order.query().innerJoinWith('items i', false).andWhere({ 'i.name': 'one' })
     *     Order.query().joinWith({ items: (query) => query.andWhere({ active: 1 }) })
     *
     * @param relations a name — with an alias after it when the table needs one, `items i` or `items AS i` —,
     * what sets the query of a relation under its name, or a list of both
     * @param eagerLoading whether the relations are loaded with the models, or the names of the ones that are
     * @param joinType the join of all the relations, or the join of each by its name
     */
    joinWith(relations: unknown, eagerLoading: string[] | boolean = true, joinType: Record<string, string> | string = 'LEFT JOIN'): this {
        const joined: IWithRelations = new Map();
        let position = 0;

        for (const [key, value] of keyedList<string | IRelationSetter | null>(relations)) {
            const given = typeof key === 'number' ? null : value as IRelationSetter | null;
            const aliased = /^(.*?)(?:\s+AS\s+|\s+)(\w+)$/i.exec(typeof key === 'number' ? value as string : key);
            const name = aliased === null ? (typeof key === 'number' ? value as string : key) : aliased[1];
            const callback = aliased === null ? given : (query: ActiveQuery): void => {
                query.alias(aliased[2]);

                if (given !== null) {
                    given(query);
                }
            };

            if (callback === null) {
                joined.set(position, name);
                position += 1;
            } else {
                joined.set(name, callback);
            }
        }

        this.state = { ...this.state, joinsWith: [...this.state.joinsWith, new JoinWith(joined, eagerLoading, joinType)] };

        return this;
    }

    /**
     * Set the link of the relation: the properties of the related model, each with the property of the primary
     * model it equals.
     */
    link(value: ILink): this {
        this.state = { ...this.state, link: value };

        return this;
    }

    multiple(value: boolean): this {
        this.state = { ...this.state, multiple: value };

        return this;
    }

    /**
     * Set the condition of the relation: the `ON` of its join when the relation is joined, a condition of its
     * `WHERE` otherwise.
     */
    on(condition: ICondition, params: IParams = {}): this {
        this.state = { ...this.state, on: condition };

        return this.addParams(params);
    }

    override async one<T = TModel>(): Promise<T | null> {
        let one: unknown = null;

        if (this.shouldEmulateExecution() === false) {
            const row = await (await this.command()).queryOne();

            one = row === null ? null : (await this.populate([row]))[0];
        }

        return one as T | null;
    }

    /**
     * Add a condition to the one of the relation, with `OR`.
     */
    orOn(condition: ICondition, params: IParams = {}): this {
        const on = this.state.on;

        this.state = { ...this.state, on: on === null ? condition : ['or', on, condition] };

        return this.addParams(params);
    }

    /**
     * Turn the rows read from the table into what the query gives: models, or rows converted by their columns, with
     * the relations asked by `with()`. With joins and without an index, a row that comes several times is kept once.
     */
    async populate(rows: IRow[]): Promise<Array<TModel | IRow>> {
        let models: Array<TModel | IRow> = [];

        if (rows.length > 0) {
            const isJoined = this.getJoins().length > 0 && this.getIndexBy() === null;

            models = await this.createModels(isJoined === true ? this.removeDuplicatedRows(rows) : rows);

            if (this.state.with.size > 0) {
                await this.findWith(this.state.with, models);
            }

            this.addInverseRelations(models);
        }

        return models;
    }

    /**
     * Read the models of the relation for a set of models, in one query, and give each of them its own.
     *
     * @returns the related models
     */
    async populateRelation(name: string, primaryModels: Array<AbstractActiveRecord | IRow>): Promise<Array<AbstractActiveRecord | IRow>> {
        return await RelationPopulator.populate(this as unknown as ActiveQuery, name, primaryModels);
    }

    /**
     * The query as the builder is to write it: on the table of the model when it has none, with the columns of that
     * table when it joins others and selects nothing, and for a relation with the condition of its link.
     *
     * @throws InvalidCallError for a relation that goes through another, when the models in between were not read
     */
    override prepare(builder: QueryBuilder): Query {
        const { on, primaryModel, via, viaModels } = this.state;
        let query: this;

        // The same query builds several SQL — its rows, its count: its relations are joined once.
        if (this.state.joinsWith.length > 0) {
            JoinsWithBuilder.build(this as unknown as ActiveQuery);
            this.state = { ...this.state, joinsWith: [] };
        }

        if (this.getFrom().size === 0) {
            this.from([this.getPrimaryTableName()]);
        }

        if (this.getSelect().size === 0 && this.getJoins().length > 0) {
            const [, alias] = tableNameAndAlias(this);

            this.select([`${alias}.*`]);
        }

        if (primaryModel === null) {
            query = this.createInstance();
        } else {
            const where = this.getWhere();

            if (via !== null && viaModels === null) {
                throw new InvalidCallError('The models the relation goes through were not read: await beforeExecution() before the query is built.');
            }

            ModelRelationFilter.apply(this as unknown as ActiveQuery, via === null ? [primaryModel] : viaModels ?? []);
            query = this.createInstance();
            this.setWhere(where);
        }

        if (on !== null && on !== '' && (Array.isArray(on) === false || on.length > 0)) {
            query.andWhere(on);
        }

        return query;
    }

    /**
     * Set the model the relation starts from.
     */
    primaryModel(value: AbstractActiveRecord | null): this {
        this.state = { ...this.state, primaryModel: value };

        return this;
    }

    /**
     * The models of the relation, for its primary model: all of them for a relation to several models, one otherwise.
     */
    async relatedRecords(): Promise<IRelatedRecords> {
        return this.state.multiple === true ? await this.all<TModel | IRow>() : await this.one<TModel | IRow>();
    }

    resetVia(): this {
        this.state = { ...this.state, via: null, viaModels: null };

        return this;
    }

    resetJoinsWith(): void {
        this.state = { ...this.state, joinsWith: [] };
    }

    /**
     * Forget the relations to load; the relations the query is joined with stay joined, without being loaded.
     */
    resetWith(): this {
        this.state = { ...this.state, joinsWith: this.state.joinsWith.map((joinWith) => joinWith.withoutEagerLoading()), with: new Map() };

        return this;
    }

    /**
     * Set the SQL the query runs in place of the one it builds, with the parameters of the query.
     */
    sql(value: string | null): this {
        this.state = { ...this.state, sql: value };

        return this;
    }

    /**
     * Go through another relation of the primary model.
     *
     *     getItemsQuery(): ActiveQuery<Item> {
     *         return this.hasMany(Item, { id: 'itemId' }).via('orderItems');
     *     }
     *
     * @param callable sets the query of that relation
     * @throws InvalidConfigError when the query is not a relation
     */
    via(relationName: string, callable: IRelationSetter | null = null): this {
        const primaryModel = this.state.primaryModel;

        if (primaryModel === null) {
            throw new InvalidConfigError('Setting via is only supported for relational queries.');
        }

        const relation = primaryModel.relationQuery(relationName);

        this.state = { ...this.state, via: [relationName, relation, callable !== null], viaModels: null };

        if (callable !== null) {
            callable(relation);
        }

        return this;
    }

    /**
     * Go through a junction table.
     *
     *     getItemsQuery(): ActiveQuery<Item> {
     *         return this.hasMany(Item, { id: 'itemId' }).viaTable('{{%order_item}}', { orderId: 'id' });
     *     }
     *
     * @param link the columns of the junction table, each with the property of the primary model it equals
     * @param callable sets the query of the junction table
     */
    viaTable(tableName: string, link: ILink, callable: IRelationSetter | null = null): this {
        const model = this.state.primaryModel ?? this.model;
        const relation = new ActiveQuery(model).from([tableName]).link(link).multiple(true).asArray();

        this.state = { ...this.state, via: relation, viaModels: null };

        if (callable !== null) {
            callable(relation);
        }

        return this;
    }

    /**
     * The relations to load with the models: one query for each relation, for all the models read together.
     *
     *     Customer.query().with('orders', 'country')
     *     Customer.query().with('orders.address')
     *     Customer.query().with({ orders: (query) => query.andWhere({ status: 1 }) }, 'country')
     *
     * Each call adds its relations to the ones the query has.
     */
    with(...relations: unknown[]): this {
        const given = keyedList<string | IRelationSetter | null>(relations.length === 1 && Array.isArray(relations[0]) === true ? relations[0] : relations);
        const loaded: IWithRelations = new Map(this.state.with);
        let position = [...loaded.keys()].filter((key) => typeof key === 'number').length;

        for (const [key, relation] of given) {
            if (typeof key === 'number') {
                loaded.set(position, relation);
                position += 1;
            } else {
                loaded.set(key, relation);
            }
        }

        this.state = { ...this.state, with: loaded };

        return this;
    }

    /**
     * Give the related models the primary model of the relation, in the relation that goes back to it.
     */
    protected addInverseRelations(result: Array<TModel | IRow>): void {
        const { inverseOf, primaryModel } = this.state;

        if (inverseOf !== null) {
            const [first] = result;
            const inverseRelation = isActiveRecord(first) === true ? first.relationQuery(inverseOf) : this.getModel().relationQuery(inverseOf);
            const related: IRelatedRecords = inverseRelation.isMultiple() === true && primaryModel !== null ? [primaryModel] : primaryModel;

            for (const model of result) {
                if (isActiveRecord(model) === true) {
                    model.populateRelation(inverseOf, related);
                } else {
                    (model as IRow)[inverseOf] = related;
                }
            }
        }
    }

    /**
     * A copy of the query, with a copy of the relation it goes through: the same relation serves several readings.
     */
    protected override clone(): this {
        const clone = super.clone();
        const via = this.state.via;

        if (Array.isArray(via) === true) {
            const [name, query, isSet] = via as [string, ActiveQuery, boolean];

            clone.state = { ...this.state, via: [name, query.clone(), isSet] };
        } else if (via !== null) {
            clone.state = { ...this.state, via: (via as ActiveQuery).clone() };
        }

        return clone;
    }

    /**
     * The query the builder writes: the parts of the SQL, without what belongs to the models and to the relation.
     */
    protected createInstance(): this {
        const sorts = (query: this): unknown[] => [...query.getOrderBy()].map(([column, direction]) => (typeof column === 'number' ? direction : { [column]: direction }));
        const fresh = new (this.constructor as new (model: TModel) => this)(this.model);
        const query = super.clone();

        // The condition and the sorts are given again to a new query, as the PHP does: a class of queries that
        // rewrites them in `where()` and `orderBy()` rewrites here what did not go through these methods.
        fresh.where(this.getWhere());
        fresh.orderBy(sorts(this));
        query.state = ActiveQuery.initialState();
        query.setWhere(fresh.getWhere());
        query.orderBy(sorts(fresh));

        return query;
    }

    /**
     * Turn rows into what the query gives: rows converted by their columns, or models filled with them. The result
     * callback of the query comes first, and may give the models itself.
     */
    protected async createModels(rows: IRow[]): Promise<Array<TModel | IRow>> {
        const resultCallback = this.getResultCallback();
        let models: Array<TModel | IRow>;

        if (this.state.asArray === true) {
            const model = this.getModel();

            models = rows.map((row) => Typecaster.cast(row, model));
        } else {
            const results = resultCallback === null ? rows : await resultCallback(rows);

            models = isActiveRecord(results[0]) === true
                ? results as TModel[]
                : (results as IRow[]).map((row) => this.getModel().populateRecord(row));
        }

        return models;
    }

    /**
     * Read the relations asked by `with()` for the models, and give each model its own.
     */
    protected async findWith(relations: IWithRelations, models: Array<TModel | IRow>): Promise<void> {
        const [first] = models;
        const primaryModel = isActiveRecord(first) === true ? first : this.getModel();

        for (const [name, relation] of this.normalizeRelations(primaryModel, relations)) {
            if (relation.isAsArray() === null) {
                relation.asArray(this.state.asArray);
            }

            await relation.populateRelation(name, models);
        }
    }

    protected getPrimaryTableName(): string {
        return this.getModel().tableName();
    }

    /**
     * The models of rows as the query gives them: in a list, or by key when the query has an index.
     */
    protected override async index<T>(rows: IRow[]): Promise<T[] | IKeyedList<T>> {
        return ArArrayHelper.index(await this.populate(rows), this.getIndexBy()) as unknown as T[] | IKeyedList<T>;
    }

    /**
     * The queries of the relations to load, by name: a name written `a.b` gives `b` to the query of `a` to load in
     * its turn, and what sets a relation is called with its query.
     */
    protected normalizeRelations(model: AbstractActiveRecord, relations: IWithRelations): Map<string, ActiveQuery> {
        const queries = new Map<string, ActiveQuery>();

        for (const [key, value] of relations) {
            const path = typeof key === 'number' ? value as string : key;
            const callback = typeof key === 'number' ? null : value as IRelationSetter | null;
            const position = path.indexOf('.');
            const name = position === -1 ? path : path.slice(0, position);
            const childName = position === -1 ? null : path.slice(position + 1);
            let relation = queries.get(name);

            if (relation === undefined) {
                relation = model.relationQuery(name);
                relation.primaryModel(null);
                queries.set(name, relation);
            }

            if (childName !== null) {
                relation.with({ [childName]: callback });
            } else if (callback !== null) {
                callback(relation);
            }
        }

        return queries;
    }

    protected override async queryScalar(selectExpression: string | IExpression): Promise<unknown> {
        const sql = this.state.sql;
        let scalar: unknown;

        if (sql === null) {
            scalar = await super.queryScalar(selectExpression);
        } else {
            scalar = await new Query(this.connection())
                .select([selectExpression])
                .from({ c: `(${sql})` })
                .params(this.getParams())
                .createCommand()
                .queryScalar();
        }

        return scalar;
    }

    /**
     * The models of the relation in between, for the primary model: the rows of a junction table, or the models of
     * the other relation — the ones the primary model holds, unless a function has set the query of that relation.
     */
    protected async readViaModels(primaryModel: AbstractActiveRecord, via: IViaRelation): Promise<Array<AbstractActiveRecord | IRow>> {
        let viaModels: Array<AbstractActiveRecord | IRow>;

        if (Array.isArray(via) === true) {
            const [viaName, viaQuery, isSet] = via as [string, ActiveQuery, boolean];
            let related: IRelatedRecords;

            if (isSet === false && primaryModel.isRelationPopulated(viaName) === true) {
                related = primaryModel.relatedRecords()[viaName];
            } else {
                related = await viaQuery.relatedRecords();

                if (isSet === false) {
                    primaryModel.populateRelation(viaName, related);
                }
            }

            if (related === null) {
                viaModels = [];
            } else if (related instanceof Map) {
                viaModels = [...related.values()];
            } else {
                viaModels = Array.isArray(related) === true ? related as Array<AbstractActiveRecord | IRow> : [related as AbstractActiveRecord | IRow];
            }
        } else {
            viaModels = await JunctionRowsFinder.find(via as ActiveQuery, [primaryModel]);
        }

        return viaModels;
    }

    /**
     * The rows without the ones that repeat a primary key: a join gives a row of the model as many times as it has
     * joined rows.
     *
     * @throws InvalidConfigError when the model has no primary key
     */
    protected removeDuplicatedRows(rows: IRow[]): IRow[] {
        const model = this.getModel();
        const primaryKey = model.primaryKey();

        if (primaryKey.length === 0) {
            throw new InvalidConfigError(`Primary key of "${model.constructor.name}" can not be empty.`);
        }

        const hasKey = primaryKey.every((name) => rows[0][name] !== undefined && rows[0][name] !== null);
        const distinct = new Map(rows.map((row) => [JSON.stringify(primaryKey.map((name) => String(row[name]))), row]));

        return hasKey === true ? [...distinct.values()] : rows;
    }
}
