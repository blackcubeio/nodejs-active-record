/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../src/active-query';
import type { AbstractActiveRecord } from '../src/active-record';
import { ConnectionProvider } from '../src/connection-provider';
import { isActiveRecord } from '../src/is-active-record';
import { MagicActiveRecord } from '../src/magic-active-record';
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

const ORDER_ITEMS = '{{%nodeArRelOrderItems}}';

class Customer extends MagicActiveRecord {
    id?: number;

    name: string | null = null;

    profileId: number | null = null;

    getItemsQuery(): ActiveQuery<Item> {
        return this.hasMany(Item, { id: 'itemId' }).via('orderItems').orderBy({ id: SortDirection.ASC });
    }

    getOrderItemsQuery(): ActiveQuery<OrderItem> {
        return this.hasMany(OrderItem, { orderId: 'id' }).via('orders');
    }

    getOrdersIndexedQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' }).orderBy({ id: SortDirection.DESC }).indexBy('total');
    }

    getOrdersQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' }).orderBy({ id: SortDirection.ASC }).inverseOf('customer');
    }

    getProfileQuery(): ActiveQuery<Profile> {
        return this.hasOne(Profile, { id: 'profileId' });
    }

    override tableName(): string {
        return '{{%nodeArRelCustomers}}';
    }
}

class Profile extends MagicActiveRecord {
    id?: number;

    description: string | null = null;

    override tableName(): string {
        return '{{%nodeArRelProfiles}}';
    }
}

class Order extends MagicActiveRecord {
    id?: number;

    customerId: number | null = null;

    total: string | null = null;

    getCustomerQuery(): ActiveQuery<Customer> {
        return this.hasOne(Customer, { id: 'customerId' });
    }

    getItemsQuery(): ActiveQuery<Item> {
        return this.hasMany(Item, { id: 'itemId' }).via('orderItems').orderBy({ id: SortDirection.ASC });
    }

    getItemsViaTableQuery(): ActiveQuery<Item> {
        return this.hasMany(Item, { id: 'itemId' }).viaTable(ORDER_ITEMS, { orderId: 'id' }).orderBy({ id: SortDirection.DESC });
    }

    getOrderItemsQuery(): ActiveQuery<OrderItem> {
        return this.hasMany(OrderItem, { orderId: 'id' }).orderBy({ itemId: SortDirection.ASC });
    }

    override tableName(): string {
        return '{{%nodeArRelOrders}}';
    }
}

class Item extends MagicActiveRecord {
    id?: number;

    name: string | null = null;

    override tableName(): string {
        return '{{%nodeArRelItems}}';
    }
}

class OrderItem extends MagicActiveRecord {
    orderId?: number;

    itemId?: number;

    quantity?: number;

    override tableName(): string {
        return ORDER_ITEMS;
    }
}

/**
 * A model with the relations it holds, a row with what it holds, down to a depth — in the shape of the measure: a
 * list, a row and a relation by key are written in pairs.
 */
