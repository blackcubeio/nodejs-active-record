/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpFloatval, phpInteger, phpLcfirst } from '@blackcube/nodejs-php-compat';
import { type Connection, type ICondition, InvalidArgumentError } from '@blackcube/nodejs-query';
import type { IProperties } from '../active-record.interfaces';
import { InvalidItemConfigurationError } from './hazeltree.errors';
import type { IHazeltreeNode, IHazeltreeQuery } from './hazeltree.interfaces';
import type { Matrix } from './helpers/matrix';
import { TreeHelper } from './helpers/tree-helper';

/**
 * Where a model keeps its place in the tree: a key no column of a table can have. It is a registered symbol: the
 * same one from the ES module and from the CommonJS build of the package.
 */
export const TREE: unique symbol = Symbol.for('@blackcube/nodejs-active-record.tree');

/**
 * A method of the model a tree property is read by: `getLeft()`.
 */
export type IHazeltreeMethod = (...values: unknown[]) => unknown;

/**
 * What the tree needs of the query of its model: the navigation, a condition, and the nodes read.
 */
export interface IHazeltreeRecordQuery extends IHazeltreeQuery {
    andWhere(condition: ICondition): this;

    each(): AsyncIterable<unknown>;

    one(): Promise<unknown>;
}

/**
 * What the tree needs of the model that is one of its nodes.
 */
export interface IHazeltreeRecord extends IHazeltreeNode {
    /** The place of the model in the tree. */
    [TREE]: Hazeltree;

    assignOldValues(): void;

    db(): Connection;

    deleteAll(condition: ICondition): Promise<number>;

    get(propertyName: string): unknown;

    isNew(): boolean;

    primaryKey(): string[];

    refresh(): Promise<boolean>;

    /** A query of the model that starts from the node. */
    relativeQuery(): IHazeltreeRecordQuery;

    save(properties?: IProperties | null): Promise<void>;
}

/**
 * The place of a model in a tree on rational numbers (`Blackcube\ActiveRecord\Hazeltree\BaseHazeltreeTrait`): its
 * path, its two bounds and its level, and what writes them — a new node, a subtree moved, a node deleted. The model
 * holds one of these and hands it what concerns the tree; see `AbstractHazeltreeActiveRecord`.
 *
 * The four values are computed from the path. They are read-only from outside: the model lifts the protection while
 * it reads a row, and `protect(false)` lifts it for the developer.
 *
 * Each write runs in a transaction: an error takes the tree back to what it was, and is thrown again.
 */
export class Hazeltree {
    /** Whether the developer has lifted the protection. */
    protected devOverride = false;

    protected left: number | null = null;

    protected level: number | null = null;

    /** The matrix of the path, once computed. */
    protected nodeMatrix: Matrix | null = null;

    protected path: string | null = null;

    protected right: number | null = null;

    /** Whether the model protects the four properties: it does, but while it reads a row. */
    protected systemProtected = true;

    constructor(protected model: IHazeltreeRecord) {
    }

    /**
     * What a name the model does not have gives when it is the reader or the writer of a tree property: `getLeft`
     * reads the value, `setLeft` raises the error of a protected property. `null` for any other name, and for a
     * writer once the protection is lifted.
     */
    call(name: string): IHazeltreeMethod | null {
        const property = name.length > 3 ? phpLcfirst(name.slice(3)) : '';
        let method: IHazeltreeMethod | null = null;

        if (this.isProperty(property) === true) {
            if (name.startsWith('get') === true) {
                method = (): unknown => this.get(property);
            } else if (name.startsWith('set') === true && this.isProtected() === true) {
                method = (): never => {
                    throw this.readOnlyError(property);
                };
            }
        }

        return method;
    }

    /**
     * Whether the node can be moved to a path: the target is neither the node nor one of its descendants.
     */
    canMove(targetPath: string): boolean {
        const isSelfOrDescendant = targetPath === this.path
            || targetPath.startsWith(`${this.path ?? ''}${TreeHelper.PATH_SEPARATOR}`) === true;

        return isSelfOrDescendant === false;
    }

