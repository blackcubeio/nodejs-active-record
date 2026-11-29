/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from '../active-record';

/**
 * What `@ArrayAccess()` gives a model: a property or a relation read, written, tested and removed by its name
 * (`ArrayAccess` of the PHP, by `Yiisoft\ActiveRecord\Trait\ArrayAccessTrait`).
 */
export interface IArrayAccess {
    offsetExists(offset: string): boolean;

    offsetGet(offset: string): Promise<unknown>;

    offsetSet(offset: string, value: unknown): void;

    offsetUnset(offset: string): void;
}

/**
 * Where a field of `toArray()` takes its value: the name of a property of the model, or a function that gives it.
 */
export type IFieldDefinition = string | ((model: AbstractActiveRecord, field: string) => unknown);

/**
 * The fields of `toArray()`, each with its definition.
 */
export type IFields = Record<string, IFieldDefinition>;

/**
 * What `@Arrayable()` gives a model: its fields and its conversion to an object of values
 * (`Yiisoft\Arrays\ArrayableInterface`, by `Yiisoft\ActiveRecord\Trait\ArrayableTrait`).
 */
export interface IArrayable {
    extraFields(): IFields;

    fields(): IFields;

    toArray(fields?: string[], expand?: string[], recursive?: boolean): Record<string, unknown>;
}

/**
 * What `@ArrayIterator()` gives a model: its properties, one after the other (`IteratorAggregate` of the PHP, by
 * `Yiisoft\ActiveRecord\Trait\ArrayIteratorTrait`).
 */
export interface IArrayIterator {
    [Symbol.iterator](): IterableIterator<[string, unknown]>;

    getIterator(): IterableIterator<[string, unknown]>;
}

/**
 * What `@CustomConnection()` gives a model (`Yiisoft\ActiveRecord\Trait\CustomConnectionTrait`).
 */
export interface ICustomConnection {
    withConnectionName(connectionName: string): this;
}

/**
 * What `@CustomTableName()` gives a model (`Yiisoft\ActiveRecord\Trait\CustomTableNameTrait`).
 */
export interface ICustomTableName {
    withTableName(tableName: string): this;
}

/**
 * What creates the models of a class, in place of `new`: the application gives it, with what it injects.
 */
export type IModelFactory = <TModel extends AbstractActiveRecord>(modelClass: new () => TModel) => TModel;

/**
 * What `@Factory()` gives a model (`Yiisoft\ActiveRecord\Trait\FactoryTrait`).
 */
export interface IFactory {
    withFactory(factory: IModelFactory): this;
}
