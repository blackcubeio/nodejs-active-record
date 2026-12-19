/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidArgumentError, Query, type IRow } from '@blackcube/nodejs-query';
import { ActiveRecord } from '../src/active-record';
import { InvalidConfigError } from '../src/active-record.errors';
import { ConnectionProvider } from '../src/connection-provider';
import type { IOptimisticLock } from '../src/optimistic-lock';
import { PopulateProperty } from '../src/populate-property.decorator';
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
    InvalidCallError: 'InvalidCallException',
    LogicError: 'LogicException',
    OptimisticLockError: 'OptimisticLockException',
};

const CUSTOMERS = '{{%nodeArCustomers}}';

const DOCUMENTS = '{{%nodeArDocuments}}';

const PAIRS = '{{%nodeArPairs}}';

class Customer extends ActiveRecord {
    id?: number;

    name: string | null = null;

    email: string | null = null;

    age?: number;

    balance?: string;

    active?: number;

    score: number | null = null;

    meta: Record<string, unknown> | null = null;

    dateCreate: Date | null = null;

    visits?: number;

    override tableName(): string {
        return CUSTOMERS;
    }
}

class Document extends ActiveRecord implements IOptimisticLock {
    id?: number;

    title?: string;

    version = 0;

    optimisticLockPropertyName(): string {
        return 'version';
    }