    /**
     * The same place in the tree for a copy of the model.
     */
    clone(model: IHazeltreeRecord): Hazeltree {
        const clone = new Hazeltree(model);

        clone.devOverride = this.devOverride;
        clone.left = this.left;
        clone.level = this.level;
        clone.nodeMatrix = this.nodeMatrix;
        clone.path = this.path;
        clone.right = this.right;
        clone.systemProtected = this.systemProtected;

        return clone;
    }

    /**
     * Delete the node and all its descendants, then move its next siblings back by one.
     *
     * @returns the number of rows deleted
     */
    async deleteNode(): Promise<number> {
        const nextSibling = await this.model.relativeQuery().siblings().next().one() as IHazeltreeRecord | null;
        const nextSiblingId = nextSibling !== null ? this.getPkValue(nextSibling) : null;
        const transaction = await this.model.db().beginTransaction();
        let deletedCount: number;

        try {
            deletedCount = await this.model.deleteAll([
                'and',
                ['>=', this.model.leftColumn(), this.left],
                ['<=', this.model.rightColumn(), this.right],
            ]);

            await this.moveBackItems(nextSiblingId);
            this.model.assignOldValues();
            await transaction.commit();
        } catch (error: unknown) {
            await transaction.rollBack();
            throw error;
        }

        return deletedCount;
    }

    /**
     * Give a node that has no path the next root: the last segment of the last root plus one, `1` in an empty tree.
     * The model calls it before it is saved.
     */
    async ensureRootPath(): Promise<void> {
        if (this.path === null) {
            this.setNodePath(await this.getNextRootPath());
        }
    }

    /**
     * The value of a tree property, by the name of its column; `null` for any other name.
     */
    get(name: string): number | string | null {
        let value: number | string | null = null;

        if (name === this.model.leftColumn()) {
            value = this.left;
        } else if (name === this.model.rightColumn()) {
            value = this.right;
        } else if (name === this.model.pathColumn()) {
            value = this.path;
        } else if (name === this.model.levelColumn()) {
            value = this.level;
        }

        return value;
    }

    getLeft(): number | null {
        return this.left;
    }

    getLevel(): number | null {
        return this.level;
    }

    async getMaxLevelIfMoveAfter(target: IHazeltreeNode): Promise<number> {
        return (target.getLevel() ?? 0) + await this.getSubtreeDepth();
    }

    async getMaxLevelIfMoveBefore(target: IHazeltreeNode): Promise<number> {
        return (target.getLevel() ?? 0) + await this.getSubtreeDepth();
    }

    async getMaxLevelIfMoveInto(target: IHazeltreeNode): Promise<number> {
        return (target.getLevel() ?? 0) + 1 + await this.getSubtreeDepth();
    }

    /**
     * The matrix of the node, computed from its path; the one of the first root for a node without a path.
     */
    getNodeMatrix(): Matrix {
        if (this.nodeMatrix === null && this.path !== null) {
            this.nodeMatrix = TreeHelper.convert(this.path);
        }

        return this.nodeMatrix ?? TreeHelper.convert('1');
    }

    getPath(): string | null {
        return this.path;
    }

    getRight(): number | null {
        return this.right;
    }

    /**
     * The depth of the subtree of the node: the deepest level of its descendants, less its own.
     */
    async getSubtreeDepth(): Promise<number> {
        const level = this.level ?? 0;
        let maxLevel = level;

        for await (const read of this.model.relativeQuery().children().includeDescendants().each()) {
            const descendantLevel = (read as IHazeltreeRecord).getLevel() ?? 0;

            if (descendantLevel > maxLevel) {
                maxLevel = descendantLevel;
            }
        }

        return maxLevel - level;
    }

    /**
     * Whether a name is the one of a column of the tree.
     */
    isProperty(name: string): boolean {
        return name === this.model.leftColumn()
            || name === this.model.rightColumn()
            || name === this.model.pathColumn()
            || name === this.model.levelColumn();
    }

    /**
     * Whether the four properties are protected for now.
     */
    isProtected(): boolean {
        return this.devOverride === true ? false : this.systemProtected;
    }

    /**
     * Whether the node is a root: its level is 1.
     */
    isRoot(): boolean {
        return this.level === 1;
    }

