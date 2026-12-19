/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type IRow, keyedList } from '@blackcube/nodejs-query';
import { ActiveQuery } from '../src/active-query';
import type { AbstractActiveRecord } from '../src/active-record';
import { InvalidCallError } from '../src/active-record.errors';
import type { IProperties } from '../src/active-record.interfaces';
import { ConnectionProvider } from '../src/connection-provider';
import { AbstractEvent } from '../src/events/abstract-event';
import { AfterCreateQuery } from '../src/events/after-create-query';
import { AfterDelete } from '../src/events/after-delete';
import { AfterInsert } from '../src/events/after-insert';
import { AfterPopulate } from '../src/events/after-populate';
import { AfterSave } from '../src/events/after-save';
import { AfterUpdate } from '../src/events/after-update';
import { AfterUpsert } from '../src/events/after-upsert';
import { BeforeCreateQuery } from '../src/events/before-create-query';
import { BeforeDelete } from '../src/events/before-delete';
import { BeforeInsert } from '../src/events/before-insert';
import { BeforePopulate } from '../src/events/before-populate';
import { BeforeSave } from '../src/events/before-save';
import { BeforeUpdate } from '../src/events/before-update';
import { BeforeUpsert } from '../src/events/before-upsert';
import { EventDispatcher } from '../src/events/event-dispatcher';
import { EventDispatcherProvider } from '../src/events/event-dispatcher-provider';
import type { IEventClass, IEventHandler, IEventHandlersDecorator } from '../src/events/events.interfaces';
import { AttributeHandlerProvider } from '../src/events/handlers/attribute-handler-provider';
import { DefaultDateTimeOnInsert } from '../src/events/handlers/default-date-time-on-insert';
import { DefaultValue } from '../src/events/handlers/default-value';
import { DefaultValueOnInsert } from '../src/events/handlers/default-value-on-insert';
import { EventHandlers } from '../src/events/handlers/event-handlers.decorator';
import { SetDateTimeOnUpdate } from '../src/events/handlers/set-date-time-on-update';
import { SetValueOnUpdate } from '../src/events/handlers/set-value-on-update';
import { SoftDelete } from '../src/events/handlers/soft-delete';
import { isActiveRecord } from '../src/is-active-record';
import { MagicActiveRecord } from '../src/magic-active-record';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { fixture } from './support/fixture-helper';

interface IStep {
    result: unknown;
    failure: string[] | null;
    log: unknown[];
    state: IRow[];
}

interface IMeasured {
    setup: string[];
    reset: string[];
    state: string;
    teardown: string[];
    steps: Record<string, IStep>;
}

/**
 * The errors of the PHP, by the name of the error raised here.
 */
const PHP_ERRORS: Record<string, string> = {
    InvalidCallError: 'InvalidCallException',
};

/**
 * A date is "now" when it is less than ten minutes away, as in the measure.
 */
const NOW_SPAN = 600_000;

/**
 * The time given to the replay of the measure, in milliseconds: 65 steps, each on tables set again.
 */
const REPLAY_TIMEOUT = 30_000;

const EVENTS: IEventClass[] = [
    BeforeCreateQuery,
    AfterCreateQuery,
    BeforePopulate,
    AfterPopulate,
    BeforeSave,
    AfterSave,
    BeforeInsert,
    AfterInsert,
    BeforeUpdate,
    AfterUpdate,
    BeforeUpsert,
    AfterUpsert,
    BeforeDelete,
    AfterDelete,
];

/**
 * The events the probes were given, and what each probe does with an event, under `<label>:<event>`.
 */
const trace: { log: unknown[]; plan: Record<string, (event: AbstractEvent) => void> } = {
    log: [],
    plan: {},
};

/**
 * A value as the measure writes it: a date in text or `now`, a model by its class, its state and its values, a query
 * by the class of its model.
 */
