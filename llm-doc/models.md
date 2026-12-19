# active-record — Models, relations, events

Files: `src/active-record.ts` (`AbstractActiveRecord` `:65`, `ActiveRecord` `:1125`), `src/magic-active-record.ts`, `src/events/`, `src/traits/`.

## `ActiveRecord`

```typescript
class Contact extends ActiveRecord {
    id?: number;
    name: string | null = null;

    override tableName(): string {
        return '{{%contacts}}';
    }
}
```

- A column is a declared property. `undefined` is the property the model does not have yet: it is not written, the table gives its default.
- Without `tableName()`, the table is the class name in snake case with the prefix: `OrderItem` → `{{%order_item}}` (measured on the build, 2026-12-09).
- `db()` is `ConnectionProvider.get()`; `primaryKey()` and `propertyNames()` come from the table schema.

| Method | Returns / does |
|---|---|
| `static query(modelClass = null)` | an `ActiveQuery` of the class (`:77`) |
| `await readTableSchema()` | `TableSchema`; `InvalidConfigError: The table does not exist: <table>` |
| `tableSchema()` | the schema as read; `InvalidConfigError` when not read yet |
| `await save(properties = null)` | `insert()` when new, `update()` otherwise; `void` |
| `await insert(properties = null)` | `void`; sets the key the table gave; `InvalidCallError: The record is not new and cannot be inserted.` |
| `await update(properties = null)` | the number of rows; writes only the changed properties; `InvalidCallError: The record is new and cannot be updated.` |
| `await upsert(insertProperties = null, updateProperties = true)` | `void` |
| `await delete()` | the number of rows; the model is new again |
| `await refresh()` | `boolean`: whether the row still exists |
| `await updateCounters({ column: n })` | `void`; `LogicError` on a new model |
| `await updateAll(values, condition = '', from = null, params = {})`, `updateAllCounters(…)`, `deleteAll(condition = '', params = {})` | the number of rows; called on an instance |
| `get(name)`, `set(name, value)` | a property by name |
| `propertyValues(names = null, except = [])` | `{ name: value }` of the columns |
| `newValues(names = null)`, `oldValues()`, `oldValue(name)`, `isChanged()`, `isPropertyChanged(name)`, `markPropertyChanged(name)`, `assignOldValue(s)` | what changed since the row was read |
| `isNew()`, `markAsNew()`, `markAsExisting()` | the state |
| `primaryKeyValue()`, `primaryKeyValues()`, `primaryKeyOldValue()`, `primaryKeyOldValues()` | the key; `LogicError` when the key has several columns and the singular form is asked |
| `populateRecord(row)`, `populateProperties(values)`, `loadDefaultValues(skipIfSet = true)` | fill the model |
| `equals(record)`, `clone()`, `hasProperty(name)`, `column(name)` | |

Optimistic lock: a model that declares `optimisticLockPropertyName(): string` (`src/optimistic-lock.ts`) has that column compared and incremented by `update()` and `delete()`; a row changed meanwhile → `OptimisticLockError: The object being updated is outdated.` / `… deleted is outdated.`

## `MagicActiveRecord`

`MagicRelationsTrait` + `MagicPropertiesTrait` + `EventsTrait` of PHP in one class; the constructor returns a `Proxy` (`:70-75`, `:113-129`). Columns are declared `protected` with getters and setters; `declare` tells TypeScript about the names read through the proxy.

A name the model **does not have as a member** is looked for in this order (`:40-68`): a `get<Name>()` method, a column, a relation that holds its models. A declared property is read directly, even when a getter exists.

| Access (measured on the build, 2026-12-09) | Result |
|---|---|
| `model.displayName` with `getDisplayName()` | the getter |
| `model.nothing` | `undefined` |
| `model.nothing = 1` | `UnknownPropertyError: Setting unknown property: <Class>::nothing` |
| `model.displayName = 'x'` (getter, no setter) | `InvalidCallError: Setting read-only property: <Class>::displayName` |
| `model.secret` (setter, no getter) | `InvalidCallError: Getting write-only property: <Class>::secret` |
| `model.save = 1` (a method) | `InvalidCallError: Setting a method: <Class>::save` |
| `model.orders` before the relation is read | `InvalidCallError: Getting a relation that was not read: <Class>::orders. Await relation('orders') first.` |

`relationNames()` lists the relations (`['orders']`), `hasRelationQuery(name)`, `canGetProperty()`, `canSetProperty()`, `isProperty()`.

## Relations

```typescript
getOrdersQuery(): ActiveQuery<Order> {
    return this.hasMany(Order, { customerId: 'id' });      // { column of Order: column of this }
}

getTagsQuery(): ActiveQuery<Tag> {
    return this.hasMany(Tag, { id: 'tagId' }).via('contentsTags');   // through another relation
}
```

| Member | Use |
|---|---|
| `hasOne(modelClass, link)`, `hasMany(modelClass, link)` | declare a relation (`:167`, `:180`) |
| on the relation query: `via(relationName, callable = null)`, `viaTable(tableName, link, callable = null)`, `inverseOf(relationName)`, `alias()`, `orderBy()`, `andWhere()`… | shape it |
| `await model.relation(name)` | read it: a model or `null` (`hasOne`), a list (`hasMany`), a `Map` with `indexBy()` |
| `model.relationQuery(name)` | its query, to add conditions |
| `isRelationPopulated(name)`, `populateRelation(name, records)`, `resetRelation(name)`, `relatedRecords()` | the loaded state |
| `await link(name, model, extraColumns = {})`, `unlink(name, model, remove = false)`, `unlinkAll(name, remove = false)` | write the foreign key, or the pivot row |

