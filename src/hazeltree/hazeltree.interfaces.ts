/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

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
 * A model that is a node of a tree on rational numbers. Its table has the columns `path`, `left`, `right` and
 * `level`: they are computed from the path, and read only from outside the model.
 */
export interface IHazeltree {
    /**
     * Whether the node can be moved to a path: not into itself, not into its own subtree.
     */
    canMove(targetPath: string): boolean;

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
     * Whether the node is a root.
     */
    isRoot(): boolean;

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
    forNode(node: IHazeltree): this;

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