function norm(value: unknown): unknown {
    let normed = value;

    if (value instanceof Date) {
        normed = Math.abs(Date.now() - value.getTime()) < NOW_SPAN ? 'now' : value.toISOString().slice(0, 19).replace('T', ' ');
    } else if (isActiveRecord(value) === true) {
        const model = value as AbstractActiveRecord;

        normed = {
            class: model.constructor.name,
            isNew: model.isNew(),
            values: norm(model.propertyValues()),
            changed: Object.keys(model.newValues()),
        };
    } else if (value instanceof ActiveQuery) {
        normed = { query: value.getModel().constructor.name };
    } else if (Array.isArray(value) === true) {
        normed = (value as unknown[]).map((item) => norm(item));
    } else if (typeof value === 'object' && value !== null) {
        normed = Object.fromEntries(Object.entries(value).map(([name, item]) => [name, norm(item)]));
    }

    return normed;
}

/**
 * The properties an event carries, each with its key: `#` for a name given without a value.
 */
function pairs(properties: IProperties | boolean | null): unknown {
    return properties === null || typeof properties === 'boolean'
        ? properties
        : [...keyedList<unknown>(properties)].map(([key, item]) => [typeof key === 'number' ? '#' : key, norm(item)]);
}

/**
 * What an event carries, as the measure writes it.
 */
function payload(event: AbstractEvent): Record<string, unknown> {
    const carried: Record<string, unknown> = {
        model: event.model.constructor.name,
        isNew: event.model.isNew(),
    };

    if (event instanceof BeforeInsert || event instanceof BeforeUpdate || event instanceof BeforeSave) {
        carried.properties = pairs(event.properties);
    } else if (event instanceof BeforeUpsert) {
        carried.insertProperties = pairs(event.insertProperties);
        carried.updateProperties = pairs(event.updateProperties);
    } else if (event instanceof BeforePopulate || event instanceof AfterPopulate) {
        carried.data = Object.fromEntries(Object.entries(event.data).map(([name, value]) => [name, value === null ? null : String(value)]));
    } else if (event instanceof AfterUpdate || event instanceof AfterDelete) {
        carried.count = event.count;
    } else if (event instanceof AfterCreateQuery) {
        carried.query = event.query.getModel().constructor.name;
    }

    return carried;
}

/**
 * Writes every event it is given in the trace, then does what the plan says for it.
 */
class ProbeHandler extends AttributeHandlerProvider {
    constructor(protected readonly label: string, protected readonly all: boolean) {
        super();
    }

    getEventHandlers(): IEventHandler[] {
        return (this.all === true ? [AbstractEvent] : EVENTS).map((eventClass) => this.handler(eventClass, (event) => this.handle(event)));
    }

    protected handle(event: AbstractEvent): void {
        const name = event.constructor.name;

        trace.log.push([this.label, name, payload(event)]);
        trace.plan[`${this.label}:${name}`]?.(event);
    }
}

function Probe(label = 'probe', all = false): IEventHandlersDecorator {
    return EventHandlers(new ProbeHandler(label, all));
}

abstract class Row extends MagicActiveRecord {
    id?: number;

    name: string | null = null;

    status: string | null = null;

    code: string | null = null;

    dateCreate: Date | null = null;

    dateUpdate: Date | null = null;

    created_at: Date | null = null;

    updated_at: Date | null = null;

    deleted_at: Date | null = null;

    override tableName(): string {
        return '{{%nodeArEventCustomers}}';
    }
}

@Probe()
class TracedOrder extends MagicActiveRecord {
    id?: number;

    customerId: number | null = null;

    override tableName(): string {
        return '{{%nodeArEventOrders}}';
    }
}

@Probe()
class Traced extends Row {
    getOrdersQuery(): ActiveQuery<TracedOrder> {
        return this.hasMany(TracedOrder, { customerId: 'id' });
    }
}

@Probe('all', true)
@Probe('first')
@Probe('second')
class Twice extends Row {
}

@DefaultDateTimeOnInsert(null, 'dateCreate')
@DefaultDateTimeOnInsert(null, 'dateUpdate')
@SetDateTimeOnUpdate(null, 'dateUpdate')
class Dated extends Row {
}