    /**
     * Set a tree property, as the model reads it from a row: the bounds as floats, the level as an integer.
     *
     * @returns whether the name is a tree property
     * @throws Error while the properties are protected
     */
    populateProperty(name: string, value: unknown): boolean {
        const isProperty = this.isProperty(name);

        if (isProperty === true) {
            if (this.isProtected() === true) {
                throw this.readOnlyError(name);
            }

            if (name === this.model.leftColumn()) {
                this.left = value === null || value === undefined ? null : phpFloatval(value);
            } else if (name === this.model.rightColumn()) {
                this.right = value === null || value === undefined ? null : phpFloatval(value);
            } else if (name === this.model.pathColumn()) {
                this.setPath(value);
            } else {
                this.level = value === null || value === undefined ? null : Number(phpInteger(value));
            }
        }

        return isProperty;
    }

    /**
     * The values of the properties of the model, with the four of the tree after them.
     */
    propertyValues(values: Record<string, unknown>): Record<string, unknown> {
        return {
            ...values,
            [this.model.leftColumn()]: this.left,
            [this.model.rightColumn()]: this.right,
            [this.model.pathColumn()]: this.path,
            [this.model.levelColumn()]: this.level,
        };
    }

    /**
     * Let the developer write the four properties (`false`), or protect them again (`true`).
     */
    protect(protect: boolean): void {
        this.devOverride = protect === false;
    }

    /**
     * Lift the protection of the model (`false`), or set it again (`true`).
     */
    protectInternal(protect: boolean): void {
        this.systemProtected = protect;
    }

    /**
     * The error a write of a protected tree property raises.
     */
    readOnlyError(name: string): Error {
        return new Error(`Cannot set read-only tree property ${this.model.constructor.name}::$${name}. Use saveInto(), saveBefore() or saveAfter(), or protectHazeltree(false).`);
    }

    /**
     * Insert the node after the target, or move it there with its subtree.
     *
     * @param target a node, or a path as `1.2.3`
     * @throws InvalidItemConfigurationError for a path no node has, and for a new node that already has a path
     */
    async saveAfter(target: IHazeltreeNode | string, attributeNames: IProperties | null = null): Promise<boolean> {
        const targetItem = await this.itemForTarget(target);
        const isNew = this.model.isNew();

        if (isNew === true && this.path !== null) {
            throw new InvalidItemConfigurationError('Cannot "saveAfter()" a new record with a node path');
        }

        const transaction = await this.model.db().beginTransaction();

        try {
            if (isNew === false) {
                await this.model.save(attributeNames);

                if (this.canMove(targetItem.getPath() as string) === true) {
                    const targetItemNextSibling = await targetItem.relativeQuery().siblings().next().one() as IHazeltreeRecord | null;
                    const nextSibling = await this.model.relativeQuery().siblings().next().one() as IHazeltreeRecord | null;
                    const nextSiblingId = nextSibling !== null ? this.getPkValue(nextSibling) : null;

                    if (targetItemNextSibling !== null) {
                        const bumpMatrix = this.prepareMoveMatrix(targetItemNextSibling, targetItemNextSibling, 1n);
                        const nodesToBump = targetItemNextSibling.relativeQuery().siblings().next().includeSelf().includeDescendants().reverse();

                        await this.moveAndSaveItems(nodesToBump, bumpMatrix);
                        await targetItemNextSibling.refresh();
                        await this.model.refresh();
                        await this.moveThisItemTree(targetItemNextSibling, true);
                        await targetItemNextSibling.refresh();
                        await this.model.refresh();
                        await this.moveBackItems(nextSiblingId);
                        await targetItemNextSibling.refresh();
                        await this.model.refresh();
                    } else {
                        await this.moveThisItemTree(targetItem, false);
                        await this.model.refresh();
                        await this.moveBackItems(nextSiblingId);
                        await targetItem.refresh();
                        await this.model.refresh();
                    }
                }
            } else {
                const nextSiblingItem = await targetItem.relativeQuery().siblings().next().one() as IHazeltreeRecord | null;
                let path: string;

                if (nextSiblingItem !== null) {
                    const nodesMoveMatrix = this.prepareMoveMatrix(nextSiblingItem, nextSiblingItem, 1n);
                    const nodesToMove = targetItem.relativeQuery().siblings().next().includeDescendants().reverse();

                    path = nextSiblingItem.getPath() as string;
                    await this.moveAndSaveItems(nodesToMove, nodesMoveMatrix);
                } else {
                    const parts = (targetItem.getPath() as string).split(TreeHelper.PATH_SEPARATOR);
                    const lastSegment = BigInt(phpInteger(parts.pop()));

                    parts.push(String(lastSegment + 1n));
                    path = parts.join(TreeHelper.PATH_SEPARATOR);
                }

                this.setNodePath(path);
                await this.model.save(attributeNames);
            }

            await transaction.commit();
        } catch (error: unknown) {
            await transaction.rollBack();
            throw error;
        }

        return true;
    }