function dump(value: unknown, depth = 3): unknown {
    let told = value;

    if (isActiveRecord(value) === true) {
        const model: Record<string, unknown> = { class: value.constructor.name, values: value.propertyValues() };

        if (depth > 0) {
            model.related = Object.entries(value.relatedRecords()).map(([name, records]) => [name, dump(records, depth - 1)]);
        }

        told = model;
    } else if (value instanceof Map) {
        told = [...value].map(([key, item]) => [String(key), dump(item, depth)]);
    } else if (Array.isArray(value) === true) {
        told = (value as unknown[]).map((item, position) => [String(position), dump(item, depth)]);
    } else if (typeof value === 'object' && value !== null) {
        told = Object.entries(value).map(([key, item]) => [key, dump(item, depth)]);
    }

    return told;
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
 * The SQL of a query of models, once it has read what it needs to be built.
 */
async function rawSql(query: ActiveQuery): Promise<string> {
    await query.beforeExecution();

    return query.createCommand().getRawSql();
}

/**
 * The relations against yiisoft/active-record, on a real database: `php-relations.json` holds, for the same models
 * and the same rows, what each relation gives — read when asked, loaded with the models, through another relation
 * and through a junction table.
 */
dbDescribe('relations', () => {
    let measured: IMeasured;
    let connection: TestConnection;

    const one = async <TModel extends AbstractActiveRecord>(modelClass: { query(): ActiveQuery<TModel> }, id: number): Promise<TModel> => await modelClass.query().findByPk(id) as TModel;

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-relations.json');
        connection = testConnection();
        ConnectionProvider.set(connection);
    });

    beforeEach(async () => {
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

    it('reads and loads relations as the PHP does', async () => {
        const steps: Record<string, unknown> = {};
        const byId = { id: SortDirection.ASC };

        const customer = await one(Customer, 1);
        const profile = await customer.relation('profile');
        const orders = await customer.relation('orders') as Order[];

        steps.lazy = {
            profile: dump(profile),
            orders: dump(orders, 1),
            inverseIsThePrimaryModel: await orders[0].relation('customer') === customer,
            populated: Object.keys(customer.relatedRecords()),
            isPopulated: customer.isRelationPopulated('orders'),
            isNotPopulated: customer.isRelationPopulated('items'),
            customer: dump(customer, 2),
        };
        const second = await one(Customer, 2);

        steps.lazyNone = {
            profile: dump(await second.relation('profile')),
            items: dump(await (await one(Customer, 3)).relation('orders')),
        };

        steps.sql = {
            hasMany: await rawSql(customer.relationQuery('orders')),
            hasOne: await rawSql(customer.relationQuery('profile')),
            hasOneNull: await rawSql(second.relationQuery('profile')),
            via: await rawSql((await one(Order, 1)).relationQuery('items')),
            viaTable: await rawSql((await one(Order, 1)).relationQuery('itemsViaTable')),
            deepVia: await rawSql((await one(Customer, 1)).relationQuery('items')),
            on: await rawSql(customer.relationQuery('orders').on(['>', 'total', 15]).andOn(['<', 'total', 100]).orOn('1=0')),
        };

        customer.set('profileId', 2);
        steps.dependent = {
            profile: customer.isRelationPopulated('profile'),
            orders: customer.isRelationPopulated('orders'),
            again: dump(await customer.relation('profile')),
        };
        customer.populateRelation('profile', null);
        steps.populated = dump(await customer.relation('profile'));
        customer.resetRelation('profile');
        steps.reset = customer.isRelationPopulated('profile');

        steps.with = dump(await Customer.query().with('orders', 'profile').orderBy(byId).all(), 2);
        steps.withNested = dump(await Customer.query().with('orders.items').orderBy(byId).all(), 3);
        steps.withCallback = dump(await Customer.query().with([{ orders: (query: ActiveQuery) => query.andWhere(['>', 'total', 15]) }, 'profile']).orderBy(byId).all(), 1);
        steps.withIndexed = dump(await Customer.query().with('ordersIndexed').orderBy(byId).all(), 1);
        steps.withOne = dump(await Customer.query().andWhere({ id: 1 }).with('profile').all(), 1);
        steps.withOneNone = dump(await Customer.query().andWhere({ id: 2 }).with('profile').all(), 1);
        steps.withTwice = dump(await Customer.query().with('orders').with('profile').andWhere({ id: 1 }).all(), 1);
        steps.asArray = dump(await Customer.query().asArray().with('orders', 'profile').orderBy(byId).all());
        steps.asArrayOrders = dump(await Order.query().asArray().with('customer').orderBy(byId).all());

        const each: unknown[] = [];

        for await (const model of Customer.query().with('orders').orderBy(byId).each()) {
            each.push(model);
        }
        steps.each = dump(each, 1);

        const order = await one(Order, 1);

        steps.via = {
            items: dump(await order.relation('items'), 0),
            populated: Object.keys(order.relatedRecords()),
            viaTable: dump(await order.relation('itemsViaTable'), 0),
            deep: dump(await (await one(Customer, 1)).relation('items'), 0),
            deepNone: dump(await (await one(Customer, 3)).relation('items'), 0),
        };
        steps.withVia = dump(await Order.query().with('items').orderBy(byId).all(), 1);
        steps.withViaTable = dump(await Order.query().with('itemsViaTable').orderBy(byId).all(), 1);
        steps.withDeepVia = dump(await Customer.query().with('items').orderBy(byId).all(), 1);
        steps.viaCallback = dump(await order.hasMany(Item, { id: 'itemId' }).via('orderItems', (query: ActiveQuery) => query.andWhere(['>', 'quantity', 1])).all(), 0);

        steps.errors = {
            none: await failure(() => customer.relationQuery('none')),
            case: await failure(() => customer.relationQuery('Orders')),
            via: await failure(() => Customer.query().via('orders')),
        };
        steps.relationNames = [...customer.relationNames()].sort();

        // The rows of a junction table are not converted by a model: PDO gives their values in strings, the driver
        // gives numbers. The values of the `IN` are the same, written as what they are.
        const expected: Record<string, unknown> = {
            ...measured.steps,
            sql: { ...(measured.steps.sql as Record<string, string>), viaTable: (measured.steps.sql as Record<string, string>).viaTable.replace("IN ('1', '2')", 'IN (1, 2)') },
            relationNames: [...(measured.steps.relationNames as string[])].sort(),
        };

        expect(Object.keys(steps)).toEqual(Object.keys(measured.steps));

        for (const [name, measure] of Object.entries(expected)) {
            expect([name, JSON.stringify(steps[name])]).toEqual([name, JSON.stringify(measure)]);
        }
    });

    it('reads a relation of several models in one query, and nothing for models without a link', async () => {
        const customers = await Customer.query().orderBy({ id: SortDirection.ASC }).all() as Customer[];

        await new Order().readTableSchema();
        await new Profile().readTableSchema();

        const sent = connection.getStatementCount();

        await Customer.query().orderBy({ id: SortDirection.ASC }).with('orders', 'profile').all();

        expect(connection.getStatementCount()).toBe(sent + 3);

        const afterWith = connection.getStatementCount();
        const withoutProfile = customers[1];
        const relation = withoutProfile.relationQuery('profile').primaryModel(null);

        expect(await relation.populateRelation('profile', [withoutProfile])).toEqual([]);
        expect(withoutProfile.relatedRecords()).toEqual({ profile: null });
        expect(connection.getStatementCount()).toBe(afterWith);
    });
});
