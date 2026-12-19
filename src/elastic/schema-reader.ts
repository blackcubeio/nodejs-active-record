/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Ajv } from 'ajv';

/**
 * The ajv that reads the JSON Schemas of the elastic models. It is not strict: the schemas of Blackcube hold keywords
 * and formats of their own (`placeholder`, `fileType`, `file`, `wysiwyg`), which it leaves alone.
 */
export function createSchemaReader(): Ajv {
    return new Ajv({ logger: false, strict: false });
}
