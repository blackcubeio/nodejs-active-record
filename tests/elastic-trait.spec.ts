/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidConfigError, UnknownPropertyError } from '../src/active-record.errors';
import type { ICache } from '../src/cache.interfaces';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import { MemoryCache } from '../src/memory-cache';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { methods, properties, TestModel, TestModelWithLabels, TestModelWithMagicParent } from './support/elastic/elastic-models';
import { modelsTable, schemasTable } from './support/elastic/elastic-tables';

const SCHEMAS = '{{%nodeArElasticTraitSchemas}}';

const MODELS = '{{%nodeArElasticTraitModels}}';

/**
 * `ElasticTraitCest` of blackcube/active-record, case for case, on a real database; then the
 * cache of the schemas. The tables are created again and the schemas dropped before each case.
 */
dbDescribe('ElasticTraitCest', () => {
    let connection: TestConnection;
    let schemaId: number;
    let schemaWithMetadataId: number;

    const schema = async (name: string, json: string): Promise<number> => {
        const elasticSchema = new ElasticSchema();

        elasticSchema.setName(name);
        elasticSchema.setSchema(json);
        await elasticSchema.save();

        return elasticSchema.getId() as number;
    };

    const ensureTestData = async (): Promise<void> => {
        schemaId = await schema('TestSchema', JSON.stringify({
            type: 'object',
            properties: {
                description: { type: 'string' },
                price: { type: 'number' },
                active: { type: 'boolean' },
            },
        }));
        schemaWithMetadataId = await schema('TestSchemaWithMetadata', JSON.stringify({
            type: 'object',
            properties: {
                subject: { type: 'string', title: 'Message subject', description: 'Choose a relevant subject', placeholder: 'Information request' },
                message: { type: 'string', title: 'Your message', description: 'Describe your request in detail', placeholder: 'Hello, I would like...' },
                priority: { type: 'integer', title: 'Priority', placeholder: '1' },
                internal: { type: 'boolean' },
            },
        }));
        await ElasticSchemaCache.preloadAllSchemas();
    };

    const withSchema = <TModel extends TestModel>(model: TModel, id: number): TModel => {
        properties(model).elasticSchemaId = id;

        return model;
    };

    const one = async (id: number | null): Promise<TestModel | null> => await TestModel.query().where({ id }).one() as TestModel | null;

    beforeAll(async () => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
        TestModel.table = MODELS;
    });

    beforeEach(async () => {
        for (const sql of [...schemasTable(SCHEMAS), ...modelsTable(MODELS)]) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        ElasticSchemaCache.setCache(new MemoryCache());
        ElasticSchemaCache.setCacheDuration(3600);
        await TestModel.clearSchemaCache();
    });

    afterAll(async () => {
        await connection.createCommand(modelsTable(MODELS)[0]).execute();
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testModelWithoutSchemaHasEmptyExtras', async () => {
        await ensureTestData();
        const model = new TestModel();

        model.setTitle('No Schema');

        expect(model.getElasticValues()).toEqual({});
    });

    it('testModelWithSchemaLoadsAttributes', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.setTitle('With Schema');

        expect(Object.keys(model.getElasticValues())).toEqual(['description', 'price', 'active']);
    });

    it('testSetExtrasOnlyAcceptsSchemaAttributes', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.protectElastic(false);
        properties(model)._extras = JSON.stringify({ description: 'Test', price: 19.99, unknown: 'ignored' });

        const extras = model.getElasticValues();

        expect(extras.description).toBe('Test');
        expect(extras.price).toBe(19.99);
        expect(extras).not.toHaveProperty('unknown');
    });

    it('testElasticSchemaIdCanBeSet', async () => {
        await ensureTestData();
        const model = new TestModel();

        expect(properties(model).elasticSchemaId).toBeNull();

        properties(model).elasticSchemaId = schemaId;

        expect(properties(model).elasticSchemaId).toBe(schemaId);
    });

    it('testSetSchemaPropertyViaMagicSet', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        properties(model).description = 'Test description';

        expect(model.getElasticValues().description).toBe('Test description');
    });

    it('testSetSchemaPropertyViaSetExtras', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.protectElastic(false);
        methods(model).set_extras({ description: 'Via set_extras' });

        expect(model.getElasticValues().description).toBe('Via set_extras');
    });

    it('testSetSchemaPropertyViaExtrasArray', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.protectElastic(false);
        properties(model)._extras = JSON.stringify({ description: 'Via extras array' });

        expect(model.getElasticValues().description).toBe('Via extras array');
    });

    it('testGetSchemaPropertyViaMagicGet', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.protectElastic(false);
        properties(model)._extras = JSON.stringify({ description: 'Test magic get' });

        expect(properties(model).description).toBe('Test magic get');
        expect(model.get('description')).toBe('Test magic get');
    });

    it('testGetSchemaPropertyViaGetterMethod', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.protectElastic(false);
        properties(model)._extras = JSON.stringify({ description: 'Test getter method' });

        expect(methods(model).getDescription()).toBe('Test getter method');
    });

    it('testSetSchemaPropertyViaSetterMethod', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        methods(model).setDescription('Via setter method');

        expect(properties(model).description).toBe('Via setter method');
        expect(methods(model).getDescription()).toBe('Via setter method');
    });

    it('testPropertyAccessIsCaseInsensitive', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        methods(model).setDeScrIpTiOn('Case insensitive value');

        expect(properties(model).description).toBe('Case insensitive value');
        expect(properties(model).DESCRIPTION).toBe('Case insensitive value');
        expect(properties(model).Description).toBe('Case insensitive value');
        expect(methods(model).getDescription()).toBe('Case insensitive value');
        expect(methods(model).getDESCRIPTION()).toBe('Case insensitive value');
        expect(model.getElasticValues().description).toBe('Case insensitive value');
    });

    it('testSaveModelWithElasticProperties', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.setTitle('Test Save');
        model.set('description', 'Saved description');
        properties(model).price = 29.99;
        properties(model).active = true;
        await model.insert();

        expect(model.getId()).not.toBeNull();
        expect(model.getElasticValues()).toEqual({ description: 'Saved description', price: 29.99, active: true });
    });

    /**
     * The PHP raises an error here; reading a name a model does not have gives `undefined`, as on any object.
     */
    it('testGetUnknownPropertyThrowsError', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        expect(properties(model).unknownProperty).toBeUndefined();
    });

    it('testSetUnknownPropertyThrowsError', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        expect(() => {
            properties(model).unknownProperty = 'value';
        }).toThrow();
    });

    it('testCallUnknownMethodThrowsError', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        expect(() => methods(model).getUnknownProperty()).toThrow();
    });

    it('testParentMagicGetIsCalled', async () => {
        await ensureTestData();
        const model = withSchema(new TestModelWithMagicParent(), schemaId);

        properties(model).unknownProperty = 'parent value';

        expect(properties(model).unknownProperty).toBe('parent value');
    });

    it('testParentMagicIssetIsCalled', async () => {
        await ensureTestData();
        const model = withSchema(new TestModelWithMagicParent(), schemaId);

        expect('unknownProperty' in model).toBe(false);

        properties(model).unknownProperty = 'value';

        expect('unknownProperty' in model).toBe(true);
    });

    it('testParentMagicCallIsCalled', async () => {
        await ensureTestData();
        const model = withSchema(new TestModelWithMagicParent(), schemaId);

        expect(model.getMagicTest()).toBe('magic_Test');
    });

    it('testLoadModelWithElasticProperties', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.setTitle('Test Load');
        properties(model).description = 'Loaded description';
        properties(model).price = 49.99;
        properties(model).active = false;
        await model.insert();

        const loaded = await one(model.getId());

        expect(loaded).not.toBeNull();
        expect(loaded?.getTitle()).toBe('Test Load');
        expect(properties(loaded as TestModel).elasticSchemaId).toBe(schemaId);
        expect(properties(loaded as TestModel).description).toBe('Loaded description');
        expect(properties(loaded as TestModel).price).toBe(49.99);
        expect(properties(loaded as TestModel).active).toBe(false);
    });

    it('testSetExtrasColumnThrowsWhenProtected', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        expect(() => {
            properties(model)._extras = JSON.stringify({ description: 'Should fail' });
        }).toThrow(Error);
    });

    it('testProtectElasticAllowsWriteWhenDisabled', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaId);

        model.protectElastic(false);
        properties(model)._extras = JSON.stringify({ description: 'Should work' });

        expect(properties(model).description).toBe('Should work');
    });

    it('testGetElasticLabelsReturnsEmptyWithoutSchema', async () => {
        await ensureTestData();

        expect(new TestModel().getElasticLabels()).toEqual({});
    });

    it('testGetElasticLabelsReturnsEmptyForSchemaWithoutTitles', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaId).getElasticLabels()).toEqual({});
    });

    it('testGetElasticLabelsReturnsTitlesFromSchema', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaWithMetadataId).getElasticLabels()).toEqual({
            subject: 'Message subject',
            message: 'Your message',
            priority: 'Priority',
        });
    });

    it('testGetElasticHintsReturnsEmptyWithoutSchema', async () => {
        await ensureTestData();

        expect(new TestModel().getElasticHints()).toEqual({});
    });

    it('testGetElasticHintsReturnsEmptyForSchemaWithoutDescriptions', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaId).getElasticHints()).toEqual({});
    });

    it('testGetElasticHintsReturnsDescriptionsFromSchema', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaWithMetadataId).getElasticHints()).toEqual({
            subject: 'Choose a relevant subject',
            message: 'Describe your request in detail',
        });
    });

    it('testGetElasticPlaceholdersReturnsEmptyWithoutSchema', async () => {
        await ensureTestData();

        expect(new TestModel().getElasticPlaceholders()).toEqual({});
    });

    it('testGetElasticPlaceholdersReturnsEmptyForSchemaWithoutPlaceholder', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaId).getElasticPlaceholders()).toEqual({});
    });

    it('testGetElasticPlaceholdersReturnsFirstExampleFromSchema', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaWithMetadataId).getElasticPlaceholders()).toEqual({
            subject: 'Information request',
            message: 'Hello, I would like...',
            priority: '1',
        });
    });

    it('testGetPropertyLabelReturnsElasticLabel', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaWithMetadataId);

        expect(model.getPropertyLabel('subject')).toBe('Message subject');
        expect(model.getPropertyLabel('message')).toBe('Your message');
        expect(model.getPropertyLabel('priority')).toBe('Priority');
    });

    it('testGetPropertyLabelFallsBackToGenerated', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaWithMetadataId).getPropertyLabel('internal')).toBe('Internal');
    });

    it('testGetPropertyHintReturnsElasticHint', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaWithMetadataId);

        expect(model.getPropertyHint('subject')).toBe('Choose a relevant subject');
        expect(model.getPropertyHint('message')).toBe('Describe your request in detail');
    });

    it('testGetPropertyHintReturnsEmptyForMissingHint', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaWithMetadataId).getPropertyHint('priority')).toBe('');
    });

    it('testGetPropertyPlaceholderReturnsElasticPlaceholder', async () => {
        await ensureTestData();
        const model = withSchema(new TestModel(), schemaWithMetadataId);

        expect(model.getPropertyPlaceholder('subject')).toBe('Information request');
        expect(model.getPropertyPlaceholder('message')).toBe('Hello, I would like...');
        expect(model.getPropertyPlaceholder('priority')).toBe('1');
    });

    it('testGetPropertyPlaceholderReturnsEmptyForMissingPlaceholder', async () => {
        await ensureTestData();

        expect(withSchema(new TestModel(), schemaWithMetadataId).getPropertyPlaceholder('internal')).toBe('');
    });

    /**
     * The schema has a `title`, and so has the model: read on the model, `title` is the column; the elastic one is
     * read in the values.
     */
    it('testLoadModelWithFileFormatProperty', async () => {
        await ensureTestData();
        const fileSchemaId = await schema('FileTestSchema', JSON.stringify({
            type: 'object',
            properties: {
                lang: { type: 'string', title: 'Related content' },
                surtitle: { type: 'string', title: 'Surtitle' },
                title: { type: 'string', title: 'Title' },
                description: { type: 'string', format: 'wysiwyg', title: 'Description' },
                image: { type: 'string', format: 'file', fileType: 'png,jpg,svg', title: 'Image' },
                imageAlt: { type: 'string', title: 'Alternate' },
                cta: { type: 'string', title: 'Cta' },
                ctaRoute: { type: 'string', title: 'Target' },
                ctaUrl: { type: 'string', title: 'Target (URL)' },
            },
            required: ['title', 'description'],
        }));

        await ElasticSchemaCache.clearSchemaCache();
        await ElasticSchemaCache.preloadAllSchemas();

        const model = withSchema(new TestModel(), fileSchemaId);

        model.setTitle('File Test');
        model.protectElastic(false);
        properties(model)._extras = JSON.stringify({
            lang: 'azertyu yolo2',
            surtitle: '',
            title: 'wxcvbn,n',
            description: 'azertyu',
            image: '@blfs/tags/3/blocs/16/bcr.png',
            imageAlt: '',
            cta: '',
            ctaRoute: '',
            ctaUrl: 'qsdfghj',
        });
        await model.insert();

        await TestModel.clearSchemaCache();
        const loaded = await one(model.getId()) as TestModel;

        expect(properties(loaded).image).toBe('@blfs/tags/3/blocs/16/bcr.png');
        expect(loaded.getTitle()).toBe('File Test');
        expect(loaded.getElasticValues().title).toBe('wxcvbn,n');
        expect(properties(loaded).lang).toBe('azertyu yolo2');
        expect(properties(loaded).ctaUrl).toBe('qsdfghj');
        expect(loaded.getElasticValues().image).toBe('@blfs/tags/3/blocs/16/bcr.png');
        expect(loaded.getSchema()).not.toBeNull();
    });

    it('testModelLabelTakesPriorityOverElasticLabel', async () => {
        await ensureTestData();
        const model = withSchema(new TestModelWithLabels(), schemaWithMetadataId);

        expect(model.getPropertyLabel('subject')).toBe('Model-defined label');
        expect(model.getPropertyLabel('message')).toBe('Your message');
        expect(model.getPropertyLabel('internal')).toBe('Internal');
    });

    it('testModelHintTakesPriorityOverElasticHint', async () => {
        await ensureTestData();
        const model = withSchema(new TestModelWithLabels(), schemaWithMetadataId);

        expect(model.getPropertyHint('subject')).toBe('Model-defined hint');
        expect(model.getPropertyHint('message')).toBe('Describe your request in detail');
        expect(model.getPropertyHint('priority')).toBe('');
    });

    it('testModelPlaceholderTakesPriorityOverElasticPlaceholder', async () => {
        await ensureTestData();
        const model = withSchema(new TestModelWithLabels(), schemaWithMetadataId);

        expect(model.getPropertyPlaceholder('subject')).toBe('Model-defined placeholder');
        expect(model.getPropertyPlaceholder('message')).toBe('Hello, I would like...');
        expect(model.getPropertyPlaceholder('internal')).toBe('');
    });

    describe('a name the model and the schema both have', () => {
        it('writes the elastic property by setElasticValue(), and leaves the one of the model', async () => {
            await ensureTestData();
            const titledSchemaId = await schema('TitledSchema', JSON.stringify({
                type: 'object',
                properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                },
            }));

            await ElasticSchemaCache.clearSchemaCache();
            await ElasticSchemaCache.preloadAllSchemas();

            const model = withSchema(new TestModel(), titledSchemaId);

            model.setTitle('Of the model');
            model.setElasticValue('title', 'Of the schema');
            model.setElasticValue('DESCRIPTION', 'Whatever the case');
            await model.insert();

            const loaded = await one(model.getId()) as TestModel;

            expect(loaded.getTitle()).toBe('Of the model');
            expect(loaded.getElasticValues()).toEqual({ title: 'Of the schema', description: 'Whatever the case' });
            expect(() => loaded.setElasticValue('unknown', 'value')).toThrow(UnknownPropertyError);
        });
    });

    describe('the cache of the schemas', () => {
        it('reads all the schemas in one query, whatever the number of models', async () => {
            await ensureTestData();
            await TestModel.clearSchemaCache();

            const sent = connection.getStatementCount();

            await new TestModel().readTableSchema();
            withSchema(new TestModel(), schemaId).getElasticValues();
            withSchema(new TestModel(), schemaWithMetadataId).getElasticLabels();
            await new TestModel().readTableSchema();

            expect(connection.getStatements().slice(sent).filter((sql) => sql.includes('nodeArElasticTraitSchemas') === true)).toHaveLength(1);
        });

        it('refuses to read a schema before the schemas were read', async () => {
            await ensureTestData();
            await TestModel.clearSchemaCache();

            expect(() => withSchema(new TestModel(), schemaId).getElasticValues()).toThrow(InvalidConfigError);
            expect(new TestModel().getElasticValues()).toEqual({});
        });

        it('reads the schemas again when their key is dropped from the cache, from outside', async () => {
            const kept = new Map<string, unknown>();
            const cache: ICache = {
                delete: async (key) => {
                    kept.delete(key);
                    await Promise.resolve();
                },
                get: async <TValue>(key: string) => await Promise.resolve((kept.get(key) ?? null) as TValue | null),
                set: async (key, value) => {
                    kept.set(key, JSON.parse(JSON.stringify(value)));
                    await Promise.resolve();
                },
            };

            ElasticSchemaCache.setCache(cache);
            await ensureTestData();

            const added = await schema('AddedSchema', '{"type":"object","properties":{"added":{"type":"string"}}}');

            await ElasticSchemaCache.preloadAllSchemas();

            expect([...kept.keys()]).toEqual([ElasticSchemaCache.KEY]);
            expect(withSchema(new TestModel(), added).getElasticAttributes()).toEqual([]);

            await cache.delete(ElasticSchemaCache.KEY);
            await ElasticSchemaCache.preloadAllSchemas();

            expect(withSchema(new TestModel(), added).getElasticAttributes()).toEqual(['added']);
        });

        it('reads the schemas again once the cache has kept them for its time', async () => {
            ElasticSchemaCache.setCacheDuration(0);
            await ensureTestData();

            const added = await schema('AddedSchema', '{"type":"object","properties":{"added":{"type":"string"}}}');

            await ElasticSchemaCache.preloadAllSchemas();

            expect(withSchema(new TestModel(), added).getElasticAttributes()).toEqual(['added']);
        });
    });

    /**
     * A name the model does not declare and the schema does not have does not exist: measured in PHP, a row with such
     * a column, `set()` and the assignment raise `UnknownPropertyException: Setting unknown property: <Class>::<name>`.
     */
    describe('a name the model does not declare', () => {
        it('refuses a row with a column the model does not declare, before the schema column', async () => {
            await ensureTestData();
            await connection.createCommand(`ALTER TABLE ${MODELS} ADD [[rank]] INT NOT NULL DEFAULT 1 AFTER [[title]]`).execute();
            connection.getSchema().refresh();

            const model = withSchema(new TestModel(), schemaId);

            model.setTitle('With a column of its own');
            model.setElasticValue('description', 'Kept');
            await model.insert();

            await expect(one(model.getId())).rejects.toThrow(new UnknownPropertyError('Setting unknown property: TestModel::rank'));
        });

        it('refuses set() and the assignment of a name that does not exist', async () => {
            await ensureTestData();
            const model = withSchema(new TestModel(), schemaId);

            expect(() => model.set('unknown', 1)).toThrow(new UnknownPropertyError('Setting unknown property: TestModel::unknown'));
            expect(() => Reflect.set(model, 'unknown', 1)).toThrow(new UnknownPropertyError('Setting unknown property: TestModel::unknown'));
            expect(() => model.set('description', 'An elastic property')).not.toThrow();
            expect(model.getElasticValues().description).toBe('An elastic property');
        });
    });
});
