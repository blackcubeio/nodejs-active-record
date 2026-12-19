/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type IIndexBy, type IRow, SortDirection } from '@blackcube/nodejs-query';
import { ActiveQuery } from '../src/active-query';
import { AbstractActiveRecord, ActiveRecord } from '../src/active-record';
import { ConnectionProvider } from '../src/connection-provider';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { fixture } from './support/fixture-helper';

interface IMeasured {
    setup: string[];
    teardown: string[];
    steps: Record<string, unknown>;
}

/**
 * The errors of the PHP, by the name of the error raised here.
 */
const PHP_ERRORS: Record<string, string> = {
    InvalidArgumentError: 'InvalidArgumentException',
    InvalidConfigError: 'InvalidConfigException',
};

const CUSTOMERS = '{{%nodeArQueryCustomers}}';

const PAIRS = '{{%nodeArQueryPairs}}';

const JOIN_ON = `p.[[leftId]] = ${CUSTOMERS}.[[id]]`;

class Customer extends ActiveRecord {
    id?: number;

    name: string | null = null;

    email: string | null = null;

    age?: number;

    active?: number;

    dateCreate: Date | null = null;

    override tableName(): string {
        return CUSTOMERS;
    }
}

class Pair extends ActiveRecord {
    leftId?: number;

    rightId?: number;

    label: string | null = null;

    override tableName(): string {
        return PAIRS;
    }
}

/**
 * A value as the measure writes it: a date by its instant, in a `date` key.
 */
function tagged(value: unknown): unknown {
    let written = value;

    if (value instanceof Date) {
        written = { date: value.toISOString() };
    } else if (Array.isArray(value) === true) {
        written = (value as unknown[]).map((item) => tagged(item));
    } else if (typeof value === 'object' && value !== null) {
        written = Object.fromEntries(Object.entries(value).map(([name, item]) => [name, tagged(item)]));
    }

    return written;
}

/**
 * A model, a row or nothing, in the shape of the measure.
 */
function state(model: unknown): unknown {
    let told: unknown = model;

    if (model instanceof AbstractActiveRecord) {
        told = {
            class: model.constructor.name,
            isNew: model.isNew(),
            isChanged: model.isChanged(),
            values: tagged(model.propertyValues()),
            oldValues: tagged(model.oldValues()),
        };
    } else if (typeof model === 'object' && model !== null) {
        told = { row: tagged(model) };
    }

    return told;
}

/**
 * Models or rows with their keys, in the shape of the measure: a list by position, a `Map` by key.
 */
function states(models: unknown[] | Map<string | number, unknown>): unknown[] {
    const entries = models instanceof Map ? [...models] : models.map((model, position) => [position, model]);

    return entries.map(([key, model]) => [String(key), state(model)]);
}

/**
 * The error a call raises, under the name it has in the PHP, and its message.
 */
async function failure(call: () => unknown): Promise<string[]> {
    let raised = ['none'];

    try {
        await call();
    } catch (error: unknown) {
        raised = error instanceof Error ? [PHP_ERRORS[error.name] ?? error.name, error.message] : ['unknown'];
    }

    return raised;
}

/**
 * The query of models against yiisoft/active-record, on a real database: `php-active-query.json` holds, for the
 * same queries on the same tables, their SQL, the models each reading method gives and the errors.
 */
