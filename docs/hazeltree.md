# Hazeltree — Nested Sets with Rational Numbers

> **Attribution**
>
> Hazeltree implements **Dan Hazel**'s research (2008): *"Using rational numbers to key nested sets"*.
> Builds on Vadim Tropashko's work (2005) and Joe Celko's nested sets.
>
> [Read the original paper on arXiv](https://arxiv.org/abs/0806.3115)

Tree structure in a relational database. Read entire branches in one query. Write without global renumbering.

## How It Works

### Storage

| Column | Purpose |
|--------|---------|
| `path` | Dot notation path (e.g., `1.2.3`) |
| `left` | Left boundary value (rational number) |
| `right` | Right boundary value (rational number) |
| `level` | Depth in tree (1 = root) |

Instead of sequential integers, Hazeltree uses rational fractions derived from 2x2 matrices. There is always room
between two values to insert a new element. No global renumbering.

`left` and `right` are written with 14 significant digits, as the PHP writes them: a tree written here is read by
the PHP, digit for digit.

### Architecture

```
TreeHelper                    — path/matrix conversion, left/right calculation
Matrix                        — immutable 2x2 matrix with fluent interface
Hazeltree                     — the node logic, held by the model
AbstractHazeltreeActiveRecord — the model: tree properties + AR overrides + tree operations
IHazeltree                    — contract for tree models
AbstractHazeltreeQuery        — tree navigation (children, parent, siblings, roots)
```

## Setup

### Model

```typescript
import { type AbstractActiveRecord, AbstractHazeltreeActiveRecord, type IModelSource } from '@blackcube/nodejs-active-record';

class Menu extends AbstractHazeltreeActiveRecord {
    protected id?: number;
    protected name = '';

    override tableName(): string {
        return '{{%menus}}';
    }

    setName(name: string): void {
        this.name = name;
    }

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): MenuQuery<TModel> {
        return new MenuQuery<TModel>(modelClass ?? this);
    }
}
```

### Query class

```typescript
import { type AbstractActiveRecord, AbstractHazeltreeQuery } from '@blackcube/nodejs-active-record';

class MenuQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractHazeltreeQuery<TModel> {
    // scopes, etc.
}
```

The query of the model must be a tree query: `relativeQuery()` is the query of the model for that node.

## Writing

Each write of the tree runs in a transaction: an error in the middle of a move leaves the table as it was.

### Create root nodes

```typescript
const home = new Menu();
home.setName('Home');
await home.save();    // Automatically gets path '1'

const blog = new Menu();
blog.setName('Blog');
await blog.save();    // path '2'
```

### Create children

```typescript
const about = new Menu();
about.setName('About');
await about.saveInto(home);    // path '1.1'

const contact = new Menu();
contact.setName('Contact');
await contact.saveInto(home);  // path '1.2'
```

### Insert before / after

```typescript
const services = new Menu();
services.setName('Services');
await services.saveBefore(contact);   // path '1.2', contact becomes '1.3' in the table
await contact.refresh();              // ... and in memory

const faq = new Menu();
faq.setName('FAQ');
await faq.saveAfter(contact);         // path '1.4'
```

A target is a node or a path: `saveAfter('1.3')`. A node held in memory keeps the path it was read with: read again a
node that a write of the tree has shifted before writing with it (see below).

### Move existing nodes

```typescript
// Move About into Blog
await about.saveInto(blog);

// Move Services before FAQ: both moved back when About left Home, read them again first
await services.refresh();
await faq.refresh();
await services.saveBefore(faq);
```

A write is computed from the paths the nodes hold in memory, and only the node written and its target are read again
after it. A node that another write of the tree has shifted is read again (`await node.refresh()`) before it is
written or given as a target; a target can also be given by its path. An existing node is moved with its subtree. A move into itself or into its own subtree moves nothing (`canMove()` is
`false`).

### Delete

```typescript
// Deletes node and all descendants, closes the gap
await services.delete();
```

## Reading

### Navigation

```typescript
// Direct children
const children = await home.relativeQuery().children().all();

// All descendants (recursive)
const descendants = await home.relativeQuery().children().includeDescendants().all();

// Parent
const parent = await about.relativeQuery().parent().one();

// Breadcrumb (all ancestors)
const breadcrumb = await about.relativeQuery().parent().includeAncestors().includeSelf().all();

// Siblings
const siblings = await about.relativeQuery().siblings().all();

// Next sibling
const next = await about.relativeQuery().siblings().next().one();

// Previous sibling
const previous = await about.relativeQuery().siblings().previous().one();

// All roots
const roots = await Menu.query().roots().all();
```

### Sorting

```typescript
// Natural order (left ASC) — default
const natural = await home.relativeQuery().children().natural().all();

// Reversed order (left DESC)
const reversed = await home.relativeQuery().children().reverse().all();
```

Never write an `orderBy` on `left`.

### Exclusion

```typescript
// Exclude self
const others = await node.relativeQuery().excludingSelf().all();

// Exclude descendants
const flat = await node.relativeQuery().excludingDescendants().all();
```

### Level constraints

```typescript
const depth = await node.getSubtreeDepth();
const maxLevel = await node.getMaxLevelIfMoveInto(target);
const wouldExceed = await node.wouldExceedMaxLevel(target, 'into', 5);
```

## Combining with Elastic

For models that need both tree structure and dynamic attributes:

```typescript
import { AbstractHazeltreeElasticActiveRecord, AbstractHazeltreeElasticQuery } from '@blackcube/nodejs-active-record';

class Content extends AbstractHazeltreeElasticActiveRecord {
}

class ContentQuery<TModel extends AbstractHazeltreeElasticActiveRecord = AbstractHazeltreeElasticActiveRecord> extends AbstractHazeltreeElasticQuery<TModel> {
    // Both elastic virtual columns and tree navigation
}
```

A name the model does not have as a member is an elastic property first, then a tree property: a schema is not to
name a property `path`, `left`, `right` or `level`.

## API Reference

### IHazeltree

| Method | Description |
|--------|-------------|
| `getPath()`, `getLeft()`, `getRight()`, `getLevel()` | The four tree values |
| `isRoot()` | Check if node is at level 1 |
| `canMove(targetPath)` | `false` when the target is the node itself or one of its descendants |
| `await saveInto(target)` | Insert/move as last child of target |
| `await saveBefore(target)` | Insert/move before target |
| `await saveAfter(target)` | Insert/move after target |
| `await getSubtreeDepth()` | Max depth of descendants |
| `await getMaxLevelIfMoveBefore(target)` | Max level after move |
| `await getMaxLevelIfMoveAfter(target)` | Max level after move |
| `await getMaxLevelIfMoveInto(target)` | Max level after move |
| `await wouldExceedMaxLevel(target, mode, max)` | Check level constraint; `mode` is `before`, `after` or `into` |

The four columns are read-only from outside; `protectHazeltree(false)` on the model lifts it.

### IHazeltreeQuery

| Method | Description |
|--------|-------------|
| `forNode(node)` | Set reference node |
| `roots()` | Query root nodes |
| `children()` | Query direct children |
| `parent()` | Query parent |
| `siblings()` | Query siblings |
| `next()` / `previous()` | Direction modifier |
| `includeDescendants()` | Include all descendants |
| `includeAncestors()` | Include all ancestors |
| `includeSelf()` | Include reference node (with `children()` only together with `includeDescendants()`, with `parent()` only together with `includeAncestors()`) |
| `excludingSelf()` | Exclude reference node |
| `excludingDescendants()` | Exclude descendants |
| `natural()` / `reverse()` | Sort direction |

### TreeHelper

| Method | Description |
|--------|-------------|
| `convert(element)` | Path string <-> Matrix conversion |
| `getParent(element)` | Parent matrix from path or matrix |
| `getLastSegment(element)` | Last segment number, a `bigint` |
| `getLeft(element)` | Left boundary value |
| `getRight(element)` | Right boundary value |
| `getLevel(element)` | Depth level |
| `buildMoveMatrix(from, to, bump)` | Transformation matrix for moves |
| `getAncestorPaths(path)` | All ancestor paths without DB |
| `isAncestorOf(ancestor, descendant)` | Check ancestry without DB |
