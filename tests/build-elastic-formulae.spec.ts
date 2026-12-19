/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type Expression, type IRow, SortDirection } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { properties, TestModel, type TestModelQuery } from './support/elastic/elastic-models';
import { modelsTable, schemasTable } from './support/elastic/elastic-tables';

const SCHEMAS = '{{%nodeArElasticFormulaeSchemas}}';

const MODELS = '{{%nodeArElasticFormulaeModels}}';

/**
 * How many times `:search` is found in a column.
 */
function occurrences(column: string): string {
    return `(CHAR_LENGTH(LOWER(COALESCE(${column}, ''))) `
        + `- CHAR_LENGTH(REPLACE(LOWER(COALESCE(${column}, '')), LOWER(:search), ''))) `
        + '/ CHAR_LENGTH(:search)';
}

/**
 * `BuildElasticFormulaeCest` of blackcube/active-record, case for case, on a real database. The tables are created
 * again and the schemas dropped before each case.
 */
dbDescribe('BuildElasticFormulaeCest', () => {
    let connection: TestConnection;

    const ensureTestData = async (): Promise<void> => {
        const schema = new ElasticSchema();
        const models = [
            { title: 'test test product', description: 'test test test item', body: 'test content', price: 10 },
            { title: 'test product', description: 'test item', body: 'no match', price: 20 },
            { title: 'no match', description: 'nothing here', body: 'empty', price: 30 },
        ];

        schema.setName('TestSchema');
        schema.setSchema(JSON.stringify({
            type: 'object',
            properties: {
                description: { type: 'string' },
                body: { type: 'string' },
                price: { type: 'number' },
            },
        }));
        await schema.save();
        await ElasticSchemaCache.preloadAllSchemas();

        for (const data of models) {
            const model = new TestModel();

            model.setTitle(data.title);
            properties(model).elasticSchemaId = schema.getId();
            properties(model).description = data.description;
            properties(model).body = data.body;
            properties(model).price = data.price;
            await model.insert();
        }
    };

    const query = (): TestModelQuery<TestModel> => TestModel.query();

    const byRelevance = async (relevant: TestModelQuery<TestModel>, relevance: Expression, isSorted = true): Promise<IRow[]> => {
        relevant
            .select([`${MODELS}.[[title]]`, { relevance }])
            .having(['>', 'relevance', 0]);

        if (isSorted === true) {
            relevant.orderBy({ relevance: SortDirection.DESC });
        }

        return await relevant.asArray().all() as IRow[];
    };

    beforeAll(() => {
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
        await TestModel.clearSchemaCache();
    });

    afterAll(async () => {
        await connection.createCommand(modelsTable(MODELS)[0]).execute();
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testBuildFormulaeWithVirtualColumnsOnly', async () => {
        await ensureTestData();
        const relevant = query();
        const results = await byRelevance(relevant, relevant.buildFormulae(occurrences, ['description', 'body'], { ':search': 'test' }));

        expect(results).toHaveLength(2);
        expect(results[0].title).toBe('test test product');
        expect(results[1].title).toBe('test product');
    });

    it('testBuildFormulaeWithMixedColumns', async () => {
        await ensureTestData();
        const relevant = query();
        const results = await byRelevance(relevant, relevant.buildFormulae(occurrences, ['title', 'description', 'body'], { ':search': 'test' }));

        expect(results).toHaveLength(2);
        expect(results[0].title).toBe('test test product');
        expect(results[1].title).toBe('test product');
    });

    it('testBuildFormulaeWithRealColumnsOnly', async () => {
        await ensureTestData();
        const relevant = query();
        const results = await byRelevance(relevant, relevant.buildFormulae(occurrences, ['title'], { ':search': 'test' }));

        expect(results).toHaveLength(2);
        expect(results[0].title).toBe('test test product');
        expect(results[1].title).toBe('test product');
    });

    it('testBuildFormulaeNoMatchReturnsEmpty', async () => {
        await ensureTestData();
        const relevant = query();
        const results = await byRelevance(relevant, relevant.buildFormulae(occurrences, ['title', 'description'], { ':search': 'nonexistent' }), false);

        expect(results).toHaveLength(0);
    });

    it('testBuildFormulaeQualifiesColumns', async () => {
        await ensureTestData();
        const capture: string[] = [];

        query().buildFormulae((column) => {
            capture.push(column);

            return `CHAR_LENGTH(${column})`;
        }, ['title', 'description'], {});

        expect(capture).toEqual([
            `JSON_VALUE(${MODELS}.[[_extras]], '$.description')`,
            `${MODELS}.[[title]]`,
        ]);
    });
});
