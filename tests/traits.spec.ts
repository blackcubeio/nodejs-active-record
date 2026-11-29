/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { ConnectionProvider } from '../src/connection-provider';
import { isActiveRecord } from '../src/is-active-record';
import type { IModelFactory } from '../src/traits/traits.interfaces';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { fixture } from './support/fixture-helper';
import {
    ARCHIVED,
    ArchivedCustomer,
    Customer,
    CUSTOMERS,
    IndexedCustomer,
    LabelledCustomer,
    MagicCustomer,
    Order,
    UnknownFieldCustomer,
    UnknownFieldPlainCustomer,
} from './support/traits/trait-models';

const REPLAY_TIMEOUT = 120_000;

/**
 * What a call gives in the PHP: its value, or the class and the message of what it throws.
 */
interface IOutcome {
    value?: unknown;
    failure?: string;
    message?: string;
}

/**
 * What the PHP gives for the traits (`php-traits.json`): the statements that create the tables and their rows, and
 * for each method what each call gives.
 */
interface IMeasure {
    setup: string[];
    teardown: string[];
    steps: Record<string, Record<string, IOutcome>>;
}

/**
 * The calls of a method, by the name the measure gives them.
 */
type ICalls = Record<string, () => Promise<unknown>>;

/**
 * A value written as the measure writes it: a model by its class and its properties, a date by its seconds, an
 * object without a key as the empty array of the PHP.
 */
async function exported(value: unknown): Promise<unknown> {
    let result = value;

    if (isActiveRecord(value) === true) {
        await value.readTableSchema();
        result = { '@model': value.constructor.name, values: await exported(value.propertyValues()) };
    } else if (value instanceof Date) {
        result = { '@date': Math.floor(value.getTime() / 1000) };
    } else if (Array.isArray(value) === true) {
        const items: unknown[] = [];

        for (const item of value) {
            items.push(await exported(item));
        }

        result = items;
    } else if (value instanceof Map) {
        result = await exported(Object.fromEntries(value));
    } else if (typeof value === 'object' && value !== null) {
        const entries: Array<[string, unknown]> = [];

        for (const [name, item] of Object.entries(value)) {
            entries.push([name, await exported(item)]);
        }

        result = entries.length === 0 ? [] : Object.fromEntries(entries);
    }

    return result;
}

/**
 * What a call gives here, written as the measure writes it.
 */
async function outcome(call: () => Promise<unknown>): Promise<IOutcome> {
    let result: IOutcome;

    try {
        result = { value: await exported(await call()) };
    } catch (error: unknown) {
        result = { failure: (error as Error).constructor.name, message: (error as Error).message };
    }

    return result;
}

/**
 * What the measure gives, with the class of an error under the name it has here.
 */
function expected(measured: IOutcome): IOutcome {
    return measured.failure === undefined ? measured : { ...measured, failure: measured.failure.replace(/Exception$/, 'Error') };
}

/**
 * The `origin` of models: `new`, or `factory` for those the factory of the suite created.
 */
function origins(models: unknown): string[] {
    return (models as Array<{ origin: string }>).map((model) => model.origin);
}

/**
 * The factory of the suite: it marks the models it creates.
 */
const factory: IModelFactory = (modelClass) => {
    const model = new modelClass();

    (model as unknown as { origin: string }).origin = 'factory';

    return model;
};

/**
 * The traits of `yiisoft/active-record` a model composes — array access, iteration, conversion to an array, named
 * connection, named table, factory — replayed call for call against what the PHP gives on the same tables. One
 * case for each method; the tables are created again before each call.
 */
