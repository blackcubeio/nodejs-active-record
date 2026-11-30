/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import { ElasticRulesManager } from '../src/elastic/validator/elastic-rules-manager';
import { RuleType } from '../src/elastic/validator/rule.enums';
import type { IRule } from '../src/elastic/validator/rule.interfaces';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { properties, TestModel } from './support/elastic/elastic-models';
import { modelsTable, schemasTable } from './support/elastic/elastic-tables';
import { fixture } from './support/fixture-helper';

const SCHEMAS = '{{%nodeArElasticRulesSchemas}}';

const MODELS = '{{%nodeArElasticRulesModels}}';

/**
 * What the PHP gives for a schema: whether it reads it, the class of what it throws, and the rules of each property
 * as `yiisoft/validator` describes them.
 */
interface IMeasure {
    schema: string;
    read: boolean;
    failure?: string;
    rules?: Record<string, unknown>[][];
}

/**
 * A rule as the PHP describes its own: `isIdnEnabled()` for `idn`, `isIpv4Allowed()` and `isIpv6Allowed()` for
 * `version`, the pattern between its two `/`.
 */
function described(rule: IRule): Record<string, unknown> {
    let description: Record<string, unknown> = { ...rule };

    if (rule.rule === RuleType.EMAIL) {
        const { idn, ...others } = rule;

        description = { ...others, enableIdn: idn };
    } else if (rule.rule === RuleType.IP) {
        const { version, ...others } = rule;

        description = { ...others, allowIpv4: version === 4, allowIpv6: version === 6 };
    } else if (rule.rule === RuleType.REGEX) {
        description = { ...rule, pattern: `/${rule.pattern.replace(/\//g, '\\/')}/` };
    }

    return description;
}

/**
 * `ElasticValidator/ElasticRulesManagerCest` of blackcube/active-record, case for case, on a real database, then
 * the rules of the schemas measured on the PHP. The tables are created again and the schemas dropped before each
 * case.
 *
 * A case that validates the values of a model in the PHP holds here what the validation is given: the rules of the
 * model and its values. The package of the framework applies the ones to the others.
 */
dbDescribe('ElasticRulesManagerCest', () => {
    let connection: TestConnection;
    let schemaId: number;

    const RULES: IRule[] = [
        { property: 'name', rule: RuleType.REQUIRED },
        { property: 'name', rule: RuleType.STRING, skipOnEmpty: false },
        { property: 'email', rule: RuleType.REQUIRED },
        { property: 'email', rule: RuleType.EMAIL, idn: false, skipOnEmpty: false },
        { property: 'age', rule: RuleType.INTEGER, min: null, max: null, skipOnEmpty: true },
    ];

    const ensureTestData = async (): Promise<void> => {
        const schema = new ElasticSchema();

        schema.setName('TestSchemaWithRequired');
        schema.setSchema(JSON.stringify({
            type: 'object',
            properties: {
                name: { type: 'string' },
                email: { type: 'string', format: 'email' },
                age: { type: 'integer' },
            },
            required: ['name', 'email'],
        }));
        await schema.save();
        schemaId = schema.getId() as number;
        await ElasticSchemaCache.preloadAllSchemas();
    };

    const inserted = async (values: Record<string, unknown>): Promise<TestModel> => {
        const model = new TestModel();

        model.setTitle('Test');
        properties(model).elasticSchemaId = schemaId;

        for (const [property, value] of Object.entries(values)) {
            properties(model)[property] = value;
        }

        await model.insert();

        return await TestModel.query().andWhere({ id: model.getId() }).one() as TestModel;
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

    it('testValidationPassesWithRequiredFieldsFilled', async () => {
        await ensureTestData();
        const loaded = await inserted({ name: 'John Doe', email: 'john@example.com', age: 30 });

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ name: 'John Doe', email: 'john@example.com', age: 30 });
    });

    it('testValidationFailsWhenRequiredFieldIsNull', async () => {
        await ensureTestData();
        const loaded = await inserted({ name: 'John Doe', email: 'john@example.com' });

        properties(loaded).name = null;

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ name: null, email: 'john@example.com', age: null });
    });

    it('testValidationFailsWhenRequiredFieldIsEmptyString', async () => {
        await ensureTestData();
        const loaded = await inserted({ name: 'John Doe', email: 'john@example.com' });

        properties(loaded).name = '';

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ name: '', email: 'john@example.com', age: null });
    });

    it('testValidationFailsWhenEmailFormatIsInvalid', async () => {
        await ensureTestData();
        const loaded = await inserted({ name: 'John Doe', email: 'not-an-email' });

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ name: 'John Doe', email: 'not-an-email', age: null });
    });

    it('gives for each schema the rules the PHP gives', async () => {
        const measures = await fixture<Record<string, IMeasure>>('php-elastic-rules.json');
        const manager = new ElasticRulesManager();
        const ids: Record<string, number> = {};
        const replayed: Record<string, unknown> = {};
        const expected: Record<string, unknown> = {};

        for (const [name, measure] of Object.entries(measures)) {
            const schema = new ElasticSchema();

            schema.setName(name);
            schema.setSchema(measure.schema);
            await schema.save();
            ids[name] = schema.getId() as number;
        }

        await ElasticSchemaCache.preloadAllSchemas();

        for (const [name, measure] of Object.entries(measures)) {
            const model = new TestModel();
            let rules: Record<string, unknown>[] | null = null;
            let isTypeError = false;

            properties(model).elasticSchemaId = ids[name];

            try {
                rules = manager.getRules(model).map(described);
            } catch (error: unknown) {
                isTypeError = error instanceof TypeError;
            }

            replayed[name] = { read: model.getSchema() !== null, rules, isTypeError };
            expected[name] = {
                read: measure.read,
                rules: measure.read === true ? measure.rules?.flat() ?? null : [],
                isTypeError: measure.failure === 'TypeError',
            };
        }

        expect(Object.keys(measures)).toHaveLength(59);
        expect(replayed).toEqual(expected);
    });
});
