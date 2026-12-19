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
import { TestModel, TestScopableQuery } from './support/test-models';
import { TestActiveScope, TestLanguageScope, TestStateScope } from './support/test-scopes';

/**
 * The error a call raises, under the name it has in the PHP, and its message.
 */
function failure(call: () => unknown): string[] {
    let raised = ['none'];

    try {
        call();
    } catch (error: unknown) {
        raised = error instanceof UnknownScopeError ? ['BadMethodCallException', error.message] : ['unknown'];
    }

    return raised;
}

/**
 * `ScopeCest` of blackcube/active-record, case for case, on a real database; then the SQL and the errors of the
 * scopes against what the PHP writes (`php-scopable.json`).
 */
dbDescribe('ScopeCest', () => {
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
        TestModel.table = '{{%nodeArScopeModels}}';
        await createTables(connection, measured.setup.scope);
    });

    afterAll(async () => {
        await dropTables(connection, measured.setup.scope);
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testScopeParametersReturnsValue', () => {
        const params = new ScopeParameters({ active: true, languageId: 'fr' });

        expect(params.value('active')).toBe(true);
        expect(params.value('languageId')).toBe('fr');
    });

    it('testScopeParametersReturnsNullForMissing', () => {
        const params = new ScopeParameters({ active: true });

        expect(params.value('languageId')).toBeNull();
    });

    it('testScopeParametersEmptyArray', () => {
        const params = new ScopeParameters({});

        expect(params.value('anything')).toBeNull();
    });

    it('testAddScope', () => {
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);

        expect(query.hasScope(TestActiveScope)).toBe(true);
    });

    it('testRemoveScope', () => {
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);
        query.removeScope(TestActiveScope);

        expect(query.hasScope(TestActiveScope)).toBe(false);
    });

    it('testHasScopeReturnsFalseWhenNotRegistered', () => {
        const query = TestScopableQuery.create(TestModel);

        expect(query.hasScope(TestActiveScope)).toBe(false);
    });

    it('testAddScopeChaining', () => {
        const query = TestScopableQuery.create(TestModel);
        const result = query.addScope(TestActiveScope).addScope(TestLanguageScope);

        expect(query.hasScope(TestActiveScope)).toBe(true);
        expect(query.hasScope(TestLanguageScope)).toBe(true);
        expect(result).toBe(query);
    });

    it('testCallUnknownScopeThrows', () => {
        const query = TestScopableQuery.create(TestModel);

        expect(() => query.scope('nonExistent')).toThrow(UnknownScopeError);
    });

    it('testCallReturnsQueryForChaining', () => {
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);

        expect(query.active({ active: true })).toBe(query);
    });

    it('testSetStateGetState', () => {
        const query = TestScopableQuery.create(TestModel);

        query.setState('myKey', 'myValue');

        expect(query.getState('myKey')).toBe('myValue');
    });

    it('testGetStateDefault', () => {
        const query = TestScopableQuery.create(TestModel);

        expect(query.getState('missing', 'fallback')).toBe('fallback');
        expect(query.getState('missing')).toBeNull();
    });

    it('testStateScopeWritesState', () => {
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestStateScope);
        query.withState({ key: 'referenceDate', val: '2025-06-01' });

        expect(query.getState('referenceDate')).toBe('2025-06-01');
    });

    it('testActiveScopeDefaultFiltersActive', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);
        const results = await query.active().all() as TestModel[];

        expect(results).toHaveLength(3);
        for (const model of results) {
            expect(model.isActive()).toBe(true);
        }
    });

    it('testActiveScopeFilterInactive', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);
        const results = await query.active({ active: false }).all() as TestModel[];

        expect(results).toHaveLength(2);
        for (const model of results) {
            expect(model.isActive()).toBe(false);
        }
    });

    it('testLanguageScopeFiltersFr', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestLanguageScope);
        const results = await query.language({ languageId: 'fr' }).all() as TestModel[];

        expect(results).toHaveLength(2);
        for (const model of results) {
            expect(model.getLanguageId()).toBe('fr');
        }
    });

    it('testLanguageScopeFiltersEn', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestLanguageScope);
        const results = await query.language({ languageId: 'en' }).all() as TestModel[];

        expect(results).toHaveLength(2);
        for (const model of results) {
            expect(model.getLanguageId()).toBe('en');
        }
    });

    it('testLanguageScopeNoParamSkips', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestLanguageScope);
        const results = await query.language().all() as TestModel[];

        expect(results).toHaveLength(5);
    });

    it('testChainedActiveAndLanguage', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope).addScope(TestLanguageScope);
        const results = await query.active().language({ languageId: 'fr' }).all() as TestModel[];

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Active FR');
    });

    it('testChainedInactiveAndLanguage', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope).addScope(TestLanguageScope);
        const results = await query.active({ active: false }).language({ languageId: 'en' }).all() as TestModel[];

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Inactive EN');
    });

    it('testScopeWithManualWhere', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);
        const results = await query.active().andWhere(['like', 'title', 'FR']).all() as TestModel[];

        expect(results).toHaveLength(1);
        expect(results[0].getTitle()).toBe('Active FR');
    });

    it('testScopeWithOne', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope).addScope(TestLanguageScope);
        const model = await query.active({ active: false }).language({ languageId: 'fr' }).one() as TestModel | null;

        expect(model).not.toBeNull();
        expect(model?.getTitle()).toBe('Inactive FR');
    });

    it('testScopeWithCount', async () => {
        await ensureTestData();
        const query = TestScopableQuery.create(TestModel);

        query.addScope(TestActiveScope);

        expect(await query.active().count()).toBe(3);
    });

    it('writes the SQL and the errors of the PHP', () => {
        const query = (): TestScopableQuery<TestModel> => TestScopableQuery.create(TestModel);
        const sql = (scoped: TestScopableQuery<TestModel>): string => scoped.createCommand().getRawSql();

        expect({
            unknown: failure(() => query().scope('nonExistent')),
            removed: failure(() => query().addScope(TestActiveScope).removeScope(TestActiveScope).active()),
            active: sql(query().addScope(TestActiveScope).active()),
            inactive: sql(query().addScope(TestActiveScope).active({ active: false })),
            withWhere: sql(query().addScope(TestActiveScope).active().andWhere(['like', 'title', 'FR'])),
        }).toEqual(measured.steps.scope);
    });
});
