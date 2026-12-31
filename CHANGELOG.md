# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [1.0.1] - 2026-12-31

- `package.json` declares its keywords: `active-record`, `orm`, `mysql`, `mariadb`, `json`, `tree`.
- `@blackcube/php-compat` and `@blackcube/query` are required in `^1.0`.
- The test suites run one after the other (`maxWorkers: 1`): run together on one database server, their hooks that
  create the tables went past their time.

## [1.0.0] - 2026-12-19

Initial release.

- The port of `yiisoft/active-record` on `@blackcube/query`: `ActiveRecord`, `MagicActiveRecord` (relations
  and getters as properties, events), `ActiveQuery` (`one`, `all`, `each`, `batch`, `asArray`, `findByPk`, `with`,
  `joinWith`, `innerJoinWith`, `via`, `viaTable`, `inverseOf`), `link` / `unlink`, the optimistic lock, the event
  handlers as decorators (`DefaultValue`, `DefaultValueOnInsert`, `DefaultDateTimeOnInsert`, `SetValueOnUpdate`,
  `SetDateTimeOnUpdate`, `SoftDelete`, `EventHandlers`) and the access decorators (`ArrayAccess`, `ArrayIterator`,
  `Arrayable`, `CustomConnection`, `CustomTableName`, `Factory`, `PopulateProperty`).
- The port of `blackcube/active-record`: `AbstractScopableQuery` (named scopes, column qualification, formulae,
  batched `each()`), Elastic (`AbstractElasticActiveRecord`, `AbstractElasticQuery`, `ElasticSchema`,
  `ElasticSchemaCache`, `ElasticRulesManager`), Hazeltree (`AbstractHazeltreeActiveRecord`, `AbstractHazeltreeQuery`,
  `TreeHelper`, `Matrix`) and both together (`AbstractHazeltreeElasticActiveRecord`, `AbstractHazeltreeElasticQuery`).
- The same SQL and the same stored values as the PHP packages: a database written by one is read by the other.
- Documentation: `docs/` for developers, `llm-doc/` for LLMs, shipped in the package.
- Tested on a real database: the Cests of the PHP package case for case, and what the PHP gave for the same calls.
