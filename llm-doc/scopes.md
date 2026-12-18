# active-record — Queries, scopes, qualification

Files: `src/active-query.ts` (`ActiveQuery`, `:96`), `src/abstract-scopable-query.ts`, `src/scope-parameters.ts`, `src/scope.interfaces.ts`, `src/batched-data-reader.ts`.

## `ActiveQuery<TModel>`

A `Query` of `@blackcube/nodejs-query` — same clauses, same conditions (see its `llm-doc`) — built for a model class: `Model.query()` or `new ActiveQuery(Model)`. `from` is the table of the model.

| Method | Returns / does |
|---|---|
| `await one()` | `TModel \| null` (`:389`) |
| `await all()` | `TModel[]`; a `Map` with `indexBy()` (`:152`) |
| `each()` | a `DataReader<TModel>`, read with `for await` (`:208`) |
| `batch(batchSize = 100)` | lists of models, read with `for await` (`:179`) |
| `asArray(value = true)` | rows (`IRow`) in place of models (`:170`) |
| `await findByPk(values)` | the model of a key: a value, a list, or `{ column: value }`; `InvalidArgumentError` when the count of values is not the count of key columns (`:223-240`) |
| `alias(alias)` | the alias of the table of the model (`:134`) |
| `with(...relations)`, `joinWith(…)`, `innerJoinWith(…)`, `via(…)`, `viaTable(…)`, `inverseOf(…)` | relations (`models.md`) |
| `on(condition, params = {})`, `andOn(…)`, `orOn(…)` | the `ON` of the join of a relation |
| `sql(sql)` | the SQL the query runs in place of the one it builds, with the parameters of the query (`:525-532`) |
| `count()`, `exists()`, `scalar()`, `column()`, `sum()`… | as `Query` |
| `getModel()`, `isAsArray()`, `isMultiple()`, `getWith()`, `getVia()`, `getLink()`, `getPrimaryModel()`, `getInverseOf()`, `getJoinsWith()`, `getOn()`, `getSql()` | read the state |

The query is typed by its model: `await Customer.query().one()` is `Customer | null`.

A model that needs its own query class overrides `static query()`:

```typescript
class Article extends ActiveRecord {
    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ArticleQuery<TModel> {
        return new ArticleQuery<TModel>(modelClass ?? this).addScope(ActiveScope).addScope(LanguageScope);
    }
}
```

## `AbstractScopableQuery`

Extends `ActiveQuery` with four things (`:21-42`). The Elastic and Hazeltree queries extend it.

### Scopes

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
}
```

| Method | Behaviour |
|---|---|
| `addScope(ScopeClass)` | an instance kept under `ScopeClass.name()`; a scope of the same name is replaced (`:59-63`) |
| `removeScope(ScopeClass)`, `hasScope(ScopeClass)` | by the name of the class |
| `scope(name, parameters = null)` | calls `process(query, modelClass, parameters)`; an empty object or `null` gives the scope `null`; an unknown name → `UnknownScopeError: Unknown scope or method: ArticleQuery::nope()` (`:139-153`) |
| `setState(key, value)`, `getState(key, defaultValue = null)` | what the scopes of one query share |

- There is no magic call: a scope is reachable only through the method the query class declares for it.
- `ScopeParameters` (`src/scope-parameters.ts`) is immutable; `value(name)` of a missing key is `null`.
- The scope receives the class of the model, where PHP receives its name.

### Column qualification

`where()`, `andWhere()` and `orWhere()` write the columns with the alias of the query, or with the table of the model (`qualifyCondition()`, `:205-230`). A scope gives plain names.

| Query (measured on the build, 2026-12-09; prefix `bc_`) | SQL |
|---|---|
| `.active()` | ``WHERE `bc_articles`.`active` = TRUE`` |
| `.active({ active: false })` | ``WHERE `bc_articles`.`active` = FALSE`` |
| `.alias('a').active()` | ``FROM `bc_articles` `a` WHERE a.`active` = TRUE`` |
| `.andWhere(['like', 'title', 'x'])` | `` `bc_articles`.`title` LIKE '%x%' `` |
| `.andWhere(['or', { a: 1 }, ['>', 'b', 2]])` | `` (`bc_articles`.`a` = 1) OR (`bc_articles`.`b` > 2) `` |
| `.andWhere('c = 1')` | `c = 1` — a string is left as it is |
| `.andWhere({ 't.d': 1, 'LOWER(e)': 'x' })` | `` (`t`.`d` = 1) AND (LOWER(e) = 'x') `` — a name with a `.`, a `(` or a `[[` is left as it is |
| `.orderBy({ title: SortDirection.DESC })` | ``ORDER BY `title` DESC`` — sorts are not qualified |

- Qualified: the keys of a hash, the column of an operator, each operand of `and` / `or` / `not`. Not qualified: an expression, a SQL string, `select`, `groupBy`, `having`, `orderBy`, `on`.
- The qualifier is worked out once and `alias()` resets it: a condition given before `alias('t')` keeps the table name, the next ones take `t` (measured against PHP, `php-scopable.json`). Call `alias()` first.

### Formulae

`buildFormulae(callback: (column: string) => string, columns: string[], params: IParams): Expression` (`:82-88`): what the callback gives for each qualified column, joined by ` + `.

```typescript
query.buildFormulae((column) => `LENGTH(${column})`, ['title', 'body'], {});
// LENGTH({{%articles}}.[[title]]) + LENGTH({{%articles}}.[[body]])
```

### Batched `each()`

`each(batchSize = 100)` returns a `BatchedDataReader` (`:96-98`): the models are read by batches, so a relation asked by `with()` costs one query for each relation and each batch — not one for each model.

The reader only iterates: `count()`, `indexBy()` and `resultCallback()` on it throw `LogicError` (`… is not supported on a batched data reader.`, `src/batched-data-reader.ts:25-58`). Count with `await query.count()`.
