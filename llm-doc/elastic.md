# active-record — Elastic (dynamic properties)

Files: `src/abstract-elastic-active-record.ts`, `src/abstract-elastic-query.ts`, `src/elastic/elastic.ts` (the logic, held by the model), `src/elastic/elastic-schema.ts`, `src/elastic/elastic-schema-cache.ts`, `src/elastic/validator/`.

## Storage

| Element | Default | Override |
|---|---|---|
| JSON column | `_extras` | `elasticColumn(): string` on the model |
| Schema key column | `elasticSchemaId` | `elasticSchemaColumn(): string` on the model |
| Schema table | `{{%elasticSchemas}}` (`id`, `name`, `schema`, `view`, `dateCreate`, `dateUpdate`) | `ElasticSchema.table` (static) |

The table is created by the PHP migration; this package has none. `ElasticSchema` is its model: `getId()`, `getName()` / `setName()`, `getSchema()` / `setSchema(json)`, `getView()` / `setView()`, `getDateCreate()`, `getDateUpdate()`, `await getDisplayView(basePath, asPath = false, extension = '.html')`.

## Wiring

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
```

`declare` types the elastic names for TypeScript without creating a member: a member of that name would hide the elastic property.

## Schema loading (`ElasticSchemaCache`)

- `await ElasticSchemaCache.preloadAllSchemas()`: every row of the schema table in one query, kept in a cache under `ElasticSchemaCache.KEY` (`'blackcube.active-record.elastic-schemas'`) for `getCacheDuration()` seconds — 3600 by default, `null` for as long as the cache lives (`src/elastic/elastic-schema-cache.ts:36-48`).
- It is called by `readTableSchema()` and by every method of an elastic model that reads or writes its table, and takes the schemas from the cache again each time: a key dropped from outside is seen at once.
- Reading the schema of a model before that → `InvalidConfigError: The elastic schemas were not read yet. Await ElasticSchemaCache.preloadAllSchemas(), or a method of the model that reads or writes its table, first.` (`src/elastic/elastic-schema-cache.ts:92`). On a model built by `new`, `await model.readTableSchema()` first.
- The cache is `MemoryCache` (the memory of the process) by default; `ElasticSchemaCache.setCache(cache: ICache)` takes another one (`get`, `set(key, value, ttl)`, `delete`, all promises, `src/cache.interfaces.ts`).
- `await ElasticSchemaCache.clearSchemaCache()` or `await Product.clearSchemaCache()` drops them.
- No schema id, or no row for it → the default schema `{"type":"object","properties":{},"required":[]}`: no elastic property.
- `model.getSchema()` is the schema compiled by `ajv` (`ValidateFunction`), without strict mode so that the Blackcube keywords pass (`placeholder`, `fileType`, formats `file`, `wysiwyg`); a schema `ajv` refuses → `null`, told to `Elastic.logger`.

## Property access

| Operation | Behaviour |
|---|---|
| `model.sku`, `model.get('sku')`, `model.getSku()` | the value from the JSON; names are case-insensitive, as in PHP |
| `model.sku = 'A'`, `model.set('sku', 'A')`, `model.setSku('A')` | kept in memory, written at the next save |
| a name the schema does not have, no member: read / write, `set(name, value)` | `undefined` / `UnknownPropertyError: Setting unknown property: <Class>::<name>` |
| a column of the table the model does not declare, in a row read | the row is refused: `UnknownPropertyError`, as in PHP — every column is declared on the model |
| `model._extras` | the JSON as it would be written |
| `model._extras = '{}'` | `Error: Cannot set read-only elastic column <Class>::$_extras. Use individual properties instead.` (`src/elastic/elastic.ts:520-526`); `protectElastic(false)` lifts it |
| `model.elasticSchemaId = 3` | allowed; the property names are read again, the values kept in memory |
| an elastic name that is a **method** of the model (`link`, `save`…) | write by `set(name, value)`, read by `get(name)`; as a property the name gives the method |
| an elastic name that is a **declared property** of the model (`name`, `title`…) | write by `setElasticValue(name, value)`, read in `getElasticValues()`; the name itself is the property of the model. `setElasticValue()` of a name the schema does not have → `UnknownPropertyError: Setting unknown elastic property: <Class>::<name>` |

`model.get(name)` gives the column when the model has that name, the elastic property otherwise.

## Serialization on save

| State | Stored JSON |
|---|---|
| no elastic property changed | the JSON as read (keys outside the schema kept) |
| a property changed, schema set | the properties of the schema only |
| a property changed, no schema | every value |

A value that was not set again is rewritten the way PHP rewrites it (`phpJsonMembers()` of `@blackcube/nodejs-php-compat`): `{}` becomes `[]`, `2.50` becomes `2.5`, keys keep their order, an integer keeps all its digits. Example (played by `tests/readme.spec.ts`): `sku = 'A-12'`, `price = 25.5` → `_extras` holds `{"sku":"A-12","price":25.5}`.

## Metadata

| Method | Source |
|---|---|
| `getElasticAttributes()` | the property names as the schema writes them |
| `getElasticValues()` | `{ name: value }` for every property of the schema, `null` without a value |
| `getElasticLabels()`, `getElasticHints()`, `getElasticPlaceholders()` | `title`, `description`, `placeholder` of the schema; `TypeError` when the schema cannot be read (as PHP) |
| `getPropertyLabel(p)` | `getPropertyLabels()` of the model → `title` of the schema → the name cut at its capitals |
| `getPropertyHint(p)`, `getPropertyPlaceholder(p)` | `getPropertyHints()` / `getPropertyPlaceholders()` of the model → the schema → `''` |

## Queries (`AbstractElasticQuery`)

Extends `AbstractScopableQuery`. A name that is not a column of the table of the model is an elastic property (`isVirtualColumn()`, `:170-189`), written `JSON_VALUE(<alias or table>.[[<JSON column>]], '$.<name>')`:

```typescript
Product.query().where({ sku: 'A-12' }).orderBy({ price: SortDirection.DESC });
// SELECT * FROM `products` WHERE JSON_VALUE(`products`.`_extras`, '$.sku') = 'A-12'
// ORDER BY JSON_VALUE(`products`.`_extras`, '$.price') DESC
```

- Converted: `where` / `andWhere` / `orWhere` / `setWhere` — the keys of a hash, the column of an operator, each operand of `and` / `or` / `not` — and `orderBy` / `addOrderBy` given by column (object form; a string sort is converted when the SQL is built).
- `table.column` with the table of the model is converted; another prefix is not, even the alias of the query.
- Not converted: `select`, `groupBy`, `having`, a condition in a SQL string, an expression.
- The columns of the table are those of the schema the connection keeps: it must have been read before the conditions are given, or `InvalidConfigError` (`getRealAttributes()`, `:88-95`).
- `JSON_VALUE()` gives a text: a sort on an elastic property is a sort of texts (`10` before `9`).
- `buildFormulae()` gives the callback the `JSON_VALUE(…)` reading for an elastic property (`:65-86`).

## Validation rules

`new ElasticRulesManager().getRules(model): IRule[]` — one list, each rule with its property, in the order of the schema (`src/elastic/validator/`). The package builds the rules and does not apply them: `@blackcube/nestjs-active-record` does.

```typescript
// schema: sku string maxLength 8 required, price number
// [
//     { property: 'sku', rule: 'required' },
//     { property: 'sku', rule: 'string', skipOnEmpty: false },
//     { property: 'sku', rule: 'length', min: null, max: 8, exactly: null, skipOnEmpty: false },
//     { property: 'price', rule: 'number', min: null, max: null, skipOnEmpty: true },
// ]
```

| Schema | Rule (`RuleType`) |
|---|---|
| in `required` | `required`; every other rule has `skipOnEmpty`, `true` when the property is not required |
| `type: string` | `string`, or `email` (`format: email`; `idn: true` for `idn-email`), `url` (`uri`, `url`), `ip` (`version` 4 or 6 for `ipv4`, `ipv6`) |
| `minLength`, `maxLength` | `length` (`min`, `max`, `exactly` when both are equal, the others `null`) |
| `pattern` | `regex` (`pattern` as the schema writes it) |
| `type: integer`, `type: number` | `integer`, `number` (`min`, `max` from `minimum`, `maximum`) |
| `type: boolean` | `boolean` |
| `enum` | `in` (`values`) |

Measured against PHP (`php-elastic-rules.json`, 56 schemas): a `$ref` to `#/definitions/…` gives the rules of what it points to, what is written beside it is ignored; a type given as a list, `array`, `object`, `null` or no type gives no type rule; `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf` give nothing; a property defined as `true` or `false` → `TypeError`; a schema that cannot be read gives no rule.
