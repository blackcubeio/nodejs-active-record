/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Equals } from '@blackcube/nodejs-query';
import { AfterCreateQuery } from '../after-create-query';
import { BeforeDelete } from '../before-delete';
import type { IEventHandler, IEventHandlersDecorator, IEventValue } from '../events.interfaces';
import { AttributeHandlerProvider } from './attribute-handler-provider';
import { EventHandlers } from './event-handlers.decorator';

/**
 * Keeps the rows of a model in its table when they are deleted: `delete()` sets the date of the moment to a
 * property, `deleted_at` unless names are given, and the queries of the model leave out the rows that have one
 * (`Yiisoft\ActiveRecord\Event\Handler\SoftDelete`).
 *
 * The condition is added when the query is created, from the columns of the table: the schema of the table must
 * have been read before `query()` is called (`await model.readTableSchema()`).
 */
export class SoftDeleteHandler extends AttributeHandlerProvider {
    /** The value, or what works it out from the event. */
    protected readonly value: unknown;

    /**
     * @param value the value, or what works it out from the event; the date of the moment when `null`
     * @param propertyNames the names of the properties, `deleted_at` without any
     */
    constructor(value: unknown = null, ...propertyNames: string[]) {
        super(...(propertyNames.length === 0 ? ['deleted_at'] : propertyNames));

        this.value = value ?? ((): Date => new Date());
    }

    getEventHandlers(): IEventHandler[] {
        return [
            this.handler(AfterCreateQuery, (event) => this.afterCreateQuery(event)),
            this.handler(BeforeDelete, (event) => this.beforeDelete(event)),
        ];
    }

    protected afterCreateQuery(event: AfterCreateQuery): void {
        const model = event.model;
        const tableName = model.tableName();

        for (const propertyName of this.getPropertyNames()) {
            if (model.hasProperty(propertyName) === true) {
                event.query.andWhere(new Equals(`${tableName}.${propertyName}`, null));
            }
        }
    }

    protected async beforeDelete(event: BeforeDelete): Promise<void> {
        const model = event.model;
        const value = typeof this.value === 'function' ? (this.value as IEventValue)(event) : this.value;
        const propertyNames = this.getPropertyNames();

        for (const propertyName of propertyNames) {
            if (model.hasProperty(propertyName) === true && model.get(propertyName) === null) {
                model.set(propertyName, value);
            }
        }

        event.returnValue(await model.update(propertyNames));
        event.preventDefault();
    }
}

/**
 * Rows kept when their model is deleted, on the class of a model or on a property:
 *
 *     @SoftDelete()
 *     class Article extends MagicActiveRecord { … }
 *
 * @param value the value, or what works it out from the event; the date of the moment when `null`
 * @param propertyNames the names of the properties, `deleted_at` without any; the property itself when declared on
 * one
 */
export function SoftDelete(value: unknown = null, ...propertyNames: string[]): IEventHandlersDecorator {
    return EventHandlers(new SoftDeleteHandler(value, ...propertyNames));
}
