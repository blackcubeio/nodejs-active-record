/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../../../src/active-query';
import { ActiveRecord } from '../../../src/active-record';
import { MagicActiveRecord } from '../../../src/magic-active-record';
import { ArrayAccess } from '../../../src/traits/array-access.decorator';
import { ArrayIterator } from '../../../src/traits/array-iterator.decorator';
import { Arrayable } from '../../../src/traits/arrayable.decorator';
import { CustomConnection } from '../../../src/traits/custom-connection.decorator';
import { CustomTableName } from '../../../src/traits/custom-table-name.decorator';
import { Factory } from '../../../src/traits/factory.decorator';
import type {
    IArrayAccess,
    IArrayIterator,
    IArrayable,
    ICustomConnection,
    ICustomTableName,
    IFactory,
    IFields,
} from '../../../src/traits/traits.interfaces';

export const CUSTOMERS = '{{%nodeArTraitCustomers}}';

export const ARCHIVED = '{{%nodeArTraitArchivedCustomers}}';

export const ORDERS = '{{%nodeArTraitOrders}}';

/**
 * Test model without a trait: what a relation gives when its class composes none.
 */
export class ArchivedCustomer extends ActiveRecord {
    id: number | null = null;

    name: string | null = null;

    email: string | null = null;

    status: number | null = 1;

    createdAt: Date | null = null;

    origin = 'new';

    override tableName(): string {
        return ARCHIVED;
    }
}

/**
 * Test model that converts itself and takes a factory.
 */
@Arrayable()
@Factory()
export class Order extends ActiveRecord {
    protected id: number | null = null;

    protected customerId: number | null = null;

    protected amount: number | null = null;

    protected label: string | null = null;

    origin = 'new';

    override relationQuery(name: string): ActiveQuery {
        let query: ActiveQuery;

        if (name === 'customer') {
            query = this.hasOne(Customer, { id: 'customerId' });
        } else {
            query = super.relationQuery(name);
        }

        return query;
    }

    override tableName(): string {
        return ORDERS;
    }
}

export interface Order extends IArrayable, IFactory {
}

/**
 * Test model with the six traits. `note`, `blank` and `origin` are members that are no column of the table.
 */
@ArrayAccess()
@Arrayable()
@ArrayIterator()
@CustomConnection()
@CustomTableName()
@Factory()
export class Customer extends ActiveRecord {
    protected id: number | null = null;

    protected name: string | null = null;

    protected email: string | null = null;

    protected status: number | null = 1;

    protected createdAt: Date | null = null;

    note: string | null = 'memo';

    blank: string | null = null;

    origin = 'new';

    override relationQuery(name: string): ActiveQuery {
        let query: ActiveQuery;

        if (name === 'orders') {
            query = this.hasMany(Order, { customerId: 'id' }).orderBy({ id: SortDirection.ASC });
        } else if (name === 'archive') {
            query = this.hasOne(ArchivedCustomer, { id: 'id' });
        } else {
            query = super.relationQuery(name);
        }

        return query;
    }

    override tableName(): string {
        return CUSTOMERS;
    }
}

export interface Customer extends IArrayAccess, IArrayable, IArrayIterator, ICustomConnection, ICustomTableName, IFactory {
}

/**
 * Test model that writes its own fields: a name, another name, a function.
 */
export class LabelledCustomer extends Customer {
    override extraFields(): IFields {
        return {
            tag: (model, field) => `${field}#${String(model.get('id'))}`,
            status: 'status',
        };
    }

    override fields(): IFields {
        return {
            id: 'id',
            label: 'name',
            upper: (model, field) => `${String(model.get('name')).toUpperCase()}:${field}`,
        };
    }
}

/**
 * Test model whose relations are read as properties, with the three traits that read a model.
 */
@ArrayAccess()
@Arrayable()
@ArrayIterator()
export class MagicCustomer extends MagicActiveRecord {
    getArchiveQuery(): ActiveQuery<ArchivedCustomer> {
        return this.hasOne(ArchivedCustomer, { id: 'id' });
    }

    getDisplayName(): string {
        return `Customer ${String(this.get('name'))}`;
    }

    getFirstOrderQuery(): ActiveQuery<Order> {
        return this.hasOne(Order, { customerId: 'id' }).orderBy({ id: SortDirection.ASC });
    }

    getOrdersQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' }).orderBy({ id: SortDirection.ASC });
    }

    override tableName(): string {
        return CUSTOMERS;
    }
}

export interface MagicCustomer extends IArrayAccess, IArrayable, IArrayIterator {
}

/**
 * Test model, without the properties read as members, with a field that names no member.
 */
export class UnknownFieldPlainCustomer extends Customer {
    override fields(): IFields {
        return { name: 'name', missing: 'nothing' };
    }
}

/**
 * Test model, with the properties read as members, with a field that names no member.
 */
export class UnknownFieldCustomer extends MagicCustomer {
    override fields(): IFields {
        return { name: 'name', missing: 'nothing' };
    }
}

/**
 * Test model with a relation whose models are held by key.
 */
export class IndexedCustomer extends MagicCustomer {
    getOrdersByLabelQuery(): ActiveQuery<Order> {
        return this.hasMany(Order, { customerId: 'id' }).indexBy('label').orderBy({ id: SortDirection.ASC });
    }
}
