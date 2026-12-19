# Elastic — Dynamic JSON Schema Attributes

Dynamic model attributes driven by JSON Schema. Not EAV. No JOIN hell.

Elastic stores JSON in a single column, validates with JSON Schema, and lets you query virtual columns with
`JSON_VALUE()`. You manipulate properties. You never see the JSON.

## How It Works

### Storage

| Column | Purpose |
|--------|---------|
| `elasticSchemaId` | FK to `elasticSchemas` table |
| `_extras` | JSON storage for dynamic attributes |

A JSON Schema defines what properties exist, their types, and validation rules. The schema is stored in the
`elasticSchemas` table, whose model is `ElasticSchema`. The model links to it via `elasticSchemaId`.

### Architecture

```
ElasticSchemaCache          — the schemas, read in one query and kept in a cache
Elastic                     — the logic, held by the model
AbstractElasticActiveRecord — the model: property dispatch + AR overrides
IElastic                    — contract for elastic models
AbstractElasticQuery        — virtual column resolution in WHERE/ORDER BY
```

## Setup

### Model

```typescript
import { AbstractElasticActiveRecord, type IModelSource } from '@blackcube/nodejs-active-record';

class Article extends AbstractElasticActiveRecord {
    declare elasticSchemaId: number | null;
    declare author: string | null;
    declare rating: number | null;

    protected id?: number;
    protected title = '';

    override tableName(): string {
        return '{{%articles}}';
    }

    getId(): number | null {
        return this.id ?? null;
    }

    static override query<TModel extends AbstractElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ArticleQuery<TModel> {
        return new ArticleQuery<TModel>(modelClass ?? this);
    }

    // Customize column names (optional):
    // override elasticColumn(): string { return '_data'; }
    // override elasticSchemaColumn(): string { return 'schemaId'; }
}
```

`declare` types the elastic names for TypeScript without creating a member: a member of that name would hide the
elastic property.

Every column of the table is declared on the model, as a property or by its setter: a name that is neither a
property of the model nor a property of the schema does not exist. A row with a column the model does not declare
is refused when it is read (`UnknownPropertyError: Setting unknown property: Article::rank`), as in PHP.

### Query class

```typescript
import { AbstractElasticActiveRecord, AbstractElasticQuery } from '@blackcube/nodejs-active-record';

class ArticleQuery<TModel extends AbstractElasticActiveRecord = AbstractElasticActiveRecord> extends AbstractElasticQuery<TModel> {
    // scopes, etc.
}
```

## Usage

### Working with dynamic attributes

```typescript
// Elastic attributes work like regular properties
article.author = 'Philippe';     // or article.set('author', 'Philippe')
article.rating = 5;
await article.save();

// Read back
const loaded = await Article.query().andWhere({ id: article.getId() }).one();
loaded.author;   // 'Philippe'
loaded.rating;   // 5

// A name that is neither a schema property nor a model property
Reflect.set(article, 'unknown', 1);   // UnknownPropertyError: Setting unknown property: Article::unknown
```

The schemas are read by `readTableSchema()` and by every method of the model that reads or writes its table: on a
model built by `new`, `await article.readTableSchema()` before the first elastic property.

### Querying virtual columns

```typescript
// WHERE with virtual columns — automatically converted to JSON_VALUE()
const byAuthor = await Article.query()
    .andWhere({ author: 'Philippe' })
    .orderBy({ author: SortDirection.ASC })
    .all();

// Operator format
const rated = await Article.query()
    .andWhere(['>', 'rating', 3])
    .all();
```

The conversion is done by `AbstractElasticQuery`: the model must override `query()` to return its elastic query
class (`ArticleQuery` above); the default `ActiveRecord.query()` returns a plain `ActiveQuery`, which does not
convert.

`JSON_VALUE()` returns text. A comparison with a number (`['>', 'rating', 3]`) compares numerically, but `orderBy()`
on a virtual column sorts as text: `10` comes before `9`.

### Validation

```typescript
import { ElasticRulesManager } from '@blackcube/nodejs-active-record';

const rules = new ElasticRulesManager().getRules(article);
// [{ property: 'author', rule: 'string', skipOnEmpty: true }, …]
```

One list of plain objects, each with its property, in the order of the schema: `required`, `string`, `email`, `url`,
`ip`, `length`, `regex`, `integer`, `number`, `boolean` and `in` (`RuleType`). A schema that gives the same
`minLength` and `maxLength` gives a `length` rule with `exactly`, and `min` and `max` at `null`. Applying them is up to
the application, or to `@blackcube/nestjs-active-record` under NestJS.

### Labels, hints, placeholders

```typescript
article.getPropertyLabel('author');        // From JSON Schema 'title' field
article.getPropertyHint('author');         // From JSON Schema 'description' field
article.getPropertyPlaceholder('author');  // From JSON Schema 'placeholder' field
```

Priority: model method (`getPropertyLabels()`, `getPropertyHints()`, `getPropertyPlaceholders()`) > elastic schema >
fallback. The label falls back to a name generated from the property name; the hint and the placeholder fall back to
an empty string.

### Protection

The `_extras` column is protected by default. You cannot set it directly:

```typescript
article._extras = '{}';
// Error: Cannot set read-only elastic column Article::$_extras. Use individual properties instead.
```

Use `protectElastic(false)` to temporarily disable protection (for migrations, etc.).

## Combining with Hazeltree

For models that need both Elastic and Hazeltree, extend `AbstractHazeltreeElasticActiveRecord` and
`AbstractHazeltreeElasticQuery`:

```typescript
class Content extends AbstractHazeltreeElasticActiveRecord {
}
```

## API Reference

### IElastic

| Method | Description |
|--------|-------------|
| `elasticColumn()` | JSON storage column name (default: `_extras`) |
| `elasticSchemaColumn()` | Schema FK column name (default: `elasticSchemaId`) |
| `getSchema()` | The schema compiled by `ajv`, `null` when `ajv` refuses it |
| `getElasticAttributes()` | Names of the schema properties, as written in the schema |
| `getElasticValues()` | `{ name: value }` of current attribute values |
| `getElasticLabels()` | Labels from JSON Schema `title` fields |
| `getElasticHints()` | Hints from JSON Schema `description` fields |
| `getElasticPlaceholders()` | Placeholders from JSON Schema |
| `getPropertyLabel(property)` | Label with fallback chain |
| `getPropertyHint(property)` | Hint with fallback chain |
| `getPropertyPlaceholder(property)` | Placeholder with fallback chain |

### ElasticSchemaCache

| Method | Description |
|--------|-------------|
| `await preloadAllSchemas()` | Load all schemas from DB into the cache |
| `getCachedJsonSchema(id)` | Get the JSON schema string |
| `getCachedAttributeNames(id)` | Get the attribute name map |
| `await clearSchemaCache()` | Clear the schema cache (also `await Article.clearSchemaCache()`) |
| `setCache(cache)`, `getCache()` | The cache: `MemoryCache` (the memory of the process) by default, any `ICache` (`get`, `set`, `delete`) to share it between processes |
| `setCacheDuration(seconds)`, `getCacheDuration()` | `3600` by default, `null` for as long as the cache lives |

The schemas are kept under the key `ElasticSchemaCache.KEY`: deleting it from outside drops them.

### IElasticQuery

| Method | Description |
|--------|-------------|
| `getRealAttributes()` | Real DB column names (for virtual column detection) |
