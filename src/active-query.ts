/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import {
    type BatchQueryResult,
    type Command,
    DataReader,
    type IExpression,
    type IKeyedList,
    type IResultCallback,
    type IRow,
    InvalidArgumentError,
    Query,
    type QueryBuilder,
} from '@blackcube/query';
import type { AbstractActiveRecord } from './active-record';
import { InvalidConfigError } from './active-record.errors';
import { ArArrayHelper } from './internal/ar-array-helper';
import { isActiveRecord } from './is-active-record';
import { tableNameAndAlias } from './internal/table-name-and-alias';
import { Typecaster } from './internal/typecaster';

/**
 * What a query of models is created for: a class of models, or a model.
 */
export type IModelSource<TModel extends AbstractActiveRecord = AbstractActiveRecord> = TModel | (new () => TModel);

/**
 * What a query of models keeps beside the parts of its SQL.
 */
interface IActiveQueryState {
    /** Whether the query gives rows instead of models; `null` when it was not said. */
    asArray: boolean | null;
    /** The SQL the query runs in place of the one it builds. */
    sql: string | null;
}

/**
 * A query that gives models (`Yiisoft\ActiveRecord\ActiveQuery`): a `Query` of `@blackcube/query` on the table of
 * a model, whose rows fill models of its class.
 *
 *     const customers = await Customer.query().andWhere({ active: 1 }).orderBy('name').all();
 *     const customer = await Customer.query().findByPk(12);
 *
 *     for await (const customer of Customer.query().each()) { … }
 *
 * Before it runs, the query reads the schema of the table of its model, which the connection keeps.
 */
export class ActiveQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends Query {
    private readonly model: TModel;

    private state: IActiveQueryState = { asArray: null, sql: null };

    /**
     * @param modelClass the class of the models the query gives, or a model of that class
     */
    constructor(modelClass: IModelSource<TModel>) {
        const model = typeof modelClass === 'function' ? new modelClass() : modelClass;

        super(model.db());
        this.model = model;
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
     * Read the schema of the table of the model: the rows are converted by its columns.
     */
    override async beforeExecution(): Promise<void> {
        await this.model.readTableSchema();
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
        const names = this.getJoins().length === 0 ? primaryKey : primaryKey.map((name) => `${tableName}.${name}`);

        return await this.clone().andWhere(Object.fromEntries(names.map((name, position) => [name, given[position]]))).one<TModel | IRow>();
    }

    /**
     * A model of the class of the query: a copy of the one the query was created with.
     */
    getModel(): TModel {
        return this.model.clone();
    }

    getSql(): string | null {
        return this.state.sql;
    }

    override getTablesUsedInFrom(): Map<string, string | IExpression> {
        return this.getFrom().size === 0
            ? this.connection().getQuoter().cleanUpTableNames([this.getPrimaryTableName()])
            : super.getTablesUsedInFrom();
    }

    isAsArray(): boolean | null {
        return this.state.asArray;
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
     * Turn the rows read from the table into what the query gives: models, or rows converted by their columns. With
     * joins and without an index, a row that comes several times is kept once.
     */
    async populate(rows: IRow[]): Promise<Array<TModel | IRow>> {
        let models: Array<TModel | IRow> = [];

        if (rows.length > 0) {
            const isJoined = this.getJoins().length > 0 && this.getIndexBy() === null;

            models = await this.createModels(isJoined === true ? this.removeDuplicatedRows(rows) : rows);
        }

        return models;
    }

    /**
     * The query as the builder is to write it: on the table of the model when it has none, with the columns of that
     * table when it joins others and selects nothing.
     */
    override prepare(builder: QueryBuilder): Query {
        if (this.getFrom().size === 0) {
            this.from([this.getPrimaryTableName()]);
        }

        if (this.getSelect().size === 0 && this.getJoins().length > 0) {
            const [, alias] = tableNameAndAlias(this);

            this.select([`${alias}.*`]);
        }

        return this.createInstance();
    }

    /**
     * Set the SQL the query runs in place of the one it builds, with the parameters of the query.
     */
    sql(value: string | null): this {
        this.state = { ...this.state, sql: value };

        return this;
    }

    /**
     * The query the builder writes: the parts of the SQL, without what belongs to the models.
     */
    protected createInstance(): this {
        const query = this.clone();

        query.state = { asArray: null, sql: null };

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

    protected getPrimaryTableName(): string {
        return this.getModel().tableName();
    }

    /**
     * The models of rows as the query gives them: in a list, or by key when the query has an index.
     */
    protected override async index<T>(rows: IRow[]): Promise<T[] | IKeyedList<T>> {
        return ArArrayHelper.index(await this.populate(rows), this.getIndexBy()) as unknown as T[] | IKeyedList<T>;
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
