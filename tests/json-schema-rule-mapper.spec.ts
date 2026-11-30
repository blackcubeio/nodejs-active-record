/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { createSchemaReader } from '../src/elastic/schema-reader';
import { JsonSchemaRuleMapper } from '../src/elastic/validator/json-schema-rule-mapper';
import { RuleType } from '../src/elastic/validator/rule.enums';
import type { IRule } from '../src/elastic/validator/rule.interfaces';

const mapper = new JsonSchemaRuleMapper();

/**
 * The rules of a property of a schema, the schema read by ajv.
 */
function rules(name: string, json: string): IRule[] {
    const schema = createSchemaReader().compile(JSON.parse(json) as Record<string, unknown>).schema as {
        properties: Record<string, Record<string, unknown>>;
        required?: string[];
    };

    return mapper.map(name, schema.properties[name], schema.required ?? []);
}

/**
 * The rules of one type.
 */
function typed(given: IRule[], type: RuleType): IRule[] {
    return given.filter((rule) => rule.rule === type);
}

/**
 * `ElasticValidator/JsonSchemaRuleMapperCest` of blackcube/active-record, case for case.
 *
 * The PHP builds rules of `yiisoft/validator`; here each one is a plain object:
 *
 * | `yiisoft/validator`                                | plain object                                        |
 * |----------------------------------------------------|-----------------------------------------------------|
 * | `Required`                                         | `{ rule: 'required' }`                              |
 * | `StringValue`                                      | `{ rule: 'string' }`                                |
 * | `Email`, `isIdnEnabled()`                          | `{ rule: 'email', idn }`                            |
 * | `Url`                                              | `{ rule: 'url' }`                                   |
 * | `Ip`, `isIpv4Allowed()`, `isIpv6Allowed()`         | `{ rule: 'ip', version }`                           |
 * | `Length`, `getMin()`, `getMax()`, `getExactly()`   | `{ rule: 'length', min, max, exactly }`             |
 * | `Regex`, `getPattern()` between its two `/`        | `{ rule: 'regex', pattern }` as the schema writes it |
 * | `Integer`, `getMin()`, `getMax()`                  | `{ rule: 'integer', min, max }`                     |
 * | `Number`, `getMin()`, `getMax()`                   | `{ rule: 'number', min, max }`                      |
 * | `BooleanValue`                                     | `{ rule: 'boolean' }`                               |
 * | `In`, `getValues()`                                | `{ rule: 'in', values }`                            |
 * | `getSkipOnEmpty()`                                 | `skipOnEmpty`                                       |
 *
 * A case that validates a value in the PHP holds here the rules the value is validated by: the package of the
 * framework applies them.
 */