dbDescribe('Traits', () => {
    let connection: TestConnection;
    let second: TestConnection;
    let measure: IMeasure;

    const customer = async (id: number): Promise<Customer> => await Customer.query().where({ id }).one() as Customer;

    const labelled = async (id: number): Promise<LabelledCustomer> => await LabelledCustomer.query().where({ id }).one() as LabelledCustomer;

    const magic = async (id: number): Promise<MagicCustomer> => await MagicCustomer.query().where({ id }).one() as MagicCustomer;

    const indexed = async (id: number): Promise<IndexedCustomer> => await IndexedCustomer.query().where({ id }).one() as IndexedCustomer;

    const count = async (table: string): Promise<number> => Number(await connection.createCommand(`SELECT COUNT(*) FROM ${table}`).queryScalar());

    const replay = async (method: string, calls: ICalls): Promise<void> => {
        const measured = measure.steps[method];

        expect(Object.keys(calls)).toEqual(Object.keys(measured));

        for (const [name, call] of Object.entries(calls)) {
            for (const sql of measure.setup) {
                await connection.createCommand(sql).execute();
            }

            connection.getSchema().refresh();
            second.getSchema().refresh();

            expect({ [name]: await outcome(call) }).toEqual({ [name]: expected(measured[name]) });
        }
    };

    beforeAll(async () => {
        connection = testConnection();
        second = testConnection();
        ConnectionProvider.set(connection);
        ConnectionProvider.set(second, 'second');
        measure = await fixture<IMeasure>('php-traits.json');
    });

    afterAll(async () => {
        for (const sql of measure.teardown) {
            await connection.createCommand(sql).execute();
        }

        ConnectionProvider.clear();
        await second.close();
        await connection.close();
    });

    it('offsetExists', async () => {
        await replay('offsetExists', {
            column: async () => (await customer(1)).offsetExists('name'),
            nullColumn: async () => (await customer(2)).offsetExists('email'),
            classProperty: async () => (await customer(1)).offsetExists('note'),
            nullClassProperty: async () => (await customer(1)).offsetExists('blank'),
            unreadRelation: async () => (await customer(1)).offsetExists('orders'),
            readRelation: async () => {
                const model = await customer(1);

                await model.relation('orders');

                return model.offsetExists('orders');
            },
            nullRelation: async () => {
                const model = await customer(1);

                model.populateRelation('archive', null);

                return model.offsetExists('archive');
            },
            unknown: async () => (await customer(1)).offsetExists('nothing'),
            magic: async () => {
                const model = await magic(1);

                return ['name', 'displayName', 'orders', 'nothing'].map((name) => model.offsetExists(name));
            },
        });
    }, REPLAY_TIMEOUT);

    it('offsetGet', async () => {
        await replay('offsetGet', {
            column: async () => await (await customer(1)).offsetGet('name'),
            nullColumn: async () => await (await customer(2)).offsetGet('email'),
            date: async () => await (await customer(1)).offsetGet('createdAt'),
            classProperty: async () => await (await customer(1)).offsetGet('note'),
            nullClassProperty: async () => await (await customer(1)).offsetGet('blank'),
            unreadRelation: async () => await (await customer(1)).offsetGet('orders'),
            oneRelation: async () => await (await customer(1)).offsetGet('archive'),
            missingOneRelation: async () => await (await customer(2)).offsetGet('archive'),
            unknown: async () => await (await customer(1)).offsetGet('nothing'),
            magicColumn: async () => await (await magic(1)).offsetGet('name'),
            magicRelation: async () => await (await magic(2)).offsetGet('orders'),
            magicGetter: async () => await (await magic(1)).offsetGet('displayName'),
        });
    }, REPLAY_TIMEOUT);

    it('offsetSet', async () => {
        await replay('offsetSet', {
            column: async () => {
                const model = await customer(1);

                model.offsetSet('name', 'Zed');

                return [model.get('name'), await model.offsetGet('name'), model.newValues()];
            },
            classProperty: async () => {
                const model = await customer(1);

                model.offsetSet('note', 'changed');

                return [model.note, model.newValues()];
            },
            relationModel: async () => {
                const model = await customer(1);

                model.offsetSet('archive', new ArchivedCustomer());

                return [model.isRelationPopulated('archive'), await model.relation('archive')];
            },
            relationList: async () => {
                const model = await customer(1);

                model.offsetSet('orders', []);

                return [model.isRelationPopulated('orders'), await model.relation('orders')];
            },
            relationNull: async () => {
                const model = await customer(1);

                model.offsetSet('archive', null);

                return [model.isRelationPopulated('archive'), await model.relation('archive')];
            },
            unknownNull: async () => {
                const model = await customer(1);

                model.offsetSet('nothing', null);

                return [model.isRelationPopulated('nothing'), Object.keys(model.relatedRecords())];
            },
            unknownNumber: async () => {
                const model = await customer(1);

                model.offsetSet('nothing', 5);

                return true;
            },
            unknownText: async () => {
                const model = await customer(1);

                model.offsetSet('nothing', 'text');

                return true;
            },
            magicColumn: async () => {
                const model = await magic(1);

                model.offsetSet('name', 'Zed');

                return [model.get('name'), await model.offsetGet('name')];
            },
            magicUnknown: async () => {
                const model = await magic(1);

                model.offsetSet('nothing', 5);

                return true;
            },
            relationRow: async () => {
                const model = await customer(1);

                model.offsetSet('archive', { id: 9, name: 'Row' });

                return [model.isRelationPopulated('archive'), await model.relation('archive')];
            },
        });
    }, REPLAY_TIMEOUT);

    it('offsetUnset', async () => {
        await replay('offsetUnset', {
            column: async () => {
                const model = await customer(1);

                model.offsetUnset('name');

                return [model.offsetExists('name'), await model.offsetGet('name'), Object.keys(model.propertyValues())];
            },
            columnSetAgain: async () => {
                const model = await customer(1);

                model.offsetUnset('name');
                model.offsetSet('name', 'Back');

                return [await model.offsetGet('name'), Object.keys(model.propertyValues())];
            },
            classProperty: async () => {
                const model = await customer(1);

                model.offsetUnset('note');

                return [model.offsetExists('note'), await model.offsetGet('note')];
            },
            relation: async () => {
                const model = await customer(1);

                await model.relation('orders');
                model.offsetUnset('orders');

                return model.isRelationPopulated('orders');
            },
            unknown: async () => {
                const model = await customer(1);

                model.offsetUnset('nothing');

                return Object.keys(model.propertyValues());
            },
            magicColumn: async () => {
                const model = await magic(1);

                model.offsetUnset('name');

                return [model.offsetExists('name'), await model.offsetGet('name'), Object.keys(model.propertyValues())];
            },
        });
    }, REPLAY_TIMEOUT);

    it('getIterator', async () => {
        await replay('getIterator', {
            read: async () => Object.fromEntries((await customer(1)).getIterator()),
            foreach: async () => {
                const names: string[] = [];

                for (const [name] of await customer(2)) {
                    names.push(name);
                }

                return names;
            },
            new: async () => {
                const model = new Customer();

                await model.readTableSchema();

                return Object.fromEntries(model.getIterator());
            },
            magic: async () => Object.fromEntries(await magic(2)),
        });
    }, REPLAY_TIMEOUT);

    it('fields', async () => {
        await replay('fields', {
            read: async () => (await customer(1)).fields(),
            magic: async () => (await magic(1)).fields(),
        });
    }, REPLAY_TIMEOUT);

    it('extraFields', async () => {
        await replay('extraFields', {
            none: async () => (await customer(1)).extraFields(),
            read: async () => {
                const model = await customer(1);

                await model.relation('orders');
                await model.relation('archive');

                return model.extraFields();
            },
        });
    }, REPLAY_TIMEOUT);

    it('toArray', async () => {
        await replay('toArray', {
            all: async () => (await customer(2)).toArray(),
            date: async () => (await customer(1)).toArray(),
            flat: async () => (await customer(1)).toArray([], [], false),
            fields: async () => (await customer(1)).toArray(['name', 'email']),
            star: async () => (await customer(2)).toArray(['*', 'name']),
            unknownField: async () => (await customer(1)).toArray(['nothing']),
            expandUnread: async () => (await customer(2)).toArray(['name'], ['orders']),
            expandRead: async () => {
                const model = await customer(2);

                await model.relation('orders');

                return model.toArray(['name'], ['orders']);
            },
            custom: async () => (await labelled(1)).toArray(),
            customFields: async () => (await labelled(1)).toArray(['label', 'upper']),
            customExpand: async () => (await labelled(1)).toArray(['id'], ['tag', 'status', 'nothing']),
            magic: async () => (await magic(2)).toArray(),
            magicExpandMany: async () => {
                const model = await magic(1);

                await model.relation('orders');

                return model.toArray(['name'], ['orders']);
            },
            magicExpandOne: async () => {
                const model = await magic(1);

                await model.relation('firstOrder');

                return model.toArray(['name'], ['firstOrder']);
            },
            magicNestedOne: async () => {
                const model = await magic(1);

                await model.relation('firstOrder');

                return model.toArray(['name', 'firstOrder.label'], ['firstOrder']);
            },
            magicNestedMany: async () => {
                const model = await magic(1);

                await model.relation('orders');

                return model.toArray(['name', 'orders.label'], ['orders']);
            },
            magicNestedExpand: async () => {
                const model = await magic(1);

                await model.relation('firstOrder');

                return model.toArray(['name'], ['firstOrder.customer']);
            },
            magicPlainRelated: async () => {
                const model = await magic(1);

                await model.relation('archive');

                return model.toArray(['name'], ['archive']);
            },
            magicFlat: async () => {
                const model = await magic(1);

                await model.relation('firstOrder');

                return model.toArray(['name'], ['firstOrder'], false);
            },
            magicExpandIndexed: async () => {
                const model = await indexed(1);

                await model.relation('ordersByLabel');

                return model.toArray(['name'], ['ordersByLabel']);
            },
            magicNestedIndexed: async () => {
                const model = await indexed(1);

                await model.relation('ordersByLabel');

                return model.toArray(['name', 'ordersByLabel.second.amount'], ['ordersByLabel']);
            },
            magicUnknownMember: async () => (await UnknownFieldCustomer.query().where({ id: 1 }).one() as UnknownFieldCustomer).toArray(),
            unknownMember: async () => new UnknownFieldPlainCustomer().toArray(),
        });
    }, REPLAY_TIMEOUT);

    it('withConnectionName', async () => {
        await replay('withConnectionName', {
            named: async () => {
                const model = await customer(1);
                const named = model.withConnectionName('second');

                return [named.db() === second, model.db() === connection, named !== model, named.get('name'), named.constructor.name];
            },
            empty: async () => (await customer(1)).withConnectionName('').db() === connection,
            missing: async () => (await customer(1)).withConnectionName('missing').db() === connection,
            zero: async () => {
                ConnectionProvider.set(second, '0');

                return (await customer(1)).withConnectionName('0').db() === connection;
            },
        });
    }, REPLAY_TIMEOUT);

    it('db', async () => {
        await replay('db', {
            default: async () => (await customer(1)).db() === connection,
            query: async () => {
                const read = await (await customer(1)).withConnectionName('second').createQuery().where({ id: 2 }).one() as Customer;

                return [read.db() === second, read.get('name')];
            },
            classQuery: async () => (await customer(2)).db() === connection,
        });
    }, REPLAY_TIMEOUT);

    it('withTableName', async () => {
        await replay('withTableName', {
            named: async () => {
                const model = await customer(1);
                const named = model.withTableName(ARCHIVED);

                return [named.tableName(), model.tableName(), named !== model, named.get('name'), named.constructor.name];
            },
            afterFirstRead: async () => {
                const model = new Customer();
                const first = model.tableName();
                const named = model.withTableName('{{%other}}');

                return [first, named.tableName(), model.tableName()];
            },
        });
    }, REPLAY_TIMEOUT);

    it('tableName', async () => {
        await replay('tableName', {
            default: async () => (await customer(1)).tableName(),
            query: async () => {
                const query = new Customer().withTableName(ARCHIVED).createQuery().where({ id: 1 });
                const read = await query.one() as Customer;

                return [query.createCommand().getRawSql(), read.get('name'), read.tableName()];
            },
            save: async () => {
                const model = new Customer().withTableName(ARCHIVED);

                model.set('name', 'Neo');
                await model.save();

                return [await count(ARCHIVED), await count(CUSTOMERS), model.get('id')];
            },
        });
    }, REPLAY_TIMEOUT);

    it('withFactory', async () => {
        await replay('withFactory', {
            clone: async () => {
                const model = await customer(1);
                const made = model.withFactory(factory);

                return [made !== model, made.get('name'), made.constructor.name, origins(await model.relation('orders')), origins(await made.relation('orders'))];
            },
        });
    }, REPLAY_TIMEOUT);

    it('createQuery', async () => {
        await replay('createQuery', {
            withoutFactory: async () => {
                const model = (await customer(1)).createQuery(Order).getModel();

                return [model.constructor.name, model.origin];
            },
            class: async () => {
                const model = (await customer(1)).withFactory(factory).createQuery(Order).getModel();

                return [model.constructor.name, model.origin];
            },
            self: async () => {
                const model = (await customer(1)).withFactory(factory).createQuery().getModel();

                return [model.constructor.name, model.origin, model.get('name')];
            },
            instance: async () => {
                const model = (await customer(1)).withFactory(factory).createQuery(new Order()).getModel();

                return [model.constructor.name, model.origin];
            },
            passedOn: async () => {
                const taken = (await customer(1)).withFactory(factory).createQuery(new Order()).getModel();
                const plain = (await customer(1)).createQuery(new Order()).getModel();

                return [taken.createQuery(Customer).getModel().origin, plain.createQuery(Customer).getModel().origin];
            },
            relation: async () => origins(await (await customer(1)).withFactory(factory).relation('orders')),
            plainRelated: async () => (await (await customer(1)).withFactory(factory).relation('archive') as ArchivedCustomer).origin,
            read: async () => {
                const read = await (await customer(1)).withFactory(factory).createQuery().where({ id: 2 }).one() as Customer;

                return [read.origin, read.get('name'), origins(await read.relation('orders'))];
            },
        });
    }, REPLAY_TIMEOUT);
});