- On a plain `ActiveRecord` a relation is declared by overriding `relationQuery(name)`; on a `MagicActiveRecord` by a `get<Name>Query()` method.
- Relation names are case sensitive: `InvalidArgumentError: Relation names are case sensitive. M has a relation named "orders" instead of "Orders".`; unknown: `<Class> has no relation named "zzz".`
- On a query: `with('orders', 'country')`, `with('orders.address')`, `with({ orders: (query) => query.andWhere({ status: 1 }) }, 'country')` (`src/active-query.ts:585-611`): one more query for each relation, for all the models read together; each call adds to the relations the query has.
- `joinWith(relations, eagerLoading = true, joinType = 'LEFT JOIN')`, `innerJoinWith(relations, eagerLoading = true)`; a relation with `GROUP BY`, `HAVING` or `UNION` cannot be joined (`LogicError`).
- A relation that goes through another reads the intermediate models in `beforeExecution()`: `createCommand()` called alone on it throws `InvalidCallError`.
- `link()` errors: `Unable to link models: the models being linked cannot be newly created.` (via), `… at most one model can be newly created.`, `… the link defining the relation does not involve any primary key.`

## Events

A `MagicActiveRecord` dispatches (`src/events/`):

| Method | Events | Handlers awaited |
|---|---|---|
| `insert()` | `BeforeInsert` (`properties`), `AfterInsert` | yes |
| `update()` | `BeforeUpdate` (`properties`), `AfterUpdate` (`count`) | yes |
| `save()` | `BeforeSave` (`properties`), `AfterSave` | yes |
| `delete()` | `BeforeDelete`, `AfterDelete` (`count`) | yes |
| `upsert()` | `BeforeUpsert`, `AfterUpsert` | yes |
| `static query()` | `BeforeCreateQuery`, `AfterCreateQuery` (`query`) | no: a handler that returns a promise → `InvalidCallError` |
| `populateRecord()` | `BeforePopulate` (`data`, a copy of the row), `AfterPopulate` (`data`) | no |

`AbstractEvent`: `model`, `preventDefault()`, `isDefaultPrevented()`, `returnValue(value)`, `getReturnValue()`, `stopPropagation()`, `isPropagationStopped()`. A `Before…` handler that calls `preventDefault()` cancels the method: `delete()` then returns what the handler gave by `returnValue()`, or `0` (`src/magic-active-record.ts:159-173`); `insert()` writes nothing and dispatches no `AfterInsert` (`:185-195`).

Handlers are decorators, on the class or on a property, written as the PHP attributes (`value` first, then property names; on a property the names are the property):

| Decorator | Does |
|---|---|
| `@DefaultValue(value, ...names)` | once the model is filled with a row (`AfterPopulate`): sets the properties that exist and are `null` |
| `@DefaultValueOnInsert(value, ...names)` | before `insert()` and `upsert()`: sets the properties that exist and are `null` |
| `@DefaultDateTimeOnInsert(value = null, ...names)` | the same with `new Date()` when `value` is `null` |
| `@SetValueOnUpdate(value, ...names)` | before `update()`, and in what `upsert()` updates: sets the properties that exist, whatever they hold |
| `@SetDateTimeOnUpdate(value = null, ...names)` | the same with `new Date()` when `value` is `null` |
| `@SoftDelete(value = null, ...names)` | `delete()` sets the date (`deleted_at` without a name) and updates instead of deleting; `query()` leaves out the rows that have one (`src/events/handlers/soft-delete.ts:22-68`) |
| `@EventHandlers(provider)` | a handler of the application (`extension.md`) |

- A value given as a function is called with the event.
- A handler declared on a class holds for that class only, not for the classes that extend it; declared on a property it follows the property.
- Measured against PHP (`php-events.json`, 65 steps): `update(['name'])` sets `dateUpdate` on the model without writing it; a `save()` whose insert is cancelled by `BeforeInsert` still dispatches `AfterSave`.

## Access decorators (`src/traits/`)

Class decorators; an interface of the same name as the class gives the types: `@Arrayable() class Contact extends ActiveRecord {}` + `interface Contact extends IArrayable {}`.

| Decorator | Gives |
|---|---|
| `@ArrayAccess()` | `offsetExists(name)`, `await offsetGet(name)`, `offsetSet(name, value)`, `offsetUnset(name)` |
| `@ArrayIterator()` | `getIterator()`, `for (const [name, value] of model)` |
| `@Arrayable()` | `fields()`, `extraFields()` (objects `{ field: definition }`), `toArray(fields = [], expand = [], recursive = true)` — synchronous: a field naming a relation not read on a magic model → `InvalidCallError` |
| `@CustomConnection()` | `withConnectionName(name)`: a copy on the named connection |
| `@CustomTableName()` | `withTableName(name)`: a copy on another table |
| `@Factory()` | `withFactory(factory)`: the models of the queries are created by a function |
| `@PopulateProperty()` (`src/populate-property.decorator.ts`) | a row fills `name` through `setName()` when the model has one |

A method the class writes itself (`fields()`…) comes before the one of the decorator; for `db()`, `tableName()` and `createQuery()` the decorator wraps the one of the class.
