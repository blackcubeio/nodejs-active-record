/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type IRow, Query, SortDirection } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../src/active-query';
import type { AbstractActiveRecord } from '../src/active-record';
import { ConnectionProvider } from '../src/connection-provider';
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
    InvalidCallError: 'InvalidCallException',
};

const ORDERS = '{{%nodeArLinkOrders}}';

const ORDER_ITEMS = '{{%nodeArLinkOrderItems}}';

class Customer extends MagicActiveRecord {
    id?: number;

    name: string | null = null;

    getOrdersIndexedQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' }).orderBy({ id: SortDirection.ASC }).indexBy('total');
    }

    getOrdersQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' }).orderBy({ id: SortDirection.ASC });
    }

    override tableName(): string {
        return '{{%nodeArLinkCustomers}}';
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
        return this.hasMany(Item, { id: 'itemId' }).viaTable(ORDER_ITEMS, { orderId: 'id' }).orderBy({ id: SortDirection.ASC });
    }

    getOrderItemsQuery(): ActiveQuery<OrderItem> {
        return this.hasMany(OrderItem, { orderId: 'id' }).orderBy({ itemId: SortDirection.ASC });
    }

    override tableName(): string {
        return ORDERS;
    }
}

class Item extends MagicActiveRecord {
    id?: number;

    name: string | null = null;

    override tableName(): string {
        return '{{%nodeArLinkItems}}';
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
 * Linking and unlinking models against yiisoft/active-record, on a real database: `php-link.json` holds, for the
 * same steps on the same rows, the tables after each step, the relations the models hold and the errors.
 */
dbDescribe('link and unlink', () => {
    let measured: IMeasured;
    let connection: TestConnection;

    const one = async <TModel extends AbstractActiveRecord>(modelClass: { query(): ActiveQuery<TModel> }, id: number): Promise<TModel> => await modelClass.query().findByPk(id) as TModel;

    /**
     * Rows as PDO gives them out of a model: every value in a string.
     */
    const inStrings = (rows: IRow[]): IRow[] => rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, value === null ? null : String(value)])));

    const tables = async (): Promise<Record<string, IRow[]>> => ({
        orders: inStrings(await new Query(connection).from(ORDERS).orderBy('id').all<IRow>() as IRow[]),
        orderItems: inStrings(await new Query(connection).from(ORDER_ITEMS).orderBy('orderId, itemId').all<IRow>() as IRow[]),
    });

    const ids = (models: unknown): unknown[] => (models as AbstractActiveRecord[]).map((model) => model.get('id'));

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-link.json');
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

    it('links and unlinks models as the PHP does', async () => {
        const steps: Record<string, unknown> = {};

        let third = await one(Customer, 3);
        const order = new Order();
        order.total = '5.00';
        await third.link('orders', order);
        steps.linkHasMany = {
            order: order.propertyValues(),
            isNew: order.isNew(),
            populated: Object.keys(third.relatedRecords()),
            tables: await tables(),
        };

        let first = await one(Customer, 1);
        await first.relation('orders');
        await first.relation('ordersIndexed');
        const other = new Order();
        other.total = '6.00';
        await first.link('orders', other);
        const indexed = new Order();
        indexed.total = '7.00';
        await first.link('ordersIndexed', indexed);
        steps.linkPopulated = {
            orders: ids(await first.relation('orders')),
            indexed: [...(await first.relation('ordersIndexed') as Map<string, Order>).keys()].map((key) => String(key)),
            tables: await tables(),
        };

        let orphan = await one(Order, 3);
        await orphan.link('customer', third);
        steps.linkHasOne = {
            order: orphan.propertyValues(),
            customer: await orphan.relation('customer') === third,
            tables: await tables(),
        };

        let firstOrder = await one(Order, 1);
        await firstOrder.relation('orderItems');
        await firstOrder.link('items', await one(Item, 3), { quantity: 9 });
        const secondOrder = await one(Order, 2);
        await secondOrder.link('itemsViaTable', await one(Item, 1), { quantity: 7 });
        const populatedAfterLink = Object.keys(firstOrder.relatedRecords());
        steps.linkVia = {
            populated: populatedAfterLink,
            items: ids(await firstOrder.relation('items')),
            viaTable: ids(await secondOrder.relation('itemsViaTable')),
            tables: await tables(),
        };

        const item = await one(Item, 1);
        steps.linkErrors = {
            newVia: await failure(() => new Order().link('items', item)),
            nullKey: await failure(() => new Customer().link('orders', new Order())),
        };

        first = await one(Customer, 1);
        const orders = await first.relation('orders') as Order[];
        await first.unlink('orders', orders[1]);
        steps.unlink = {
            orders: ids(await first.relation('orders')),
            unlinked: orders[1].propertyValues(),
            tables: await tables(),
        };
        await first.unlink('orders', orders[0], true);
        steps.unlinkDelete = {
            orders: ids(await first.relation('orders')),
            isNew: orders[0].isNew(),
            tables: await tables(),
        };
        orphan = await one(Order, 3);
        await orphan.relation('customer');
        await orphan.unlink('customer', third);
        steps.unlinkHasOne = {
            order: orphan.propertyValues(),
            populated: Object.keys(orphan.relatedRecords()),
            tables: await tables(),
        };

        const fourth = await one(Order, 4);
        await fourth.relation('items');
        await fourth.unlink('items', await one(Item, 1), true);
        await fourth.unlink('itemsViaTable', await one(Item, 2), true);
        steps.unlinkVia = {
            populated: Object.keys(fourth.relatedRecords()),
            tables: await tables(),
        };

        const second = await one(Customer, 2);
        await second.relation('orders');
        await second.unlinkAll('orders');
        steps.unlinkAll = {
            populated: Object.keys(second.relatedRecords()),
            tables: await tables(),
        };
        third = await one(Customer, 3);
        await third.unlinkAll('orders', true);
        firstOrder = await one(Order, 2);
        await firstOrder.unlinkAll('items', true);
        steps.unlinkAllDelete = {
            tables: await tables(),
        };
        await connection.createCommand(`INSERT INTO ${ORDER_ITEMS} ([[orderId]], [[itemId]], [[quantity]]) VALUES (2, 1, 1), (2, 3, 1), (4, 3, 1)`).execute();
        await (await one(Order, 2)).unlinkAll('itemsViaTable', true);
        steps.unlinkAllViaTable = {
            tables: await tables(),
        };

        expect(Object.keys(steps)).toEqual(Object.keys(measured.steps));

        for (const [name, expected] of Object.entries(measured.steps)) {
            expect([name, JSON.stringify(steps[name])]).toEqual([name, JSON.stringify(expected)]);
        }
    });
});