class DatedChild extends Dated {
}

@DefaultDateTimeOnInsert()
@SetDateTimeOnUpdate()
class DatedDefault extends Row {
}

@Probe('before')
@DefaultValueOnInsert('new', 'status', 'missing')
@DefaultValueOnInsert((event: AbstractEvent) => `code-${event.constructor.name}`, 'code')
@SetValueOnUpdate('touched', 'status')
@DefaultValue('unnamed', 'name')
@Probe('after')
class Valued extends Row {
}

class Marked extends Row {
    @DefaultValueOnInsert('marked')
    @SetValueOnUpdate('remarked')
    override status: string | null = null;
}

class MarkedChild extends Marked {
}

@SoftDelete()
class Soft extends Row {
}

/**
 * The events of a model against yiisoft/active-record, on a real database: `php-events.json` holds, for the same
 * steps on the same rows, what each step returns, the events dispatched with what they carry, and the table after
 * the step.
 */
dbDescribe('events', () => {
    let measured: IMeasured;
    let connection: TestConnection;

    const one = async <TModel extends AbstractActiveRecord>(modelClass: { query(): ActiveQuery<TModel> }, id: number): Promise<TModel> => await modelClass.query().findByPk(id) as TModel;

    const named = <TModel extends Row>(modelClass: new () => TModel, name: string, status: string | null = null): TModel => {
        const model = new modelClass();

        model.name = name;
        model.status = status;

        return model;
    };

    /**
     * Rows as PDO gives them out of a model: every value in a string.
     */
    const inStrings = (rows: IRow[]): IRow[] => rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, value === null ? null : String(value)])));

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-events.json');
        connection = testConnection();
        ConnectionProvider.set(connection);
    });

    beforeEach(async () => {
        for (const sql of measured.setup) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        await new Traced().readTableSchema();
        await new TracedOrder().readTableSchema();
    });

    afterAll(async () => {
        for (const sql of measured.teardown) {
            await connection.createCommand(sql).execute();
        }

        EventDispatcherProvider.reset();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('dispatches the events of a model as the PHP does', async () => {
        const steps: Record<string, IStep> = {};

        const step = async (name: string, call: () => unknown): Promise<void> => {
            for (const sql of measured.reset) {
                await connection.createCommand(sql).execute();
            }

            EventDispatcherProvider.reset();
            trace.log = [];
            trace.plan = {};

            let result: unknown = null;
            let failure: string[] | null = null;

            try {
                result = norm(await call());
            } catch (error: unknown) {
                if (error instanceof TypeError) {
                    failure = ['TypeError'];
                } else {
                    failure = error instanceof Error ? [PHP_ERRORS[error.name] ?? error.name, error.message] : ['unknown'];
                }
            }

            steps[name] = {
                result,
                failure,
                log: trace.log,
                state: inStrings(await connection.createCommand(measured.state).queryAll()),
            };
        };

        // The events of each method, in their order.
        await step('insert', async () => {
            const model = named(Traced, 'Gamma');
            await model.insert();

            return model;
        });
        await step('saveNew', async () => {
            const model = named(Traced, 'Gamma');
            await model.save();

            return model;
        });
        await step('saveExisting', async () => {
            const model = await one(Traced, 1);
            model.name = 'Changed';
            await model.save();

            return model;
        });
        await step('update', async () => {
            const model = await one(Traced, 1);
            model.name = 'Changed';

            return [await model.update(), model];
        });
        await step('updateNothing', async () => await (await one(Traced, 1)).update());
        await step('delete', async () => {
            const model = await one(Traced, 2);

            return [await model.delete(), model];
        });
        await step('upsertNew', async () => {
            const model = named(Traced, 'Gamma');
            model.id = 4;
            await model.upsert();

            return model;
        });
        await step('upsertExisting', async () => {
            const model = named(Traced, 'Upserted');
            model.id = 1;
            await model.upsert();

            return model;
        });
        await step('all', async () => (await Traced.query().orderBy('id').all()).length);
        await step('asArray', async () => (await Traced.query().asArray().all()).length);
        await step('count', async () => await Traced.query().count());
        await step('refresh', async () => {
            const model = await one(Traced, 1);
            const command = await connection.createCommand().update('{{%nodeArEventCustomers}}', { name: 'Elsewhere' }, { id: 1 });
            await command.execute();

            return [await model.refresh(), model];
        });
        await step('relation', async () => (await (await one(Traced, 1)).relation('orders') as unknown[]).length);
        await step('with', async () => (await Traced.query().with('orders').orderBy('id').all()).length);
        await step('populateRecord', () => new Traced().populateRecord({ id: 9, name: 'Direct' }));

        // A handler that prevents the method.
        await step('preventInsert', async () => {
            trace.plan['probe:BeforeInsert'] = (event) => event.preventDefault();
            const model = named(Traced, 'Gamma');
            await model.insert();

            return model;
        });
        await step('preventSave', async () => {
            trace.plan['probe:BeforeSave'] = (event) => event.preventDefault();
            const model = named(Traced, 'Gamma');
            await model.save();

            return model;
        });
        await step('preventInsertOfSave', async () => {
            trace.plan['probe:BeforeInsert'] = (event) => event.preventDefault();
            const model = named(Traced, 'Gamma');
            await model.save();

            return model;
        });
        await step('preventUpdate', async () => {
            const model = await one(Traced, 1);
            trace.plan['probe:BeforeUpdate'] = (event) => event.preventDefault();
            model.name = 'Changed';

            return [await model.update(), model];
        });
        await step('preventUpdateWithValue', async () => {
            const model = await one(Traced, 1);
            trace.plan['probe:BeforeUpdate'] = (event) => {
                event.preventDefault();
                event.returnValue(7);
            };
            model.name = 'Changed';

            return await model.update();
        });
        await step('preventDelete', async () => {
            const model = await one(Traced, 1);
            trace.plan['probe:BeforeDelete'] = (event) => event.preventDefault();

            return [await model.delete(), model];
        });
        await step('preventDeleteWithValue', async () => {
            const model = await one(Traced, 1);
            trace.plan['probe:BeforeDelete'] = (event) => {
                event.preventDefault();
                event.returnValue(3);
            };

            return await model.delete();
        });
        await step('preventUpsert', async () => {
            trace.plan['probe:BeforeUpsert'] = (event) => event.preventDefault();
            const model = named(Traced, 'Upserted');
            model.id = 1;
            await model.upsert();

            return model;
        });
        await step('preventPopulate', async () => {
            trace.plan['probe:BeforePopulate'] = (event) => event.preventDefault();

            return await one(Traced, 1);
        });
        await step('preventCreateQuery', () => {
            const other = TracedOrder.query();
            trace.plan['probe:BeforeCreateQuery'] = (event) => {
                if (event.model instanceof Traced) {
                    event.preventDefault();
                    event.returnValue(other);
                }
            };

            return Traced.query();
        });
        await step('preventCreateQueryWithoutValue', () => {
            trace.plan['probe:BeforeCreateQuery'] = (event) => event.preventDefault();

            return Traced.query();
        });

        // A handler that changes what the method works on.
        await step('insertNames', async () => {
            trace.plan['probe:BeforeInsert'] = (event) => {
                (event as BeforeInsert).properties = ['name'];
            };
            const model = named(Traced, 'Gamma', 'left');
            await model.insert();

            return model;
        });
        await step('insertValues', async () => {
            trace.plan['probe:BeforeInsert'] = (event) => {
                (event as BeforeInsert).properties = { name: 'Forced' };
            };
            const model = named(Traced, 'Gamma', 'left');
            await model.insert();

            return model;
        });
        await step('updateNames', async () => {
            const model = await one(Traced, 1);
            trace.plan['probe:BeforeUpdate'] = (event) => {
                (event as BeforeUpdate).properties = ['status'];
            };
            model.name = 'Changed';
            model.status = 'changed';

            return [await model.update(), model];
        });
        await step('saveNames', async () => {
            trace.plan['probe:BeforeSave'] = (event) => {
                (event as BeforeSave).properties = ['name'];
            };
            const model = named(Traced, 'Gamma', 'left');
            await model.save();

            return model;
        });
        await step('populateData', async () => {
            trace.plan['probe:BeforePopulate'] = (event) => {
                (event as BeforePopulate).data.name = 'Rewritten';
            };

            return await one(Traced, 1);
        });
        await step('updateCount', async () => {
            const model = await one(Traced, 1);
            trace.plan['probe:AfterUpdate'] = (event) => {
                (event as AfterUpdate).count = 42;
            };
            model.name = 'Changed';

            return await model.update();
        });
        await step('deleteCount', async () => {
            const model = await one(Traced, 1);
            trace.plan['probe:AfterDelete'] = (event) => {
                (event as AfterDelete).count = 9;
            };

            return await model.delete();
        });
        await step('upsertProperties', async () => {
            trace.plan['probe:BeforeUpsert'] = (event) => {
                (event as BeforeUpsert).insertProperties = ['id', 'name'];
                (event as BeforeUpsert).updateProperties = { status: 'upserted' };
            };
            const model = named(Traced, 'Upserted', 'left');
            model.id = 1;
            await model.upsert();

            return model;
        });

        // Several handlers of one event.
        await step('order', async () => {
            const model = named(Twice, 'Gamma');
            await model.insert();

            return model;
        });
        await step('stopPropagation', async () => {
            trace.plan['first:BeforeInsert'] = (event) => event.stopPropagation();
            const model = named(Twice, 'Gamma');
            await model.insert();

            return model;
        });

        // A dispatcher given for a class.
        await step('setDispatcher', async () => {
            const written = <TEvent extends AbstractEvent>(event: TEvent): TEvent => {
                trace.log.push(['custom', event.constructor.name, payload(event)]);

                return event;
            };
            EventDispatcherProvider.set(Traced, {
                dispatch: async (event) => written(event),
                dispatchSync: (event) => written(event),
            });
            const model = named(Traced, 'Gamma');
            await model.insert();
            EventDispatcherProvider.reset();
            model.name = 'Again';
            await model.update();

            return model;
        });

        // The dates of dcore.
        await step('datedInsert', async () => {
            const model = named(Dated, 'Gamma');
            await model.insert();

            return model;
        });
        await step('datedInsertKept', async () => {
            const model = named(Dated, 'Gamma');
            model.dateCreate = new Date('2021-02-03T04:05:06Z');
            await model.insert();

            return model;
        });
        await step('datedSaveNew', async () => {
            const model = named(Dated, 'Gamma');
            await model.save();

            return model;
        });
        await step('datedUpdate', async () => {
            const model = await one(Dated, 1);
            model.name = 'Changed';

            return [await model.update(), model];
        });
        await step('datedSaveExisting', async () => {
            const model = await one(Dated, 1);
            model.name = 'Changed';
            await model.save();

            return model;
        });
        await step('datedUpdateNothing', async () => {
            const model = await one(Dated, 1);

            return [await model.update(), model];
        });
        await step('datedUpdateNames', async () => {
            const model = await one(Dated, 1);
            model.name = 'Changed';

            return [await model.update(['name']), model];
        });
        await step('datedUpsertNew', async () => {
            const model = named(Dated, 'Gamma');
            model.id = 4;
            await model.upsert();

            return model;
        });
        await step('datedUpsertExisting', async () => {
            const model = named(Dated, 'Upserted');
            model.id = 1;
            await model.upsert();

            return model;
        });
        await step('datedDefaultInsert', async () => {
            const model = named(DatedDefault, 'Gamma');
            await model.insert();

            return model;
        });
        await step('datedDefaultUpdate', async () => {
            const model = await one(DatedDefault, 1);
            model.name = 'Changed';

            return [await model.update(), model];
        });
        await step('datedChildInsert', async () => {
            const model = named(DatedChild, 'Gamma');
            await model.insert();

            return model;
        });

        // The handlers of values.
        await step('valuedInsert', async () => {
            const model = named(Valued, 'Gamma');
            await model.insert();

            return model;
        });
        await step('valuedInsertKept', async () => {
            const model = named(Valued, 'Gamma', 'kept');
            model.code = 'own';
            await model.insert();

            return model;
        });
        await step('valuedUpdate', async () => {
            const model = await one(Valued, 1);
            model.name = 'Changed';

            return [await model.update(), model];
        });
        await step('valuedUpsertNew', async () => {
            const model = named(Valued, 'Gamma');
            model.id = 4;
            await model.upsert();

            return model;
        });
        await step('valuedUpsertExisting', async () => {
            const model = named(Valued, 'Upserted');
            model.id = 1;
            await model.upsert();

            return model;
        });
        await step('valuedUpsertWithoutUpdate', async () => {
            const model = named(Valued, 'Upserted');
            model.id = 1;
            await model.upsert(null, false);

            return model;
        });
        await step('valuedUpsertNames', async () => {
            const model = named(Valued, 'Upserted');
            model.id = 1;
            await model.upsert(['id', 'name'], ['name']);

            return model;
        });
        await step('valuedUpsertValues', async () => {
            const model = named(Valued, 'Upserted');
            model.id = 1;
            await model.upsert(['id', 'name', { status: 'given' }], { name: 'Updated' });

            return model;
        });
        await step('valuedPopulate', async () => await one(Valued, 3));
        await step('valuedPopulateNamed', async () => await one(Valued, 1));

        // Handlers declared on a property.
        await step('markedInsert', async () => {
            const model = named(Marked, 'Gamma');
            await model.insert();

            return model;
        });
        await step('markedUpdate', async () => {
            const model = await one(Marked, 1);
            model.name = 'Changed';

            return [await model.update(), model];
        });
        await step('markedChildInsert', async () => {
            const model = named(MarkedChild, 'Gamma');
            await model.insert();

            return model;
        });

        // Soft deletion.
        await step('softSql', () => [
            Soft.query().createCommand().getRawSql(),
            Soft.query().andWhere({ name: 'Alpha' }).createCommand().getRawSql(),
        ]);
        await step('softDelete', async () => {
            const model = await one(Soft, 1);

            return [await model.delete(), model, await Soft.query().count(), await Soft.query().findByPk(1)];
        });
        await step('softDeleteTwice', async () => {
            const model = await one(Soft, 1);
            await model.delete();

            return [await model.delete(), model];
        });

        expect(Object.keys(steps)).toEqual(Object.keys(measured.steps));

        for (const [name, expected] of Object.entries(measured.steps)) {
            expect([name, JSON.stringify(steps[name])]).toEqual([name, JSON.stringify(expected)]);
        }
    }, REPLAY_TIMEOUT);
});

/**
 * What the port adds to the dispatcher of the PHP: the events dispatched where nothing is awaited.
 */
describe('EventDispatcher', () => {
    it('awaits each handler of an event of writing', async () => {
        const order: string[] = [];
        const dispatcher = new EventDispatcher()
            .add(BeforeDelete, async () => {
                await Promise.resolve();
                order.push('first');
            })
            .add(BeforeDelete, () => {
                order.push('second');
            });

        await dispatcher.dispatch(new BeforeDelete(new Traced()));

        expect(order).toEqual(['first', 'second']);
    });

    it('refuses a handler that returns a promise where nothing is awaited', () => {
        const dispatcher = new EventDispatcher().add(BeforePopulate, async () => {
            await Promise.resolve();
        });

        expect(() => dispatcher.dispatchSync(new BeforePopulate(new Traced(), {}))).toThrow(InvalidCallError);
    });
});
