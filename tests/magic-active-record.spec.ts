/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { ActiveQuery } from '../src/active-query';
import { InvalidCallError, UnknownPropertyError } from '../src/active-record.errors';
import { ConnectionProvider } from '../src/connection-provider';
import { MagicActiveRecord } from '../src/magic-active-record';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';

const CUSTOMERS = '{{%nodeArMagicCustomers}}';

const ORDERS = '{{%nodeArMagicOrders}}';

/**
 * A model read and written by names it does not declare: what the tests reach through the proxy.
 */
type IDynamic = Record<string, unknown>;

class Customer extends MagicActiveRecord {
    id?: number;

    protected secret = 'kept';

    getDisplayName(): string {
        return `Customer ${String(this.get('name'))}`;
    }

    getOrdersQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' });
    }

    setPassword(password: string): void {
        this.secret = password.toUpperCase();
    }

    getSecret(): string {
        return this.secret;
    }

    override tableName(): string {
        return CUSTOMERS;
    }
}

class Order extends MagicActiveRecord {
    id?: number;

    customerId: number | null = null;

    override tableName(): string {
        return ORDERS;
    }
}

/**
 * The names a model does not have as members, read and written as properties — the port of
 * `MagicPropertiesTrait`, with what JavaScript asks of it: a name no one knows is `undefined`, and a relation is
 * read from the table by `relation()`, not by its name.
 */
dbDescribe('MagicActiveRecord', () => {
    let connection: TestConnection;

    beforeAll(async () => {
        connection = testConnection();
        ConnectionProvider.set(connection);
    });

    beforeEach(async () => {
        await connection.createCommand(`DROP TABLE IF EXISTS ${CUSTOMERS}`).execute();
        await connection.createCommand(`DROP TABLE IF EXISTS ${ORDERS}`).execute();
        await connection.createCommand(`CREATE TABLE ${CUSTOMERS} ([[id]] INT NOT NULL AUTO_INCREMENT PRIMARY KEY, [[name]] VARCHAR(64) NULL, [[email]] VARCHAR(64) NULL)`).execute();
        await connection.createCommand(`CREATE TABLE ${ORDERS} ([[id]] INT NOT NULL AUTO_INCREMENT PRIMARY KEY, [[customerId]] INT NULL)`).execute();
        await connection.createCommand(`INSERT INTO ${CUSTOMERS} ([[id]], [[name]], [[email]]) VALUES (1, 'Alpha', 'a@example.com')`).execute();
        await connection.createCommand(`INSERT INTO ${ORDERS} ([[id]], [[customerId]]) VALUES (1, 1), (2, 1)`).execute();
        connection.getSchema().refresh();
    });

    afterAll(async () => {
        await connection.createCommand(`DROP TABLE IF EXISTS ${CUSTOMERS}`).execute();
        await connection.createCommand(`DROP TABLE IF EXISTS ${ORDERS}`).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('reads a getter, a column and a loaded relation by their name', async () => {
        const customer = await Customer.query().findByPk(1) as Customer;
        const dynamic = customer as unknown as IDynamic;

        expect(dynamic.displayName).toBe('Customer Alpha');
        expect(dynamic.name).toBe('Alpha');
        expect(dynamic.email).toBe('a@example.com');
        expect(customer.id).toBe(1);
        expect(() => dynamic.orders).toThrow(new InvalidCallError("Getting a relation that was not read: Customer::orders. Await relation('orders') first."));

        const orders = await customer.relation('orders');

        expect(dynamic.orders).toBe(orders);
        expect((orders as Order[]).length).toBe(2);
        expect('orders' in customer).toBe(true);
        expect('displayName' in customer).toBe(true);
        expect('unknown' in customer).toBe(false);
    });

    it('gives undefined for a name no one knows, as every object does', async () => {
        const customer = await Customer.query().findByPk(1) as Customer;
        const dynamic = customer as unknown as IDynamic;
        const awaited = await Promise.resolve(customer);

        expect(dynamic.unknown).toBeUndefined();
        expect(dynamic.then).toBeUndefined();
        expect(awaited).toBe(customer);
        expect(JSON.parse(JSON.stringify(customer))).toEqual({ id: 1, secret: 'kept', name: 'Alpha', email: 'a@example.com' });
        expect(() => dynamic.password).toThrow(new InvalidCallError('Getting write-only property: Customer::password'));
    });

    it('writes a setter and a column by their name, and refuses the other names', async () => {
        const customer = await Customer.query().findByPk(1) as Customer;
        const dynamic = customer as unknown as IDynamic;

        dynamic.password = 'open';
        dynamic.name = 'Changed';

        expect(customer.getSecret()).toBe('OPEN');
        expect(customer.newValues()).toEqual({ name: 'Changed' });
        expect(() => {
            dynamic.displayName = 'x';
        }).toThrow(new InvalidCallError('Setting read-only property: Customer::displayName'));
        expect(() => {
            dynamic.orders = [];
        }).toThrow(new InvalidCallError('Setting read-only property: Customer::orders'));
        expect(() => {
            dynamic.unknown = 1;
        }).toThrow(new UnknownPropertyError('Setting unknown property: Customer::unknown'));
        expect(() => {
            dynamic.link = { href: '/a' };
        }).toThrow(new InvalidCallError('Setting a method: Customer::link'));
        expect(typeof dynamic.link).toBe('function');

        await customer.save();

        expect((await Customer.query().findByPk(1) as unknown as IDynamic).name).toBe('Changed');
    });

    it('writes a column a new model does not declare, once the schema of its table was read', async () => {
        const customer = new Customer();
        const dynamic = customer as unknown as IDynamic;

        await customer.readTableSchema();
        dynamic.name = 'Beta';
        dynamic.email = 'b@example.com';
        await customer.save();

        expect(customer.isNew()).toBe(false);
        expect(dynamic.name).toBe('Beta');
        expect((await Customer.query().findByPk(customer.id as number) as unknown as IDynamic).email).toBe('b@example.com');
    });

    it('gives null for a column the model holds no value for, as the PHP does', async () => {
        const customer = new Customer();
        const dynamic = customer as unknown as IDynamic;

        await customer.readTableSchema();

        expect(dynamic.name).toBeNull();
        expect(customer.get('name')).toBeNull();
        expect('name' in customer).toBe(false);

        dynamic.name = 'Qiang';
        await customer.save(['name']);

        expect(dynamic.email).toBeNull();
        expect(customer.get('email')).toBeNull();
        expect('email' in customer).toBe(false);
        expect(customer.get('id')).not.toBeNull();
    });

    it('forgets a loaded relation by its name, and keeps what reads the names on a copy', async () => {
        const customer = await Customer.query().findByPk(1) as Customer;
        const dynamic = customer as unknown as IDynamic;

        await customer.relation('orders');
        delete dynamic.orders;

        expect(customer.isRelationPopulated('orders')).toBe(false);
        expect((customer.clone() as unknown as IDynamic).displayName).toBe('Customer Alpha');
        expect((Customer.query().getModel() as unknown as IDynamic).displayName).toBe('Customer null');
        expect(customer.canGetProperty('displayName')).toBe(true);
        expect(customer.canSetProperty('displayName')).toBe(false);
        expect(customer.canSetProperty('password')).toBe(true);
        expect(customer.isProperty('orders')).toBe(true);
        expect(customer.isProperty('unknown')).toBe(false);
        expect(customer.relationNames()).toEqual(['orders']);
    });
});
