# API — Scopes & Qualification

Core scope system, column qualification, and formulae. For Elastic and Hazeltree APIs, see [elastic.md](elastic.md)
and [hazeltree.md](hazeltree.md).

## Interfaces

### IScope

Contract for named query scopes. Each scope has a name (the one the query class calls) and a `process()` method.

```typescript
interface IScope {
    process(query: IScopableQuery, modelClass: IActiveRecordConstructor, parameters?: IScopeParameters | null): void;
}

interface IScopeConstructor {
    new (): IScope;
    name(): string;
}
```

**Example — an ActiveScope:**

```typescript
import type { IActiveRecordConstructor, IScopableQuery, IScope, IScopeParameters } from '@blackcube/nodejs-active-record';

class ActiveScope implements IScope {
    static name(): string {
        return 'active';
    }

    process(query: IScopableQuery, modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        query.andWhere({ active: parameters?.value('active') ?? true });
    }
}
```

The scope receives the class of the model, where PHP receives its name.

### IScopableQuery

Contract for queries supporting scope registration and shared state.

| Method | Description |
|--------|-------------|
| `addScope(ScopeClass): this` | Register a scope by its class, under `ScopeClass.name()`; a scope of the same name is replaced |
| `removeScope(ScopeClass): this` | Unregister a scope |
| `hasScope(ScopeClass): boolean` | Check if a scope is registered |
| `setState(key, value): this` | Store shared state |
| `getState(key, defaultValue = null)` | Read shared state |

`AbstractScopableQuery` adds `scope(name, parameters = null): this`, which calls
`process(query, modelClass, parameters)` of the scope registered under that name.

### IScopeParameters

Parameter bag carrying the named arguments of a scope call.

| Method | Description |
|--------|-------------|
| `value(name: string): unknown` | Get parameter value, `null` if missing |

### IFormulaeExpression

Interface for queries that build computed expressions from column lists.

| Method | Description |
|--------|-------------|
| `buildFormulae(callback, columns, params): Expression` | Passes each qualified column (real or virtual) to `callback`, joins the returned SQL fragments with ` + ` into one `Expression` with `params` bound |

## Classes

### ScopeParameters

Immutable implementation of `IScopeParameters`, backed by a plain object.

```typescript
const parameters = new ScopeParameters({ active: false });
parameters.value('active');    // false
parameters.value('missing');   // null
```

### Abstract query classes

| Class | Extends | Implements |
|-------|---------|------------|
| `AbstractScopableQuery` | `ActiveQuery`, with scopes, qualification, formulae, batched `each()` | `IFormulaeExpression`, and the methods of `IScopableQuery` |
| `AbstractElasticQuery` | `AbstractScopableQuery`, + virtual columns | + `IElasticQuery` |
| `AbstractHazeltreeQuery` | `AbstractScopableQuery`, + tree navigation | + `IHazeltreeQuery` |
| `AbstractHazeltreeElasticQuery` | `AbstractElasticQuery`, + tree navigation | + both |

### Abstract AR classes

| Class | Extends | Implements |
|-------|---------|------------|
| `AbstractElasticActiveRecord` | `MagicActiveRecord` | `IElastic` |
| `AbstractHazeltreeActiveRecord` | `MagicActiveRecord` | `IHazeltree` |
| `AbstractHazeltreeElasticActiveRecord` | `AbstractElasticActiveRecord` | `IElastic`, `IHazeltree` |

## AbstractScopableQuery

### Scopes

There is no magic call: the query class declares one method for each scope it calls, and the method takes an object.

```typescript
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
```

An empty object or `null` gives the scope `null` parameters. An unknown name throws an `UnknownScopeError`
(`Unknown scope or method: ArticleQuery::nope()`).

### Column qualification

Auto-prefixes unqualified column names in `where()`, `andWhere()`, and `orWhere()` conditions with the alias of the
query, or with the table of the model.

```typescript
Article.query().active({ active: false });
// SELECT * FROM `articles` WHERE `articles`.`active` = FALSE
Article.query().alias('a').active();
// SELECT * FROM `articles` `a` WHERE a.`active` = TRUE
```

| Method | Behavior |
|--------|----------|
| `where(condition, params)` | Qualifies simple columns before delegating |
| `andWhere(condition, params)` | Same |
| `orWhere(condition, params)` | Same |
| `alias(alias)` | Resets cached qualifier |

Handles hash conditions (`{ col: value }`), operator conditions (`['>', 'col', value]`), and nested `and`/`or`/`not`.
Does not touch raw SQL strings, `Expression` objects, names with a `.`, a `(` or a `[[`, nor `select`, `groupBy`,
`having`, `orderBy`, `on`.

The qualifier is worked out once and `alias()` resets it: a condition given before `alias('t')` keeps the table name,
the next ones take `t`. Call `alias()` first.

### Shared state

`setState()` and `getState()` hold what the scopes of one query share: a scope writes a value, a later one reads it.

### Formulae

```typescript
query.buildFormulae((column) => `LENGTH(${column})`, ['title', 'body'], {});
// LENGTH({{%articles}}.[[title]]) + LENGTH({{%articles}}.[[body]])
```

### Batched each

`each(batchSize = 100)` reads the query through `batch()`, so relations loaded with `with()` cost one query per
batch instead of one per row. Models are returned one by one by a `BatchedDataReader`.

```typescript
for await (const article of Article.query().with('tags').each()) {
    // one model after the other
}
```

The reader is iterable only: `count()`, `indexBy()` and `resultCallback()` throw a `LogicError` of
`@blackcube/nodejs-query`. Count with
`await query.count()`.

## Simple models (setter-first)

`@PopulateProperty()`: a row fills a property through its setter when the model has one (`name` by `setName()`).
The Elastic and Hazeltree models already do.

## MagicCompose

`MagicComposeActiveRecordTrait` is not ported. A model that needs Elastic and/or Hazeltree extends the abstract class
that gives them.
