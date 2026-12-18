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
import { methods, Product, properties } from './support/elastic/elastic-models';
import { integrationTable, schemasTable } from './support/elastic/elastic-tables';

const SCHEMAS = '{{%nodeArElasticProductSchemas}}';

const PRODUCTS = '{{%nodeArElasticProducts}}';

/**
 * The rules of the schema of the products, as the PHP gives them (`php-elastic-rules.json`, `product`).
 */
const RULES: IRule[] = [
    { property: 'sku', rule: RuleType.REQUIRED },
    { property: 'sku', rule: RuleType.STRING, skipOnEmpty: false },
    { property: 'sku', rule: RuleType.LENGTH, min: 3, max: 20, exactly: null, skipOnEmpty: false },
    { property: 'price', rule: RuleType.NUMBER, min: 0, max: null, skipOnEmpty: true },
    { property: 'inStock', rule: RuleType.BOOLEAN, skipOnEmpty: true },
];

/**
 * `ElasticIntegration/ProductElasticCest` of blackcube/active-record, case for case, on a real database: a model
 * whose JSON column is named `data` and whose schema column is named `sid`. A case that validates the values of a
 * model in the PHP holds here what the validation is given: the rules of the model and its values. The tables are
 * created again and the schemas dropped before each case.
 */
dbDescribe('ProductElasticCest', () => {
    let connection: TestConnection;
    let schemaId: number;

    const ensureTestData = async (): Promise<void> => {
        const schema = new ElasticSchema();

        schema.setName('product-info');
        schema.setSchema(JSON.stringify({
            type: 'object',
            properties: {
                sku: { type: 'string', minLength: 3, maxLength: 20 },
                price: { type: 'number', minimum: 0 },
                inStock: { type: 'boolean' },
            },
            required: ['sku'],
        }));
        await schema.save();
        schemaId = schema.getId() as number;
        await ElasticSchemaCache.preloadAllSchemas();
    };

    const product = (name: string, values: Record<string, unknown> = {}): Product => {
        const created = new Product();

        created.setName(name);
        properties(created).sid = schemaId;

        for (const [property, value] of Object.entries(values)) {
            properties(created)[property] = value;
        }

        return created;
    };

    const one = async (id: number | null): Promise<Product> => await Product.query().where({ id }).one() as Product;

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
        Product.table = PRODUCTS;
    });

    beforeEach(async () => {
        const [drop, create] = integrationTable(PRODUCTS, SCHEMAS, ['name', 'sid', 'data']);

        for (const sql of [drop, ...schemasTable(SCHEMAS), create]) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        await Product.clearSchemaCache();
    });

    afterAll(async () => {
        await connection.createCommand(`DROP TABLE IF EXISTS ${PRODUCTS}`).execute();
        await connection.createCommand(schemasTable(SCHEMAS)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testElasticColumnNameIsData', async () => {
        await ensureTestData();

        expect(new Product().elasticColumn()).toBe('data');
    });

    it('testElasticSchemaColumnNameIsSid', async () => {
        await ensureTestData();

        expect(new Product().elasticSchemaColumn()).toBe('sid');
    });

    it('testCreateProductWithElasticProperties', async () => {
        await ensureTestData();
        const created = product('Test Product', { sku: 'PROD-001', price: 29.99, inStock: true });

        await created.insert();

        const loaded = await one(created.getId());

        expect(loaded.getName()).toBe('Test Product');
        expect(properties(loaded).sid).toBe(schemaId);
        expect(properties(loaded).sku).toBe('PROD-001');
        expect(properties(loaded).price).toBe(29.99);
        expect(properties(loaded).inStock).toBe(true);
    });

    it('testCreateProductWithOnlyRequiredProperty', async () => {
        await ensureTestData();
        const created = product('Minimal Product', { sku: 'MIN-001' });

        await created.insert();

        const loaded = await one(created.getId());

        expect(properties(loaded).sku).toBe('MIN-001');
        expect(properties(loaded).price).toBeNull();
        expect(properties(loaded).inStock).toBeNull();
    });

    it('testUpdateElasticProperty', async () => {
        await ensureTestData();
        const created = product('Update Test', { sku: 'UPD-001', price: 19.99 });

        await created.insert();

        const loaded = await one(created.getId());

        properties(loaded).sku = 'UPD-002';
        properties(loaded).price = 24.99;
        properties(loaded).inStock = false;
        await loaded.update();

        const reloaded = await one(created.getId());

        expect(properties(reloaded).sku).toBe('UPD-002');
        expect(properties(reloaded).price).toBe(24.99);
        expect(properties(reloaded).inStock).toBe(false);
    });

    it('testGetDataReturnsJsonString', async () => {
        await ensureTestData();
        const created = new Product();

        properties(created).sid = schemaId;
        properties(created).sku = 'JSON-001';
        properties(created).price = 9.99;

        const data = methods(created).getData();

        expect(typeof data).toBe('string');
        expect(JSON.parse(data as string)).toEqual({ sku: 'JSON-001', price: 9.99 });
    });

    it('testSetDataAcceptsJsonString', async () => {
        await ensureTestData();
        const created = new Product();

        properties(created).sid = schemaId;
        created.protectElastic(false);
        methods(created).setData(JSON.stringify({ sku: 'SET-001', price: 14.99 }));

        expect(properties(created).sku).toBe('SET-001');
        expect(properties(created).price).toBe(14.99);
    });

    it('testGetSidReturnSchemaId', async () => {
        await ensureTestData();
        const created = new Product();

        properties(created).sid = schemaId;

        expect(methods(created).getSid()).toBe(schemaId);
    });

    it('testSetSidSetsSchemaId', async () => {
        await ensureTestData();
        const created = new Product();

        methods(created).setSid(schemaId);

        expect(properties(created).sid).toBe(schemaId);
    });

    it('testValidationPassesWithValidData', async () => {
        await ensureTestData();
        const created = product('Valid Product', { sku: 'VAL-001', price: 49.99, inStock: true });

        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ sku: 'VAL-001', price: 49.99, inStock: true });
    });

    it('testValidationFailsWithSkuTooShort', async () => {
        await ensureTestData();
        const created = product('Invalid SKU Product', { sku: 'AB' });

        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ sku: 'AB', price: null, inStock: null });
    });

    it('testValidationFailsWithNegativePrice', async () => {
        await ensureTestData();
        const created = product('Negative Price Product', { sku: 'NEG-001', price: -10.00 });

        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ sku: 'NEG-001', price: -10, inStock: null });
    });

    it('testValidationFailsWithMissingRequiredSku', async () => {
        await ensureTestData();
        const created = product('No SKU Product');

        await created.insert();

        const loaded = await one(created.getId());

        expect(new ElasticRulesManager().getRules(loaded)).toEqual(RULES);
        expect(loaded.getElasticValues()).toEqual({ sku: null, price: null, inStock: null });
    });

    it('testQueryWhereOnVirtualColumn', async () => {
        await ensureTestData();
        await product('Product 1', { sku: 'SKU-AAA' }).insert();
        await product('Product 2', { sku: 'SKU-BBB' }).insert();

        const results = await Product.query().where({ sku: 'SKU-AAA' }).all() as Product[];

        expect(results).toHaveLength(1);
        expect(properties(results[0]).sku).toBe('SKU-AAA');
    });

    it('testQueryOrderByVirtualColumn', async () => {
        await ensureTestData();
        await product('Cheap Product', { sku: 'CHEAP-001', price: 9.99 }).insert();
        await product('Expensive Product', { sku: 'EXP-001', price: 99.99 }).insert();

        const results = await Product.query().orderBy({ price: SortDirection.DESC }).all() as Product[];

        expect(results).toHaveLength(2);
        expect(properties(results[0]).price).toBe(99.99);
        expect(properties(results[1]).price).toBe(9.99);
    });

    it('testQueryWithBooleanVirtualColumn', async () => {
        await ensureTestData();
        await product('In Stock Product', { sku: 'STOCK-001', inStock: true }).insert();
        await product('Out of Stock Product', { sku: 'STOCK-002', inStock: false }).insert();

        const inStockResults = await Product.query().where({ inStock: true }).all() as Product[];
        const outOfStockResults = await Product.query().where({ inStock: false }).all() as Product[];

        expect(inStockResults).toHaveLength(1);
        expect(properties(inStockResults[0]).sku).toBe('STOCK-001');
        expect(outOfStockResults).toHaveLength(1);
        expect(properties(outOfStockResults[0]).sku).toBe('STOCK-002');
    });
});