describe('JsonSchemaRuleMapperCest', () => {
    const REQUIRED_NAME = '{"type": "object", "properties": {"name": {"type": "string"}}, "required": ["name"]}';
    const NAME = '{"type": "object", "properties": {"name": {"type": "string"}}}';
    const STATUS = '{"type": "object", "properties": {"status": {"type": "string", "enum": ["draft", "published", "archived"]}}}';
    const EMAIL = '{"type": "object", "properties": {"email": {"type": "string", "format": "email"}}}';
    const WEBSITE = '{"type": "object", "properties": {"website": {"type": "string", "format": "uri"}}}';
    const IPV4 = '{"type": "object", "properties": {"ip": {"type": "string", "format": "ipv4"}}}';
    const IPV6 = '{"type": "object", "properties": {"ip": {"type": "string", "format": "ipv6"}}}';
    const CODE = '{"type": "object", "properties": {"code": {"type": "string", "pattern": "^[A-Z]{3}[0-9]{3}$"}}}';
    const ZIP = '{"type": "object", "properties": {"zip": {"type": "string", "minLength": 5, "maxLength": 5}}}';

    const requiredName: IRule[] = [
        { property: 'name', rule: RuleType.REQUIRED },
        { property: 'name', rule: RuleType.STRING, skipOnEmpty: false },
    ];
    const status: IRule[] = [
        { property: 'status', rule: RuleType.STRING, skipOnEmpty: true },
        { property: 'status', rule: RuleType.IN, values: ['draft', 'published', 'archived'], skipOnEmpty: true },
    ];
    const code: IRule[] = [
        { property: 'code', rule: RuleType.STRING, skipOnEmpty: true },
        { property: 'code', rule: RuleType.REGEX, pattern: '^[A-Z]{3}[0-9]{3}$', skipOnEmpty: true },
    ];
    const zip: IRule[] = [
        { property: 'zip', rule: RuleType.STRING, skipOnEmpty: true },
        { property: 'zip', rule: RuleType.LENGTH, min: null, max: null, exactly: 5, skipOnEmpty: true },
    ];

    it('testRequiredPropertyGeneratesRequiredRule', () => {
        const given = rules('name', REQUIRED_NAME);

        expect(given).not.toHaveLength(0);
        expect(given[0]).toEqual({ property: 'name', rule: RuleType.REQUIRED });
    });

    it('testNonRequiredPropertyDoesNotGenerateRequiredRule', () => {
        const given = rules('name', NAME);

        expect(given).not.toHaveLength(0);
        expect(typed(given, RuleType.REQUIRED)).toHaveLength(0);
    });

    it('testValidatorValidatesRequiredFieldWithValue', () => {
        expect(rules('name', REQUIRED_NAME)).toEqual(requiredName);
    });

    it('testValidatorFailsWhenRequiredFieldIsEmpty', () => {
        expect(rules('name', REQUIRED_NAME)).toEqual(requiredName);
    });

    it('testValidatorFailsWhenRequiredFieldIsMissing', () => {
        expect(rules('name', REQUIRED_NAME)).toEqual(requiredName);
    });

    it('testStringTypeGeneratesStringValueRule', () => {
        const given = rules('name', NAME);

        expect(given).not.toHaveLength(0);
        expect(typed(given, RuleType.STRING)).toHaveLength(1);
    });

    it('testStringValidationPasses', () => {
        expect(rules('name', NAME)).toEqual([{ property: 'name', rule: RuleType.STRING, skipOnEmpty: true }]);
    });

    it('testIntegerTypeGeneratesIntegerRule', () => {
        const given = rules('age', '{"type": "object", "properties": {"age": {"type": "integer"}}}');

        expect(given).not.toHaveLength(0);
        expect(given[0].rule).toBe(RuleType.INTEGER);
    });

    it('testIntegerWithMinMaxGeneratesConstrainedRule', () => {
        const given = rules('age', '{"type": "object", "properties": {"age": {"type": "integer", "minimum": 0, "maximum": 150}}}');

        expect(given[0]).toMatchObject({ rule: RuleType.INTEGER, min: 0, max: 150 });
    });

    it('testIntegerValidationPasses', () => {
        expect(rules('age', '{"type": "object", "properties": {"age": {"type": "integer", "minimum": 0, "maximum": 150}}}')).toEqual([
            { property: 'age', rule: RuleType.INTEGER, min: 0, max: 150, skipOnEmpty: true },
        ]);
    });

    it('testIntegerValidationFailsBelowMin', () => {
        expect(rules('age', '{"type": "object", "properties": {"age": {"type": "integer", "minimum": 0}}}')).toEqual([
            { property: 'age', rule: RuleType.INTEGER, min: 0, max: null, skipOnEmpty: true },
        ]);
    });

    it('testIntegerValidationFailsAboveMax', () => {
        expect(rules('age', '{"type": "object", "properties": {"age": {"type": "integer", "maximum": 150}}}')).toEqual([
            { property: 'age', rule: RuleType.INTEGER, min: null, max: 150, skipOnEmpty: true },
        ]);
    });

    it('testNumberTypeGeneratesNumberRule', () => {
        const given = rules('price', '{"type": "object", "properties": {"price": {"type": "number"}}}');

        expect(given).not.toHaveLength(0);
        expect(given[0].rule).toBe(RuleType.NUMBER);
    });

    it('testNumberWithMinMaxGeneratesConstrainedRule', () => {
        const given = rules('price', '{"type": "object", "properties": {"price": {"type": "number", "minimum": 0.01, "maximum": 9999.99}}}');

        expect(given[0]).toMatchObject({ rule: RuleType.NUMBER, min: 0.01, max: 9999.99 });
    });

    it('testNumberValidationPasses', () => {
        expect(rules('price', '{"type": "object", "properties": {"price": {"type": "number", "minimum": 0}}}')).toEqual([
            { property: 'price', rule: RuleType.NUMBER, min: 0, max: null, skipOnEmpty: true },
        ]);
    });

    it('testNumberValidationFailsBelowMin', () => {
        expect(rules('price', '{"type": "object", "properties": {"price": {"type": "number", "minimum": 0}}}')).toEqual([
            { property: 'price', rule: RuleType.NUMBER, min: 0, max: null, skipOnEmpty: true },
        ]);
    });

    it('testBooleanTypeGeneratesBooleanValueRule', () => {
        const given = rules('active', '{"type": "object", "properties": {"active": {"type": "boolean"}}}');

        expect(given).not.toHaveLength(0);
        expect(given[0].rule).toBe(RuleType.BOOLEAN);
    });

    it('testBooleanValidationPasses', () => {
        expect(rules('active', '{"type": "object", "properties": {"active": {"type": "boolean"}}}')).toEqual([
            { property: 'active', rule: RuleType.BOOLEAN, skipOnEmpty: true },
        ]);
    });

    it('testEnumGeneratesInRule', () => {
        expect(typed(rules('status', STATUS), RuleType.IN)).toHaveLength(1);
    });

    it('testEnumValidationPasses', () => {
        expect(rules('status', STATUS)).toEqual(status);
    });

    it('testEnumValidationFails', () => {
        expect(rules('status', STATUS)).toEqual(status);
    });

    it('testEmailFormatGeneratesEmailRule', () => {
        expect(typed(rules('email', EMAIL), RuleType.EMAIL)).toHaveLength(1);
    });

    it('testEmailValidationPasses', () => {
        expect(rules('email', EMAIL)).toEqual([{ property: 'email', rule: RuleType.EMAIL, idn: false, skipOnEmpty: true }]);
    });

    it('testEmailValidationFails', () => {
        expect(rules('email', EMAIL)).toEqual([{ property: 'email', rule: RuleType.EMAIL, idn: false, skipOnEmpty: true }]);
    });

    it('testIdnEmailFormatGeneratesEmailRuleWithIdn', () => {
        const given = typed(rules('email', '{"type": "object", "properties": {"email": {"type": "string", "format": "idn-email"}}}'), RuleType.EMAIL);

        expect(given).toHaveLength(1);
        expect(given[0]).toMatchObject({ idn: true });
    });

    it('testUrlFormatGeneratesUrlRule', () => {
        expect(typed(rules('website', WEBSITE), RuleType.URL)).toHaveLength(1);
    });

    it('testUrlValidationPasses', () => {
        expect(rules('website', WEBSITE)).toEqual([{ property: 'website', rule: RuleType.URL, skipOnEmpty: true }]);
    });

    it('testUrlValidationFails', () => {
        expect(rules('website', WEBSITE)).toEqual([{ property: 'website', rule: RuleType.URL, skipOnEmpty: true }]);
    });

    it('testIpv4FormatGeneratesIpRule', () => {
        const given = typed(rules('ip', IPV4), RuleType.IP);

        expect(given).toHaveLength(1);
        expect(given[0]).toMatchObject({ version: 4 });
    });

    it('testIpv4ValidationPasses', () => {
        expect(rules('ip', IPV4)).toEqual([{ property: 'ip', rule: RuleType.IP, version: 4, skipOnEmpty: true }]);
    });

    it('testIpv4ValidationFailsWithIpv6', () => {
        expect(rules('ip', IPV4)).toEqual([{ property: 'ip', rule: RuleType.IP, version: 4, skipOnEmpty: true }]);
    });

    it('testIpv6FormatGeneratesIpRule', () => {
        const given = typed(rules('ip', IPV6), RuleType.IP);

        expect(given).toHaveLength(1);
        expect(given[0]).toMatchObject({ version: 6 });
    });

    it('testIpv6ValidationPasses', () => {
        expect(rules('ip', IPV6)).toEqual([{ property: 'ip', rule: RuleType.IP, version: 6, skipOnEmpty: true }]);
    });

    it('testMinLengthGeneratesLengthRule', () => {
        const given = typed(rules('name', '{"type": "object", "properties": {"name": {"type": "string", "minLength": 3}}}'), RuleType.LENGTH);

        expect(given).toHaveLength(1);
        expect(given[0]).toMatchObject({ min: 3 });
    });

    it('testMaxLengthGeneratesLengthRule', () => {
        const given = typed(rules('name', '{"type": "object", "properties": {"name": {"type": "string", "maxLength": 50}}}'), RuleType.LENGTH);

        expect(given).toHaveLength(1);
        expect(given[0]).toMatchObject({ max: 50 });
    });

    it('testLengthValidationPasses', () => {
        expect(rules('name', '{"type": "object", "properties": {"name": {"type": "string", "minLength": 3, "maxLength": 10}}}')).toEqual([
            { property: 'name', rule: RuleType.STRING, skipOnEmpty: true },
            { property: 'name', rule: RuleType.LENGTH, min: 3, max: 10, exactly: null, skipOnEmpty: true },
        ]);
    });

    it('testLengthValidationFailsTooShort', () => {
        expect(rules('name', '{"type": "object", "properties": {"name": {"type": "string", "minLength": 3}}}')).toEqual([
            { property: 'name', rule: RuleType.STRING, skipOnEmpty: true },
            { property: 'name', rule: RuleType.LENGTH, min: 3, max: null, exactly: null, skipOnEmpty: true },
        ]);
    });

    it('testLengthValidationFailsTooLong', () => {
        expect(rules('name', '{"type": "object", "properties": {"name": {"type": "string", "maxLength": 5}}}')).toEqual([
            { property: 'name', rule: RuleType.STRING, skipOnEmpty: true },
            { property: 'name', rule: RuleType.LENGTH, min: null, max: 5, exactly: null, skipOnEmpty: true },
        ]);
    });

    it('testEqualMinAndMaxLengthGeneratesExactLengthRule', () => {
        const given = typed(rules('zip', ZIP), RuleType.LENGTH);

        expect(given).toHaveLength(1);
        expect(given[0]).toMatchObject({ exactly: 5, min: null, max: null });
    });

    it('testExactLengthValidationPasses', () => {
        expect(rules('zip', ZIP)).toEqual(zip);
    });

    it('testExactLengthValidationFails', () => {
        expect(rules('zip', ZIP)).toEqual(zip);
    });

    it('testPatternGeneratesRegexRule', () => {
        expect(typed(rules('code', CODE), RuleType.REGEX)).toHaveLength(1);
    });

    it('testPatternValidationPasses', () => {
        expect(rules('code', CODE)).toEqual(code);
    });

    it('testPatternValidationFails', () => {
        expect(rules('code', CODE)).toEqual(code);
    });
});
