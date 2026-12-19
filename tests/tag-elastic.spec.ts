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
import { properties, Tag } from './support/elastic/elastic-models';
import { integrationTable, schemasTable } from './support/elastic/elastic-tables';

const SCHEMAS = '{{%nodeArElasticTagSchemas}}';

const TAGS = '{{%nodeArElasticTags}}';

/**
 * The rules of the schema of the tags, as the PHP gives them (`php-elastic-rules.json`, `tag`).
 */
const RULES: IRule[] = [
    { property: 'color', rule: RuleType.REQUIRED },
    { property: 'color', rule: RuleType.STRING, skipOnEmpty: false },
    { property: 'color', rule: RuleType.REGEX, pattern: '^#[0-9a-fA-F]{6}$', skipOnEmpty: false },
    { property: 'description', rule: RuleType.STRING, skipOnEmpty: true },
];

/**
 * `ElasticIntegration/TagElasticCest` of blackcube/active-record, case for case, on a real database: a model with
 * the default names of its two columns. A case that validates the values of a model in the PHP holds here what the
 * validation is given: the rules of the model and its values. The tables are created again and the schemas dropped
 * before each case.
 */
dbDescribe('TagElasticCest', () => {
    let connection: TestConnection;
    let schemaId: number;

    const ensureTestData = async (): Promise<void> => {
        const schema = new ElasticSchema();

        schema.setName('tagging');
        schema.setSchema(JSON.stringify({
            type: 'object',
            properties: {
                color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                description: { type: 'string' },
            },
            required: ['color'],
        }));
        await schema.save();
        schemaId = schema.getId() as number;
        await ElasticSchemaCache.preloadAllSchemas();
    };

    const tag = async (name: string, color: string | null = null, description: string | null = null): Promise<Tag> => {
        const created = new Tag();

        created.setName(name);

        if (color !== null) {
            properties(created).elasticSchemaId = schemaId;
            properties(created).color = color;
        }
        if (description !== null) {
            properties(created).description = description;
        }

        await created.insert();

        return created;
    };

    const one = async (id: number | null): Promise<Tag> => await Tag.query().where({ id }).one() as Tag;

    const colors = (tags: Tag[]): unknown[] => tags.map((found) => properties(found).color);

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
        Tag.table = TAGS;
    });

    beforeEach(async () => {
        const [drop, create] = integrationTable(TAGS, SCHEMAS, ['name', 'elasticSchemaId', '_extras']);

        for (const sql of [drop, ...schemasTable(SCHEMAS), create]) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        await Tag.clearSchemaCache();
    });

    afterAll(async () => {
        await connection.createCommand(`DROP TABLE IF EXISTS ${TAGS}`).execute();
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testTagsTableExists', async () => {
        await ensureTestData();
        const tableSchema = await connection.getTableSchema(TAGS);

        expect(tableSchema).not.toBeNull();
        expect(tableSchema?.getColumnNames()).toEqual(['id', 'name', 'elasticSchemaId', '_extras']);
    });

    it('testElasticSchemaWasCreated', async () => {
        await ensureTestData();
        const schema = await ElasticSchema.query().where({ name: 'tagging' }).one() as ElasticSchema | null;
        const decoded = JSON.parse(schema?.getSchema() ?? '{}') as { properties: Record<string, unknown>; required: string[] };

        expect(schema?.getName()).toBe('tagging');
        expect(Object.keys(decoded.properties)).toEqual(['color', 'description']);
        expect(decoded.required).toContain('color');
    });

    it('testCreateTagWithoutElastic', async () => {
        await ensureTestData();
        const created = await tag('Simple Tag');

        expect(created.getId()).not.toBeNull();
        expect((await one(created.getId())).getName()).toBe('Simple Tag');
    });

    it('testCreateTagWithElasticProperties', async () => {
        await ensureTestData();
        const created = await tag('Colored Tag', '#ff5733', 'A beautiful orange color');
        const loaded = await one(created.getId());

        expect(loaded.getName()).toBe('Colored Tag');
        expect(properties(loaded).elasticSchemaId).toBe(schemaId);
        expect(properties(loaded).color).toBe('#ff5733');
        expect(properties(loaded).description).toBe('A beautiful orange color');
    });

    it('testCreateTagWithOnlyRequiredElasticProperty', async () => {
        await ensureTestData();
        const created = await tag('Minimal Tag', '#00ff00');
        const loaded = await one(created.getId());

        expect(properties(loaded).color).toBe('#00ff00');
        expect(properties(loaded).description).toBeNull();
    });

    it('testValidationPassesWithValidColor', async () => {
        await ensureTestData();
        const created = await tag('Valid Tag', '#abc123');
        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ color: '#abc123', description: null });
    });

    it('testValidationFailsWithInvalidColorFormat', async () => {
        await ensureTestData();
        const created = await tag('Invalid Color Tag', 'not-a-color');
        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ color: 'not-a-color', description: null });
    });

    it('testValidationFailsWithMissingRequiredColor', async () => {
        await ensureTestData();
        const created = new Tag();

        created.setName('No Color Tag');
        properties(created).elasticSchemaId = schemaId;
        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ color: null, description: null });
    });

    it('testValidationFailsWithEmptyColor', async () => {
        await ensureTestData();
        const created = await tag('Empty Color Tag', '');
        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ color: '', description: null });
    });

    it('testUpdateElasticProperty', async () => {
        await ensureTestData();
        const created = await tag('Updatable Tag', '#111111');
        const loaded = await one(created.getId());

        properties(loaded).color = '#222222';
        properties(loaded).description = 'Updated description';
        await loaded.update();

        const reloaded = await one(created.getId());

        expect(properties(reloaded).color).toBe('#222222');
        expect(properties(reloaded).description).toBe('Updated description');
    });

    it('testUpdateElasticPropertyToInvalidValueFailsValidation', async () => {
        await ensureTestData();
        const created = await tag('Will Be Invalid', '#ffffff');
        const loaded = await one(created.getId());

        properties(loaded).color = 'invalid';
        await loaded.update();

        const reloaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(reloaded)).toEqual(RULES);
        expect(reloaded.getElasticValues()).toEqual({ color: 'invalid', description: null });
    });

    it('testQueryAllTags', async () => {
        await ensureTestData();
        await tag('Red Tag', '#ff0000');
        await tag('Green Tag', '#00ff00');
        await tag('Blue Tag', '#0000ff', 'Blue is cool');

        const tags = await Tag.query().all() as Tag[];

        expect(tags).toHaveLength(3);
        expect(colors(tags)).toEqual(expect.arrayContaining(['#ff0000', '#00ff00', '#0000ff']));
    });

    it('testWhereWithVirtualColumn', async () => {
        await ensureTestData();
        await tag('Red Tag', '#ff0000');
        await tag('Green Tag', '#00ff00');
        await tag('Another Red Tag', '#ff0000');

        const redTags = await Tag.query().where({ color: '#ff0000' }).all() as Tag[];

        expect(colors(redTags)).toEqual(['#ff0000', '#ff0000']);
    });

    it('testAndWhereWithVirtualColumn', async () => {
        await ensureTestData();
        await tag('Red Tag', '#ff0000', 'Primary color');
        await tag('Green Tag', '#00ff00', 'Primary color');
        await tag('Dark Red Tag', '#ff0000', 'Dark shade');

        const tags = await Tag.query().where({ color: '#ff0000' }).andWhere({ description: 'Primary color' }).all() as Tag[];

        expect(tags).toHaveLength(1);
        expect(tags[0].getName()).toBe('Red Tag');
    });

    it('testOrWhereWithVirtualColumn', async () => {
        await ensureTestData();
        await tag('Red Tag', '#ff0000');
        await tag('Green Tag', '#00ff00');
        await tag('Blue Tag', '#0000ff');

        const tags = await Tag.query().where({ color: '#ff0000' }).orWhere({ color: '#0000ff' }).all() as Tag[];

        expect(tags).toHaveLength(2);
        expect(colors(tags)).toEqual(expect.arrayContaining(['#ff0000', '#0000ff']));
    });

    it('testOrderByVirtualColumnAsc', async () => {
        await ensureTestData();
        await tag('Tag C', '#cc0000');
        await tag('Tag A', '#aa0000');
        await tag('Tag B', '#bb0000');

        const tags = await Tag.query().orderBy({ color: SortDirection.ASC }).all() as Tag[];

        expect(colors(tags)).toEqual(['#aa0000', '#bb0000', '#cc0000']);
    });

    it('testOrderByVirtualColumnDesc', async () => {
        await ensureTestData();
        await tag('Tag C', '#cc0000');
        await tag('Tag A', '#aa0000');
        await tag('Tag B', '#bb0000');

        const tags = await Tag.query().orderBy({ color: SortDirection.DESC }).all() as Tag[];

        expect(colors(tags)).toEqual(['#cc0000', '#bb0000', '#aa0000']);
    });

    it('testWhereWithMixedColumns', async () => {
        await ensureTestData();
        await tag('Red Tag', '#ff0000');
        await tag('Green Tag', '#00ff00');
        await tag('Red Tag', '#00ff00');

        const tags = await Tag.query().where({ name: 'Red Tag', color: '#ff0000' }).all() as Tag[];

        expect(tags).toHaveLength(1);
        expect(tags[0].getName()).toBe('Red Tag');
        expect(properties(tags[0]).color).toBe('#ff0000');
    });

    it('testOrderByMixedColumns', async () => {
        await ensureTestData();
        await tag('Alpha', '#bb0000');
        await tag('Beta', '#aa0000');
        await tag('Alpha', '#aa0000');

        const tags = await Tag.query().orderBy({ name: SortDirection.ASC, color: SortDirection.ASC }).all() as Tag[];

        expect(tags.map((found) => [found.getName(), properties(found).color])).toEqual([
            ['Alpha', '#aa0000'],
            ['Alpha', '#bb0000'],
            ['Beta', '#aa0000'],
        ]);
    });

    it('testWhereLikeWithVirtualColumn', async () => {
        await ensureTestData();
        await tag('Tag 1', '#ff0000', 'A beautiful red color');
        await tag('Tag 2', '#00ff00', 'A beautiful green color');
        await tag('Tag 3', '#0000ff', 'Just blue');

        expect(await Tag.query().where(['like', 'description', 'beautiful']).all()).toHaveLength(2);
    });

    it('testWhereComparisonWithVirtualColumn', async () => {
        await ensureTestData();
        await tag('Tag A', '#aa0000');
        await tag('Tag B', '#bb0000');
        await tag('Tag C', '#cc0000');

        const tags = await Tag.query().where(['>', 'color', '#aa0000']).all() as Tag[];

        expect(tags).toHaveLength(2);
        expect(colors(tags)).toEqual(expect.arrayContaining(['#bb0000', '#cc0000']));
    });

    it('testColorPatternValidation', async () => {
        await ensureTestData();
        const manager = new ElasticRulesManager();
        const created = new Tag();
        const validColors = ['#000000', '#ffffff', '#AABBCC', '#123abc', '#AbCdEf'];
        const invalidColors = ['#fff', '#gggggg', 'ffffff', '#1234567', 'red', '#12345'];

        created.setName('Pattern Test');
        properties(created).elasticSchemaId = schemaId;

        for (const color of [...validColors, ...invalidColors]) {
            properties(created).color = color;

            expect(manager.getRules(created)).toEqual(RULES);
            expect(created.getElasticValues()).toEqual({ color, description: null });
        }
    });
});
