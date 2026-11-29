/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { HazeltreeDirection, HazeltreeScope } from './hazeltree.enums';

/**
 * A value of a matrix: a `bigint` stands for an integer of PHP, exact up to its 64 bits, a `number` for a float.
 */
export type IMatrixValue = bigint | number;

/**
 * The four values of a matrix `| a, b |`, written `[a, b, c, d]`.
 *                             `| c, d |`
 */
export type IMatrixData = [a: IMatrixValue, b: IMatrixValue, c: IMatrixValue, d: IMatrixValue];

/**
 * The names of the four columns of a tree, as the model gives them.
 */
export interface IHazeltreeColumns {
    /** The name of the column of the left bound, `left` unless the model says otherwise. */
    leftColumn(): string;

    /** The name of the column of the level, `level` unless the model says otherwise. */
    levelColumn(): string;

    /** The name of the column of the path, `path` unless the model says otherwise. */
    pathColumn(): string;

    /** The name of the column of the right bound, `right` unless the model says otherwise. */
    rightColumn(): string;
}

/**
 * A node of a tree as a query reads it: its columns, and its place in the tree. The four values are `null` for a
 * node that is not in the tree yet.
 */
export interface IHazeltreeNode extends IHazeltreeColumns {
    /**
     * Whether the node can be moved to a path: not into itself, not into its own subtree.
     */
    canMove(targetPath: string): boolean;

    /** The left bound of the node. */
    getLeft(): number | null;

    /** The level of the node, `1` for a root. */
    getLevel(): number | null;

    /** The path of the node, as `1.2.3`. */
    getPath(): string | null;

    /** The right bound of the node. */
    getRight(): number | null;

    /**
     * Whether the node is a root.
     */
    isRoot(): boolean;

    /** The name of the table of the node. */
    tableName(): string;
}

/**
 * A model that is a node of a tree on rational numbers. Its table has the columns `path`, `left`, `right` and
 * `level`: they are computed from the path, and read only from outside the model.
 */
export interface IHazeltree extends IHazeltreeNode {
    /**
     * The highest level the tree would reach with the node moved after the target.
     */
    getMaxLevelIfMoveAfter(target: IHazeltree): Promise<number>;

    /**
     * The highest level the tree would reach with the node moved before the target.
     */
    getMaxLevelIfMoveBefore(target: IHazeltree): Promise<number>;

    /**
     * The highest level the tree would reach with the node moved into the target.
     */
    getMaxLevelIfMoveInto(target: IHazeltree): Promise<number>;

    /**
     * The depth of the subtree of the node, `0` for a node without children.
     */
    getSubtreeDepth(): Promise<number>;

    /**
     * Insert the node after the target, or move it there with its subtree.
     *
     * @param target a node, or a path as `1.2.3`
     */
    saveAfter(target: IHazeltree | string, attributeNames?: string[] | null): Promise<boolean>;

    /**
     * Insert the node before the target, or move it there with its subtree.
     *
     * @param target a node, or a path as `1.2.3`
     */
    saveBefore(target: IHazeltree | string, attributeNames?: string[] | null): Promise<boolean>;

    /**
     * Insert the node into the target, at the last position, or move it there with its subtree.
     *
     * @param target a node, or a path as `1.2.3`
     */
    saveInto(target: IHazeltree | string, attributeNames?: string[] | null): Promise<boolean>;

    /**
     * Whether moving the node would take the tree past a level.
     *
     * @param mode `before`, `after` or `into`
     */
    wouldExceedMaxLevel(target: IHazeltree, mode: string, maxLevel: number): Promise<boolean>;
}

/**
 * A query that reads a tree from one of its nodes.
 */
export interface IHazeltreeQuery {
    children(): this;

    excludingDescendants(): this;

    excludingSelf(): this;

    /**
     * The node the other methods start from.
     */
    forNode(node: IHazeltreeNode): this;

    includeAncestors(): this;

    includeDescendants(): this;

    includeSelf(): this;

    /**
     * The order of the tree: `left` ascending.
     */
    natural(): this;

    next(): this;

    parent(): this;

    previous(): this;

    /**
     * The order of the tree, reversed.
     */
    reverse(): this;

    roots(): this;

    siblings(): this;
}

/**
 * What the methods of a query of a tree have asked for: nothing is written in the query before its SQL is built.
 */
export interface IHazeltreeNavigation {
    /** `next` or `previous`, for the siblings and for the order. */
    direction: HazeltreeDirection | null;

    /** Whether the descendants of the node are left out. */
    isExcludingDescendants: boolean;

    /** Whether the node itself is left out. */
    isExcludingSelf: boolean;

    /** Whether the ancestors come with the parent. */
    isIncludingAncestors: boolean;

    /** Whether the descendants come with the nodes read. */
    isIncludingDescendants: boolean;

    /** Whether the node itself comes with the nodes read. */
    isIncludingSelf: boolean;

    /** Whether the order of the tree is reversed. */
    isReversed: boolean;

    /** Whether a method that reads a part of the tree was called. */
    isScoped: boolean;

    /** The node the navigation starts from. */
    node: IHazeltreeNode | null;

    /** The part of the tree to read. */
    scope: HazeltreeScope | null;
}
