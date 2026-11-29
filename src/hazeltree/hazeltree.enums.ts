/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

/**
 * The part of a tree a query reads (`BaseHazeltreeQueryTrait`, `$hazelTreeScope`).
 */
export enum HazeltreeScope {
    CHILDREN = 'children',
    EXCLUDING = 'excluding',
    PARENT = 'parent',
    ROOTS = 'roots',
    SIBLINGS = 'siblings',
}

/**
 * The side of a node its siblings are read on (`BaseHazeltreeQueryTrait`, `$hazelTreeDirection`).
 */
export enum HazeltreeDirection {
    NEXT = 'next',
    PREVIOUS = 'previous',
}
