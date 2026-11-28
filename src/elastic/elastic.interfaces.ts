/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IRow } from '@blackcube/query';
import type { ValidateFunction } from 'ajv';

/**
 * A model that holds dynamic properties in a JSON column, described by a JSON Schema.
 */
export interface IElastic {
    /**
     * The name of the JSON column the dynamic properties are stored in.
     */
    elasticColumn(): string;

    /**
     * The name of the column that holds the id of the JSON Schema.
     */
    elasticSchemaColumn(): string;

    /**
     * The names of the dynamic properties.
     */
    getElasticAttributes(): Promise<string[]>;

    /**
     * The hints of the dynamic properties, by name.
     */
    getElasticHints(): Promise<Record<string, string>>;

    /**
     * The labels of the dynamic properties, by name.
     */
    getElasticLabels(): Promise<Record<string, string>>;

    /**
     * The placeholders of the dynamic properties, by name.
     */
    getElasticPlaceholders(): Promise<Record<string, string>>;

    /**
     * The values of the dynamic properties, by name.
     */
    getElasticValues(): Promise<Record<string, unknown>>;

    getPropertyHint(property: string): Promise<string>;

    getPropertyLabel(property: string): Promise<string>;

    getPropertyPlaceholder(property: string): Promise<string>;

    /**
     * The JSON Schema of the model as ajv has read it, `null` when the model has none.
     */
    getSchema(): Promise<ValidateFunction | null>;

    populateRecord(row: IRow): Promise<this>;
}

/**
 * A query that takes a dynamic property where a column is expected, and reads it in the JSON column.
 */
export interface IElasticQuery {
    /**
     * The names of the columns of the table of the model: any other name is a dynamic property.
     */
    getRealAttributes(): Promise<string[]>;
}