    /**
     * Insert the node before the target, or move it there with its subtree.
     *
     * @param target a node, or a path as `1.2.3`
     * @throws InvalidItemConfigurationError for a path no node has, and for a new node that already has a path
     */
    async saveBefore(target: IHazeltreeNode | string, attributeNames: IProperties | null = null): Promise<boolean> {
        const targetItem = await this.itemForTarget(target);
        const isNew = this.model.isNew();

        if (isNew === true && this.path !== null) {
            throw new InvalidItemConfigurationError('Cannot "saveBefore()" a new record with a node path');
        }

        const transaction = await this.model.db().beginTransaction();

        try {
            if (isNew === false) {
                await this.model.save(attributeNames);

                if (this.canMove(targetItem.getPath() as string) === true) {
                    const nextSibling = await this.model.relativeQuery().siblings().next().one() as IHazeltreeRecord | null;
                    const nextSiblingId = nextSibling !== null ? this.getPkValue(nextSibling) : null;
                    const bumpMatrix = this.prepareMoveMatrix(targetItem, targetItem, 1n);
                    const nodesToBump = targetItem.relativeQuery().siblings().next().includeSelf().includeDescendants().reverse();

                    await this.moveAndSaveItems(nodesToBump, bumpMatrix);
                    await targetItem.refresh();
                    await this.model.refresh();
                    await this.moveThisItemTree(targetItem, true);
                    await targetItem.refresh();
                    await this.model.refresh();
                    await this.moveBackItems(nextSiblingId);
                    await targetItem.refresh();
                    await this.model.refresh();
                }
            } else {
                const path = targetItem.getPath() as string;
                const nodesMoveMatrix = this.prepareMoveMatrix(targetItem, targetItem, 1n);
                const nodesToMove = targetItem.relativeQuery().siblings().next().includeSelf().includeDescendants().reverse();

                await this.moveAndSaveItems(nodesToMove, nodesMoveMatrix);
                this.setNodePath(path);
                await this.model.save(attributeNames);
            }

            await transaction.commit();
        } catch (error: unknown) {
            await transaction.rollBack();
            throw error;
        }

        return true;
    }

