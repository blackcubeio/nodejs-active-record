# active-record — Extension

## Extension points

| Where | Member | Use |
|---|---|---|
| any model | `tableName(): string` | the table (default: the class name in snake case, with the prefix) |
| | `db(): Connection` | another connection |
| | `primaryKey(): string[]`, `propertyNames(): string[]` | another key or column list than the schema gives |
| | `static query()` | the query class of the model, with its scopes |
| | `relationQuery(name)` (plain model), `get<Name>Query()` (`MagicActiveRecord`) | the relations |
| | `optimisticLockPropertyName(): string` | turns the optimistic lock on |
| Elastic model | `elasticColumn()`, `elasticSchemaColumn()` | the two column names |
| | `getPropertyLabels()`, `getPropertyHints()`, `getPropertyPlaceholders()`: `Record<string, string>` | texts that come before those of the schema |
| | `ElasticSchema.table` (static) | the schema table |
| | `ElasticSchemaCache.setCache(cache)`, `setCacheDuration(seconds \| null)` | where and how long the schemas are kept |
| | `Elastic.logger` (static, `IElasticLogger`: `error(message, context)`) | told of a schema `ajv` refuses |
| Hazeltree model | `pathColumn()`, `leftColumn()`, `rightColumn()`, `levelColumn()` | the four column names |
| query class | methods that call `this.scope(name, parameters)` | the scopes |
| | `addScope(ScopeClass)` in `static query()` | which scopes the query has |
| events | `@EventHandlers(provider)`, `EventDispatcherProvider.set(modelClass, dispatcher)` | handlers of the application |
| access | `fields()`, `extraFields()` on an `@Arrayable()` model; `withFactory(factory)` on a `@Factory()` model | |

## A scope

```typescript
export class LanguageScope implements IScope {
    static name(): string {
        return 'language';
    }

    process(query: IScopableQuery, modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        const languageId = parameters?.value('languageId') ?? query.getState('languageId');

        if (languageId !== null) {
            query.andWhere({ languageId });
        }
    }
}
```

- `static name()` is the name the query calls it by; `process()` receives the query, the class of the model and the parameters (`null` when called without any) (`src/scope.interfaces.ts:23-34`).
- Give plain column names: the query qualifies them.
- Share between scopes of one query through `setState()` / `getState()`.

## An event handler

```typescript
class ResetCacheHandler extends AttributeHandlerProvider {
    getEventHandlers(): IEventHandler[] {
        return [
            this.handler(AfterInsert, (event) => this.reset(event)),
            this.handler(AfterDelete, (event) => this.reset(event)),
        ];
    }
}

@EventHandlers(new ResetCacheHandler())
class Customer extends MagicActiveRecord {
    @EventHandlers(new DefaultValueOnInsertHandler('new'))
    protected status: string | null = null;
}
```

- `AttributeHandlerProvider` (`src/events/handlers/attribute-handler-provider.ts`): `getEventHandlers()` abstract, `handler(eventClass, listener)` protected, `getPropertyNames()` / `setPropertyNames()`. Declared on a property, the provider is given the name of that property.
- Declared on a class, the handlers are those of that class only; declared on a property they go with it to the classes that extend its class (`src/events/handlers/event-handlers.decorator.ts:20-50`).
- The dispatcher of a class is created at its first event and kept: `EventDispatcherProvider.reset()` forgets them all, `set(modelClass, dispatcher)` gives one (`IEventDispatcher`: `dispatch(event)` awaited, `dispatchSync(event)`).
- A listener of `BeforeCreateQuery`, `AfterCreateQuery`, `BeforePopulate` or `AfterPopulate` must not return a promise.

## A cache for the schemas

```typescript
class RedisCache implements ICache {
    async get<TValue = unknown>(key: string): Promise<TValue | null> { … }
    async set(key: string, value: unknown, ttl: number | null = null): Promise<void> { … }
    async delete(key: string): Promise<void> { … }
}

ElasticSchemaCache.setCache(new RedisCache());
```

Deleting the key `ElasticSchemaCache.KEY` from another process has the schemas read again by every process that shares the cache.

## Internal

| Element | Reason |
|---|---|
| `src/internal/` (joins, relation populating, array helper) | not exported |
| `Elastic`, `Hazeltree`, `HazeltreeQuery` | exported: the logic the abstract classes hand over to. Extend the abstract classes, not these; they serve an object that is not a model (the standalone node of the tests) |
| `TREE`, `ELASTIC` symbols | where a model keeps its delegate; for the package's own classes |
| `Matrix` | the computation of the moves; reach it through `TreeHelper` |

## Not extensible

| Element | Reason |
|---|---|
| composing Elastic or Hazeltree onto an arbitrary class | no mixin and no trait: one of the five base classes is extended |
| magic call of a scope | a scope is reached only by a method declared on the query class |
| the lookup order of a magic name | member, getter, column, loaded relation; with Elastic: elastic first, then tree, then model |
| what an Elastic query converts | conditions and sorts given by column only; `select`, `groupBy`, `having` are written by hand |
| the storage of Elastic | one JSON column read by `JSON_VALUE()`: MySQL / MariaDB only |
| the form of the validation rules | the eleven `RuleType`; a keyword of the schema outside the table of `elastic.md` gives no rule |
| the schema reader | `ajv` without strict mode, created inside `Elastic` |
