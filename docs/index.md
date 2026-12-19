# ActiveRecord

Models and queries of models on `@blackcube/nodejs-query`, scoped queries, elastic dynamic attributes, Hazeltree
nested sets — the Node port of `yiisoft/active-record` and of `blackcube/active-record`.

The same method names, the same SQL, the same rows: a database written by the PHP is read by Node, and the other way
round. No framework.

## Why ActiveRecord?

| Problem | Usual approach | ActiveRecord approach |
|---------|---------------|----------------------|
| Reusable query filters | Copy-paste `andWhere()` everywhere | Named scope: `.active()` |
| Filter parameters | Positional arguments, `parameters[0]` | Named parameters: `active({ active: true })` |
| Ambiguous columns in JOINs | Manual `table.column` everywhere | Transparent qualification |
| Sharing state between scopes | Global variables or hacks | `setState()` / `getState()` |
| Dynamic attributes per schema | One table per type, or EAV | JSON column + JSON Schema |
| Tree structure in RDBMS | Parent-child or sequential nested sets | Rational numbers, no global renumbering |

**Scopes are named.** `.active()` not `.andWhere({ active: true })`.

**Elastic stores JSON.** You manipulate properties. Validation rules are built from the JSON Schema
(`ElasticRulesManager`); running the validation is up to you, or to `@blackcube/nestjs-active-record` under NestJS.
Queries are transparent.

**Hazeltree reads branches in one query.** Writes only touch siblings. No cache needed.

## Prerequisites

- Node with ES2022
- TypeScript with `"experimentalDecorators": true`
- MySQL/MariaDB (for JSON column support and tree queries)
- `@blackcube/nodejs-query`, `@blackcube/nodejs-php-compat`, `ajv` — installed with the package

## Caveats

**Everything that reaches the database is a promise.** `await` before `one()`, `all()`, `count()`, `save()`,
`delete()`, `relation()`; `for await` on `each()` and `batch()`.

**The schema of a table is read by the first method that reads or writes it.** A method that is not a promise —
`propertyValues()`, `hasProperty()`, `newValues()` — needs it: on a model that was neither read nor written yet,
`await model.readTableSchema()` first.

**Column qualification is not magic.** It handles hash conditions, operator conditions, and nested `and`/`or`. It does
NOT touch raw SQL strings or `Expression` objects.

**Elastic virtual columns use JSON_VALUE().** Performance depends on your MySQL version and JSON column indexing. For
high-volume queries, consider generated columns.

**Hazeltree writes touch siblings.** Moving a node updates all following siblings and their descendants. This is
much better than sequential nested sets (which update the entire tree), but it's not O(1). For very wide trees
(hundreds of siblings), batch operations are noticeable.

**Only ONE base class per model.** There is no mixin: a model that needs Elastic and Hazeltree extends
`AbstractHazeltreeElasticActiveRecord`, which dispatches to both.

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

## Table of contents

- [Installation](installation.md)
- [Models, queries, relations, events](models.md)
- [API — Scopes & Qualification](api.md)
- [API — Elastic](elastic.md)
- [API — Hazeltree](hazeltree.md)
- [Integration](integration.md)
