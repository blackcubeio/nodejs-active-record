/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpUcfirst } from '@blackcube/nodejs-php-compat';
import type { IRow, TableSchema } from '@blackcube/nodejs-query';
import type { ValidateFunction } from 'ajv';
import type { AbstractActiveRecord } from './active-record';
import { UnknownPropertyError } from './active-record.errors';
import { Elastic, UNHANDLED } from './elastic/elastic';
import type { IElastic } from './elastic/elastic.interfaces';
import { ElasticSchemaCache } from './elastic/elastic-schema-cache';
import { MagicActiveRecord } from './magic-active-record';

/**
 * Where a model keeps its elastic properties: a key no column of a table and no property of a schema can have.
 */
export const ELASTIC: unique symbol = Symbol('@blackcube/nodejs-active-record.elastic');

/**
 * A model with elastic properties (`Blackcube\ActiveRecord\AbstractElasticActiveRecord`, `ElasticTrait`): beside
 * its columns, properties stored together in a JSON column and described by the JSON Schema of the table
 * `{{%elasticSchemas}}` its schema column points to.
 *
 *     class Product extends AbstractElasticActiveRecord {
 *         protected id?: number;
 *         protected name = '';
 *     }
 *
 *     const product = new Product();
 *     await product.readTableSchema();              // reads the schemas too
 *     product.elasticSchemaId = schema.getId();
 *     product.set('sku', 'A-12');                   // or product.sku = 'A-12', or product.setSku('A-12')
 *     product.get('sku');                           // or product.sku, or product.getSku()
 *     await product.save();                         // the JSON column holds {"sku":"A-12"}
 *
 * The names of the elastic properties are read without their case. A name the model declares — a column, a method —
 * is the one of the model: an elastic property of the same name is read by `getElasticValues()` and written by
 * `setElasticValue()`. The JSON column itself is read-only from outside, unless `protectElastic(false)` is called.
 * Every column of the table is declared on the model: a column it does not declare is refused when a row is read
 * (`UnknownPropertyError`), as in PHP.
 *
 * The schemas are read with the schema of the table: by `readTableSchema()` and by every method that reads or writes
 * the table. Reading an elastic property of a model that has a schema before that raises an error.
 */
export abstract class AbstractElasticActiveRecord extends MagicActiveRecord implements IElastic {
    /** The JSON Schema of a model without a schema. */
    defaultJsonSchema = '{"type": "object","properties": {},"required": []}';

    protected [ELASTIC]: Elastic = new Elastic(this);

    /**
     * Drop the schemas read so far: they are read again from the table.
     */
    static async clearSchemaCache(): Promise<void> {
        await ElasticSchemaCache.clearSchemaCache();
    }

    override clone(): this {
        const clone = super.clone();

        clone[ELASTIC] = this[ELASTIC].clone(clone);

        return clone;
    }

    elasticColumn(): string {
        return '_extras';
    }

    elasticSchemaColumn(): string {
        return 'elasticSchemaId';
    }

    /**
     * The value of a property: the one of the model, or the one of an elastic property; `null` when it is not set
     * or does not exist.
     */
    override get(propertyName: string): unknown {
        const values = this.propertyValuesInternal();
        let value: unknown;

        if (Object.hasOwn(values, propertyName) === true) {
            value = values[propertyName] ?? null;
        } else {
            const elastic = this[ELASTIC].get(propertyName);

            value = elastic === UNHANDLED ? null : elastic;
        }

        return value;
    }

    getElasticAttributes(): string[] {
        return this[ELASTIC].getAttributes();
    }

    getElasticHints(): Record<string, string> {
        return this[ELASTIC].getHints();
    }

    getElasticLabels(): Record<string, string> {
        return this[ELASTIC].getLabels();
    }

    getElasticPlaceholders(): Record<string, string> {
        return this[ELASTIC].getPlaceholders();
    }