dbDescribe('ActiveQuery', () => {
    let measured: IMeasured;
    let connection: TestConnection;

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-active-query.json');
        connection = testConnection();
        ConnectionProvider.set(connection);
    });

    beforeEach(async () => {
        await connection.createCommand("SET time_zone = '+03:00'").execute();

        for (const sql of measured.setup) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
    });

    afterAll(async () => {
        for (const sql of measured.teardown) {
            await connection.createCommand(sql).execute();
        }

        ConnectionProvider.clear();
        await connection.close();
    });

    it('builds and reads as a query of models of the PHP does', async () => {
        const steps: Record<string, unknown> = {};
        const byId = { id: SortDirection.ASC };

        steps.sql = {
            default: Customer.query().createCommand().getRawSql(),
            where: Customer.query().andWhere({ active: 1 }).orderBy({ name: SortDirection.ASC }).limit(2).createCommand().getRawSql(),
            alias: Customer.query().alias('c').andWhere({ 'c.age': 25 }).createCommand().getRawSql(),
            aliasJoin: Customer.query().alias('c').innerJoin(`${PAIRS} p`, 'p.[[leftId]] = c.[[id]]').createCommand().getRawSql(),
            aliasOverWritten: Customer.query().from(`${CUSTOMERS} x`).alias('y').createCommand().getRawSql(),
            aliasAmongTables: Customer.query().from([CUSTOMERS, { p: PAIRS }]).alias('c').createCommand().getRawSql(),
            aliasNotAmongTables: Customer.query().from({ a: PAIRS, b: PAIRS }).alias('c').createCommand().getRawSql(),
            joinSelect: Customer.query().innerJoin(`${PAIRS} p`, JOIN_ON).createCommand().getRawSql(),
            tables: Object.fromEntries(Customer.query().getTablesUsedInFrom()),
            tablesAlias: Object.fromEntries(Customer.query().alias('c').getTablesUsedInFrom()),
        };

        steps.all = states(await Customer.query().orderBy(byId).all());
        steps.allIndexed = states(await Customer.query().orderBy({ id: SortDirection.DESC }).indexBy('name').all());
        steps.allIndexedCallback = states(await Customer.query().orderBy(byId).indexBy(((customer: Customer) => (customer.id as number) * 10) as unknown as IIndexBy).all());
        steps.one = state(await Customer.query().andWhere({ id: 2 }).one());
        steps.oneNone = state(await Customer.query().andWhere({ id: 99 }).one());
        steps.asArray = states(await Customer.query().orderBy(byId).asArray().all());
        steps.asArrayOne = state(await Customer.query().andWhere({ id: 1 }).asArray().one());
        steps.asArrayIndexed = states(await Customer.query().orderBy(byId).asArray().indexBy('email').limit(2).all());

        const each = new Map<string | number, unknown>();

        for await (const [key, customer] of Customer.query().orderBy(byId).each().entries()) {
            each.set(key, customer);
        }
        steps.each = states(each);
        const eachIndexed = new Map<string | number, unknown>();

        for await (const [key, customer] of Customer.query().orderBy(byId).indexBy('name').each().entries()) {
            eachIndexed.set(key, customer);
        }
        steps.eachIndexed = states(eachIndexed);

        const batches: unknown[] = [];

        for await (const batch of Customer.query().orderBy(byId).batch(3)) {
            batches.push(states(batch));
        }
        steps.batch = batches;
        const batchesIndexed: unknown[] = [];

        for await (const batch of Customer.query().orderBy(byId).indexBy('name').batch(3)) {
            batchesIndexed.push(states(batch));
        }
        steps.batchIndexed = batchesIndexed;

        steps.findByPk = {
            integer: state(await Customer.query().findByPk(3)),
            list: state(await Customer.query().findByPk([3])),
            string: state(await Customer.query().findByPk('3')),
            none: state(await Customer.query().findByPk(99)),
            pair: state(await Pair.query().findByPk([1, 2])),
            asArray: state(await Customer.query().asArray().findByPk(4)),
            joined: state(await Customer.query().innerJoin(`${PAIRS} p`, JOIN_ON).findByPk(3)),
            tooMany: await failure(() => Customer.query().findByPk([1, 2])),
            tooFew: await failure(() => Pair.query().findByPk(1)),
        };

        const joined = Customer.query().innerJoin(`${PAIRS} p`, JOIN_ON).orderBy({ [`${CUSTOMERS}.[[id]]`]: SortDirection.ASC });

        steps.joined = states(await joined.all());
        steps.joinedCount = await joined.count();
        steps.joinedIndexed = states(await Customer.query().innerJoin(`${PAIRS} p`, JOIN_ON).orderBy({ [`${CUSTOMERS}.[[id]]`]: SortDirection.ASC }).indexBy('id').all());

        steps.scalars = {
            count: await Customer.query().count(),
            countWhere: await Customer.query().andWhere({ age: 25 }).count(),
            column: await Customer.query().select('name').orderBy(byId).column(),
            exists: await Customer.query().andWhere({ id: 4 }).exists(),
            existsNone: await Customer.query().andWhere({ id: 99 }).exists(),
            max: String(await Customer.query().max('[[age]]')),
            fromInstance: await new Customer().createQuery().count(),
        };

        const written = Customer.query().sql(`SELECT * FROM ${CUSTOMERS} WHERE [[age]] > :age ORDER BY [[id]]`).params({ ':age': 26 });

        steps.sqlWritten = {
            sql: written.getSql(),
            rawSql: written.createCommand().getRawSql(),
            all: states(await written.all()),
            count: await written.count(),
        };

        steps.emulated = {
            one: state(await Customer.query().emulateExecution().one()),
            all: states(await Customer.query().emulateExecution().all()),
        };

        steps.resultCallback = states(await Customer.query().orderBy(byId).limit(2).resultCallback(
            (rows: IRow[]) => rows.map((row) => ({ ...row, name: String(row.name).toUpperCase() })),
        ).all());

        const customer = await Customer.query().findByPk(1) as Customer;

        await connection.createCommand(`UPDATE ${CUSTOMERS} SET [[name]] = 'Changed', [[age]] = 31 WHERE [[id]] = 1`).execute();
        customer.email = 'local@example.com';
        steps.refresh = await customer.refresh();
        steps.refreshed = state(customer);
        await connection.createCommand(`DELETE FROM ${CUSTOMERS} WHERE [[id]] = 1`).execute();
        customer.name = 'kept';
        steps.refreshGone = await customer.refresh();
        steps.refreshedGone = state(customer);

        expect(Object.keys(steps)).toEqual(Object.keys(measured.steps));

        // A batch without an index is a list here: the PHP keeps in it the position of each row in the whole reading.
        const withoutKeys = (batches: unknown): unknown => (batches as Array<Array<[string, unknown]>>).map((batch) => batch.map(([, model]) => model));

        for (const [name, expected] of Object.entries(measured.steps)) {
            const step = name === 'batch' ? withoutKeys(steps[name]) : steps[name];
            const measure = name === 'batch' ? withoutKeys(expected) : expected;

            expect([name, JSON.stringify(step)]).toEqual([name, JSON.stringify(measure)]);
        }
    });

    it('gives models of the class of the query, each one a model of its own', async () => {
        const query = Customer.query().orderBy({ id: SortDirection.ASC });
        const [first, second] = await query.all() as Customer[];

        expect(query).toBeInstanceOf(ActiveQuery);
        expect(first).toBeInstanceOf(Customer);
        expect(first).not.toBe(second);
        expect(query.getModel()).not.toBe(query.getModel());
        expect(first.id).toBe(1);

        first.name = 'changed here';

        expect(first.isChanged()).toBe(true);
        expect(second.isChanged()).toBe(false);
        expect((await query.one())?.name).toBe('Alpha');
    });

    it('reads the schema of the table itself, once', async () => {
        const sent = connection.getStatementCount();

        expect(() => new Customer().propertyNames()).toThrow();
        expect((await Customer.query().all() as Customer[]).length).toBe(4);

        const afterFirst = connection.getStatementCount();

        expect(new Customer().propertyNames()).toEqual(['id', 'name', 'email', 'age', 'active', 'dateCreate']);
        expect(afterFirst).toBeGreaterThan(sent + 1);
        expect((await Customer.query().all() as Customer[]).length).toBe(4);
        expect(connection.getStatementCount()).toBe(afterFirst + 1);
    });
});
