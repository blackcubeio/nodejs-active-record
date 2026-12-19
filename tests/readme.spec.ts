/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import { AbstractElasticActiveRecord } from '../src/abstract-elastic-active-record';
import { AbstractElasticQuery } from '../src/abstract-elastic-query';
import { AbstractHazeltreeActiveRecord } from '../src/abstract-hazeltree-active-record';
import { AbstractHazeltreeElasticActiveRecord } from '../src/abstract-hazeltree-elastic-active-record';
import { AbstractHazeltreeElasticQuery } from '../src/abstract-hazeltree-elastic-query';
import { AbstractHazeltreeQuery } from '../src/abstract-hazeltree-query';
import { AbstractScopableQuery } from '../src/abstract-scopable-query';
import type { ActiveQuery, IModelSource } from '../src/active-query';
import { type AbstractActiveRecord, ActiveRecord } from '../src/active-record';
import type { IActiveRecordConstructor } from '../src/active-record.interfaces';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticRulesManager } from '../src/elastic/validator/elastic-rules-manager';
import { DefaultDateTimeOnInsert } from '../src/events/handlers/default-date-time-on-insert';
import { SetDateTimeOnUpdate } from '../src/events/handlers/set-date-time-on-update';
import { MagicActiveRecord } from '../src/magic-active-record';
import type { IScopableQuery, IScope, IScopeParameters } from '../src/scope.interfaces';
import { Arrayable } from '../src/traits/arrayable.decorator';
import { CustomTableName } from '../src/traits/custom-table-name.decorator';
import type { IArrayable, ICustomTableName } from '../src/traits/traits.interfaces';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { schemasTable } from './support/elastic/elastic-tables';

const CONTACTS = '{{%nodeArReadmeContacts}}';

const ARCHIVED_CONTACTS = '{{%nodeArReadmeContactsArchive}}';

const CUSTOMERS = '{{%nodeArReadmeCustomers}}';

const ORDERS = '{{%nodeArReadmeOrders}}';

const ARTICLES = '{{%nodeArReadmeArticles}}';

const PRODUCTS = '{{%nodeArReadmeProducts}}';

const PAGES = '{{%nodeArReadmePages}}';

const CATEGORIES = '{{%nodeArReadmeCategories}}';

const SCHEMAS = '{{%nodeArReadmeSchemas}}';

const TREE_COLUMNS = '[[path]] VARCHAR(255) NOT NULL UNIQUE, [[left]] DECIMAL(25,22) NOT NULL, [[right]] DECIMAL(25,22) NOT NULL, [[level]] INT NOT NULL';

const ELASTIC_COLUMNS = '[[elasticSchemaId]] BIGINT NULL, [[_extras]] TEXT NULL';

const TABLES: Record<string, string> = {
    [CONTACTS]: '([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NULL, [[email]] VARCHAR(255) NULL)',
    [ARCHIVED_CONTACTS]: '([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NULL, [[email]] VARCHAR(255) NULL)',
    [CUSTOMERS]: '([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NULL, [[dateCreate]] DATETIME NULL, [[dateUpdate]] DATETIME NULL)',
    [ORDERS]: '([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[customerId]] BIGINT NULL, [[total]] INT NOT NULL)',
    [ARTICLES]: '([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[title]] VARCHAR(255) NOT NULL, [[active]] TINYINT(1) NOT NULL DEFAULT 1, [[languageId]] VARCHAR(8) NULL)',
    [PRODUCTS]: `([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NOT NULL, ${ELASTIC_COLUMNS})`,
    [PAGES]: `([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NOT NULL, ${TREE_COLUMNS})`,
    [CATEGORIES]: `([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NOT NULL, ${TREE_COLUMNS}, ${ELASTIC_COLUMNS})`,
};

// Models

@Arrayable()
@CustomTableName()
class Contact extends ActiveRecord {
    id?: number;

    name: string | null = null;

    email: string | null = null;

