/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

/**
 * The validation rules a JSON Schema gives, one for each rule of `yiisoft/validator` the PHP builds
 * (`JsonSchemaRuleMapper.php`): `BooleanValue`, `Email`, `In`, `Integer`, `Ip`, `Length`, `Number`, `Regex`,
 * `Required`, `StringValue`, `Url`.
 */
export enum RuleType {
    BOOLEAN = 'boolean',
    EMAIL = 'email',
    IN = 'in',
    INTEGER = 'integer',
    IP = 'ip',
    LENGTH = 'length',
    NUMBER = 'number',
    REGEX = 'regex',
    REQUIRED = 'required',
    STRING = 'string',
    URL = 'url',
}
