# active-record — Integration

## Split

- Package: the model and query classes, the event dispatch, the Elastic schema cache, the tree computation. No configuration file, no framework.
- Caller: creates the connection and gives it to `ConnectionProvider`, writes the model and query classes, creates the tables (the PHP migrations do), applies the validation rules (`@blackcube/nestjs-active-record` under NestJS).

## Installation

```bash
npm install @blackcube/nodejs-active-record @blackcube/nodejs-query
```

`tsconfig.json`: `"experimentalDecorators": true` — the decorators are the legacy TypeScript ones, the form NestJS uses.

## Connection (`src/connection-provider.ts`)

```typescript
import { Connection } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '@blackcube/nodejs-active-record';

ConnectionProvider.set(new Connection({ url: process.env.DB_URL as string, tablePrefix: process.env.DB_TABLE_PREFIX ?? '' }));
```

| Method | Behaviour |
|---|---|
| `set(connection, name = 'default')` | every model takes the `default` connection |
| `get(name = 'default')` | `InvalidArgumentError: Connection with name 'default' does not exist.` without one |
| `has(name)`, `remove(name)`, `all()`, `clear()` | |

Another connection for a model: `@CustomConnection()` and `model.withConnectionName('archive')`, or an override of `db()`.

Set the connection before the first model is used; close it (`await connection.close()`) at the end of the process.

## Sub-queries of models

A query of models given as the **value of a condition** is built only when its class is registered on the query builder of the connection (measured on the build, 2026-12-09):

```typescript
import { QueryExpressionBuilder } from '@blackcube/nodejs-query';
import { ActiveQuery } from '@blackcube/nodejs-active-record';

Article.query().andWhere(['in', 'id', Tag.query().select('articleId')]);
// NotSupportedError: Expression of class ActiveQuery can not be built in QueryBuilder

connection.getQueryBuilder().setExpressionBuilders(new Map([
    [ActiveQuery, QueryExpressionBuilder],
    [ArticleQuery, QueryExpressionBuilder],        // each query class of the application
]));
// SELECT * FROM `articles` WHERE `id` IN (SELECT `articleId` FROM `tags`)
```

The registry is looked up by the exact class: register every query class that is used as a sub-query, where the connection is created. The package registers none.

## Tables

| Feature | Needs |
|---|---|
| a model | its table; the key and the columns are read from the schema |
| Elastic | on the model table: the JSON column (`_extras`) and the schema key (`elasticSchemaId`); the table `{{%elasticSchemas}}` |
| Hazeltree | on the model table: `path` (unique), `left`, `right`, `level` |
| `@SoftDelete` | a nullable date column (`deleted_at` by default) |
| optimistic lock | an integer column named by `optimisticLockPropertyName()` |

This package creates no table and has no migration.

## Wiring by feature

| Need | Model extends | Query extends |
|---|---|---|
| plain rows | `ActiveRecord` | `ActiveQuery` (default) |
| relations as properties, events | `MagicActiveRecord` | `ActiveQuery`, or `AbstractScopableQuery` for scopes |
| Elastic | `AbstractElasticActiveRecord` | `AbstractElasticQuery` |
| Hazeltree | `AbstractHazeltreeActiveRecord` | `AbstractHazeltreeQuery` |
| both | `AbstractHazeltreeElasticActiveRecord` | `AbstractHazeltreeElasticQuery` |

A model with its own query class overrides `static query()` (`scopes.md`).

## Build and tests

| Script (`package.json:48-55`) | Does |
|---|---|
| `npm run build` | `dist/index.cjs`, `dist/index.es.js`, `dist/types/` |
| `npm test` | Jest in ES-module mode with `--env-file-if-exists=.env` |
| `npm publish` | `prepublishOnly`: `npm run build` first, so the published `dist/` is built from the published `src/` |

- Real MySQL / MariaDB database, no mock: `.env` from `.env.example` (`DB_URL`, `DB_TABLE_PREFIX`). The suite creates and drops tables of its own, named `nodeAr…`; without `DB_URL` the cases that need a server are skipped (`dbDescribe`, `tests/support/database-helper.ts:12-17`).
- 32 spec files, 565 tests on 2026-12-19: the Cests of the PHP package case for case, plus the replay of what PHP returned for the same calls. `tests/readme.spec.ts` plays the examples of `docs/models.md`, `docs/api.md` and of these pages.
- Fixtures (`tests/support/fixtures/*.json`), measured in PHP: `php-active-record`, `php-active-query`, `php-relations`, `php-link`, `php-join-with`, `php-events` (65 steps), `php-scopable`, `php-elastic`, `php-elastic-query`, `php-elastic-rules` (56 schemas), `php-hazeltree-helpers`, `php-hazeltree-query` (78 navigations), `php-hazeltree-write` (51 scenarios, 373 steps), `php-hazeltree-elastic` (29 steps), `php-traits` (89 calls). A fixture is a measurement: never edit one to make a test pass.

## Differences of form with the PHP packages

| PHP | Here |
|---|---|
| synchronous | a promise for everything that reaches the database; `for await` on `each()` |
| traits (`ElasticTrait`, `HazeltreeTrait`, `ScopableTrait`…) | the abstract classes; `MagicRelationsTrait` + `MagicPropertiesTrait` + `EventsTrait` are `MagicActiveRecord` |
| attributes `#[DefaultDateTimeOnInsert]` | decorators `@DefaultDateTimeOnInsert(null, 'dateCreate')` |
| `$model->orders` reads the relation | `await model.relation('orders')`, then `model.orders` |
| `$query->active(active: false)` through `__call` | a method declared on the query class: `active({ active: false })` |
| `ElasticRulesManager::getRules()` gives `yiisoft/validator` rules by property | one list of plain objects, each with its property |
| `yiisoft/cache` | `ICache` (`get`, `set`, `delete`) |
| schemas kept for the process | kept an hour, in a cache that can be dropped from outside |
| uninitialized typed property | `undefined` |
| `IntegrityException` | `QueryError` of `@blackcube/nodejs-query` |
| `RepositoryTrait`, `PrivatePropertiesTrait`, `MagicComposeActiveRecordTrait`, the migration of the schema table | not in the package |
