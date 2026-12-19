/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Expression, type IParams, SortDirection } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '../src/connection-provider';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { createTables, dropTables, type IScopableMeasure, scopableMeasure } from './support/scopable-measure';
import { TestModel, TestScopableQuery } from './support/test-models';

const TABLE = '{{%nodeArFormulaeModels}}';

/**
 * How many times `:search` is found in a column.
 */
function occurrences(column: string): string {
    return `(CHAR_LENGTH(LOWER(COALESCE(${column}, ''))) `
        + `- CHAR_LENGTH(REPLACE(LOWER(COALESCE(${column}, '')), LOWER(:search), ''))) `
        + '/ CHAR_LENGTH(:search)';
}

/**
 * `BuildFormulaeCest` of blackcube/active-record, case for case, on a real database; then the expressions against
 * what the PHP writes (`php-scopable.json`).
 */
dbDescribe('BuildFormulaeCest', () => {
    let measured: IScopableMeasure;
    let connection: TestConnection;
    let dataInserted = false;

    const query = (): TestScopableQuery<TestModel> => TestScopableQuery.create(TestModel);

    const insert = async (title: string, active: boolean, languageId: string): Promise<void> => {
        const command = await connection.createCommand().insert(TABLE, { title, active, languageId });

        await command.execute();
    };

    const ensureTestData = async (): Promise<void> => {
        if (dataInserted === false) {
            await insert('hello world hello', true, 'fr');
            await insert('hello hello hello hello', false, 'en');
            await insert('no match here', true, 'en');
            dataInserted = true;
        }
    };

    const byRelevance = async (relevant: TestScopableQuery<TestModel>, relevance: Expression): Promise<TestModel[]> => await relevant
        .addSelect([`${TABLE}.*`, { relevance }])
        .having(['>', 'relevance', 0])
        .orderBy({ relevance: SortDirection.DESC })
        .all() as TestModel[];

    beforeAll(async () => {
        measured = await scopableMeasure();
        connection = testConnection();
        ConnectionProvider.set(connection);
        TestModel.table = TABLE;
        await createTables(connection, measured.setup.formulae);
    });

    afterAll(async () => {
        await dropTables(connection, measured.setup.formulae);
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testBuildFormulaeReturnsExpression', async () => {
        await ensureTestData();

        expect(query().buildFormulae(occurrences, ['title'], { ':search': 'hello' })).toBeInstanceOf(Expression);
    });

    it('testBuildFormulaeCountsOccurrences', async () => {
        await ensureTestData();
        const relevant = query();
        const results = await byRelevance(relevant, relevant.buildFormulae(occurrences, ['title'], { ':search': 'hello' }));

        expect(results).toHaveLength(2);
        expect(results[0].getTitle()).toBe('hello hello hello hello');
        expect(results[1].getTitle()).toBe('hello world hello');
    });

    it('testBuildFormulaeNoMatchReturnsEmpty', async () => {
        await ensureTestData();
        const relevant = query();
        const results = await byRelevance(relevant, relevant.buildFormulae(occurrences, ['title'], { ':search': 'nonexistent' }));

        expect(results).toHaveLength(0);
    });

    it('testBuildFormulaeMultipleColumns', async () => {
        await connection.createCommand().delete(TABLE).execute();
        await insert('ab test', true, 'ab ab end');
        await insert('ab ab test', false, 'en');
        await insert('nothing', true, 'fr');

        const relevant = query();
        const results = await byRelevance(relevant, relevant.buildFormulae(occurrences, ['title', 'languageId'], { ':search': 'ab' }));

        expect(results).toHaveLength(2);
        expect(results[0].getTitle()).toBe('ab test');
        expect(results[1].getTitle()).toBe('ab ab test');
    });

    it('testBuildFormulaeQualifiesColumns', () => {
        const capture: string[] = [];
        const spy = (column: string): string => {
            capture.push(column);

            return `CHAR_LENGTH(${column})`;
        };

        query().buildFormulae(spy, ['title', 'languageId'], {});

        expect(capture).toEqual([`${TABLE}.[[title]]`, `${TABLE}.[[languageId]]`]);
    });

    it('testBuildFormulaeWithAliasQualifies', () => {
        const capture: string[] = [];
        const spy = (column: string): string => {
            capture.push(column);

            return `CHAR_LENGTH(${column})`;
        };
        const aliased = query();

        aliased.alias('t');
        aliased.buildFormulae(spy, ['title'], {});

        expect(capture).toEqual(['t.[[title]]']);
    });

    it('writes the expressions of the PHP, to the character', () => {
        const formulae = (built: TestScopableQuery<TestModel>, columns: string[], params: IParams): [string, IParams] => {
            const expression = built.buildFormulae(occurrences, columns, params);

            return [expression.toString(), expression.params];
        };
        const relevance = query().buildFormulae(occurrences, ['title'], { ':search': 'hello' });

        expect({
            one: formulae(query(), ['title'], { ':search': 'hello' }),
            two: formulae(query(), ['title', 'languageId'], { ':search': 'ab' }),
            aliased: formulae(query().alias('t'), ['title'], {}),
            none: formulae(query(), [], {}),
            sql: query()
                .addSelect([`${TABLE}.*`, { relevance }])
                .having(['>', 'relevance', 0])
                .orderBy({ relevance: SortDirection.DESC })
                .createCommand()
                .getRawSql(),
        }).toEqual(measured.steps.formulae);
    });
});
