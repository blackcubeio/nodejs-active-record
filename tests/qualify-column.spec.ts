/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Expression } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '../src/connection-provider';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { createTables, dropTables, type IScopableMeasure, scopableMeasure } from './support/scopable-measure';
import { TestModel, TestScopableQuery } from './support/test-models';
import { TestActiveScope } from './support/test-scopes';

const TABLE = '{{%nodeArQualifyModels}}';

const JOINED = '{{%nodeArQualifyJoinModels}}';

/**
 * `QualifyColumnCest` of blackcube/active-record, case for case, on a real database; then the SQL of the qualified
 * conditions against what the PHP writes, to the character (`php-scopable.json`).
 */
dbDescribe('QualifyColumnCest', () => {
    let measured: IScopableMeasure;
    let connection: TestConnection;
    let dataInserted = false;

    const query = (): TestScopableQuery<TestModel> => TestScopableQuery.create(TestModel);

    const sql = (qualified: TestScopableQuery<TestModel>): string => qualified.createCommand().getRawSql();

    const insertTestData = async (): Promise<void> => {
        const models = [
            { title: 'Model A', active: true, languageId: 'fr' },
            { title: 'Model B', active: false, languageId: 'en' },
            { title: 'Model C', active: true, languageId: 'en' },
        ];
        const joined = [
            { testModelId: 1, label: 'Join A1', active: true },
            { testModelId: 1, label: 'Join A2', active: false },
            { testModelId: 2, label: 'Join B1', active: true },
            { testModelId: 3, label: 'Join C1', active: true },
        ];

        for (const row of models) {
            const command = await connection.createCommand().insert(TABLE, row);

            await command.execute();
        }
        for (const row of joined) {
            const command = await connection.createCommand().insert(JOINED, row);

            await command.execute();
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
        await createTables(connection, measured.setup.qualify);
    });

    afterAll(async () => {
        await dropTables(connection, measured.setup.qualify);
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testHashConditionQualified', async () => {
        await ensureTestData();
        const results = await query().andWhere({ active: true }).all();

        expect(results).toHaveLength(2);
        expect(sql(query().andWhere({ active: true }))).toBe(measured.steps.qualify.hash);
    });

    it('testOperatorConditionQualified', () => {
        expect(sql(query().andWhere(['like', 'title', 'Model']))).toBe(measured.steps.qualify.operator);
    });

    it('testAlreadyQualifiedNotDoubled', () => {
        expect(sql(query().andWhere({ [`${TABLE}.[[active]]`]: true }))).toBe(measured.steps.qualify.alreadyQualified);
    });

    it('testNestedAndOrConditionsQualified', () => {
        expect(sql(query().andWhere(['or', { active: true }, { languageId: 'fr' }]))).toBe(measured.steps.qualify.nestedOr);
    });

    it('testAliasChangesQualifier', () => {
        expect(sql(query().alias('t').andWhere({ active: true }))).toBe(measured.steps.qualify.alias);
    });

    it('testJoinQualificationPreventsAmbiguity', async () => {
        await ensureTestData();
        const joined = query();

        joined.innerJoin(JOINED, `${JOINED}.[[testModelId]] = ${TABLE}.[[id]]`);
        joined.addScope(TestActiveScope);

        expect(await joined.active().all()).toHaveLength(2);
    });

    it('testWhereQualifies', () => {
        expect(sql(query().where({ active: true }))).toBe(measured.steps.qualify.where);
    });

    it('testOrWhereQualifies', () => {
        expect(sql(query().andWhere({ active: true }).orWhere({ languageId: 'fr' }))).toBe(measured.steps.qualify.orWhere);
    });

    it('testScopeThroughQualifiedQuery', async () => {
        await ensureTestData();
        const scoped = query();

        scoped.addScope(TestActiveScope);
        const results = await scoped.active({ active: true }).all() as TestModel[];

        expect(results).toHaveLength(2);
        for (const model of results) {
            expect(model.isActive()).toBe(true);
        }
    });

    it('testScopeWithAliasedQuery', async () => {
        await ensureTestData();
        const scoped = query();

        scoped.alias('t');
        scoped.addScope(TestActiveScope);
        const results = await scoped.active({ active: false }).all() as TestModel[];

        expect(results).toHaveLength(1);
        expect(results[0].isActive()).toBe(false);
    });

    it('writes the SQL of the PHP, to the character', () => {
        expect({
            hash: sql(query().andWhere({ active: true })),
            operator: sql(query().andWhere(['like', 'title', 'Model'])),
            alreadyQualified: sql(query().andWhere({ [`${TABLE}.[[active]]`]: true })),
            nestedOr: sql(query().andWhere(['or', { active: true }, { languageId: 'fr' }])),
            alias: sql(query().alias('t').andWhere({ active: true })),
            where: sql(query().where({ active: true })),
            orWhere: sql(query().andWhere({ active: true }).orWhere({ languageId: 'fr' })),
            not: sql(query().andWhere(['not', { active: true }])),
            nestedAnd: sql(query().andWhere(['and', ['or', { active: true }, ['>', 'id', 1]], 'title IS NOT NULL'])),
            upperCaseOperator: sql(query().andWhere(['OR', { active: true }, { languageId: 'fr' }])),
            string: sql(query().andWhere('active = 1')),
            expression: sql(query().andWhere(new Expression('[[active]] = 1'))),
            function: sql(query().andWhere(['like', 'LOWER(title)', 'm'])),
            dotted: sql(query().andWhere({ 'x.active': true })),
            bracketed: sql(query().andWhere({ '[[active]]': true })),
            between: sql(query().andWhere(['between', 'id', 1, 3])),
            in: sql(query().andWhere({ id: [1, 2] })),
            severalColumns: sql(query().andWhere({ active: true, languageId: 'fr', 'x.title': 'a' })),
            fromAlias: sql(query().from({ m: TABLE }).andWhere({ active: true })),
            aliasAfterCondition: sql(query().andWhere({ active: true }).alias('t').andWhere({ title: 'x' })),
            fromAfterCondition: sql(query().andWhere({ active: true }).from({ z: TABLE }).andWhere({ title: 'x' })),
            scope: sql(query().addScope(TestActiveScope).active()),
            scopeAliased: sql(query().alias('t').addScope(TestActiveScope).active({ active: false })),
            scopeJoined: sql(query().innerJoin(JOINED, `${JOINED}.[[testModelId]] = ${TABLE}.[[id]]`).addScope(TestActiveScope).active()),
        }).toEqual(measured.steps.qualify);
    });
});
