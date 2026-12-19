/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpInteger, phpJsonEncode, phpJsonMembers, phpLcfirst, phpStrtolower, phpUcfirst } from '@blackcube/nodejs-php-compat';
import type { ValidateFunction } from 'ajv';
import { ElasticSchemaCache, type IElasticAttributeNames } from './elastic-schema-cache';
import { createSchemaReader } from './schema-reader';

/**
 * What an elastic lookup gives for a name that is not one of the elastic properties: the model looks further.
 */
export const UNHANDLED: unique symbol = Symbol('@blackcube/nodejs-active-record.elastic.unhandled');

/**
 * What takes the error of a schema that cannot be read.
 */
export interface IElasticLogger {
    error(message: string, context?: Record<string, unknown>): void;
}

/**
 * What the elastic properties need of the model that holds them.
 */
export interface IElasticModel {
    /** The JSON Schema of a model without a schema. */
    defaultJsonSchema: string;

    /** The name of the column the elastic properties are stored in. */
    elasticColumn(): string;

    /** The name of the column that holds the id of the schema. */
    elasticSchemaColumn(): string;
}

/**
 * A method of the model an elastic property is read or written by: `getSku()`, `setSku(value)`.
 */
export type IElasticMethod = (...values: unknown[]) => unknown;

/**
 * The labels, the hints and the placeholders a schema gives its properties.
 */
interface IElasticMetadata {
    labels: Record<string, string>;
    hints: Record<string, string>;
    placeholders: Record<string, string>;
}

/**
 * The value of an elastic property, with the text PHP writes it back with as long as it is not set again.
 */
interface IElasticValue {
    value: unknown;
    encoded: string | null;
}

/**
 * The schemas ajv has read, by their text.
 */
const validators = new Map<string, ValidateFunction>();

/**
 * The elastic properties of a model (`Blackcube\ActiveRecord\Elastic\BaseElasticTrait`): properties stored together
 * in a JSON column and described by a JSON Schema. The model holds one of these and hands it what concerns the
 * elastic properties; see `AbstractElasticActiveRecord`.
 *
 * The names of the properties are those of the schema, read without their case. The JSON column is written as PHP
 * writes it: nothing set, the JSON as it was read; a property set with a schema, the properties of the schema that
 * have a value, in the order of the schema; without a schema, every value. A value that was not set again is
 * written the way PHP writes it back.
 */
export class Elastic {
    /** What takes the error of a schema that cannot be read; none when `null`. */
    static logger: IElasticLogger | null = null;

    /** The names of the properties of the schema: as the schema writes them, by the same in lower case. */
    protected attributeNames: IElasticAttributeNames = new Map<string, string>();

    /** Every value read from the JSON column or set, by name. */
    protected attributeValues = new Map<string, IElasticValue>();

    /** The JSON column, as it was read or given. */
    protected data: string | null = null;

    /** Whether the JSON column has been read into the values. */
    protected deserialized = false;

    /** Whether the developer has lifted the protection of the JSON column. */
    protected devOverride = false;

    /** Whether a property has been set. */
    protected dirty = false;

    /** Whether the names of the schema have been read. */
    protected initialized = false;

    /** The id of the schema. */
    protected schemaId: unknown = null;

    /** What the schema gives its properties, once read. */
    protected schemaMetadata: IElasticMetadata | null = null;

    /** Whether the JSON column is protected while the model is not being filled. */
    protected systemProtected = true;

    constructor(protected readonly model: IElasticModel) {
    }

    /**
     * The method an elastic property is read or written by: `getSku`, `setSku`, and the ones of the two columns.
     *
     * @returns the method, `UNHANDLED` when the name is not one of them
     */
    call(name: string): IElasticMethod | typeof UNHANDLED {
        let method: IElasticMethod | typeof UNHANDLED = UNHANDLED;

        if (name.startsWith('get') === true && name.length > 3) {
            if (name === `get${phpUcfirst(this.model.elasticColumn())}`) {
                method = (): unknown => {
                    this.ensureDeserialized();

                    return this.serialize();
                };
            } else if (name === `get${phpUcfirst(this.model.elasticSchemaColumn())}`) {
                method = (): unknown => this.schemaId;
            } else {
                this.ensureDeserialized();

                const elasticName = this.nameOf(phpLcfirst(name.slice(3)));

                if (elasticName !== null) {
                    method = (): unknown => this.attributeValues.get(elasticName)?.value ?? null;
                }
            }
        }

        if (method === UNHANDLED && name.startsWith('set') === true && name.length > 3) {
            if (name === `set${phpUcfirst(this.model.elasticColumn())}`) {
                method = (value: unknown): void => {
                    this.refuseProtected(this.model.elasticColumn());
                    this.data = typeof value === 'string' ? value : phpJsonEncode(value);
                    this.deserialized = false;
                };
            } else if (name === `set${phpUcfirst(this.model.elasticSchemaColumn())}`) {
                method = (value: unknown = null): void => this.setSchemaId(value);
            } else {
                this.ensureDeserialized();
                this.ensureInitialized();

                const elasticName = this.nameOf(phpLcfirst(name.slice(3)));

                if (elasticName !== null) {
                    method = (value: unknown = null): void => {
                        this.attributeValues.set(elasticName, { value, encoded: null });
                        this.dirty = true;
                    };
                }
            }
        }

        return method;
    }

