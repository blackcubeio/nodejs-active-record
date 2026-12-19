/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { isPlainObject } from '@blackcube/nodejs-php-compat';
import type { Ajv } from 'ajv';
import { createSchemaReader } from '../schema-reader';
import { JsonSchemaRuleMapper } from './json-schema-rule-mapper';
import type { IRule } from './rule.interfaces';

/**
 * The name the schema of a model is given to ajv under, to read what its references point at.
 */
const SCHEMA_KEY = 'blackcube.active-record.elastic-schema';

/**
 * Builds the validation rules of a model with elastic properties
 * (`Blackcube\ActiveRecord\Elastic\Validator\ElasticRulesManager`): it takes the JSON Schema of the model and asks
 * `JsonSchemaRuleMapper` for the rules of each property.
 *
 * The rules come in one list, property after property in the order of the schema; a property without a rule is not
 * in it, and a model without a schema has none.
 */
export class ElasticRulesManager {
    /**
     * The validation rules of a model, built from its JSON Schema.
     *
     * @param model a model with a `getSchema()` that gives its schema as ajv has read it
     * @throws TypeError when the definition of a property is not an object, as the PHP does
     */
    getRules(model: object): IRule[] {
        const rules: IRule[] = [];
        const getSchema: unknown = Reflect.get(model, 'getSchema');
        const validate: unknown = typeof getSchema === 'function' ? Reflect.apply(getSchema, model, []) : null;
        const schema: unknown = typeof validate === 'function' ? Reflect.get(validate, 'schema') : null;
        const properties: unknown = isPlainObject(schema) === true ? schema.properties : null;

        if (isPlainObject(schema) === true && isPlainObject(properties) === true) {
            const required = Array.isArray(schema.required) === true ? (schema.required as unknown[]).map(String) : [];
            const mapper = new JsonSchemaRuleMapper();
            let reader: Ajv | null = null;

            for (const [name, definition] of Object.entries(properties)) {
                let property: unknown = definition;

                if (isPlainObject(definition) === true && typeof definition.$ref === 'string' && definition.$ref.startsWith('#') === true) {
                    reader = reader ?? this.createReader(schema);
                    property = reader.getSchema(`${SCHEMA_KEY}${definition.$ref}`)?.schema ?? null;
                }

                if (isPlainObject(property) === false) {
                    throw new TypeError(`JsonSchemaRuleMapper::map(): Argument #2 ($property) must be of type object, ${String(property)} given`);
                }

                rules.push(...mapper.map(name, property, required));
            }
        }

        return rules;
    }

    /**
     * An ajv that holds the schema of the model: it gives what a reference of the schema points at. A reference
     * to another document is not followed.
     */
    protected createReader(schema: Record<string, unknown>): Ajv {
        const reader = createSchemaReader();

        reader.addSchema(schema, SCHEMA_KEY);

        return reader;
    }
}
