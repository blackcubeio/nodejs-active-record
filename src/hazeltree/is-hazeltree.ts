/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IHazeltreeNode } from './hazeltree.interfaces';

/**
 * The mark of a node of a tree. The PHP tests `instanceof HazeltreeInterface`; a model that is a node carries this
 * key here. It is a registered symbol: the same one from the ES module and from the CommonJS build of the package.
 */
export const HAZELTREE: unique symbol = Symbol.for('@blackcube/nodejs-active-record.hazeltree');

/**
 * Whether a value is a node of a tree.
 */
export function isHazeltree(value: unknown): value is IHazeltreeNode {
    return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[HAZELTREE] === true;
}