    /**
     * The same elastic properties for a copy of the model.
     */
    clone(model: IElasticModel): Elastic {
        const clone = new Elastic(model);

        clone.attributeNames = this.attributeNames;
        clone.attributeValues = new Map(this.attributeValues);
        clone.data = this.data;
        clone.deserialized = this.deserialized;
        clone.devOverride = this.devOverride;
        clone.dirty = this.dirty;
        clone.initialized = this.initialized;
        clone.schemaId = this.schemaId;
        clone.schemaMetadata = this.schemaMetadata;
        clone.systemProtected = this.systemProtected;

        return clone;
    }

    /**
     * The value of an elastic property, the JSON column as it would be written, or the id of the schema.
     *
     * @returns `UNHANDLED` when the name is none of them
     */
    get(name: string): unknown {
        let result: unknown = UNHANDLED;

        if (name === this.model.elasticColumn()) {
            this.ensureDeserialized();
            result = this.serialize();
        } else if (name === this.model.elasticSchemaColumn()) {
            result = this.schemaId;
        } else {
            this.ensureDeserialized();

            const elasticName = this.nameOf(name);

            if (elasticName !== null) {
                result = this.attributeValues.get(elasticName)?.value ?? null;
            }
        }

        return result;
    }

    /**
     * The names of the properties of the schema, as the schema writes them.
     */
    getAttributes(): string[] {
        this.ensureDeserialized();

        return [...this.attributeNames.values()];
    }

    getHints(): Record<string, string> {
        return this.getSchemaMetadata().hints;
    }

    getLabels(): Record<string, string> {
        return this.getSchemaMetadata().labels;
    }

    getPlaceholders(): Record<string, string> {
        return this.getSchemaMetadata().placeholders;
    }

    /**
     * The hint of a property: the one of the model, the `description` of the schema, or nothing.
     */
    getPropertyHint(property: string): string {
        return this.modelText('getPropertyHints', property) ?? this.getHints()[property] ?? '';
    }

    /**
     * The label of a property: the one of the model, the `title` of the schema, or the name cut at its capitals.
     */
    getPropertyLabel(property: string): string {
        return this.modelText('getPropertyLabels', property)
            ?? this.getLabels()[property]
            ?? phpUcfirst(property.replace(/(?<![A-Z])[A-Z]/g, ' $&'));
    }

    /**
     * The placeholder of a property: the one of the model, the `placeholder` of the schema, or nothing.
     */
    getPropertyPlaceholder(property: string): string {
        return this.modelText('getPropertyPlaceholders', property) ?? this.getPlaceholders()[property] ?? '';
    }

    /**
     * The schema of the model as ajv has read it, `null` when it cannot be read. A schema that is a JSON object
     * ajv refuses is told to the logger.
     */
    getSchema(): ValidateFunction | null {
        this.ensureInitialized();

        const jsonSchema = this.loadJsonSchema();
        let schema = validators.get(jsonSchema) ?? null;
        let decoded: unknown = null;

        try {
            decoded = schema === null ? JSON.parse(jsonSchema) : null;
        } catch (error: unknown) {
            decoded = null;
        }

        if (typeof decoded === 'object' && decoded !== null && Array.isArray(decoded) === false) {
            try {
                schema = createSchemaReader().compile(decoded);
                validators.set(jsonSchema, schema);
            } catch (error: unknown) {
                Elastic.logger?.error('Elastic schema could not be parsed', { exception: error });
            }
        }

        return schema;
    }

    /**
     * The values of the properties of the schema, by name; `null` for a property without a value.
     */
    getValues(): Record<string, unknown> {
        this.ensureDeserialized();

        return Object.fromEntries([...this.attributeNames.values()].map((name) => [name, this.attributeValues.get(name)?.value ?? null]));
    }

