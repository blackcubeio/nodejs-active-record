/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Query } from '@blackcube/nodejs-query';
import { AbstractElasticActiveRecord } from '../src/abstract-elastic-active-record';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { methods, properties } from './support/elastic/elastic-models';
import { modelsTable, schemasTable } from './support/elastic/elastic-tables';
import { fixture } from './support/fixture-helper';

interface IWritten {
    serialized: string | null;
    raw: string | null;
    values: unknown;
    loadedRaw: string | null;
}

interface IMeasured {
    schemas: Record<string, string>;
    steps: {
        written: Record<string, IWritten>;
        model: Record<string, unknown>;
    };
}

const SCHEMAS = '{{%nodeArElasticMeasuredSchemas}}';

const MODELS = '{{%nodeArElasticMeasuredModels}}';

/**
 * The model of the measure: a column `name`, and elastic properties. It bears the name the model of the measure
 * has, which the messages of the errors hold.
 */
class TestModel extends AbstractElasticActiveRecord {
    protected id?: number;

    protected name = '';

    getId(): number | null {
        return this.id ?? null;
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return MODELS;
    }
}

/**
 * The error a call raises, by its name and its message.
 */
function failure(call: () => unknown): string[] {
    let raised = ['none'];

    try {
        call();
    } catch (error: unknown) {
        raised = error instanceof Error ? [error.name, error.message] : ['unknown'];
    }

    return raised;
}

/**
 * A value with its integers past 2^53 in numbers, as the measure holds them once read.
 */
function inNumbers(value: unknown): unknown {
    let converted = value;

    if (typeof value === 'bigint') {
        converted = Number(value);
    } else if (Array.isArray(value) === true) {
        converted = (value as unknown[]).map((item) => inNumbers(item));
    } else if (typeof value === 'object' && value !== null) {
        converted = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, inNumbers(item)]));
    }

    return converted;
}

/**
 * The elastic properties against blackcube/active-record, on a real database: `php-elastic.json` holds, for the same
 * schemas and the same steps, what the PHP writes in the JSON column, the values it reads back, and what a model
 * answers. A row written here holds the bytes the PHP writes, and is read back with the values the PHP reads.
 */
