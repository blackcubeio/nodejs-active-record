# @blackcube/nodejs-active-record

The models of Blackcube for Node, on `@blackcube/nodejs-query`: a row of a table as an object, queries that give models,
relations and events — with the three building blocks of Blackcube: named scopes, Elastic (dynamic properties
described by a JSON Schema and stored in one JSON column) and Hazeltree (trees on rational numbers). It is the port
of `yiisoft/active-record` and of `blackcube/active-record`: the same method names, the same SQL, the same rows. A
database written by the PHP is read by Node, and the other way round. No framework. MySQL and MariaDB.

## Installation

```bash
npm install @blackcube/nodejs-active-record @blackcube/nodejs-query
```

The decorators are the ones of TypeScript: `"experimentalDecorators": true` in `tsconfig.json`.

## Connection

```typescript
import { Connection } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '@blackcube/nodejs-active-record';

ConnectionProvider.set(new Connection({ url: 'mysql://login:password@127.0.0.1:3306/blackcube' }));
```

Every model takes this connection; `ConnectionProvider.set(connection, 'archive')` keeps another one under a name.

## Models

```typescript
import { ActiveRecord } from '@blackcube/nodejs-active-record';

class Contact extends ActiveRecord {
    id?: number;
    name: string | null = null;
    email: string | null = null;

    override tableName(): string {
        return '{{%contacts}}';
    }
}

const contact = new Contact();
contact.name = 'Qiang';
await contact.save();                  // INSERT; contact.id is the key the table gave

contact.email = 'qiang@example.com';
await contact.save();                  // UPDATE of the column that changed
await contact.refresh();               // read again from the table
await contact.delete();
```

A property that is `undefined` is one the model does not have yet: it is not written. `insert()`, `update()`,
`upsert()`, `updateCounters()`, `link()`, `unlink()` and `unlinkAll()` are there under their PHP names, and so is the
optimistic lock (`optimisticLockPropertyName()`).

The schema of a table is read once, by the first method that reads or writes the table, and kept by the connection.
A method that is not a promise — `propertyValues()`, `hasProperty()`, `newValues()` — needs it: on a model that was
neither read nor written yet, `await model.readTableSchema()` first.

## Queries

A query of models is a query of `@blackcube/nodejs-query` — same conditions, same methods — that gives models.

```typescript
const contact = await Contact.query().where({ id: 12 }).one();          // a Contact, or null
const contacts = await Contact.query()
    .andWhere(['like', 'name', 'Qi'])
    .orderBy({ name: SortDirection.ASC })
    .all();
const count = await Contact.query().count();
const rows = await Contact.query().asArray().all();                     // [{ id: 12, name: 'Qiang', email: … }]

for await (const model of Contact.query().each()) {
    // one model after the other
}
```

## Relations

`MagicActiveRecord` reads its relations in its `get<Name>Query()` methods, and reads getters, columns and loaded
relations as properties. A `declare` tells TypeScript about them without creating a member.

```typescript
import { type ActiveQuery, MagicActiveRecord } from '@blackcube/nodejs-active-record';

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
}

class Order extends MagicActiveRecord {
    protected id?: number;
    protected customerId: number | null = null;
    protected total = 0;

    getCustomerQuery(): ActiveQuery<Customer> {
        return this.hasOne(Customer, { id: 'customerId' });
    }
}

customer.displayName;                                    // 'Customer Qiang'
await customer.link('orders', order);                    // sets order.customerId and saves the order
const orders = await customer.relation('orders');        // read from the table
customer.orders;                                         // the same models, once read

const customers = await Customer.query().with('orders').all();   // one query for the customers, one for their orders
```

Reading a relation takes a query: `customer.orders` before `await customer.relation('orders')` — or `with('orders')` —
raises an error. `joinWith()`, `innerJoinWith()`, `via()`, `viaTable()` and `inverseOf()` are there.

## Events

`insert()`, `update()`, `save()`, `delete()`, `upsert()`, `query()` and `populateRecord()` of a `MagicActiveRecord`
dispatch an event before and after. The handlers are decorators, written as the attributes of the PHP:

```typescript
@DefaultDateTimeOnInsert(null, 'dateCreate')
@SetDateTimeOnUpdate(null, 'dateUpdate')
class Customer extends MagicActiveRecord {
}

await customer.save();          // dateCreate is a Date
```

`DefaultValue`, `DefaultValueOnInsert`, `SetValueOnUpdate` and `SoftDelete` work the same way; `@EventHandlers()`
takes a handler of your own.

## Scopes

A scope is a named filter a query knows. The query class declares a method for each scope it calls.

