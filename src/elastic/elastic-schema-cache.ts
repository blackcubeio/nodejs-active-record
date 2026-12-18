/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpStrtolower } from '@blackcube/nodejs-php-compat';
import { InvalidConfigError } from '../active-record.errors';
import type { ICache } from '../cache.interfaces';
import { MemoryCache } from '../memory-cache';
import { ElasticSchema } from './elastic-schema';

/**
 * The JSON Schemas of the table, by the id of their row in a string.
 */
type IJsonSchemas = Record<string, string | null>;

/**
 * The names of the properties of a schema: the name as the schema writes it, by the same name in lower case.
 */
export type IElasticAttributeNames = Map<string, string>;

/**
 * The JSON Schemas of the elastic properties, read once for all the models
 * (`Blackcube\ActiveRecord\Elastic\ElasticSchemaCache`).
 *
 * The schemas are read in one query and kept in a cache, for an hour unless told otherwise: the memory of the
 * process by default, any other cache by `setCache()`. Dropping the key of the cache from outside — or calling
 * `clearSchemaCache()` — has them read again.
 *
 * Reading the table is a promise: `await ElasticSchemaCache.preloadAllSchemas()` reads the schemas, and so does
 * every method of an elastic model that reads or writes its table. After that, a model reads its schema without a
 * promise, in what the class holds; `preloadAllSchemas()` takes the schemas from the cache again each time it is
 * called.
 */
export class ElasticSchemaCache {
    /** The key the schemas are kept under in the cache. */
    static readonly KEY = 'blackcube.active-record.elastic-schemas';

    /** The names of the properties of each schema read so far, by the text of the schema. */
    protected static attributeNamesCache = new Map<string, IElasticAttributeNames>();

    protected static cache: ICache = new MemoryCache();

    /** For how many seconds the cache keeps the schemas; `null` for as long as the cache lives. */
    protected static cacheDuration: number | null = 3600;

    /** The schemas as the cache gave them last; `null` until they are read. */
    protected static jsonSchemaCache: IJsonSchemas | null = null;

    /**
     * Drop the schemas, from the cache and from the class: they are read again from the table.
     */
    static async clearSchemaCache(): Promise<void> {
        await this.cache.delete(this.KEY);
        this.jsonSchemaCache = null;
        this.attributeNamesCache = new Map<string, IElasticAttributeNames>();
    }

    static getCache(): ICache {
        return this.cache;
    }

    static getCacheDuration(): number | null {
        return this.cacheDuration;
    }

    /**
     * The names of the properties of a schema: the name as the schema writes it, by the same name in lower case.
     *
     * @throws InvalidConfigError when the schemas were not read yet
     */
    static getCachedAttributeNames(schemaId: number): IElasticAttributeNames {
        const json = this.getCachedJsonSchema(schemaId);
        let names = json === null ? new Map<string, string>() : this.attributeNamesCache.get(json);

        if (names === undefined) {
            names = this.parseAttributeNames(json as string);
            this.attributeNamesCache.set(json as string, names);
        }

        return names;
    }

    /**
     * The JSON Schema of a row of the table, `null` when the table has no such row.
     *
     * @throws InvalidConfigError when the schemas were not read yet
     */
    static getCachedJsonSchema(schemaId: number): string | null {
        if (this.jsonSchemaCache === null) {
            throw new InvalidConfigError('The elastic schemas were not read yet. Await ElasticSchemaCache.preloadAllSchemas(), or a method of the model that reads or writes its table, first.');
        }

        return this.jsonSchemaCache[String(schemaId)] ?? null;
    }

    /**
     * The names of the properties of a JSON Schema: the name as the schema writes it, by the same name in lower
     * case. A schema that is not an object, or without properties, has none.
     */
    static parseAttributeNames(jsonSchema: string): IElasticAttributeNames {
        const names = new Map<string, string>();
        let decoded: unknown = null;

        try {
            decoded = JSON.parse(jsonSchema);
        } catch (error: unknown) {
            decoded = null;
        }

        if (typeof decoded === 'object' && decoded !== null && Array.isArray(decoded) === false) {
            const properties = (decoded as { properties?: unknown }).properties ?? null;

            for (const name of typeof properties === 'object' && properties !== null ? Object.keys(properties) : []) {
                names.set(phpStrtolower(name), name);
            }
        }

        return names;
    }

    /**
     * Take the schemas from the cache; read them all from the table, in one query, when the cache has none.
     */
    static async preloadAllSchemas(): Promise<void> {
        let schemas = await this.cache.get<IJsonSchemas>(this.KEY);

        if (schemas === null) {
            schemas = {};

            for await (const schema of ElasticSchema.query().each()) {
                schemas[String(schema.getId())] = schema.getSchema();
            }

            await this.cache.set(this.KEY, schemas, this.cacheDuration);
        }

        this.jsonSchemaCache = schemas;
    }

    /**
     * Give the cache the schemas are kept in.
     */
    static setCache(cache: ICache): void {
        this.cache = cache;
        this.jsonSchemaCache = null;
    }

    /**
     * Set for how many seconds the cache keeps the schemas; `null` for as long as the cache lives.
     */
    static setCacheDuration(cacheDuration: number | null): void {
        this.cacheDuration = cacheDuration;
    }
}