    /**
     * The values of the properties of the schema, by name; `null` for a property without a value.
     */
    getElasticValues(): Record<string, unknown> {
        return this[ELASTIC].getValues();
    }

    /**
     * The hint of a property: the one of the model (`getPropertyHints()`), the `description` of the schema, or
     * nothing.
     */
    getPropertyHint(property: string): string {
        return this[ELASTIC].getPropertyHint(property);
    }

    /**
     * The label of a property: the one of the model (`getPropertyLabels()`), the `title` of the schema, or the name
     * cut at its capitals.
     */
    getPropertyLabel(property: string): string {
        return this[ELASTIC].getPropertyLabel(property);
    }

    /**
     * The placeholder of a property: the one of the model (`getPropertyPlaceholders()`), the `placeholder` of the
     * schema, or nothing.
     */
    getPropertyPlaceholder(property: string): string {
        return this[ELASTIC].getPropertyPlaceholder(property);
    }

    getSchema(): ValidateFunction | null {
        return this[ELASTIC].getSchema();
    }

    override populateRecord(row: IRow): this {
        this[ELASTIC].protectInternal(false);

        const result = super.populateRecord(row);

        this[ELASTIC].protectInternal(true);

        return result;
    }

    /**
     * Let the JSON column be written from outside (`false`), or protect it again (`true`).
     */
    protectElastic(protect: boolean): void {
        this[ELASTIC].protect(protect);
    }

    /**
     * Read the schema of the table, and the schemas of the elastic properties with it.
     */
    override async readTableSchema(): Promise<TableSchema> {
        const tableSchema = await super.readTableSchema();

        await ElasticSchemaCache.preloadAllSchemas();

        return tableSchema;
    }

    /**
     * Set a property of the schema, whatever the model declares under its name.
     *
     * @throws UnknownPropertyError when the schema has no such property
     */
    setElasticValue(name: string, value: unknown): void {
        if (this[ELASTIC].setValue(name, value) === false) {
            throw new UnknownPropertyError(`Setting unknown elastic property: ${this.constructor.name}::${name}`);
        }
    }

    protected override magicGet(name: string): unknown {
        let value = this[ELASTIC].get(name);

        if (value === UNHANDLED) {
            value = this[ELASTIC].call(name);
        }

        return value === UNHANDLED ? super.magicGet(name) : value;
    }

    protected override magicIsset(name: string): boolean {
        const isSet = this[ELASTIC].isset(name);

        return isSet === UNHANDLED ? super.magicIsset(name) : isSet;
    }

    protected override magicSet(name: string, value: unknown): boolean {
        return this[ELASTIC].set(name, value) === true || super.magicSet(name, value);
    }

    /**
     * Set the value of a property: by the setter of the model when it has one, as the JSON column or the id of the
     * schema, on the model when it declares the name, as an elastic property otherwise. A name that is none of them
     * does not exist, as in PHP: a column of the table the model does not declare is refused when a row is read.
     *
     * @throws UnknownPropertyError for a name the model does not declare and the schema does not have
     */
    protected override populateProperty(name: string, value: unknown): void {
        const setter = this.method(`set${phpUcfirst(name)}`);

        if (setter !== null) {
            setter.call(this, value);
        } else if (this[ELASTIC].populateProperty(name, value) === false) {
            if (Object.hasOwn(this, name) === true) {
                super.populateProperty(name, value);
            } else if (this[ELASTIC].set(name, value) === false) {
                throw new UnknownPropertyError(`Setting unknown property: ${this.constructor.name}::${name}`);
            }
        }
    }

    protected override propertyValuesInternal(): Record<string, unknown> {
        return this[ELASTIC].propertyValues(super.propertyValuesInternal());
    }

    protected override refreshInternal(record: AbstractActiveRecord | IRow | null = null): boolean {
        this[ELASTIC].protectInternal(false);

        const result = super.refreshInternal(record);

        this[ELASTIC].protectInternal(true);

        return result;
    }
}