```typescript
class ActiveScope implements IScope {
    static name(): string {
        return 'active';
    }

    process(query: IScopableQuery, modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        query.andWhere({ active: parameters?.value('active') ?? true });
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
    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ArticleQuery<TModel> {
        return new ArticleQuery<TModel>(modelClass ?? this).addScope(ActiveScope).addScope(LanguageScope);
    }
}

await Article.query().active().language({ languageId: 'fr' }).all();

Article.query().active({ active: false });
// SELECT * FROM `articles` WHERE `articles`.`active` = FALSE
Article.query().alias('a').active();
// SELECT * FROM `articles` `a` WHERE a.`active` = TRUE
```

`AbstractScopableQuery` writes the columns of `where()`, `andWhere()` and `orWhere()` with the alias of the query, or
with the table of the model: a scope gives plain names. Its `each()` reads by batches of 100 models, so a relation
loaded by `with()` costs one query for each batch. `setState()` and `getState()` hold what the scopes of one query
share.

## Elastic

A model with elastic properties has, beside its columns, properties stored together in a JSON column (`_extras`) and
described by the JSON Schema its schema column (`elasticSchemaId`) points to, in the table `{{%elasticSchemas}}`.

```typescript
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
}

const schema = new ElasticSchema();
schema.setName('Product');
schema.setSchema(JSON.stringify({
    type: 'object',
    properties: {
        sku: { type: 'string', maxLength: 8 },
        price: { type: 'number' },
    },
    required: ['sku'],
}));
await schema.save();

const product = new Product();
await product.readTableSchema();              // reads the schemas too
product.elasticSchemaId = schema.getId();
product.sku = 'A-12';                         // or product.set('sku', 'A-12')
product.price = 25.5;
await product.save();                         // _extras holds {"sku":"A-12","price":25.5}

Product.query().where({ sku: 'A-12' }).orderBy({ price: SortDirection.DESC });
// SELECT * FROM `products` WHERE JSON_VALUE(`products`.`_extras`, '$.sku') = 'A-12'
// ORDER BY JSON_VALUE(`products`.`_extras`, '$.price') DESC
```

In a query, a name that is not a column of the table is an elastic property: in the conditions and in the sorts
given by column. `JSON_VALUE()` gives a text: a sort on an elastic property is a sort of texts (`10` before `9`).

The JSON column is read-only from outside, unless `protectElastic(false)` is called. A name the model declares — a
column, a method — is the one of the model.

The schemas are read in one query and kept for an hour, in the memory of the process by default.
`ElasticSchemaCache.setCache(cache)` takes another cache (`ICache`: `get`, `set`, `delete`), shared between
processes; `await Product.clearSchemaCache()` drops them, and so does deleting the key `ElasticSchemaCache.KEY`.

## Hazeltree

A model that is a node of a tree has four columns the model computes from the path: `path` (`1.2.3`), `left`,
`right` and `level`. A branch is read in one query; a write does not renumber the tree.

```typescript
class PageQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractHazeltreeQuery<TModel> {
}

class Page extends AbstractHazeltreeActiveRecord {
    protected id?: number;
    protected name = '';

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): PageQuery<TModel> {
        return new PageQuery<TModel>(modelClass ?? this);
    }
}

await home.save();                     // a new node without a path is the next root: '1'
await about.saveInto(home);            // '1.1', the last child of home
await news.saveBefore(about);          // '1.1', and about is now '1.2'
await contact.saveAfter('1.2');        // '1.3': a target is a node or a path

contact.getPath();                     // '1.3'
contact.getLevel();                    // 2
contact.isRoot();                      // false

await home.relativeQuery().children().all();                                    // News, About, Contact
await contact.relativeQuery().parent().includeAncestors().includeSelf().all();  // Home, Contact
await news.relativeQuery().siblings().next().all();                             // About, Contact
await Page.query().roots().all();                                               // Home

await news.delete();                   // the node and its descendants; the next siblings move back: contact is '1.2'
```

An existing node given to `saveInto()`, `saveBefore()` or `saveAfter()` is moved with its subtree. Each write of the
tree runs in a transaction. The four columns are read-only from outside, unless `protectHazeltree(false)` is called.

The nodes come in the order of the tree; `reverse()` turns it round. `includeDescendants()`, `includeAncestors()`,
`includeSelf()`, `previous()`, `excludingSelf()` and `excludingDescendants()` adjust what is read.

## Elastic and Hazeltree together

```typescript
class CategoryQuery<TModel extends AbstractHazeltreeElasticActiveRecord = AbstractHazeltreeElasticActiveRecord> extends AbstractHazeltreeElasticQuery<TModel> {
}

class Category extends AbstractHazeltreeElasticActiveRecord {
    declare elasticSchemaId: number | null;
    declare title: string | null;
    declare price: number | null;

    // id, name, query(): as above
}

novels.price = 25.5;
await novels.saveInto(books);

await books.relativeQuery().children().andWhere({ price: 25.5 }).all();          // Novels, '1.1'
```

