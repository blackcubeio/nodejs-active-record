/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { CombinedTraitsModel, methods, properties } from './support/elastic/elastic-models';
import { combinedModelsTable, schemasTable } from './support/elastic/elastic-tables';

const SCHEMAS = '{{%nodeArElasticCombinedSchemas}}';

const MODELS = '{{%nodeArElasticCombinedModels}}';

/**
 * `ElasticCombinedTraits/CombinedTraitsCest` of blackcube/active-record, case for case, on a real database: the
 * elastic properties beside other properties a model reads and writes by their name, as a tree model does. The
 * tables are created again and the schemas dropped before each case.
 */
dbDescribe('CombinedTraitsCest', () => {
    let connection: TestConnection;
    let schemaId: number;

    const ensureTestData = async (): Promise<void> => {
        const schema = new ElasticSchema();

        schema.setName('CombinedTestSchema');
        schema.setSchema(JSON.stringify({
            type: 'object',
            properties: {
                title: { type: 'string' },
                count: { type: 'integer' },
            },
            required: ['title'],
        }));
        await schema.save();
        schemaId = schema.getId() as number;
        await ElasticSchemaCache.preloadAllSchemas();
    };

    const withSchema = (model: CombinedTraitsModel): CombinedTraitsModel => {
        properties(model).elasticSchemaId = schemaId;

        return model;
    };

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
        CombinedTraitsModel.table = MODELS;
    });

    beforeEach(async () => {
        await connection.createCommand(combinedModelsTable(MODELS, SCHEMAS)[0]).execute();

        for (const sql of [...schemasTable(SCHEMAS), ...combinedModelsTable(MODELS, SCHEMAS)]) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        await CombinedTraitsModel.clearSchemaCache();
    });

    afterAll(async () => {
        await connection.createCommand(combinedModelsTable(MODELS, SCHEMAS)[0]).execute();
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testMockMagicSetAndGet', async () => {
        await ensureTestData();
        const model = new CombinedTraitsModel();

        properties(model).mockLeft = 1;
        properties(model).mockRight = 10;
        properties(model).mockLevel = 2;

        expect(properties(model).mockLeft).toBe(1);
        expect(properties(model).mockRight).toBe(10);
        expect(properties(model).mockLevel).toBe(2);
    });

    it('testMockMagicIsset', async () => {
        await ensureTestData();
        const model = new CombinedTraitsModel();

        expect('mockLeft' in model).toBe(false);

        properties(model).mockLeft = 5;

        expect('mockLeft' in model).toBe(true);
    });

    it('testMockMagicCallGetter', async () => {
        await ensureTestData();
        const model = new CombinedTraitsModel();

        properties(model).mockLeft = 3;

        expect(methods(model).getMockLeft()).toBe(3);
    });

    it('testMockMagicCallSetter', async () => {
        await ensureTestData();
        const model = new CombinedTraitsModel();

        methods(model).setMockRight(15);

        expect(properties(model).mockRight).toBe(15);
    });

    it('testMockMagicCallCustomMethod', async () => {
        await ensureTestData();
        const model = new CombinedTraitsModel();

        properties(model).mockLeft = 1;
        properties(model).mockRight = 2;

        expect(methods(model).isLeaf()).toBe(true);

        properties(model).mockRight = 10;

        expect(methods(model).isLeaf()).toBe(false);
    });

    it('testElasticSetAndGet', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        properties(model).title = 'Test Title';
        properties(model).count = 42;

        expect(properties(model).title).toBe('Test Title');
        expect(properties(model).count).toBe(42);
    });

    it('testElasticIsset', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        expect('title' in model).toBe(false);

        properties(model).title = 'Hello';

        expect('title' in model).toBe(true);
    });

    it('testElasticCallGetter', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        properties(model).title = 'Getter Test';

        expect(methods(model).getTitle()).toBe('Getter Test');
    });

    it('testElasticCallSetter', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        methods(model).setTitle('Setter Test');

        expect(properties(model).title).toBe('Setter Test');
    });

    it('testBothTraitsWorkTogether', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        properties(model).mockLeft = 1;
        properties(model).mockRight = 10;
        properties(model).mockLevel = 2;
        properties(model).title = 'Combined Test';
        properties(model).count = 100;

        expect(properties(model).mockLeft).toBe(1);
        expect(properties(model).mockRight).toBe(10);
        expect(properties(model).mockLevel).toBe(2);
        expect(properties(model).title).toBe('Combined Test');
        expect(properties(model).count).toBe(100);
    });

    it('testBothTraitsIssetWorkTogether', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        expect('mockLeft' in model).toBe(false);
        expect('title' in model).toBe(false);

        properties(model).mockLeft = 5;
        properties(model).title = 'Test';

        expect('mockLeft' in model).toBe(true);
        expect('title' in model).toBe(true);
        expect('mockRight' in model).toBe(false);
        expect('count' in model).toBe(false);
    });

    it('testBothTraitsCallWorkTogether', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        methods(model).setMockLeft(1);
        methods(model).setMockRight(2);
        methods(model).setTitle('Call Test');
        methods(model).setCount(50);

        expect(methods(model).getMockLeft()).toBe(1);
        expect(methods(model).getMockRight()).toBe(2);
        expect(methods(model).getTitle()).toBe('Call Test');
        expect(methods(model).getCount()).toBe(50);
        expect(methods(model).isLeaf()).toBe(true);
    });

    it('testPriorityMockMagicOverElastic', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        properties(model).mockLeft = 42;

        expect(properties(model).mockLeft).toBe(42);

        properties(model).title = 'Priority Test';

        expect(properties(model).title).toBe('Priority Test');
    });

    it('testNoConflictBetweenTraits', async () => {
        await ensureTestData();
        const model = new CombinedTraitsModel();

        expect(model).toBeInstanceOf(CombinedTraitsModel);

        properties(model).mockLeft = 1;

        expect(properties(model).mockLeft).toBe(1);

        properties(model).elasticSchemaId = schemaId;
        properties(model).title = 'No Conflict';

        expect(properties(model).title).toBe('No Conflict');
    });

    it('saves and reads back a model with both kinds of properties', async () => {
        await ensureTestData();
        const model = withSchema(new CombinedTraitsModel());

        model.setName('Combined');
        properties(model).title = 'Saved';
        properties(model).count = 7;
        await model.save();

        const loaded = await CombinedTraitsModel.query().where({ id: model.getId() }).one() as CombinedTraitsModel;

        expect(loaded.getName()).toBe('Combined');
        expect(loaded.getElasticValues()).toEqual({ title: 'Saved', count: 7 });
    });
});