    override tableName(): string {
        return CONTACTS;
    }
}

interface Contact extends IArrayable, ICustomTableName {
}

// Relations and events

@DefaultDateTimeOnInsert(null, 'dateCreate')
@SetDateTimeOnUpdate(null, 'dateUpdate')
class Customer extends MagicActiveRecord {
    declare readonly displayName: string;

    declare readonly orders: Order[];

    protected id?: number;

    protected name: string | null = null;

    getDisplayName(): string {
        return `Customer ${this.name}`;
    }

    getOrdersQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' });
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return CUSTOMERS;
    }
}

class Order extends MagicActiveRecord {
    protected id?: number;

    protected customerId: number | null = null;

    protected total = 0;

    getCustomerQuery(): ActiveQuery<Customer> {
        return this.hasOne(Customer, { id: 'customerId' });
    }

    setTotal(total: number): void {
        this.total = total;
    }

    override tableName(): string {
        return ORDERS;
    }
}

// Scopes

class ActiveScope implements IScope {
    static name(): string {
        return 'active';
    }

    process(query: IScopableQuery, _modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        query.andWhere({ active: parameters?.value('active') ?? true });
    }
}

class LanguageScope implements IScope {
    static name(): string {
        return 'language';
    }

    process(query: IScopableQuery, _modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        query.andWhere({ languageId: parameters?.value('languageId') ?? null });
    }
}

class ArticleQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractScopableQuery<TModel> {
    active(parameters: { active?: boolean } = {}): this {
        return this.scope('active', parameters);
    }

    language(parameters: { languageId?: string } = {}): this {
        return this.scope('language', parameters);
    }
}

class Article extends ActiveRecord {
    id?: number;

    title = '';

    active = true;

    languageId: string | null = null;

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ArticleQuery<TModel> {
        return new ArticleQuery<TModel>(modelClass ?? this).addScope(ActiveScope).addScope(LanguageScope);
    }

    override tableName(): string {
        return ARTICLES;
    }
}

// Elastic

class ProductQuery<TModel extends AbstractElasticActiveRecord = AbstractElasticActiveRecord> extends AbstractElasticQuery<TModel> {
}

class Product extends AbstractElasticActiveRecord {
    declare elasticSchemaId: number | null;

    declare sku: string | null;

    declare price: number | null;

    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ProductQuery<TModel> {
        return new ProductQuery<TModel>(modelClass ?? this);
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return PRODUCTS;
    }
}

// Hazeltree

class PageQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractHazeltreeQuery<TModel> {
}

class Page extends AbstractHazeltreeActiveRecord {
    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): PageQuery<TModel> {
        return new PageQuery<TModel>(modelClass ?? this);
    }

    getName(): string {
        return this.name;
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return PAGES;
    }
}

// Elastic and Hazeltree together

class CategoryQuery<TModel extends AbstractHazeltreeElasticActiveRecord = AbstractHazeltreeElasticActiveRecord> extends AbstractHazeltreeElasticQuery<TModel> {
}

class Category extends AbstractHazeltreeElasticActiveRecord {
    declare elasticSchemaId: number | null;

    declare title: string | null;

    declare price: number | null;

    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractHazeltreeElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): CategoryQuery<TModel> {
        return new CategoryQuery<TModel>(modelClass ?? this);
    }

    getName(): string {
        return this.name;
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return CATEGORIES;
    }
}

/**
 * The examples of the documentation (`docs/models.md`, `docs/api.md`, `llm-doc/`), played on a real database: what
 * the documentation says they give is what they give. The tables are created again before each case.
 */
