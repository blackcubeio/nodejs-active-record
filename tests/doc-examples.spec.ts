/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { UnknownScopeError } from '../src/active-record.errors';
import { ConnectionProvider } from '../src/connection-provider';
import { ScopeParameters } from '../src/scope-parameters';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { createTables, dropTables, type IScopableMeasure, scopableMeasure } from './support/scopable-measure';
import { TestModel, TestPreloadedModel, TestScopableQuery } from './support/test-models';
import { TestActiveScope, TestAtDateScope, TestAvailableScope, TestLanguageScope } from './support/test-scopes';

const TABLE = '{{%nodeArDocModels}}';

/**
 * `DocExamplesCest` of blackcube/active-record, case for case, on a real database: the examples of its
 * documentation.
 */
dbDescribe('DocExamplesCest', () => {
    let measured: IScopableMeasure;
    let connection: TestConnection;
    let dataInserted = false;

    const insertTestData = async (): Promise<void> => {
        const rows = [
            { title: 'Active FR', active: true, languageId: 'fr' },
            { title: 'Active EN', active: true, languageId: 'en' },
            { title: 'Inactive FR', active: false, languageId: 'fr' },
            { title: 'Inactive EN', active: false, languageId: 'en' },
            { title: 'Active No Lang', active: true, languageId: null },
        ];

        for (const row of rows) {
            const model = new TestModel();

            model.setTitle(row.title);
            model.setActive(row.active);
            model.setLanguageId(row.languageId);
            await model.save();
        }
    };

    const ensureTestData = async (): Promise<void> => {
        if (dataInserted === false) {
            await insertTestData();
            dataInserted = true;
        }
    };

    beforeAll(async () => {
        measured = await scopableMeasure();
        connection = testConnection();
        ConnectionProvider.set(connection);
        TestModel.table = TABLE;
        TestPreloadedModel.table = TABLE;
        await createTables(connection, measured.setup.doc);
    });

    afterAll(async () => {
        await dropTables(connection, measured.setup.doc);
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testScopeParametersDocExample', () => {
        const params = new ScopeParameters({ active: false });

        expect(params.value('active')).toBe(false);
        expect(params.value('missing')).toBeNull();
    });

    it('testCallDispatchDocExample', () => {
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);

        expect(query.active({ active: false })).toBe(query);
        expect(() => TestScopableQuery.create(TestModel).scope('nonExistent')).toThrow(UnknownScopeError);
    });

    it('testQualifyColumnDocExample', () => {
        expect(TestScopableQuery.create(TestModel).andWhere({ active: true }).createCommand().getRawSql()).toBe(measured.steps.doc.qualified);
        expect(TestScopableQuery.create(TestModel).alias('p').andWhere({ active: true }).createCommand().getRawSql()).toBe(measured.steps.doc.aliased);
    });

    it('testPreloadedQueryHasScopes', () => {
        const query = TestPreloadedModel.query();

        expect(query.hasScope(TestActiveScope)).toBe(true);
        expect(query.hasScope(TestLanguageScope)).toBe(true);
    });

    it('testModelQueryActiveAll', async () => {
        await ensureTestData();
        const results = await TestPreloadedModel.query().active().all() as TestPreloadedModel[];

        expect(results).toHaveLength(3);
        for (const model of results) {
            expect(model.isActive()).toBe(true);
        }
    });

    it('testModelQueryActivefalseLanguageFr', async () => {
        await ensureTestData();
        const results = await TestPreloadedModel.query().active({ active: false }).language({ languageId: 'fr' }).all() as TestPreloadedModel[];

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Inactive FR');
    });

    it('testModelQueryActivePlusManualWhere', async () => {
        await ensureTestData();
        const results = await TestPreloadedModel.query().active().andWhere(['like', 'title', 'FR']).all() as TestPreloadedModel[];

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Active FR');
    });

    it('testSharedStateBetweenScopes', () => {
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestAtDateScope).addScope(TestAvailableScope);
        query.atDate({ date: '2025-06-01' }).available();

        expect(query.getState('referenceDate')).toBe('2025-06-01');
        expect(query.getState('availableUsedDate')).toBe('2025-06-01');
    });

    it('testScopeRegistrationApi', () => {
        const query = TestScopableQuery.create(TestModel);

        expect(query.hasScope(TestActiveScope)).toBe(false);
        expect(query.addScope(TestActiveScope)).toBe(query);
        expect(query.hasScope(TestActiveScope)).toBe(true);

        query.removeScope(TestActiveScope);

        expect(query.hasScope(TestActiveScope)).toBe(false);
    });

    it('testStateApi', () => {
        const query = TestScopableQuery.create(TestModel);

        expect(query.getState('key')).toBeNull();
        expect(query.getState('key', 'default')).toBe('default');
        expect(query.setState('key', 'value')).toBe(query);
        expect(query.getState('key')).toBe('value');
    });
});