    /**
     * Insert the node into the target, at the last position, or move it there with its subtree.
     *
     * @param target a node, or a path as `1.2.3`
     * @throws InvalidItemConfigurationError for a path no node has, and for a new node that already has a path
     */
    async saveInto(target: IHazeltreeNode | string, attributeNames: IProperties | null = null): Promise<boolean> {
        const targetItem = await this.itemForTarget(target);
        const isNew = this.model.isNew();

        if (isNew === true && this.path !== null) {
            throw new InvalidItemConfigurationError('Cannot "saveInto()" a new record with a node path');
        }

        const transaction = await this.model.db().beginTransaction();

        try {
            if (isNew === false) {
                await this.model.save(attributeNames);

                if (this.canMove(targetItem.getPath() as string) === true) {
                    // The PHP reads the parent of the node here, and does nothing with it.
                    await this.model.relativeQuery().parent().one();

                    const nextSibling = await this.model.relativeQuery().siblings().next().one() as IHazeltreeRecord | null;
                    const bumpBackMatrix = nextSibling !== null ? this.prepareMoveMatrix(nextSibling, nextSibling, -1n) : null;
                    const [pkName] = this.model.primaryKey();
                    const targetLastChild = await targetItem.relativeQuery().children()
                        .andWhere(['<>', pkName, this.model.get(pkName)])
                        .reverse()
                        .one() as IHazeltreeRecord | null;
                    const currentLastSegment = TreeHelper.getLastSegment(this.getNodeMatrix());
                    let nodesMoveMatrix: Matrix;

                    if (targetLastChild !== null) {
                        const lastSegment = TreeHelper.getLastSegment(targetLastChild[TREE].getNodeMatrix());

                        nodesMoveMatrix = this.prepareMoveMatrix(this.model, targetLastChild, (lastSegment + 1n) - currentLastSegment);
                    } else {
                        nodesMoveMatrix = this.prepareMoveMatrix(this.model, targetItem, 1n - currentLastSegment, true);
                    }

                    await this.moveAndSaveItems(this.model.relativeQuery().children().includeDescendants().includeSelf(), nodesMoveMatrix);

                    if (bumpBackMatrix !== null && nextSibling !== null) {
                        await this.moveAndSaveItems(nextSibling.relativeQuery().siblings().next().includeSelf().includeDescendants(), bumpBackMatrix);
                    }

                    await this.model.refresh();
                }
            } else {
                const lastChild = await targetItem.relativeQuery().children().reverse().one() as IHazeltreeRecord | null;
                const lastSegment = lastChild === null ? 1n : TreeHelper.getLastSegment(lastChild[TREE].getNodeMatrix()) + 1n;

                this.setNodePath(`${targetItem.getPath() as string}${TreeHelper.PATH_SEPARATOR}${lastSegment}`);
                await this.model.save(attributeNames);
            }

            await transaction.commit();
        } catch (error: unknown) {
            await transaction.rollBack();
            throw error;
        }

        return true;
    }

    /**
     * Set the matrix of the node: its path, its level and its two bounds are computed from it.
     */
    setNodeMatrix(matrix: Matrix): void {
        this.nodeMatrix = matrix;
        this.path = TreeHelper.convert(matrix);
        this.level = TreeHelper.getLevel(this.path);
        this.left = TreeHelper.getLeft(matrix);
        this.right = TreeHelper.getRight(matrix);
    }

    /**
     * Whether moving the node would take the tree past a level.
     *
     * @param mode `before`, `after` or `into`
     * @throws InvalidArgumentError for any other mode
     */
    async wouldExceedMaxLevel(target: IHazeltreeNode, mode: string, maxLevel: number): Promise<boolean> {
        let resultLevel: number;

        if (mode === 'before') {
            resultLevel = await this.getMaxLevelIfMoveBefore(target);
        } else if (mode === 'after') {
            resultLevel = await this.getMaxLevelIfMoveAfter(target);
        } else if (mode === 'into') {
            resultLevel = await this.getMaxLevelIfMoveInto(target);
        } else {
            throw new InvalidArgumentError(`Invalid move mode: ${mode}`);
        }

        return resultLevel > maxLevel;
    }

    /**
     * The path of the next root: the last segment of the last root plus one, `1` in an empty tree.
     */
    protected async getNextRootPath(): Promise<string> {
        const lastRoot = await this.model.relativeQuery().roots().previous().one() as IHazeltreeRecord | null;

        return lastRoot === null ? '1' : String(TreeHelper.getLastSegment(lastRoot.getPath() as string) + 1n);
    }

    /**
     * The value of the first column of the primary key of a node.
     */
    protected getPkValue(item: IHazeltreeRecord): unknown {
        const [pkName] = this.model.primaryKey();

        return item.get(pkName);
    }

    /**
     * The node a target stands for: the target itself, or the node read by its path.
     *
     * @throws InvalidItemConfigurationError for a path no node has
     */
    protected async itemForTarget(target: IHazeltreeNode | string): Promise<IHazeltreeRecord> {
        let item: IHazeltreeRecord | null;

        if (typeof target === 'string') {
            item = await this.model.relativeQuery().andWhere({ [this.model.pathColumn()]: target }).one() as IHazeltreeRecord | null;

            if (item === null) {
                throw new InvalidItemConfigurationError(`Node with path "${target}" not found`);
            }
        } else {
            // A node of a tree is a model of this package: it holds its own place in the tree.
            item = target as IHazeltreeRecord;
        }

        return item;
    }

