# Integration

## Scoped queries

### Setting up a query class

```typescript
import { type AbstractActiveRecord, AbstractScopableQuery, ActiveRecord, type IModelSource } from '@blackcube/nodejs-active-record';

class ProductQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractScopableQuery<TModel> {
    active(parameters: { active?: boolean } = {}): this {
        return this.scope('active', parameters);
    }

    language(parameters: { languageId?: string } = {}): this {
        return this.scope('language', parameters);
    }
}

class Product extends ActiveRecord {
    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ProductQuery<TModel> {
        return new ProductQuery<TModel>(modelClass ?? this).addScope(ActiveScope).addScope(LanguageScope);
    }
}
```

### Usage

```typescript
const active = await Product.query().active().all();

const inactiveFr = await Product.query()
    .active({ active: false })
    .language({ languageId: 'fr' })
    .all();

const laptops = await Product.query()
    .active()
    .andWhere(['like', 'title', 'laptop'])
    .all();
```

### Shared state between scopes

```typescript
await Product.query().atDate({ date: '2025-06-01' }).available().all();
```

`atDate` writes the date with `setState('date', …)`, `available` reads it with `getState('date')`.

### Subquery support (expression builders)

The query builder of `@blackcube/nodejs-query` builds only its own `Query` class as a sub-query. Any query of models
throws `NotSupportedError` when used as a subquery. Register your query classes where the connection is created:

```typescript
import { QueryExpressionBuilder } from '@blackcube/nodejs-query';
import { ActiveQuery } from '@blackcube/nodejs-active-record';

connection.getQueryBuilder().setExpressionBuilders(new Map([
    [ActiveQuery, QueryExpressionBuilder],
    [ProductQuery, QueryExpressionBuilder],
]));

Product.query().andWhere(['in', 'id', Tag.query().select('productId')]);
// SELECT * FROM `products` WHERE `products`.`id` IN (SELECT `productId` FROM `tags`)
```

The registry is looked up by the exact class: register every query class that is used as a sub-query.

## Elastic models

### Model setup

```typescript
class Article extends AbstractElasticActiveRecord {
    declare elasticSchemaId: number | null;

    protected id?: number;
    protected title = '';

    override tableName(): string {
        return '{{%articles}}';
    }

    static override query<TModel extends AbstractElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ArticleQuery<TModel> {
        return new ArticleQuery<TModel>(modelClass ?? this);
    }
}
```

`AbstractElasticActiveRecord` dispatches the property names, reads and writes the JSON column, and reads the
schemas. No mixin needed.

### Query class

```typescript
class ArticleQuery<TModel extends AbstractElasticActiveRecord = AbstractElasticActiveRecord> extends AbstractElasticQuery<TModel> {
}
```

`AbstractElasticQuery` extends `AbstractScopableQuery`: scopes, qualification and virtual columns in one class.

## Hazeltree models

### Model setup

```typescript
class Menu extends AbstractHazeltreeActiveRecord {
    protected id?: number;
    protected name = '';

    override tableName(): string {
        return '{{%menus}}';
    }

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): MenuQuery<TModel> {
        return new MenuQuery<TModel>(modelClass ?? this);
    }
}
```

### Query class

```typescript
class MenuQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractHazeltreeQuery<TModel> {
}
```

## Combined Elastic + Hazeltree

For models needing both dynamic attributes and tree structure:

```typescript
class Content extends AbstractHazeltreeElasticActiveRecord {
}
```

Query class:

```typescript
class ContentQuery<TModel extends AbstractHazeltreeElasticActiveRecord = AbstractHazeltreeElasticActiveRecord> extends AbstractHazeltreeElasticQuery<TModel> {
    // scopes, etc.
}
```

## Simple models (setter-first only)

For models that only need a row to fill their properties through their setters, without Elastic or Hazeltree:

```typescript
import { ActiveRecord, PopulateProperty } from '@blackcube/nodejs-active-record';

@PopulateProperty()
class SimpleModel extends ActiveRecord {
    // a row fills `name` by setName() when the model has one
}
```

## Wiring by feature

| Need | Model extends | Query extends |
|---|---|---|
| plain rows | `ActiveRecord` | `ActiveQuery` (default) |
| relations as properties, events | `MagicActiveRecord` | `ActiveQuery`, or `AbstractScopableQuery` for scopes |
| Elastic | `AbstractElasticActiveRecord` | `AbstractElasticQuery` |
| Hazeltree | `AbstractHazeltreeActiveRecord` | `AbstractHazeltreeQuery` |
| both | `AbstractHazeltreeElasticActiveRecord` | `AbstractHazeltreeElasticQuery` |

## Tests

```bash
npm test
```

The cases that read and write a database need one: `DB_URL` (`mysql://login:password@host:port/databaseName`) and
`DB_TABLE_PREFIX`, in a `.env` file or in the environment. They create and drop tables of their own, named
`nodeAr...`. Without `DB_URL` they are skipped. The values measured in PHP are in `tests/support/fixtures`.
