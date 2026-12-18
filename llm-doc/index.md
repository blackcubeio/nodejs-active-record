# @blackcube/nodejs-active-record — LLM index

**Role:** the models of Blackcube for Node, on `@blackcube/nodejs-query`: a row as an object, queries that give models, relations, events, plus named scopes with qualified columns, Elastic (properties described by a JSON Schema, stored in one JSON column, usable as columns in a query) and Hazeltree (trees on rational numbers: `path`, `left`, `right`, `level`). No framework. Same method names, same SQL and same stored values as the PHP packages: a database written by one is read by the other.

## Package card

| | |
|---|---|
| Package | `@blackcube/nodejs-active-record` |
| Entry | the package root only (`package.json:11-17`); ES module and CommonJS; 81 runtime exports (`src/index.ts`) |
| Models | `AbstractActiveRecord`, `ActiveRecord`, `MagicActiveRecord`, `ConnectionProvider`, `isActiveRecord()`, `OptimisticLockError`, `isOptimisticLock()` |
| Queries | `ActiveQuery`, `JoinWith`, `AbstractScopableQuery`, `ScopeParameters`, `BatchedDataReader` |
| Events | `AbstractEvent`, 14 event classes (`BeforeInsert` … `AfterPopulate`), `EventDispatcher`, `EventDispatcherProvider`, `AttributeHandlerProvider`, decorators `DefaultValue`, `DefaultValueOnInsert`, `DefaultDateTimeOnInsert`, `SetValueOnUpdate`, `SetDateTimeOnUpdate`, `SoftDelete`, `EventHandlers` and their `…Handler` classes |
| Elastic | `AbstractElasticActiveRecord`, `AbstractElasticQuery`, `Elastic`, `ElasticSchema`, `ElasticSchemaCache`, `ElasticRulesManager`, `JsonSchemaRuleMapper`, `RuleType`, `ICache`, `MemoryCache` |
| Hazeltree | `AbstractHazeltreeActiveRecord`, `AbstractHazeltreeQuery`, `Hazeltree`, `HazeltreeQuery`, `HazeltreeScope`, `HazeltreeDirection`, `TreeHelper`, `Matrix`, `isHazeltree()` |
| Combined | `AbstractHazeltreeElasticActiveRecord`, `AbstractHazeltreeElasticQuery` |
| Access decorators | `ArrayAccess`, `ArrayIterator`, `Arrayable`, `CustomConnection`, `CustomTableName`, `Factory`, `PopulateProperty`, `isArrayable()` |
| Errors | `InvalidCallError`, `InvalidConfigError`, `UnknownPropertyError`, `UnknownScopeError`, `OptimisticLockError` (all extend `QueryError` of `@blackcube/nodejs-query`), `InvalidItemConfigurationError`, `InvalidSegmentError` |
| Requires | `@blackcube/nodejs-query` ^1.0.0-beta01, `@blackcube/nodejs-php-compat` ^1.0.0-beta07, `ajv` ^8.20.0 (`package.json:21-25`); TypeScript `"experimentalDecorators": true`; MySQL / MariaDB (`JSON_VALUE()`) |
| PHP counterpart | `yiisoft/active-record` + `blackcube/active-record` |
| License | BSD-3-Clause |

## Rules

- Everything that reads or writes the database is a promise: `await` before `one()`, `all()`, `count()`, `save()`, `delete()`, `relation()`; `for await` on `each()` and `batch()`.
- The schema of a table is read by the first method that reads or writes the table. A method that is not a promise (`propertyValues()`, `hasProperty()`, `newValues()`, the conditions of an Elastic query, `@SoftDelete` at `query()`) needs it read: `await model.readTableSchema()` first, or `InvalidConfigError: The schema of the table was not read yet`.
- One base class per model: `ActiveRecord` (plain), `MagicActiveRecord` (relations, properties, events), `AbstractElasticActiveRecord`, `AbstractHazeltreeActiveRecord`, `AbstractHazeltreeElasticActiveRecord`. The PHP traits are these classes; there is no mixin.
- A relation is read by `await model.relation(name)` or by `with(name)`; `model.<name>` before that throws `InvalidCallError`.
- A scope is called by a method the query class declares, with an object: `active({ active: false })`.
- Hazeltree columns and the Elastic JSON column are read-only from outside: write the tree by `saveInto()` / `saveBefore()` / `saveAfter()`, the JSON by the elastic properties.
- Tree order is `natural()` / `reverse()` on the query, never an `orderBy` on `left`.
- Elastic properties are named as columns in conditions and sorts; never write `JSON_VALUE` or the JSON column by hand.
- A query of models given as the value of a condition (`['in', 'id', subQuery]`) needs its class registered on the query builder of the connection (`integration.md`).
- A column is never declared `#name`: the model cannot reach a private field.

## Parts

| File | Content | Read when |
|---|---|---|
| `models.md` | `ActiveRecord` (state, writes, static-like helpers), `MagicActiveRecord` (name lookup, errors), relations (`hasOne`, `hasMany`, `via`, `link`), events and handler decorators, access decorators. | before writing a model |
| `scopes.md` | `ActiveQuery` (what it adds to `Query`), scopes, shared state, column qualification, formulae, batched `each()`. | before writing a query class or a scope |
| `elastic.md` | Storage, schema loading and cache, property access, serialization, metadata, queries, validation rules. | before using dynamic properties |
| `hazeltree.md` | Columns, writes, level helpers, navigation, order, `TreeHelper`. | before handling a tree |
| `integration.md` | Connection, tables, wiring by feature, sub-query builders, build, tests, fixtures, differences of form with PHP. | before plugging the package in |
| `extension.md` | Overridable names and hooks, scopes, event handlers, cache, what does not extend. | before extending |
