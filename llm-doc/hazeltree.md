# active-record — Hazeltree (trees on rational numbers)

Files: `src/abstract-hazeltree-active-record.ts`, `src/abstract-hazeltree-query.ts`, `src/hazeltree/hazeltree.ts` (the node), `src/hazeltree/hazeltree-query.ts` (the conditions), `src/hazeltree/helpers/tree-helper.ts`, `src/hazeltree/helpers/matrix.ts`.

## Columns

| Column | Type | Override on the model |
|---|---|---|
| `path` | VARCHAR, unique, dot notation (`1.2.3`) | `pathColumn()` |
| `left` | DOUBLE or DECIMAL | `leftColumn()` |
| `right` | DOUBLE or DECIMAL | `rightColumn()` |
| `level` | INT, `1` = root | `levelColumn()` |

The four values are computed from the path (`TreeHelper`). Read them by `getPath()`, `getLeft()`, `getRight()`, `getLevel()`, `isRoot()`. They are read-only from outside: writing one → `Error: Cannot set read-only tree property <Class>::$path. Use saveInto(), saveBefore() or saveAfter(), or protectHazeltree(false).` (`src/hazeltree/hazeltree.ts:342`); `protectHazeltree(false)` lifts it — writing the path then does not recompute the bounds nor the level.

`left` and `right` are written with 14 significant digits, as PHP writes them: a tree written here is read by PHP, digit for digit.

## Wiring

```typescript
class PageQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractHazeltreeQuery<TModel> {
}

class Page extends AbstractHazeltreeActiveRecord {
    protected id?: number;
    protected name = '';

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): PageQuery<TModel> {
        return new PageQuery<TModel>(modelClass ?? this);
    }
}
```

The query of the model must be a tree query: `relativeQuery()` is typed `ActiveQuery<this> & IHazeltreeQuery`.

## Writing

| Operation | Behaviour |
|---|---|
| `await save()` on a new node without a path | the next root (`1`, `2`…); returns nothing |
| `await saveInto(target, attributeNames = null)` | new node: last child of the target; existing node: moved there with its subtree; returns `true` |
| `await saveBefore(target, …)`, `saveAfter(target, …)` | inserted or moved before / after the target; the next siblings are shifted; returns `true` |
| `target` as a string | the node of that path; none → `InvalidItemConfigurationError: Node with path "<path>" not found` |
| a new node that already has a path | `InvalidItemConfigurationError: Cannot "saveInto()" a new record with a node path` (same for before / after) |
| a move into itself or into its own subtree | `canMove()` is `false`: the node is saved, nothing moves, the method still returns `true` |
| `await delete()` | the node and its descendants; the next siblings move back; returns the number of rows |

- Each write of the tree runs in a transaction: an error in the middle of a move leaves the table as it was.
- After `delete()` the model is new again and keeps its path.
- Example (README, played by `tests/readme.spec.ts`): `home.save()` → `1`; `about.saveInto(home)` → `1.1`; `news.saveBefore(about)` → `1.1`, about is `1.2`; `contact.saveAfter('1.2')` → `1.3`; `news.delete()` → contact is `1.2`.

`canMove(targetPath: string): boolean`. Level helpers: `await getSubtreeDepth()`, `getMaxLevelIfMoveBefore(target)`, `getMaxLevelIfMoveAfter(target)`, `getMaxLevelIfMoveInto(target)`, `wouldExceedMaxLevel(target, 'before' | 'after' | 'into', maxLevel)` — another mode → `InvalidArgumentError: Invalid move mode: <mode>`.

## Reading (`AbstractHazeltreeQuery`)

`node.relativeQuery()` is the query of the model for that node (`forNode(node)`). The methods only note what is asked; the conditions are written when the SQL is built (`prepare()`, `src/hazeltree/hazeltree-query.ts:66-183`).

| Method | Selects |
|---|---|
| `roots()` | level 1; no node needed |
| `children()` | the direct children; with `includeDescendants()` the whole subtree |
| `parent()` | the direct parent; with `includeAncestors()` every ancestor |
| `siblings()` | same parent, same level; with `next()` / `previous()` the ones after / before the node |
| `excludingSelf()`, `excludingDescendants()` | everything but the node / but its descendants; together: everything but the subtree |

- `includeSelf()` adds the node: with `children()` only together with `includeDescendants()`, with `parent()` only together with `includeAncestors()` (the level condition leaves it out otherwise), always with `siblings()`.
- The last scope asked wins: `children().excludingSelf()` excludes, `excludingSelf().children()` reads the children.
- Without a node (`Page.query().children()`), a scope other than `roots()` adds no condition, only the order.
- `next()` and `previous()` without `siblings()` change only the order.
- Order: when the query has no `orderBy()`, `left` ascending (`natural()`); `previous()` makes it descending (closest first); `reverse()` turns it round. Never write an `orderBy` on `left`.
- The tree columns are qualified by the alias of the query, by the table of the model otherwise.
- A node that was not saved: `siblings()` throws `TypeError` (as PHP does).

```typescript
await home.relativeQuery().children().all();                                    // News, About, Contact
await contact.relativeQuery().parent().includeAncestors().includeSelf().all();  // Home, Contact
await news.relativeQuery().siblings().next().all();                             // About, Contact
await Page.query().roots().all();                                               // Home
```

Read a branch in one query and loop over it; do not recurse with one query for each level.

## `TreeHelper` (static, no database)

Measured on the build, 2026-12-09:

| Call | Result |
|---|---|
| `getLeft('1')`, `getRight('1')` | `1`, `2` |
| `getLeft('1.2')`, `getRight('1.2')` | `1.6666666666666667`, `1.75` |
| `getLeft('1.2.3')`, `getRight('1.2.3')` | `1.7333333333333334`, `1.736842105263158` |
| `getLevel('1.2.3')` | `3` |
| `getLastSegment('1.2.3')` | `3n` (a `bigint`) |
| `getBasePath('1.2.3')` | `'1.2'` |
| `convert(getParent('1.2.3'))`, `getParent('1')` | `'1.2'`, `null` |
| `getAncestorPaths('1.2.3')` | `['1', '1.2']` |
| `isAncestorOf('1.2', '1.2.3')`, `('1.2', '1.20')`, `('1.2', '1.2')` | `true`, `false`, `false` |
| `convert('1.0')`, `convert('a')`, `buildSegmentMatrix(0n)` | `InvalidSegmentError: Tree segment must be greater than 0` |

`convert(path)` gives a `Matrix`, `convert(matrix)` a path. `buildMoveMatrix(from, to, bump = 0n)`, `buildSegmentMatrix(segment)`, `buildBumpMatrix(offset = 0n)`, `getRootMatrix()` are the matrices of the moves. `PATH_SEPARATOR` is `.`. Segments and matrix values are `bigint`; level, `left`, `right` are `number`.

## Elastic and Hazeltree together

`AbstractHazeltreeElasticActiveRecord` (extends `AbstractElasticActiveRecord`) with `AbstractHazeltreeElasticQuery` (extends `AbstractElasticQuery`). A name the model does not have as a member is an elastic property first, then a tree property: a schema is not to name a property `path`, `left`, `right` or `level`.

```typescript
await books.relativeQuery().children().andWhere({ price: 25.5 }).all();
```