    /**
     * Whether an elastic property has a value, the JSON column was given, or the model has a schema.
     *
     * @returns `UNHANDLED` when the name is none of them
     */
    isset(name: string): boolean | typeof UNHANDLED {
        let result: boolean | typeof UNHANDLED = UNHANDLED;

        if (name === this.model.elasticColumn()) {
            result = this.data !== null;
        } else if (name === this.model.elasticSchemaColumn()) {
            result = this.schemaId !== null;
        } else {
            this.ensureDeserialized();

            const elasticName = this.nameOf(name);

            if (elasticName !== null) {
                result = (this.attributeValues.get(elasticName)?.value ?? null) !== null;
            }
        }

        return result;
    }

    /**
     * Fill the JSON column or the id of the schema with what the table holds.
     *
     * @returns whether the name is one of the two columns
     * @throws Error for the JSON column while it is protected
     */
    populateProperty(name: string, value: unknown): boolean {
        let isHandled = false;

        if (name === this.model.elasticColumn()) {
            this.refuseProtected(name);
            this.setData(value);
            isHandled = true;
        } else if (name === this.model.elasticSchemaColumn()) {
            this.setSchemaId(value);
            isHandled = true;
        }

        return isHandled;
    }

    /**
     * The values of the model with the JSON column, as it is written, and the id of the schema.
     */
    propertyValues(values: Record<string, unknown>): Record<string, unknown> {
        this.ensureDeserialized();

        return {
            ...values,
            [this.model.elasticColumn()]: this.serialize(),
            [this.model.elasticSchemaColumn()]: this.schemaId,
        };
    }

    /**
     * Let the JSON column be written from outside, or protect it again: what the developer asks for.
     */
    protect(protect: boolean): void {
        this.devOverride = protect === false;
    }

    /**
     * Let the JSON column be written while the model is filled from the table, and protect it again after.
     */
    protectInternal(protect: boolean): void {
        this.systemProtected = protect;
    }

    /**
     * Set an elastic property, the JSON column or the id of the schema.
     *
     * @returns whether the name is one of them
     * @throws Error for the JSON column while it is protected
     */
    set(name: string, value: unknown): boolean {
        let isHandled = false;

        if (name === this.model.elasticColumn()) {
            this.refuseProtected(name);
            this.setData(value);
            isHandled = true;
        } else if (name === this.model.elasticSchemaColumn()) {
            this.setSchemaId(value);
            isHandled = true;
        } else {
            isHandled = this.setValue(name, value);
        }

        return isHandled;
    }

    /**
     * Set an elastic property.
     *
     * @returns whether the schema has the property
     */
    setValue(name: string, value: unknown): boolean {
        this.ensureDeserialized();
        this.ensureInitialized();

        const elasticName = this.nameOf(name);

        if (elasticName !== null) {
            this.attributeValues.set(elasticName, { value, encoded: null });
            this.dirty = true;
        }

        return elasticName !== null;
    }

    /**
     * Values as PHP writes its array: a list when their keys are `0`, `1`, `2`… — none is — an object otherwise. A
     * value that was not set again is written the way PHP writes it back.
     */
    protected encode(values: Array<[string, IElasticValue]>): string {
        const isList = values.every(([name], index) => name === String(index));
        const encoded = values.map(([name, { value, encoded: kept }]) => `${isList === true ? '' : `${phpJsonEncode(name)}:`}${kept ?? phpJsonEncode(value)}`);

        return isList === true ? `[${encoded.join(',')}]` : `{${encoded.join(',')}}`;
    }

    /**
     * Read the JSON column into the values, once for each JSON it is given.
     */
    protected ensureDeserialized(): void {
        if (this.deserialized === false) {
            this.ensureInitialized();

            for (const { key, value, encoded } of this.data === null || this.data === '' ? [] : phpJsonMembers(this.data) ?? []) {
                this.attributeValues.set(key, { value, encoded });
            }

            this.deserialized = true;
        }
    }

    /**
     * Read the names of the properties of the schema, once for each schema the model is given.
     */
    protected ensureInitialized(): void {
        if (this.initialized === false) {
            this.attributeNames = this.schemaId === null
                ? ElasticSchemaCache.parseAttributeNames(this.loadJsonSchema())
                : ElasticSchemaCache.getCachedAttributeNames(this.schemaKey());
            this.initialized = true;
        }
    }