A name the model does not have as a member is an elastic property first, then a tree property. A schema is not to
name a property `path`, `left`, `right` or `level`.

## Validation

The JSON Schema of a model gives its validation rules, as plain objects; a package of a framework turns them into
rules of its own.

```typescript
new ElasticRulesManager().getRules(product);
// [
//     { property: 'sku', rule: 'required' },
//     { property: 'sku', rule: 'string', skipOnEmpty: false },
//     { property: 'sku', rule: 'length', min: null, max: 8, exactly: null, skipOnEmpty: false },
//     { property: 'price', rule: 'number', min: null, max: null, skipOnEmpty: true },
// ]
```

The rules are `required`, `string`, `email`, `url`, `ip`, `length`, `regex`, `integer`, `number`, `boolean` and `in`
(`RuleType`). A schema that gives the same `minLength` and `maxLength` gives a `length` rule with `exactly`, and
`min` and `max` at `null`.

## Access traits

The traits a model of `yiisoft/active-record` composes are class decorators. An interface of the same name as the
class gives the types.

```typescript
@Arrayable()
@CustomTableName()
class Contact extends ActiveRecord {
}

interface Contact extends IArrayable, ICustomTableName {
}

contact.toArray(['name', 'email']);                                       // { name: 'Qiang', email: 'qiang@example.com' }

const archived = new Contact().withTableName('{{%contactsArchive}}');     // a copy, on another table
await archived.save();
```

| Decorator | Gives |
|---|---|
| `@ArrayAccess()` | `offsetExists()`, `offsetGet()` (a promise), `offsetSet()`, `offsetUnset()` |
| `@ArrayIterator()` | `getIterator()`, and `for (const [name, value] of model)` |
| `@Arrayable()` | `fields()`, `extraFields()`, `toArray(fields, expand, recursive)` |
| `@CustomConnection()` | `withConnectionName(name)` |
| `@CustomTableName()` | `withTableName(name)` |
| `@Factory()` | `withFactory(factory)`: the models of the queries are created by a function of the application |
| `@PopulateProperty()` | a row fills `name` by `setName()` when the model has one |

## Differences with the PHP packages

- Everything that reads or writes the database is a promise; `each()` is read with `for await`.
- The traits of `blackcube/active-record` are the abstract classes the PHP package gives: `AbstractScopableQuery`,
  `AbstractElasticActiveRecord`, `AbstractHazeltreeActiveRecord`, `AbstractHazeltreeElasticActiveRecord` and their
  queries. `MagicRelationsTrait`, `MagicPropertiesTrait` and `EventsTrait` are `MagicActiveRecord`, which the three
  model classes extend.
- A name is read as a property only when the model does not have it as a member: a declared property is read
  directly, even when a getter exists. A name no one knows is `undefined`, as on any object; writing it raises an
  error.
- An elastic property that bears the name of a method of the model (`link`, `save`…) is written by
  `set(name, value)` and read by `get(name)`: as a property, the name gives the method, and writing it raises an
  error.
- An elastic property that bears the name of a property the model declares (`name`, `title`…) is written by
  `setElasticValue(name, value)` and read in `getElasticValues()`: the name itself is the property of the model.
- A relation is read by `await model.relation(name)`; its name gives it once it is read.
- A scope is called by a method the query class declares, with an object: `active({ active: false })`.
- `model.get(name)` of a model with elastic properties gives an elastic property too.
- `private` and `protected` exist for the compiler only, so there is no `PrivatePropertiesTrait`: a model reads and
  writes its own properties whatever they are declared. A field written `#name` is out of its reach: a column is
  not to be declared so.
- The validation rules are plain objects: applying them belongs to the package of a framework.
- An error of the database is a `QueryError` of `@blackcube/nodejs-query`.
- Not ported: `RepositoryTrait`, the migration of the table of the schemas, `MagicComposeActiveRecordTrait`.

## Scripts

```bash
npm run build   # dist/: CommonJS, ES module, declarations
npm test        # the Cests of the PHP package, case for case, and what the PHP gave for the same calls
```

The cases that read and write a database need one: `DB_URL` (`mysql://login:password@host:port/databaseName`) and
`DB_TABLE_PREFIX`, in a `.env` file or in the environment. They create and drop tables of their own, named
`nodeAr...`. Without `DB_URL` they are skipped.

The values measured in PHP are in `tests/support/fixtures`. The examples of this page are played by
`tests/readme.spec.ts`.

## License

BSD-3-Clause. See [LICENSE.md](LICENSE.md).

## Author

Philippe Gaultier <philippe@blackcube.io>
