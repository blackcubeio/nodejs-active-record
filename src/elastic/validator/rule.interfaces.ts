/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { RuleType } from './rule.enums';

/**
 * What every rule but `required` holds: the property it is about, and whether it is left out when the property has
 * no value — the `skipOnEmpty` of the PHP, true for a property the schema does not require.
 */
interface IRuleOnValue {
    property: string;
    skipOnEmpty: boolean;
}

/**
 * The property has a value.
 */
export interface IRequiredRule {
    property: string;
    rule: RuleType.REQUIRED;
}

/**
 * The value is a string.
 */
export interface IStringRule extends IRuleOnValue {
    rule: RuleType.STRING;
}

/**
 * The value is an email address; `idn` when the schema asks for `idn-email`.
 */
export interface IEmailRule extends IRuleOnValue {
    rule: RuleType.EMAIL;
    idn: boolean;
}

/**
 * The value is a URL.
 */
export interface IUrlRule extends IRuleOnValue {
    rule: RuleType.URL;
}

/**
 * The value is an IP address of the given version.
 */
export interface IIpRule extends IRuleOnValue {
    rule: RuleType.IP;
    version: 4 | 6;
}

/**
 * The length of the value is between `min` and `max`; `null` for a bound the schema does not give. When the schema
 * gives the same two bounds, the length is `exactly` that one, and `min` and `max` are `null`.
 */
export interface ILengthRule extends IRuleOnValue {
    rule: RuleType.LENGTH;
    min: number | null;
    max: number | null;
    exactly: number | null;
}

/**
 * The value matches the pattern, given as the schema writes it.
 */
export interface IRegexRule extends IRuleOnValue {
    rule: RuleType.REGEX;
    pattern: string;
}

/**
 * The value is an integer between `min` and `max`; `null` for a bound the schema does not give.
 */
export interface IIntegerRule extends IRuleOnValue {
    rule: RuleType.INTEGER;
    min: number | null;
    max: number | null;
}

/**
 * The value is a number between `min` and `max`; `null` for a bound the schema does not give.
 */
export interface INumberRule extends IRuleOnValue {
    rule: RuleType.NUMBER;
    min: number | null;
    max: number | null;
}

/**
 * The value is a boolean.
 */
export interface IBooleanRule extends IRuleOnValue {
    rule: RuleType.BOOLEAN;
}

/**
 * The value is one of the values.
 */
export interface IInRule extends IRuleOnValue {
    rule: RuleType.IN;
    values: unknown[];
}

/**
 * A validation rule as a plain object: `{ property: 'title', rule: 'length', min: 3, max: 80, skipOnEmpty: true }`.
 * A package of a framework turns it into a rule of its own.
 */
export type IRule =
    | IBooleanRule
    | IEmailRule
    | IInRule
    | IIntegerRule
    | IIpRule
    | ILengthRule
    | INumberRule
    | IRegexRule
    | IRequiredRule
    | IStringRule
    | IUrlRule;
