/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Expression, type IParams, SortDirection } from '@blackcube/nodejs-query';
import type { IActiveRecordConstructor } from '../src/active-record.interfaces';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import type { IScopableQuery, IScope, IScopeParameters } from '../src/scope.interfaces';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { Article, Product, properties, TestModel, type TestModelQuery } from './support/elastic/elastic-models';
import { modelsTable, schemasTable } from './support/elastic/elastic-tables';
import { fixture } from './support/fixture-helper';

interface IMeasured {
    setup: string[];
    teardown: string[];
    steps: {
        where: Record<string, string>;
        orderBy: Record<string, string>;
        virtual: Array<[string, boolean]>;
        realAttributes: string[][];
        formulae: Record<string, unknown>;
    };
}

const SCHEMAS = '{{%nodeArElasticQuerySchemas}}';

const MODELS = '{{%nodeArElasticQueryModels}}';

/**
 * The scope of the measure: it filters on `active`, whatever the model.
 */
class ActiveScope implements IScope {
    static name(): string {
        return 'active';
    }

    process(query: IScopableQuery, _modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        query.andWhere({ active: parameters?.value('active') ?? true });
    }
}

/**
 * How many times `:search` is found in a column.
 */
function occurrences(column: string): string {
    return `(CHAR_LENGTH(LOWER(COALESCE(${column}, ''))) `
        + `- CHAR_LENGTH(REPLACE(LOWER(COALESCE(${column}, '')), LOWER(:search), ''))) `
        + '/ CHAR_LENGTH(:search)';
}

/**
 * `ElasticQueryCest` of blackcube/active-record, case for case, on a real database; then the SQL of the conditions,
 * of the sorts and of the formulae against what the PHP writes, to the character (`php-elastic-query.json`). The
 * tables are created again and the schemas dropped before each case.
 */
