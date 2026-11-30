/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { RuleType } from './rule.enums';
import type { IRule } from './rule.interfaces';

/**
 * The bound a schema gives, `null` when it gives none.
 */
function bound(value: unknown): number | null {
    return typeof value === 'number' ? value : null;
}

/**
 * Maps the definition of a property of a JSON Schema to validation rules
 * (`Blackcube\ActiveRecord\Elastic\Validator\JsonSchemaRuleMapper`). The rules are plain objects, in the order the
 * PHP builds its own: `required`, the type with its format, the length, the pattern, the enumeration.
 */
export class JsonSchemaRuleMapper {
    /**
     * The validation rules of a property of a JSON Schema.
     *
     * @param propertyName the name of the property
     * @param property the definition of the property in the schema
     * @param requiredProperties the names of the properties the schema requires
     */
    map(propertyName: string, property: Record<string, unknown>, requiredProperties: string[] = []): IRule[] {
        const rules: IRule[] = [];
        const isRequired = requiredProperties.includes(propertyName) === true;
        const skipOnEmpty = isRequired === false;
        const type = property.type ?? null;

        if (isRequired === true) {
            rules.push({ property: propertyName, rule: RuleType.REQUIRED });
        }

        if (type === 'string') {
            rules.push(...this.mapStringRules(propertyName, property, skipOnEmpty));
        } else if (type === 'integer') {
            rules.push({
                property: propertyName,
                rule: RuleType.INTEGER,
                min: bound(property.minimum),
                max: bound(property.maximum),
                skipOnEmpty,
            });
        } else if (type === 'number') {
            rules.push({
                property: propertyName,
                rule: RuleType.NUMBER,
                min: bound(property.minimum),
                max: bound(property.maximum),
                skipOnEmpty,
            });
        } else if (type === 'boolean') {
            rules.push({ property: propertyName, rule: RuleType.BOOLEAN, skipOnEmpty });
        }

        if (Array.isArray(property.enum) === true) {
            rules.push({ property: propertyName, rule: RuleType.IN, values: [...(property.enum as unknown[])], skipOnEmpty });
        }

        return rules;
    }

    /**
     * The rules of a property of type `string`: its format, its length, its pattern.
     */
    protected mapStringRules(propertyName: string, property: Record<string, unknown>, skipOnEmpty: boolean): IRule[] {
        const rules: IRule[] = [];
        const format = property.format ?? null;
        const min = bound(property.minLength);
        const max = bound(property.maxLength);

        if (format === 'email') {
            rules.push({ property: propertyName, rule: RuleType.EMAIL, idn: false, skipOnEmpty });
        } else if (format === 'idn-email') {
            rules.push({ property: propertyName, rule: RuleType.EMAIL, idn: true, skipOnEmpty });
        } else if (format === 'uri' || format === 'url') {
            rules.push({ property: propertyName, rule: RuleType.URL, skipOnEmpty });
        } else if (format === 'ipv4') {
            rules.push({ property: propertyName, rule: RuleType.IP, version: 4, skipOnEmpty });
        } else if (format === 'ipv6') {
            rules.push({ property: propertyName, rule: RuleType.IP, version: 6, skipOnEmpty });
        } else {
            rules.push({ property: propertyName, rule: RuleType.STRING, skipOnEmpty });
        }

        if (min !== null && min === max) {
            rules.push({ property: propertyName, rule: RuleType.LENGTH, min: null, max: null, exactly: min, skipOnEmpty });
        } else if (min !== null || max !== null) {
            rules.push({ property: propertyName, rule: RuleType.LENGTH, min, max, exactly: null, skipOnEmpty });
        }

        if (typeof property.pattern === 'string') {
            rules.push({ property: propertyName, rule: RuleType.REGEX, pattern: property.pattern, skipOnEmpty });
        }

        return rules;
    }
}