    override tableName(): string {
        return DOCUMENTS;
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

class OrderItem extends ActiveRecord {
}

class UserAR extends ActiveRecord {
}

class BitValues extends ActiveRecord {
}

@PopulateProperty()
class Member extends ActiveRecord {
    protected id?: number;

    protected name: string | null = null;

    email: string | null = null;

    getName(): string | null {
        return this.name;
    }

    setName(name: string | null): void {
        this.name = name === null ? null : name.toUpperCase();
    }

    override tableName(): string {
        return CUSTOMERS;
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
 * The state of a model, in the shape of the measure.
 */
function state(model: ActiveRecord): Record<string, unknown> {
    return {
        isNew: model.isNew(),
        isChanged: model.isChanged(),
        values: tagged(model.propertyValues()),
        oldValues: tagged(model.oldValues()),
        newValues: tagged(model.newValues()),
    };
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
 * The life of a model against yiisoft/active-record, on a real database: `php-active-record.json` holds, for the same
 * steps on the same tables, the state of the models, what their methods return, the errors and the rows.
 */
dbDescribe('ActiveRecord', () => {
    let measured: IMeasured;
    let connection: TestConnection;

    const rows = async (table: string, order: string): Promise<IRow[]> => await new Query(connection).from(table).orderBy(order).all<IRow>() as IRow[];

    /**
     * Rows as PDO gives them out of a model: every value in a string. The driver gives a number for a number.
     */
    const inStrings = (step: unknown): unknown => (step as IRow[]).map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, value === null ? null : String(value)])));

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-active-record.json');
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

    it('lives as a model of the PHP does: insert, read, update, counters, upsert, delete', async () => {
        const steps: Record<string, unknown> = {};

        await new Customer().readTableSchema();
        await new Document().readTableSchema();
        await new Pair().readTableSchema();

        const customer = new Customer();
        steps.new = state(customer);
        customer.name = 'Qiang';
        customer.email = 'q@example.com';
        customer.balance = '12.50';
        customer.score = 1.5;
        customer.meta = { a: 1, b: [1, 2] };
        customer.dateCreate = new Date('2026-11-28T10:20:30Z');
        customer.active = 1;
        steps.set = state(customer);
        await customer.insert();
        steps.inserted = state(customer);
        steps.insertedRows = await rows(CUSTOMERS, 'id');

        const read = new Customer().populateRecord((await rows(CUSTOMERS, 'id'))[0]);
        steps.read = state(read);

        steps.updateUnchanged = await read.update();
        read.name = 'Qiang Xue';
        read.age = 30;
        steps.changed = state(read);
        steps.update = await read.update();
        steps.updated = state(read);
        await read.save({ email: 'x@example.com' });
        steps.savedWithValues = state(read);
        read.name = 'Qiang Xue';
        steps.updateSameValue = await read.update(['name']);
        read.score = 2.5;
        read.age = 31;
        steps.updateNamed = await read.update(['score']);
        steps.afterUpdateNamed = state(read);
        steps.updatedRows = await rows(CUSTOMERS, 'id');

        await read.updateCounters({ visits: 3 });
        steps.counted = state(read);
        steps.updateAllCounters = await read.updateAllCounters({ visits: -1, age: 2 });
        steps.countedRows = await rows(CUSTOMERS, 'id');

        read.markPropertyChanged('name');
        steps.marked = {
            newValues: tagged(read.newValues()),
            name: read.isPropertyChanged('name'),
            email: read.isPropertyChanged('email'),
            none: read.isPropertyChanged('none'),
        };
        steps.updateMarked = await read.update();

        steps.updateAll = await read.updateAll({ active: 0 }, { id: read.id });
        steps.deleteAllNone = await read.deleteAll({ id: 999 });

        const second = new Customer();
        second.name = 'Other';
        second.email = 'x@example.com';
        await second.upsert();
        steps.upserted = state(second);
        const third = new Customer();
        await third.upsert({ name: 'Third', email: 'x@example.com', score: 9.5 }, ['name']);
        steps.upsertedNamed = state(third);
        const fourth = new Customer();
        fourth.name = 'Fourth';
        fourth.email = 'fourth@example.com';
        await fourth.upsert(null, false);
        steps.upsertedNew = state(fourth);
        steps.upsertedRows = await rows(CUSTOMERS, 'id');

        steps.told = {
            propertyNames: read.propertyNames(),
            primaryKey: read.primaryKey(),
            primaryKeyValue: read.primaryKeyValue(),
            primaryKeyOldValue: read.primaryKeyOldValue(),
            primaryKeyValues: read.primaryKeyValues(),
            some: tagged(read.propertyValues(['name', 'email', 'age'], ['email'])),
            hasName: read.hasProperty('name'),
            hasNone: read.hasProperty('none'),
            isPrimaryKey: read.isPrimaryKey(['id']),
            isNotPrimaryKey: read.isPrimaryKey(['id', 'name']),
            oldName: read.oldValue('name'),
            oldNone: read.oldValue('none'),
            getNone: read.get('none'),
            equalsItself: read.equals(new Customer().populateRecord((await rows(CUSTOMERS, 'id'))[0])),
            equalsOther: read.equals(fourth),
            equalsNew: read.equals(new Customer()),
            tableNames: [new OrderItem().tableName(), new UserAR().tableName(), new BitValues().tableName()],
        };
        steps.defaults = state(new Customer().loadDefaultValues());
        const kept = new Customer();
        kept.name = 'kept';
        kept.loadDefaultValues(false);
        steps.defaultsOverSet = state(kept);

        steps.errors = {
            insertExisting: await failure(() => read.insert()),
            updateNew: await failure(() => new Customer().update()),
            upsertExisting: await failure(() => read.upsert()),
            countersNew: await failure(() => new Customer().updateCounters({ visits: 1 })),
            assignOldValue: await failure(() => read.assignOldValue('none', 1)),
            primaryKeyValue: await failure(() => new Pair().primaryKeyValue()),
            primaryKeyOldValue: await failure(() => new Pair().primaryKeyOldValue()),
        };

        steps.delete = await read.delete();
        steps.deleted = state(read);
        steps.deletedRows = await rows(CUSTOMERS, 'id');

        const document = new Document();
        document.title = 'a';
        await document.insert();
        steps.documentInserted = state(document);
        const stale = new Document().populateRecord((await rows(DOCUMENTS, 'id'))[0]);
        document.title = 'b';
        steps.documentUpdate = await document.update();
        steps.documentUpdated = state(document);
        stale.title = 'c';
        steps.staleUpdate = await failure(() => stale.update());
        steps.staleDelete = await failure(() => stale.delete());
        steps.documentRows = await rows(DOCUMENTS, 'id');
        steps.documentDelete = await document.delete();

        const pair = new Pair();
        pair.leftId = 1;
        pair.rightId = 2;
        pair.label = 'x';
        await pair.save();
        steps.pairSaved = state(pair);
        pair.label = 'y';
        await pair.save();
        steps.pairRows = await rows(PAIRS, 'leftId');
        steps.pairKeys = {
            values: pair.primaryKeyValues(),
            oldValues: pair.primaryKeyOldValues(),
        };
        steps.pairDelete = await pair.delete();

        expect(Object.keys(steps)).toEqual(Object.keys(measured.steps));

        for (const [name, expected] of Object.entries(measured.steps)) {
            const step = name.endsWith('Rows') === true ? inStrings(steps[name]) : steps[name];

            expect([name, JSON.stringify(step)]).toEqual([name, JSON.stringify(expected)]);
        }
    });

    it('sends nothing to the server for an update without a change', async () => {
        const customer = new Customer();
        customer.name = 'Qiang';
        await customer.save();

        const sent = connection.getStatementCount();

        expect(await customer.update()).toBe(0);
        expect(await customer.save()).toBeUndefined();
        expect(connection.getStatementCount()).toBe(sent);
    });

    it('reads the schema of its table once, and refuses what needs it before', async () => {
        const customer = new Customer();

        expect(() => customer.propertyNames()).toThrow(InvalidConfigError);
        expect(() => customer.tableSchema()).toThrow(`The schema of the table was not read yet: ${CUSTOMERS}.`);

        const tableSchema = await customer.readTableSchema();
        const sent = connection.getStatementCount();

        expect(customer.tableSchema()).toBe(tableSchema);
        expect(await new Customer().readTableSchema()).toBe(tableSchema);
        expect(connection.getStatementCount()).toBe(sent);
        await expect(new OrderItem().readTableSchema()).rejects.toThrow(new InvalidConfigError('The table does not exist: {{%order_item}}'));
    });

    it('fills a property through its setter when the model has one', async () => {
        const customer = new Customer();
        customer.name = 'Qiang';
        customer.email = 'q@example.com';
        await customer.save();

        const member = new Member().populateRecord((await rows(CUSTOMERS, 'id'))[0]);

        expect(member.getName()).toBe('QIANG');
        expect(member.email).toBe('q@example.com');
        expect(member.get('id')).toBe(customer.id);
        expect(member.isNew()).toBe(false);
    });

    it('takes the default connection of the provider, and refuses a name it does not have', () => {
        expect(new Customer().db()).toBe(connection);
        expect(ConnectionProvider.has()).toBe(true);
        expect(ConnectionProvider.has('other')).toBe(false);
        expect(Object.keys(ConnectionProvider.all())).toEqual([ConnectionProvider.DEFAULT]);
        expect(() => ConnectionProvider.get('other')).toThrow(new InvalidArgumentError("Connection with name 'other' does not exist."));
    });
});
