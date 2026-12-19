/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { schemasTable } from './support/elastic/elastic-tables';
import { fixture } from './support/fixture-helper';

interface IMeasured {
    steps: {
        view: Record<string, string | false>;
    };
}

const SCHEMAS = '{{%nodeArElasticSchemaSchemas}}';

/**
 * `ElasticSchemaCest` of blackcube/active-record, case for case, on a real database; then the path of the view of a
 * schema against what the PHP gives (`php-elastic.json`). The table is created again before each case.
 */
dbDescribe('ElasticSchemaCest', () => {
    let measured: IMeasured;
    let connection: TestConnection;

    const one = async (id: number | null): Promise<ElasticSchema | null> => await ElasticSchema.query().where({ id }).one() as ElasticSchema | null;

    beforeAll(async () => {
        measured = await fixture<IMeasured>('php-elastic.json');
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
    });

    beforeEach(async () => {
        for (const sql of schemasTable(SCHEMAS)) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
    });

    afterAll(async () => {
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testCreateElasticSchema', async () => {
        const schema = new ElasticSchema();

        schema.setName('TestSchema');
        schema.setSchema(JSON.stringify({ type: 'object', properties: { title: { type: 'string' } } }));
        await schema.save();

        expect(schema.getId()).not.toBeNull();
        expect(schema.getName()).toBe('TestSchema');
    });

    it('testReadElasticSchema', async () => {
        const schema = new ElasticSchema();

        schema.setName('ReadTest');
        schema.setSchema('{"type":"object"}');
        schema.setView('custom_view');
        await schema.save();

        const found = await one(schema.getId());

        expect(found).not.toBeNull();
        expect(found?.getName()).toBe('ReadTest');
        expect(found?.getSchema()).toBe('{"type":"object"}');
        expect(found?.getView()).toBe('custom_view');
        expect(found?.getDateCreate()).not.toBeNull();
    });

    it('testUpdateElasticSchema', async () => {
        const schema = new ElasticSchema();

        schema.setName('UpdateTest');
        schema.setSchema('{"type":"object"}');
        await schema.save();

        const found = await one(schema.getId()) as ElasticSchema;

        found.setName('UpdatedName');
        await found.save();

        const updated = await one(schema.getId());

        expect(updated?.getName()).toBe('UpdatedName');
        expect(updated?.getDateUpdate()).not.toBeNull();
    });

    it('testDeleteElasticSchema', async () => {
        const schema = new ElasticSchema();

        schema.setName('DeleteTest');
        await schema.save();

        const found = await one(schema.getId()) as ElasticSchema;

        await found.delete();

        expect(await one(schema.getId())).toBeNull();
    });

    it('testGetDisplayViewWithNullBasePath', async () => {
        const schema = new ElasticSchema();

        schema.setName('TestSchema');

        expect(await schema.getDisplayView(null)).toBe(false);
    });

    it('testGetDisplayViewWithCustomView', async () => {
        const schema = new ElasticSchema();

        schema.setName('TestSchema');
        schema.setView('my_custom_view');

        expect(await schema.getDisplayView('/tmp', true)).toBe('/tmp/my_custom_view.html');
    });

    it('testGetDisplayViewFromName', async () => {
        const schema = new ElasticSchema();

        schema.setName('MyTestSchema');

        expect(await schema.getDisplayView('/tmp', true)).toBe('/tmp/my_test_schema.html');
    });

    it('testGetDisplayViewFileNotExists', async () => {
        const schema = new ElasticSchema();

        schema.setName('NonExistent');

        expect(await schema.getDisplayView('/tmp')).toBe(false);
    });

    it('testGetDisplayViewFileExists', async () => {
        const tempDir = await mkdtemp(join(tmpdir(), 'elastic_test_'));

        await writeFile(join(tempDir, 'existing_view.html'), '<!-- test -->');

        const schema = new ElasticSchema();

        schema.setName('ExistingView');

        const result = await schema.getDisplayView(tempDir);

        await rm(tempDir, { recursive: true });

        expect(result).toBe(`${tempDir}/existing_view.html`);
    });

    it('names the view of a schema as the PHP does', async () => {
        const view = async (name: string, viewName: string | null): Promise<string | false> => {
            const schema = new ElasticSchema();

            schema.setName(name);
            schema.setView(viewName);

            return await schema.getDisplayView('/base', true, '.php');
        };

        expect({
            fromName: await view('MyTestSchema', null),
            custom: await view('TestSchema', 'my_custom_view'),
            separators: await view('TestSchema', 'my-custom  view__two'),
            accents: await view('ÉtéSpécialÀVoir', null),
            accentsInView: await view('TestSchema', 'crème brûlée'),
            acronym: await view('HTMLBloc', null),
            spacesInName: await view('Hero Bloc', null),
            emptyView: await view('KeptName', ''),
            lowerCase: await view('already_lower', null),
        }).toEqual(measured.steps.view);
    });
});