    /**
     * Give each node of a query the move matrix times its own, and save its four tree columns.
     */
    protected async moveAndSaveItems(itemsToMove: IHazeltreeRecordQuery, moveMatrix: Matrix): Promise<void> {
        const columns = [this.model.pathColumn(), this.model.leftColumn(), this.model.rightColumn(), this.model.levelColumn()];

        for await (const read of itemsToMove.each()) {
            const itemToMove = read as IHazeltreeRecord;

            itemToMove[TREE].setNodeMatrix(moveMatrix.multiply(itemToMove[TREE].getNodeMatrix()));
            await itemToMove.save(columns);
        }
    }

    /**
     * Move a node, the siblings after it and their descendants back by one, in the order of the tree.
     *
     * @param nextSiblingId the primary key of the node, `null` when there is none to move
     */
    protected async moveBackItems(nextSiblingId: unknown): Promise<void> {
        if (nextSiblingId !== null) {
            const [pkName] = this.model.primaryKey();
            const nextSibling = await this.model.relativeQuery().andWhere({ [pkName]: nextSiblingId }).one() as IHazeltreeRecord | null;

            if (nextSibling !== null) {
                const bumpBackMatrix = this.prepareMoveMatrix(nextSibling, nextSibling, -1n);
                const nodesToMove = nextSibling.relativeQuery().siblings().next().includeSelf().includeDescendants().natural();

                await this.moveAndSaveItems(nodesToMove, bumpBackMatrix);
            }
        }
    }

    /**
     * Move the node and its subtree next to a target: before it, or after it.
     */
    protected async moveThisItemTree(targetItem: IHazeltreeRecord, moveBefore: boolean): Promise<void> {
        const itemLastSegment = TreeHelper.getLastSegment(this.getNodeMatrix());
        const targetLastSegment = TreeHelper.getLastSegment(targetItem[TREE].getNodeMatrix());
        const itemBump = moveBefore === true ? targetLastSegment - itemLastSegment - 1n : targetLastSegment - itemLastSegment + 1n;
        const nodesMoveMatrix = this.prepareMoveMatrix(this.model, targetItem, itemBump);

        await this.moveAndSaveItems(this.model.relativeQuery().children().includeDescendants().includeSelf(), nodesMoveMatrix);
    }

    /**
     * The matrix that moves the nodes under the parent of one node to the parent of another — into the other node
     * itself with `inside` — shifted by a number of positions.
     */
    protected prepareMoveMatrix(fromItem: IHazeltreeRecord, toItem: IHazeltreeRecord, bump: bigint, inside = false): Matrix {
        const fromMatrix = TreeHelper.getParent(fromItem[TREE].getNodeMatrix()) ?? TreeHelper.getRootMatrix();
        const toMatrix = inside === true
            ? toItem[TREE].getNodeMatrix()
            : TreeHelper.getParent(toItem[TREE].getNodeMatrix()) ?? TreeHelper.getRootMatrix();

        return TreeHelper.buildMoveMatrix(fromMatrix, toMatrix, bump);
    }

    /**
     * Set the path of the node: its matrix, its level and its two bounds are computed from it.
     */
    protected setNodePath(nodePath: string): void {
        this.nodeMatrix = TreeHelper.convert(nodePath);
        this.path = nodePath;
        this.level = TreeHelper.getLevel(nodePath);
        this.left = TreeHelper.getLeft(this.nodeMatrix);
        this.right = TreeHelper.getRight(this.nodeMatrix);
    }

    /**
     * Set the path alone; its matrix is computed again when it is asked for.
     *
     * @throws TypeError for a path that is neither a string nor `null`
     */
    protected setPath(value: unknown): void {
        if (value !== null && value !== undefined && typeof value !== 'string') {
            throw new TypeError(`${this.model.constructor.name}::setPathInternal(): Argument #1 ($value) must be of type ?string, ${typeof value} given`);
        }

        this.path = value ?? null;
        this.nodeMatrix = null;
    }
}
