# Models, queries, relations, events

The port of `yiisoft/active-record`: the PHP package documents them for PHP, this page for Node.

## Models

```typescript
import { ActiveRecord } from '@blackcube/nodejs-active-record';

class Contact extends ActiveRecord {
    id?: number;
    name: string | null = null;
    email: string | null = null;

    override tableName(): string {
        return '{{%contacts}}';
    }
}

const contact = new Contact();
contact.name = 'Qiang';
await contact.save();                  // INSERT; contact.id is the key the table gave

contact.email = 'qiang@example.com';
await contact.save();                  // UPDATE of the column that changed
await contact.refresh();               // read again from the table
await contact.delete();
```

A property that is `undefined` is one the model does not have yet: it is not written. `insert()`, `update()`,
`upsert()`, `updateCounters()`, `link()`, `unlink()` and `unlinkAll()` are there under their PHP names, and so is the
optimistic lock (`optimisticLockPropertyName()`).

The schema of a table is read once, by the first method that reads or writes the table, and kept by the connection.
A method that is not a promise — `propertyValues()`, `hasProperty()`, `newValues()` — needs it: on a model that was
neither read nor written yet, `await model.readTableSchema()` first.

## Queries

A query of models is a query of `@blackcube/nodejs-query` — same conditions, same methods — that gives models.

```typescript
const contact = await Contact.query().where({ id: 12 }).one();          // a Contact, or null
const contacts = await Contact.query()
    .andWhere(['like', 'name', 'Qi'])
    .orderBy({ name: SortDirection.ASC })
    .all();
const count = await Contact.query().count();
const rows = await Contact.query().asArray().all();                     // [{ id: 12, name: 'Qiang', email: … }]

for await (const model of Contact.query().each()) {
    // one model after the other
}
```

## Relations

`MagicActiveRecord` reads its relations in its `get<Name>Query()` methods, and reads getters, columns and loaded
relations as properties. A `declare` tells TypeScript about them without creating a member.

```typescript
import { type ActiveQuery, MagicActiveRecord } from '@blackcube/nodejs-active-record';

class Customer extends MagicActiveRecord {
    declare readonly displayName: string;
    declare readonly orders: Order[];

    protected id?: number;
    protected name: string | null = null;

    getDisplayName(): string {
        return `Customer ${this.name}`;
    }

    getOrdersQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' });
    }

    setName(name: string): void {
        this.name = name;
    }
}

class Order extends MagicActiveRecord {
    protected id?: number;
    protected customerId: number | null = null;
    protected total = 0;

    getCustomerQuery(): ActiveQuery<Customer> {
        return this.hasOne(Customer, { id: 'customerId' });
    }
}

customer.displayName;                                    // 'Customer Qiang'
await customer.link('orders', order);                    // sets order.customerId and saves the order
const orders = await customer.relation('orders');        // read from the table
customer.orders;                                         // the same models, once read

const customers = await Customer.query().with('orders').all();   // one query for the customers, one for their orders
```

Reading a relation takes a query: `customer.orders` before `await customer.relation('orders')` — or `with('orders')` —
raises an error. `joinWith()`, `innerJoinWith()`, `via()`, `viaTable()` and `inverseOf()` are there.

## Events

`insert()`, `update()`, `save()`, `delete()`, `upsert()`, `query()` and `populateRecord()` of a `MagicActiveRecord`
dispatch an event before and after. The handlers are decorators, written as the attributes of the PHP:

```typescript
@DefaultDateTimeOnInsert(null, 'dateCreate')
@SetDateTimeOnUpdate(null, 'dateUpdate')
class Customer extends MagicActiveRecord {
}

await customer.save();          // dateCreate is a Date
```

`DefaultValue`, `DefaultValueOnInsert`, `SetValueOnUpdate` and `SoftDelete` work the same way; `@EventHandlers()`
takes a handler of your own.

## Access traits

The traits a model of `yiisoft/active-record` composes are class decorators. An interface of the same name as the
class gives the types.

```typescript
@Arrayable()
@CustomTableName()
class Contact extends ActiveRecord {
}

interface Contact extends IArrayable, ICustomTableName {
}

contact.toArray(['name', 'email']);                                       // { name: 'Qiang', email: 'qiang@example.com' }

const archived = new Contact().withTableName('{{%contactsArchive}}');     // a copy, on another table
await archived.save();
```

| Decorator | Gives |
|---|---|
| `@ArrayAccess()` | `offsetExists()`, `offsetGet()` (a promise), `offsetSet()`, `offsetUnset()` |
| `@ArrayIterator()` | `getIterator()`, and `for (const [name, value] of model)` |
| `@Arrayable()` | `fields()`, `extraFields()`, `toArray(fields, expand, recursive)` |
| `@CustomConnection()` | `withConnectionName(name)` |
| `@CustomTableName()` | `withTableName(name)` |
| `@Factory()` | `withFactory(factory)`: the models of the queries are created by a function of the application |
| `@PopulateProperty()` | a row fills `name` by `setName()` when the model has one |

