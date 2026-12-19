/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { AbstractActiveRecord } from './active-record';

/**
 * The mark of a model. The PHP tests `instanceof ActiveRecordInterface`; a model carries this key here, as an
 * expression of `@blackcube/nodejs-query` carries its own. It is a registered symbol: the same one from the ES module and
 * from the CommonJS build of the package.
 */
export const ACTIVE_RECORD: unique symbol = Symbol.for('@blackcube/nodejs-active-record.active-record');

/**
 * Whether a value is a model.
 */
export function isActiveRecord(value: unknown): value is AbstractActiveRecord {
    return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[ACTIVE_RECORD] === true;
}
