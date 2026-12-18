/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../src/active-query';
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
    LogicError: 'LogicException',
};

const CUSTOMERS = '{{%nodeArJoinCustomers}}';

const ORDERS = '{{%nodeArJoinOrders}}';

const ITEMS = '{{%nodeArJoinItems}}';

const ORDER_ITEMS = '{{%nodeArJoinOrderItems}}';

class Customer extends MagicActiveRecord {
    id?: number;

    name: string | null = null;

    profileId: number | null = null;

    getOrdersQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' });
    }

    getOrdersSortedQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' })
            .andWhere(['>', `${ORDERS}.[[total]]`, 5])
            .orderBy({ [`${ORDERS}.[[id]]`]: SortDirection.DESC });
    }

    getProfileQuery(): ActiveQuery<Profile> {
        return this.hasOne(Profile, { id: 'profileId' });
    }

    override tableName(): string {
        return CUSTOMERS;
    }
}

class Profile extends MagicActiveRecord {
    id?: number;

    description: string | null = null;

    override tableName(): string {
        return '{{%nodeArJoinProfiles}}';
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
        return this.hasMany(Item, { id: 'itemId' }).via('orderItems');
    }

    getItemsViaTableQuery(): ActiveQuery<Item> {
        return this.hasMany(Item, { id: 'itemId' }).viaTable(ORDER_ITEMS, { orderId: 'id' });
    }

    getOrderItemsQuery(): ActiveQuery<OrderItem> {
        return this.hasMany(OrderItem, { orderId: 'id' });
    }

    override tableName(): string {
        return ORDERS;
    }
}

class Item extends MagicActiveRecord {
    id?: number;

    name: string | null = null;

    override tableName(): string {
        return ITEMS;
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
 * A model with the relations it holds, down to a depth — in the shape of the measure: a list and a relation by key
 * are written in pairs.
 */
function dump(value: unknown, depth = 1): unknown {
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
 * A query joined with its relations against yiisoft/active-record, on a real database: `php-join-with.json` holds,
 * for the same queries on the same rows, their SQL, the models they give and the relations loaded with them.
 */
dbDescribe('joinWith', () => {
    let measured: IMeasured;
    let connection: TestConnection;

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-join-with.json');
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

    it('joins its relations and loads them as the PHP does', async () => {
        const steps: Record<string, unknown> = {};
        const orderIds = { [`${ORDERS}.[[id]]`]: SortDirection.ASC };

        steps.sql = {
            joinWith: await rawSql(Order.query().joinWith('customer')),
            innerJoinWith: await rawSql(Order.query().innerJoinWith('customer')),
            alias: await rawSql(Order.query().innerJoinWith('customer c').andWhere({ 'c.name': 'Alpha' })),
            aliasAs: await rawSql(Order.query().joinWith('customer AS c')),
            callback: await rawSql(Order.query().joinWith({ customer: (query: ActiveQuery) => query.andWhere({ [`${CUSTOMERS}.[[name]]`]: 'Alpha' }) })),
            aliasCallback: await rawSql(Order.query().joinWith({ 'customer c': (query: ActiveQuery) => query.andWhere({ 'c.name': 'Alpha' }) })),
            nested: await rawSql(Customer.query().joinWith('orders.items')),
            via: await rawSql(Order.query().joinWith('items')),
            viaTable: await rawSql(Order.query().joinWith('itemsViaTable')),
            on: await rawSql(Customer.query().joinWith({ orders: (query: ActiveQuery) => query.on(['>', `${ORDERS}.[[total]]`, 15]) })),
            whereAndSorts: await rawSql(Customer.query().joinWith('ordersSorted')),
            joinTypes: await rawSql(Customer.query().joinWith(['orders', 'profile'], true, { orders: 'INNER JOIN', profile: 'LEFT JOIN' })),
            joinTypeLeftOut: await rawSql(Customer.query().joinWith(['orders', 'profile'], true, { profile: 'RIGHT JOIN' })),
            twice: await rawSql(Order.query().joinWith('customer').joinWith('items').joinWith('orderItems')),
            explicitJoin: await rawSql(Order.query().innerJoin(`${ITEMS} x`, '1=1').joinWith('customer')),
            withSelect: await rawSql(Order.query().select([`${ORDERS}.[[id]]`]).joinWith('customer')),
        };

        steps.loaded = dump(await Order.query().innerJoinWith('customer c').andWhere({ 'c.name': 'Alpha' }).orderBy(orderIds).all());
        steps.notLoaded = dump(await Order.query().innerJoinWith('customer', false).orderBy(orderIds).all());
        steps.loadedByName = dump(await Order.query().joinWith(['customer', 'items'], ['items']).orderBy(orderIds).all());
        steps.once = dump(await Customer.query().innerJoinWith('orders').orderBy({ [`${CUSTOMERS}.[[id]]`]: SortDirection.ASC }).all());
        steps.count = await Customer.query().innerJoinWith('orders').count();
        steps.findByPk = dump(await Order.query().joinWith('customer').findByPk(2));

        const reset = Order.query().joinWith('customer').with('items').resetWith();

        steps.resetWith = {
            with: [...reset.getWith()],
            joinsWith: reset.getJoinsWith().length,
            models: dump(await reset.orderBy(orderIds).all()),
        };

        const joined = Order.query().joinWith('customer');

        joined.resetJoinsWith();
        steps.resetJoinsWith = await rawSql(joined);
        steps.errors = {
            groupBy: await failure(async () => await rawSql(Order.query().joinWith({ customer: (query: ActiveQuery) => query.groupBy('id') }))),
        };

        expect(Object.keys(steps)).toEqual(Object.keys(measured.steps));

        for (const [name, expected] of Object.entries(measured.steps)) {
            expect([name, JSON.stringify(steps[name])]).toEqual([name, JSON.stringify(expected)]);
        }
    });
});
