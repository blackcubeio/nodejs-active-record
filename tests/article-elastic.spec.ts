/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import { ElasticRulesManager } from '../src/elastic/validator/elastic-rules-manager';
import { RuleType } from '../src/elastic/validator/rule.enums';
import type { IRule } from '../src/elastic/validator/rule.interfaces';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { Article, properties } from './support/elastic/elastic-models';
import { integrationTable, schemasTable } from './support/elastic/elastic-tables';

const SCHEMAS = '{{%nodeArElasticArticleSchemas}}';

const ARTICLES = '{{%nodeArElasticArticles}}';

/**
 * The rules of the schema of the articles, as the PHP gives them (`php-elastic-rules.json`, `article`).
 */
const RULES: IRule[] = [
    { property: 'author', rule: RuleType.REQUIRED },
    { property: 'author', rule: RuleType.STRING, skipOnEmpty: false },
    { property: 'author', rule: RuleType.LENGTH, min: 2, max: null, exactly: null, skipOnEmpty: false },
    { property: 'rating', rule: RuleType.INTEGER, min: 1, max: 5, skipOnEmpty: true },
];

/**
 * `ElasticIntegration/ArticleElasticCest` of blackcube/active-record, case for case, on a real database: a model
 * whose JSON column is named `_data`. A case that validates the values of a model in the PHP holds here what the
 * validation is given: the rules of the model and its values. The tables are created again and the schemas dropped
 * before each case.
 */
dbDescribe('ArticleElasticCest', () => {
    let connection: TestConnection;
    let schemaId: number;

    const ensureTestData = async (): Promise<void> => {
        const schema = new ElasticSchema();

        schema.setName('article-meta');
        schema.setSchema(JSON.stringify({
            type: 'object',
            properties: {
                author: { type: 'string', minLength: 2 },
                rating: { type: 'integer', minimum: 1, maximum: 5 },
            },
            required: ['author'],
        }));
        await schema.save();
        schemaId = schema.getId() as number;
        await ElasticSchemaCache.preloadAllSchemas();
    };

    const article = (title: string, author: string | null = null, rating: number | null = null): Article => {
        const created = new Article();

        created.setTitle(title);
        properties(created).elasticSchemaId = schemaId;

        if (author !== null) {
            properties(created).author = author;
        }
        if (rating !== null) {
            properties(created).rating = rating;
        }

        return created;
    };

    const one = async (id: number | null): Promise<Article> => await Article.query().where({ id }).one() as Article;

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
        Article.table = ARTICLES;
    });

    beforeEach(async () => {
        const [drop, create] = integrationTable(ARTICLES, SCHEMAS, ['title', 'elasticSchemaId', '_data']);

        for (const sql of [drop, ...schemasTable(SCHEMAS), create]) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        await Article.clearSchemaCache();
    });

    afterAll(async () => {
        await connection.createCommand(`DROP TABLE IF EXISTS ${ARTICLES}`).execute();
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testCreateArticleWithElasticProperties', async () => {
        await ensureTestData();
        const created = article('Test Article', 'John Doe', 4);

        await created.insert();

        const loaded = await one(created.getId());

        expect(loaded.getTitle()).toBe('Test Article');
        expect(properties(loaded).author).toBe('John Doe');
        expect(properties(loaded).rating).toBe(4);
    });

    it('testCreateArticleWithOnlyRequiredProperty', async () => {
        await ensureTestData();
        const created = article('Minimal Article', 'Jane Doe');

        await created.insert();

        const loaded = await one(created.getId());

        expect(properties(loaded).author).toBe('Jane Doe');
        expect(properties(loaded).rating).toBeNull();
    });

    it('testUpdateElasticProperty', async () => {
        await ensureTestData();
        const created = article('Update Test', 'Original Author', 3);

        await created.insert();

        const loaded = await one(created.getId());

        properties(loaded).author = 'Updated Author';
        properties(loaded).rating = 5;
        await loaded.update();

        const reloaded = await one(created.getId());

        expect(properties(reloaded).author).toBe('Updated Author');
        expect(properties(reloaded).rating).toBe(5);
    });

    it('testValidationPassesWithValidData', async () => {
        await ensureTestData();
        const created = article('Valid Article', 'Valid Author', 5);

        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ author: 'Valid Author', rating: 5 });
    });

    it('testValidationFailsWithInvalidRating', async () => {
        await ensureTestData();
        const created = article('Invalid Rating Article', 'Author', 10);

        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ author: 'Author', rating: 10 });
    });

    it('testValidationFailsWithMissingRequiredAuthor', async () => {
        await ensureTestData();
        const created = article('No Author Article');

        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ author: null, rating: null });
    });

    it('testQueryWhereOnVirtualColumn', async () => {
        await ensureTestData();
        await article('Article 1', 'Alice').insert();
        await article('Article 2', 'Bob').insert();

        const results = await Article.query().where({ author: 'Alice' }).all() as Article[];

        expect(results).toHaveLength(1);
        expect(properties(results[0]).author).toBe('Alice');
    });

    it('testQueryOrderByVirtualColumn', async () => {
        await ensureTestData();
        await article('Low Rating', 'Author 1', 2).insert();
        await article('High Rating', 'Author 2', 5).insert();

        const results = await Article.query().orderBy({ rating: SortDirection.DESC }).all() as Article[];

        expect(results).toHaveLength(2);
        expect(properties(results[0]).rating).toBe(5);
        expect(properties(results[1]).rating).toBe(2);
    });

    it('testElasticColumnNameIsData', async () => {
        await ensureTestData();

        expect(new Article().elasticColumn()).toBe('_data');
    });
});