dbDescribe('the elastic properties, against the PHP', () => {
    let measured: IMeasured;
    let connection: TestConnection;
    let ids: Record<string, number>;

    const one = async (id: number | null): Promise<TestModel> => await TestModel.query().where({ id }).one() as TestModel;

    const withSchema = (model: TestModel, id: number): TestModel => {
        properties(model).elasticSchemaId = id;

        return model;
    };

    const written = async (fill: (model: TestModel) => void): Promise<IWritten> => {
        const model = new TestModel();

        model.setName('probe');
        fill(model);

        const serialized = methods(model).get_extras() as string | null;

        await model.insert();

        const loaded = await one(model.getId());

        return {
            serialized,
            raw: await new Query(connection).select('_extras').from(MODELS).where({ id: model.getId() }).scalar() as string | null,
            values: inNumbers(loaded.getElasticValues()),
            loadedRaw: properties(loaded)._extras as string | null,
        };
    };

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-elastic.json');
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
    });

    beforeEach(async () => {
        for (const sql of [...schemasTable(SCHEMAS), ...modelsTable(MODELS, 'name')]) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        await TestModel.clearSchemaCache();
        ids = {};

        for (const [name, json] of Object.entries(measured.schemas)) {
            const schema = new ElasticSchema();

            schema.setName(`nodeArElasticProbe ${name}`);
            schema.setSchema(json);
            await schema.save();
            ids[name] = schema.getId() as number;
        }

        await ElasticSchemaCache.preloadAllSchemas();
    });

    afterAll(async () => {
        await connection.createCommand(modelsTable(MODELS)[0]).execute();
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('writes the JSON column as the PHP does, and reads it back with the same values', async () => {
        const steps: Record<string, IWritten> = {
            strings: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                properties(model).title = 'é/è "q" <b> & \'x\' \u{1F600} line\nbreak \\ back';
                properties(model).Mixed_Case = 'https://example.com/a?b=1&c=2';
            }),
            numbers: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                properties(model).count = 42;
                properties(model).ratio = 19.99;
                properties(model).title = '0';
            }),
            smallAndLarge: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                properties(model).count = -7;
                properties(model).ratio = 0.1 + 0.2;
                properties(model).nested = { big: 1.0e+25, small: 1.5e-7, negative: -0.5 };
            }),
            booleansAndNull: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                properties(model).flag = true;
                properties(model).nothing = null;
                properties(model).title = '';
            }),
            arrays: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                properties(model).tags = ['a', 'b', 'é'];
                properties(model).nested = { k: { x: 1, y: [1, 2] }, empty: [], flag: false };
            }),
            schemaOrder: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                properties(model).flag = false;
                properties(model).count = 1;
                properties(model).title = 'last set, first written';
            }),
            caseInsensitive: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                properties(model).TITLE = 'upper';
                properties(model).mixed_case = 'lower';
                methods(model).setCOUNT(3);
            }),
            unknownFiltered: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                model.protectElastic(false);
                properties(model)._extras = '{"title":"kept","unknown":"dropped","count":5}';
                properties(model).count = 6;
            }),
            untouchedKeptAsRead: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                model.protectElastic(false);
                properties(model)._extras = '{ "title" : "as is",  "unknown": 1, "ratio": 2.50 }';
            }),
            onlyUnknown: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                model.protectElastic(false);
                properties(model)._extras = { unknown: 1 };
            }),
            withoutSchema: await written((model) => {
                model.protectElastic(false);
                properties(model)._extras = { free: 'value', list: [1, 2], path: 'a/b' };
            }),
            setExtrasMethod: await written((model) => {
                properties(model).elasticSchemaId = ids.plain;
                model.protectElastic(false);
                methods(model).set_extras({ description: 'Via set_extras', price: 9.5 });
            }),
            othersWrittenBack: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
                model.protectElastic(false);
                properties(model)._extras = '{"title":"a","ratio":2.50,"nested":{"empty":{},"2":"b","1":"c","big":9007199254740993,"float":1e17,"zero":-0.0},"tags":{"0":"x","1":"y"},"unknown":{}}';
                properties(model).title = 'b';
            }),
            nothingSet: await written((model) => {
                properties(model).elasticSchemaId = ids.values;
            }),
        };

        expect(Object.keys(steps)).toEqual(Object.keys(measured.steps.written));

        for (const [name, expected] of Object.entries(measured.steps.written)) {
            expect([name, steps[name]]).toEqual([name, expected]);
        }
    });

    it('reads a row the PHP wrote with the values the PHP reads', async () => {
        for (const [name, { raw, values }] of Object.entries(measured.steps.written)) {
            const command = await connection.createCommand().insert(MODELS, {
                name,
                elasticSchemaId: name === 'withoutSchema' ? null : ids[name === 'setExtrasMethod' ? 'plain' : 'values'],
                _extras: raw,
            });

            await command.execute();

            const loaded = await TestModel.query().where({ name }).one() as TestModel;

            expect([name, inNumbers(loaded.getElasticValues())]).toEqual([name, values]);
            expect([name, properties(loaded)._extras]).toEqual([name, raw]);
        }
    });

    it('answers as the PHP does', () => {
        const fresh = withSchema(new TestModel(), ids.plain);
        const switched = withSchema(new TestModel(), ids.plain);
        const labelled = withSchema(new TestModel(), ids.metadata);
        const broken = withSchema(new TestModel(), ids.broken);
        const notAnObject = withSchema(new TestModel(), ids.notAnObject);
        const missing = withSchema(new TestModel(), 999999999);
        const none = new TestModel();
        const guarded = new TestModel();
        const isset = withSchema(new TestModel(), ids.plain);
        const names = ['subject', 'internal', 'ctaUrl', 'imageAlt', 'URLValue', 'aBCd', 'snake_case', 'x', 'already Spaced', 'Capital'];

        properties(switched).description = 'kept under the name';
        properties(switched).price = 5.5;
        properties(switched).elasticSchemaId = ids.values;
        properties(switched).title = 'second schema';

        const issetBefore = ['description' in isset, '_extras' in isset, 'elasticSchemaId' in isset, 'unknown' in isset];

        properties(isset).description = 'set';
        properties(isset).price = null;

        const issetAfter = ['description' in isset, 'price' in isset, '_extras' in isset];

        expect({
            attributes: fresh.getElasticAttributes(),
            values: fresh.getElasticValues(),
            serialized: properties(fresh)._extras,
            switchedAttributes: switched.getElasticAttributes(),
            switchedValues: switched.getElasticValues(),
            switchedSerialized: properties(switched)._extras,
            withoutSchema: [none.getElasticAttributes(), properties(none)._extras, properties(none).elasticSchemaId, none.getSchema() !== null],
            broken: [broken.getElasticAttributes(), broken.getSchema() !== null, failure(() => broken.getElasticLabels()), failure(() => broken.getPropertyLabel('a'))],
            notAnObject: [notAnObject.getElasticAttributes(), notAnObject.getSchema() !== null],
            missing: [missing.getElasticAttributes(), missing.getSchema() !== null],
            issetBefore,
            issetAfter,
            protected: failure(() => {
                properties(guarded)._extras = '{}';
            }),
            protectedMethod: failure(() => methods(guarded).set_extras('{}')),
            labels: labelled.getElasticLabels(),
            hints: labelled.getElasticHints(),
            placeholders: labelled.getElasticPlaceholders(),
            propertyLabels: Object.fromEntries(names.map((name) => [name, labelled.getPropertyLabel(name)])),
            propertyHints: [labelled.getPropertyHint('subject'), labelled.getPropertyHint('priority'), labelled.getPropertyHint('unknown')],
            propertyPlaceholders: [labelled.getPropertyPlaceholder('priority'), labelled.getPropertyPlaceholder('internal')],
        }).toEqual(measured.steps.model);
    });
});
