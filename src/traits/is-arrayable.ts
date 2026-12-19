/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IArrayable } from './traits.interfaces';

/**
 * The mark of what converts itself to an object of values. The PHP tests `instanceof ArrayableInterface`; a class
 * `@Arrayable()` carries this key here. It is a registered symbol: the same one from the ES module and from the
 * CommonJS build of the package.
 */
export const ARRAYABLE: unique symbol = Symbol.for('@blackcube/nodejs-active-record.arrayable');

/**
 * Whether a value converts itself to an object of values.
 */
export function isArrayable(value: unknown): value is IArrayable {
    return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[ARRAYABLE] === true;
}