    /**
     * What the schema gives its properties: the `title`, the `description` and the `placeholder` of each.
     *
     * @throws TypeError when the schema cannot be read, as the PHP does
     */
    protected getSchemaMetadata(): IElasticMetadata {
        const schema = this.schemaMetadata === null ? this.getSchema() : null;

        if (this.schemaMetadata === null && schema !== null) {
            const metadata: IElasticMetadata = { labels: {}, hints: {}, placeholders: {} };
            const properties = (schema.schema as { properties?: unknown }).properties ?? null;

            for (const [name, property] of typeof properties === 'object' && properties !== null ? Object.entries(properties) : []) {
                const { title, description, placeholder } = (typeof property === 'object' && property !== null ? property : {}) as Record<string, string | null | undefined>;

                if (title !== undefined && title !== null) {
                    metadata.labels[name] = title;
                }
                if (description !== undefined && description !== null) {
                    metadata.hints[name] = description;
                }
                if (placeholder !== undefined && placeholder !== null) {
                    metadata.placeholders[name] = placeholder;
                }
            }

            this.schemaMetadata = metadata;
        }

        if (this.schemaMetadata === null) {
            throw new TypeError(`${this.model.constructor.name}::getSchemaMetadata(): Return value must be of type array, null returned`);
        }

        return this.schemaMetadata;
    }

    /**
     * Whether the JSON column cannot be written from outside.
     */
    protected isProtected(): boolean {
        return this.devOverride === false && this.systemProtected === true;
    }

    /**
     * The JSON Schema of the model: the one of its schema, the default one without a schema or without its row.
     */
    protected loadJsonSchema(): string {
        return this.schemaId === null
            ? this.model.defaultJsonSchema
            : ElasticSchemaCache.getCachedJsonSchema(this.schemaKey()) ?? this.model.defaultJsonSchema;
    }

    /**
     * What a method of the model — `getPropertyLabels()`, `getPropertyHints()`, `getPropertyPlaceholders()` — gives
     * for a property, `null` when the model has no such method or nothing for the property.
     */
    protected modelText(methodName: string, property: string): string | null {
        const method = (Object.getPrototypeOf(this.model) as Record<string, unknown>)[methodName];
        const texts = typeof method === 'function' ? method.call(this.model) as Record<string, string | null | undefined> : {};

        return texts[property] ?? null;
    }

    /**
     * The name of a property as the schema writes it, whatever the case it is asked in; `null` when the schema has
     * no such property.
     */
    protected nameOf(name: string): string | null {
        return this.attributeNames.get(phpStrtolower(name)) ?? null;
    }

    /**
     * @throws Error while the JSON column is protected
     */
    protected refuseProtected(name: string): void {
        if (this.isProtected() === true) {
            throw new Error(`Cannot set read-only elastic column ${this.model.constructor.name}::$${name}. Use individual properties instead.`);
        }
    }

    /**
     * The id of the schema as PHP casts it to an integer.
     */
    protected schemaKey(): number {
        return Number(phpInteger(this.schemaId));
    }

    /**
     * The JSON column as it is written: as it was read when no property was set; otherwise the values, those of
     * the properties of the schema when the model has one.
     */
    protected serialize(): string | null {
        let serialized: string | null;

        if (this.dirty === false) {
            serialized = this.data;
        } else if (this.schemaId === null) {
            serialized = this.encode([...this.attributeValues]);
        } else {
            this.ensureInitialized();

            serialized = this.encode([...this.attributeNames.values()]
                .filter((name) => this.attributeValues.has(name) === true)
                .map((name) => [name, this.attributeValues.get(name) as IElasticValue]));
        }

        return serialized;
    }

    /**
     * Give the JSON column: its text, or values that are set one by one.
     *
     * @throws TypeError for what is neither a text, nor values, nor `null`
     */
    protected setData(extras: unknown): void {
        if (extras === null || typeof extras === 'string') {
            this.data = extras;
            this.deserialized = false;
            this.dirty = false;
        } else if (typeof extras === 'object') {
            this.ensureDeserialized();

            for (const [name, value] of Object.entries(extras)) {
                this.attributeValues.set(name, { value, encoded: null });
                this.dirty = true;
            }
        } else {
            throw new TypeError(`${this.model.constructor.name}: the elastic column takes a JSON text, values by name or null.`);
        }
    }

    /**
     * Give the model its schema: the names of its properties are read again.
     */
    protected setSchemaId(schemaId: unknown): void {
        this.schemaId = schemaId;
        this.initialized = false;
    }
}