dbDescribe('ElasticQueryCest', () => {
    let measured: IMeasured;
    let connection: TestConnection;
    let schemaId: number;

    const ensureTestData = async (): Promise<void> => {
        const schema = new ElasticSchema();
        const models = [
            { title: 'Product A', description: 'First product', price: 10.99, active: true, category: 'electronics' },
            { title: 'Product B', description: 'Second product', price: 25.50, active: false, category: 'electronics' },
            { title: 'Product C', description: 'Third product', price: 5.00, active: true, category: 'books' },
            { title: 'Product D', description: 'Fourth product', price: 100.00, active: true, category: 'electronics' },
        ];

        schema.setName('TestSchema');
        schema.setSchema(JSON.stringify({
            type: 'object',
            properties: {
                description: { type: 'string' },
                price: { type: 'number' },
                active: { type: 'boolean' },
                category: { type: 'string' },
            },
        }));
        await schema.save();
        schemaId = schema.getId() as number;
        await ElasticSchemaCache.preloadAllSchemas();

        for (const data of models) {
            const model = new TestModel();

            model.setTitle(data.title);
            properties(model).elasticSchemaId = schemaId;
            properties(model).description = data.description;
            properties(model).price = data.price;
            properties(model).active = data.active;
            properties(model).category = data.category;
            await model.insert();
        }
    };

    const query = (): TestModelQuery<TestModel> => TestModel.query();

    const all = async (elastic: TestModelQuery<TestModel>): Promise<TestModel[]> => await elastic.all() as TestModel[];

    const one = async (elastic: TestModelQuery<TestModel>): Promise<TestModel | null> => await elastic.one() as TestModel | null;

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-elastic-query.json');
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
        for (const sql of [...measured.teardown, schemasTable(SCHEMAS)[0]]) {
            await connection.createCommand(sql).execute();
        }

        ConnectionProvider.clear();
        await connection.close();
    });

    it('testWhereWithRealColumn', async () => {
        await ensureTestData();
        const result = await one(query().where({ title: 'Product A' }));

        expect(result?.getTitle()).toBe('Product A');
    });

    it('testWhereWithVirtualColumn', async () => {
        await ensureTestData();
        const result = await one(query().where({ category: 'books' })) as TestModel;

        expect(result.getTitle()).toBe('Product C');
        expect(properties(result).category).toBe('books');
    });

    it('testWhereWithMixedColumns', async () => {
        await ensureTestData();
        const results = await all(query().where({ category: 'electronics', title: 'Product A' }));

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Product A');
    });

    it('testWhereWithMultipleVirtualColumns', async () => {
        await ensureTestData();

        expect(await all(query().where({ category: 'electronics', active: true }))).toHaveLength(2);
    });

    it('testAndWhereWithVirtualColumn', async () => {
        await ensureTestData();

        expect(await all(query().where({ category: 'electronics' }).andWhere({ active: true }))).toHaveLength(2);
    });

    it('testAndWhereWithRealAndVirtualColumn', async () => {
        await ensureTestData();
        const result = await one(query().where({ title: 'Product A' }).andWhere({ category: 'electronics' }));

        expect(result?.getTitle()).toBe('Product A');
    });

    it('testOrWhereWithVirtualColumn', async () => {
        await ensureTestData();

        expect(await all(query().where({ category: 'books' }).orWhere({ category: 'electronics' }))).toHaveLength(4);
    });

    it('testOrWhereWithMixedColumns', async () => {
        await ensureTestData();

        expect(await all(query().where({ title: 'Product A' }).orWhere({ category: 'books' }))).toHaveLength(2);
    });

    it('testOrderByVirtualColumnAsc', async () => {
        await ensureTestData();
        const results = await all(query().orderBy({ category: SortDirection.ASC }));

        expect(results).toHaveLength(4);
        expect(properties(results[0]).category).toBe('books');
    });

    it('testOrderByVirtualColumnDesc', async () => {
        await ensureTestData();
        const results = await all(query().orderBy({ category: SortDirection.DESC }));

        expect(results).toHaveLength(4);
        expect(properties(results[0]).category).toBe('electronics');
    });

    it('testOrderByMixedColumns', async () => {
        await ensureTestData();
        const results = await all(query().orderBy({ category: SortDirection.ASC, title: SortDirection.DESC }));

        expect(results).toHaveLength(4);
        expect(properties(results[0]).category).toBe('books');
        expect(properties(results[1]).category).toBe('electronics');
    });

    it('testAddOrderByVirtualColumn', async () => {
        await ensureTestData();
        const results = await all(query().orderBy({ category: SortDirection.ASC }).addOrderBy({ description: SortDirection.ASC }));

        expect(results).toHaveLength(4);
        expect(properties(results[0]).category).toBe('books');
    });

    it('testWhereOperatorFormatWithVirtualColumn', async () => {
        await ensureTestData();
        const results = await all(query().where(['like', 'description', 'First']));

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Product A');
    });

    it('testWhereBetweenWithVirtualColumn', async () => {
        await ensureTestData();

        expect(await all(query().where(['between', 'price', 10, 30]))).toHaveLength(2);
    });

    it('testWhereInWithVirtualColumn', async () => {
        await ensureTestData();

        expect(await all(query().where(['in', 'category', ['books', 'electronics']]))).toHaveLength(4);
    });

    it('testWhereAndNestedCondition', async () => {
        await ensureTestData();

        expect(await all(query().where(['and', { category: 'electronics' }, { active: true }]))).toHaveLength(2);
    });

    it('testWhereOrNestedCondition', async () => {
        await ensureTestData();

        expect(await all(query().where(['or', { category: 'books' }, { active: false }]))).toHaveLength(2);
    });

    it('testGetRealAttributesReturnsDbColumns', async () => {
        await ensureTestData();

        expect(query().getRealAttributes()).toEqual(['id', 'title', 'elasticSchemaId', '_extras']);
    });

    it('testWhereWithExpressionIsNotModified', async () => {
        await ensureTestData();
        const result = await one(query().where(new Expression('title = :title', { ':title': 'Product A' })));

        expect(result?.getTitle()).toBe('Product A');
    });

    it('testWhereWithStringConditionIsNotModified', async () => {
        await ensureTestData();
        const result = await one(query().where('title = :title', { ':title': 'Product A' }));

        expect(result?.getTitle()).toBe('Product A');
    });

    it('testComplexQueryWithVirtualColumns', async () => {
        await ensureTestData();
        const results = await all(query()
            .where({ category: 'electronics' })
            .andWhere({ active: true })
            .orderBy({ description: SortDirection.ASC }));

        expect(results).toHaveLength(2);
        expect(properties(results[0]).description).toBe('First product');
        expect(properties(results[1]).description).toBe('Fourth product');
    });

    it('testWhereWithTableDotVirtualColumn', async () => {
        await ensureTestData();
        const result = await one(query().where({ [`${MODELS}.category`]: 'books' }));

        expect(result?.getTitle()).toBe('Product C');
    });

    it('testWhereWithTableDotRealColumn', async () => {
        await ensureTestData();
        const result = await one(query().where({ [`${MODELS}.title`]: 'Product A' }));

        expect(result?.getTitle()).toBe('Product A');
    });

    it('testWhereWithDifferentTableIsIgnored', async () => {
        await ensureTestData();

        expect(await all(query().where({ title: 'Product A' }))).toHaveLength(1);
    });

    it('testIsVirtualColumnReturnsFalseForOtherTable', async () => {
        await ensureTestData();
        const elastic = query() as unknown as { isVirtualColumn(column: string): boolean };

        expect(elastic.isVirtualColumn('category')).toBe(true);
        expect(elastic.isVirtualColumn(`${MODELS}.category`)).toBe(true);
        expect(elastic.isVirtualColumn('otherTable.category')).toBe(false);
        expect(elastic.isVirtualColumn('{{%otherTable}}.category')).toBe(false);
    });

    it('testOrderByWithTableDotVirtualColumn', async () => {
        await ensureTestData();
        const results = await all(query().orderBy({ [`${MODELS}.category`]: SortDirection.ASC }));

        expect(results).toHaveLength(4);
        expect(properties(results[0]).category).toBe('books');
    });

    it('testWhereWithIntegerKeyIsNotTransformed', async () => {
        await ensureTestData();

        expect(await all(query().where(['>', 'price', 20]))).toHaveLength(2);
    });

    it('testWhereWithNullCondition', async () => {
        await ensureTestData();

        expect(await all(query().where(null))).toHaveLength(4);
    });

    it('testSetWhereWithVirtualColumn', async () => {
        await ensureTestData();
        const elastic = query().where({ category: 'electronics' });

        elastic.setWhere({ category: 'books' });

        const results = await all(elastic);

        expect(results).toHaveLength(1);
        expect(properties(results[0]).category).toBe('books');
    });

    it('testSetWhereAfterWhereWithVirtualColumn', async () => {
        await ensureTestData();
        const elastic = query().where({ active: true });

        elastic.setWhere({ category: 'electronics', active: false });

        const results = await all(elastic);

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Product B');
    });

    it('writes the SQL of the PHP, to the character', async () => {
        const sql = (elastic: TestModelQuery): string => elastic.createCommand().getRawSql();
        const formulae = (elastic: TestModelQuery, columns: string[], params: IParams): [string, IParams] => {
            const expression = elastic.buildFormulae(occurrences, columns, params);

            return [expression.toString(), expression.params];
        };
        const capture: string[] = [];

        for (const statement of measured.setup.slice(2)) {
            await connection.createCommand(statement).execute();
        }

        connection.getSchema().refresh();
        Article.table = '{{%nodeArElasticQueryArticles}}';
        Product.table = '{{%nodeArElasticQueryProducts}}';
        await new TestModel().readTableSchema();
        await new Article().readTableSchema();
        await new Product().readTableSchema();

        expect({
            real: sql(query().where({ title: 'Product A' })),
            virtual: sql(query().where({ category: 'books' })),
            mixed: sql(query().where({ category: 'electronics', title: 'Product A' })),
            severalVirtual: sql(query().where({ category: 'electronics', active: true })),
            andWhere: sql(query().where({ category: 'electronics' }).andWhere({ active: true })),
            orWhere: sql(query().where({ title: 'Product A' }).orWhere({ category: 'books' })),
            setWhere: sql(query().where({ active: true }).setWhere({ category: 'electronics', active: false })),
            like: sql(query().where(['like', 'description', 'First'])),
            notLike: sql(query().where(['not like', 'description', 'First'])),
            orLike: sql(query().where(['or like', 'description', ['First', 'Second']])),
            between: sql(query().where(['between', 'price', 10, 30])),
            notBetween: sql(query().where(['not between', 'price', 10, 30])),
            in: sql(query().where(['in', 'category', ['books', 'electronics']])),
            notIn: sql(query().where(['not in', 'category', ['books']])),
            greater: sql(query().where(['>', 'price', 20])),
            lowerOrEqual: sql(query().where(['<=', 'price', 20])),
            different: sql(query().where(['!=', 'category', 'books'])),
            equalOperator: sql(query().where(['=', 'category', 'books'])),
            upperCaseOperator: sql(query().where(['LIKE', 'description', 'First'])),
            operatorOnReal: sql(query().where(['like', 'title', 'Product'])),
            and: sql(query().where(['and', { category: 'electronics' }, { active: true }])),
            or: sql(query().where(['or', { category: 'books' }, { active: false }])),
            not: sql(query().where(['not', { category: 'books' }])),
            nested: sql(query().where(['and', ['or', { category: 'books' }, ['>', 'price', 5]], { title: 'Product A' }, 'id > 0'])),
            hashWithList: sql(query().where({ category: ['books', 'electronics'] })),
            hashWithNull: sql(query().where({ category: null })),
            tableDotVirtual: sql(query().where({ [`${MODELS}.category`]: 'books' })),
            tableDotReal: sql(query().where({ [`${MODELS}.title`]: 'Product A' })),
            otherTable: sql(query().where({ 'otherTable.category': 'books' })),
            expression: sql(query().where(new Expression('title = :title', { ':title': 'Product A' }))),
            string: sql(query().where('title = :title', { ':title': 'Product A' })),
            null: sql(query().where(null)),
            aliased: sql(query().alias('t').where({ category: 'books', title: 'Product A' })),
            aliasedOperator: sql(query().alias('t').where(['>', 'price', 20])),
            scope: sql(query().addScope(ActiveScope).scope('active')),
            article: sql(Article.query().where({ author: 'Alice' })),
            product: sql(Product.query().where({ sku: 'SKU-AAA', sid: 3 })),
            boolean: sql(Product.query().where({ inStock: false })),
            findByPk: sql(query().andWhere({ id: 5 })),
        }).toEqual(measured.steps.where);

        expect({
            virtualAsc: sql(query().orderBy({ category: SortDirection.ASC })),
            virtualDesc: sql(query().orderBy({ category: SortDirection.DESC })),
            mixed: sql(query().orderBy({ category: SortDirection.ASC, title: SortDirection.DESC })),
            addOrderBy: sql(query().orderBy({ category: SortDirection.ASC }).addOrderBy({ description: SortDirection.ASC })),
            tableDot: sql(query().orderBy({ [`${MODELS}.category`]: SortDirection.ASC })),
            string: sql(query().orderBy('category DESC')),
            expression: sql(query().orderBy(new Expression('LENGTH([[title]])'))),
            aliased: sql(query().alias('t').orderBy({ category: SortDirection.ASC, id: SortDirection.DESC })),
            article: sql(Article.query().orderBy({ rating: SortDirection.DESC })),
            whereAndOrder: sql(query().where({ category: 'electronics' }).andWhere({ active: true }).orderBy({ description: SortDirection.ASC })),
        }).toEqual(measured.steps.orderBy);

        const elastic = query() as unknown as { isVirtualColumn(column: string): boolean };

        expect(measured.steps.virtual.map(([name]) => [name, elastic.isVirtualColumn(name)])).toEqual(measured.steps.virtual);
        expect([query().getRealAttributes(), Article.query().getRealAttributes(), Product.query().getRealAttributes()]).toEqual(measured.steps.realAttributes);

        query().buildFormulae((column) => {
            capture.push(column);

            return `CHAR_LENGTH(${column})`;
        }, ['title', 'description', 'body'], {});

        expect({
            virtualOnly: formulae(query(), ['description', 'body'], { ':search': 'test' }),
            mixed: formulae(query(), ['title', 'description', 'body'], { ':search': 'test' }),
            realOnly: formulae(query(), ['title'], { ':search': 'test' }),
            aliased: formulae(query().alias('t'), ['title', 'description'], {}),
            none: formulae(query(), [], {}),
            capture,
            sql: sql(query()
                .select([`${MODELS}.[[title]]`, { relevance: query().buildFormulae(occurrences, ['title', 'description'], { ':search': 'test' }) }])
                .having(['>', 'relevance', 0])
                .orderBy({ relevance: SortDirection.DESC })),
        }).toEqual(measured.steps.formulae);
    });
});