dbDescribe('documentation examples', () => {
    let connection: TestConnection;

    const page = (name: string): Page => {
        const model = new Page();

        model.setName(name);

        return model;
    };

    const names = async (query: ActiveQuery<Page>): Promise<string[]> => (await query.all() as Page[]).map((model) => model.getName());

    const schema = async (name: string, definition: object): Promise<number> => {
        const model = new ElasticSchema();

        model.setName(name);
        model.setSchema(JSON.stringify(definition));
        await model.save();

        return model.getId() as number;
    };

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
    });

    beforeEach(async () => {
        for (const sql of schemasTable(SCHEMAS)) {
            await connection.createCommand(sql).execute();
        }

        for (const [table, columns] of Object.entries(TABLES)) {
            await connection.createCommand(`DROP TABLE IF EXISTS ${table}`).execute();
            await connection.createCommand(`CREATE TABLE ${table} ${columns}`).execute();
        }

        connection.getSchema().refresh();
        await Product.clearSchemaCache();
    }, 60_000);

    afterAll(async () => {
        for (const table of [...Object.keys(TABLES), SCHEMAS]) {
            await connection.createCommand(`DROP TABLE IF EXISTS ${table}`).execute();
        }

        ConnectionProvider.clear();
        await connection.close();
    });

    it('Models and queries', async () => {
        const contact = new Contact();

        contact.name = 'Qiang';
        await contact.save();

        expect(typeof contact.id).toBe('number');

        contact.email = 'qiang@example.com';
        await contact.save();

        const found = await Contact.query().where({ id: contact.id }).one() as Contact;

        expect(found.email).toBe('qiang@example.com');
        expect(await Contact.query().andWhere(['like', 'name', 'Qi']).orderBy({ name: SortDirection.ASC }).all()).toHaveLength(1);
        expect(await Contact.query().count()).toBe(1);
        expect(await Contact.query().asArray().all()).toEqual([{ id: contact.id, name: 'Qiang', email: 'qiang@example.com' }]);

        const read: Array<string | null> = [];

        for await (const model of Contact.query().each()) {
            read.push((model as Contact).name);
        }

        expect(read).toEqual(['Qiang']);

        found.name = 'Changed elsewhere';
        await found.save();
        await contact.refresh();

        expect(contact.name).toBe('Changed elsewhere');

        await contact.delete();

        expect(await Contact.query().count()).toBe(0);
    });

    it('Relations and events', async () => {
        const customer = new Customer();

        customer.setName('Qiang');
        await customer.save();

        expect(customer.displayName).toBe('Customer Qiang');
        expect(customer.get('dateCreate')).toBeInstanceOf(Date);

        const order = new Order();

        order.setTotal(42);
        await customer.link('orders', order);

        expect(order.get('customerId')).toBe(customer.get('id'));

        const orders = await customer.relation('orders') as Order[];

        expect(orders).toHaveLength(1);
        expect(customer.orders).toHaveLength(1);

        const customers = await Customer.query().with('orders').all() as Customer[];

        expect(customers[0].orders[0].get('total')).toBe(42);

        customer.setName('Qiang Xue');
        await customer.save();

        expect(customer.get('dateUpdate')).toBeInstanceOf(Date);
    });

    it('Scopes', async () => {
        for (const [title, active, languageId] of [['Hello', true, 'en'], ['Bonjour', true, 'fr'], ['Brouillon', false, 'fr']] as Array<[string, boolean, string]>) {
            const article = new Article();

            article.title = title;
            article.active = active;
            article.languageId = languageId;
            await article.save();
        }

        const articles = await Article.query().active().language({ languageId: 'fr' }).all() as Article[];

        expect(articles.map((article) => article.title)).toEqual(['Bonjour']);
        expect(Article.query().active({ active: false }).createCommand().getRawSql()).toBe('SELECT * FROM `nodeArReadmeArticles` WHERE `nodeArReadmeArticles`.`active` = FALSE');
        expect(Article.query().alias('a').active().createCommand().getRawSql()).toBe('SELECT * FROM `nodeArReadmeArticles` `a` WHERE a.`active` = TRUE');
    });

    it('Elastic and validation', async () => {
        const schemaId = await schema('Product', {
            type: 'object',
            properties: {
                sku: { type: 'string', maxLength: 8 },
                price: { type: 'number' },
            },
            required: ['sku'],
        });
        const product = new Product();

        await product.readTableSchema();
        product.setName('Lamp');
        product.elasticSchemaId = schemaId;
        product.sku = 'A-12';
        product.price = 25.5;
        await product.save();

        expect(await connection.createCommand(`SELECT [[_extras]] FROM ${PRODUCTS}`).queryScalar()).toBe('{"sku":"A-12","price":25.5}');

        const found = await Product.query().where({ sku: 'A-12' }).one() as Product;

        expect(found.price).toBe(25.5);
        expect(found.get('sku')).toBe('A-12');
        expect(Product.query().where({ sku: 'A-12' }).orderBy({ price: SortDirection.DESC }).createCommand().getRawSql())
            .toBe("SELECT * FROM `nodeArReadmeProducts` WHERE JSON_VALUE(`nodeArReadmeProducts`.`_extras`, '$.sku') = 'A-12' ORDER BY JSON_VALUE(`nodeArReadmeProducts`.`_extras`, '$.price') DESC");
        expect(new ElasticRulesManager().getRules(product)).toEqual([
            { property: 'sku', rule: 'required' },
            { property: 'sku', rule: 'string', skipOnEmpty: false },
            { property: 'sku', rule: 'length', min: null, max: 8, exactly: null, skipOnEmpty: false },
            { property: 'price', rule: 'number', min: null, max: null, skipOnEmpty: true },
        ]);
    });

    it('Hazeltree', async () => {
        const home = page('Home');
        const about = page('About');
        const news = page('News');
        const contact = page('Contact');

        await home.save();
        await about.saveInto(home);
        await news.saveBefore(about);
        await contact.saveAfter('1.2');

        expect(home.getPath()).toBe('1');
        expect(news.getPath()).toBe('1.1');
        expect(contact.getPath()).toBe('1.3');
        expect(contact.getLevel()).toBe(2);
        expect(contact.isRoot()).toBe(false);
        expect(await names(home.relativeQuery().children())).toEqual(['News', 'About', 'Contact']);
        expect(await names(contact.relativeQuery().parent().includeAncestors().includeSelf())).toEqual(['Home', 'Contact']);
        expect(await names(news.relativeQuery().siblings().next())).toEqual(['About', 'Contact']);
        expect(await names(Page.query().roots())).toEqual(['Home']);

        await news.delete();

        expect(await names(home.relativeQuery().children())).toEqual(['About', 'Contact']);
        expect((await Page.query().where({ name: 'Contact' }).one() as Page).getPath()).toBe('1.2');
    });

    it('Elastic and Hazeltree together', async () => {
        const schemaId = await schema('Category', {
            type: 'object',
            properties: {
                title: { type: 'string' },
                price: { type: 'number' },
            },
        });
        const books = new Category();
        const novels = new Category();

        await books.readTableSchema();
        books.setName('Books');
        books.elasticSchemaId = schemaId;
        books.title = 'All the books';
        await books.save();
        novels.setName('Novels');
        novels.elasticSchemaId = schemaId;
        novels.price = 25.5;
        await novels.saveInto(books);

        const found = await books.relativeQuery().children().andWhere({ price: 25.5 }).all() as Category[];

        expect(found.map((category) => category.getName())).toEqual(['Novels']);
        expect(found[0].getPath()).toBe('1.1');
        expect(found[0].price).toBe(25.5);
    });

    it('Access traits', async () => {
        const contact = new Contact();

        contact.name = 'Qiang';
        contact.email = 'qiang@example.com';
        await contact.save();

        expect(contact.toArray(['name', 'email'])).toEqual({ name: 'Qiang', email: 'qiang@example.com' });

        const archived = new Contact().withTableName(ARCHIVED_CONTACTS);

        archived.name = 'Old';
        await archived.save();

        expect(await archived.createQuery().count()).toBe(1);
        expect(await Contact.query().count()).toBe(1);
    });
});
