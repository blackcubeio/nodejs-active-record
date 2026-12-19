/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type ICondition, type IFrom, type IOrderBy, SortDirection } from '@blackcube/nodejs-query';
import { HazeltreeDirection, HazeltreeScope } from './hazeltree.enums';
import type { IHazeltreeNavigation, IHazeltreeNode } from './hazeltree.interfaces';
import { TreeHelper } from './helpers/tree-helper';
import { isHazeltree } from './is-hazeltree';

/**
 * What the navigation in a tree needs of the query it writes in.
 */
export interface IHazeltreeNavigable {
    andWhere(condition: ICondition): unknown;

    getFrom(): IFrom;

    getModel(): unknown;

    getOrderBy(): IOrderBy;

    orderBy(columns: Record<string, SortDirection>): unknown;
}

/**
 * The navigation in a tree, written in a query when its SQL is built
 * (`Blackcube\ActiveRecord\Hazeltree\BaseHazeltreeQueryTrait`, `prepare()` and what it calls). The methods of the
 * query only note what is asked for, in an `IHazeltreeNavigation`; a query of a tree hands it over here from its own
 * `prepare()`:
 *
 * - a part of the tree was asked for: its conditions, then the order of the tree;
 * - none was: the order of the tree alone.
 *
 * The order is `left` ascending — descending with `previous()`, the other way round with `reverse()` — and is set
 * only when the query has none. The columns are qualified by the alias of the query, by the table of the model
 * otherwise.
 */
export class HazeltreeQuery {
    constructor(protected query: IHazeltreeNavigable, protected navigation: IHazeltreeNavigation) {
    }

    /**
     * The navigation of a query nothing was asked of.
     */
    static initialNavigation(): IHazeltreeNavigation {
        return {
            direction: null,
            isExcludingDescendants: false,
            isExcludingSelf: false,
            isIncludingAncestors: false,
            isIncludingDescendants: false,
            isIncludingSelf: false,
            isReversed: false,
            isScoped: false,
            node: null,
            scope: null,
        };
    }

    /**
     * Write the navigation in the query: nothing when neither its node nor its model is a node of a tree.
     */
    apply(): void {
        const model = this.navigation.node ?? this.query.getModel();

        if (isHazeltree(model) === true) {
            if (this.navigation.isScoped === true) {
                this.applyTreeConditions(model);
            } else {
                this.applyOrderByOnly(model);
            }
        }
    }

    protected applyChildrenConditions(node: IHazeltreeNode, leftColumn: string, rightColumn: string, levelColumn: string): void {
        const { isIncludingDescendants, isIncludingSelf } = this.navigation;

        this.query.andWhere([isIncludingSelf === true ? '>=' : '>', leftColumn, node.getLeft()]);
        this.query.andWhere([isIncludingSelf === true ? '<=' : '<', rightColumn, node.getRight()]);

        if (isIncludingDescendants === false) {
            this.query.andWhere({ [levelColumn]: (node.getLevel() ?? 0) + 1 });
        }
    }

    protected applyExcludingConditions(node: IHazeltreeNode, leftColumn: string, rightColumn: string): void {
        const { isExcludingDescendants, isExcludingSelf } = this.navigation;

        if (isExcludingSelf === true && isExcludingDescendants === true) {
            this.query.andWhere(['not', ['and', ['>=', leftColumn, node.getLeft()], ['<=', rightColumn, node.getRight()]]]);
        } else if (isExcludingSelf === true) {
            this.query.andWhere(['<>', leftColumn, node.getLeft()]);
        } else if (isExcludingDescendants === true) {
            this.query.andWhere(['not', ['and', ['>', leftColumn, node.getLeft()], ['<', rightColumn, node.getRight()]]]);
        }
    }

    protected applyOrderByOnly(model: IHazeltreeNode): void {
        if (this.query.getOrderBy().size === 0) {
            this.query.orderBy({ [this.qualifyColumn(model, model.leftColumn())]: this.getDefaultSortDirection() });
        }
    }

    protected applyParentConditions(node: IHazeltreeNode, leftColumn: string, rightColumn: string, levelColumn: string): void {
        const { isIncludingAncestors, isIncludingSelf } = this.navigation;

        this.query.andWhere([isIncludingSelf === true ? '<=' : '<', leftColumn, node.getLeft()]);
        this.query.andWhere([isIncludingSelf === true ? '>=' : '>', rightColumn, node.getRight()]);

        if (isIncludingAncestors === false) {
            this.query.andWhere({ [levelColumn]: (node.getLevel() ?? 0) - 1 });
        }
    }

    protected applyRootsConditions(model: IHazeltreeNode): void {
        this.query.andWhere({ [this.qualifyColumn(model, model.levelColumn())]: 1 });
    }

    /**
     * The siblings of a node: within the bounds of its parent when it has one, among the roots otherwise.
     *
     * @throws TypeError for a node that is not a root and has no parent to compute, as the PHP does
     */
    protected applySiblingsConditions(node: IHazeltreeNode, leftColumn: string, rightColumn: string, levelColumn: string): void {
        const { direction, isIncludingDescendants, isIncludingSelf } = this.navigation;
        const isRoot = node.isRoot();

        if (isRoot === false) {
            const path = node.getPath();
            const parentMatrix = path === null ? null : TreeHelper.getParent(TreeHelper.convert(path));

            if (path === null) {
                throw new TypeError('TreeHelper::convert(): Argument #1 ($element) must be of type Matrix|string, null given');
            }
            if (parentMatrix === null) {
                throw new TypeError('TreeHelper::getLeft(): Argument #1 ($element) must be of type Matrix|string, null given');
            }

            this.query.andWhere(['>', leftColumn, TreeHelper.getLeft(parentMatrix)]);
            this.query.andWhere(['<', rightColumn, TreeHelper.getRight(parentMatrix)]);
        }

        if (direction === HazeltreeDirection.NEXT) {
            this.query.andWhere(['>=', leftColumn, isIncludingSelf === true ? node.getLeft() : node.getRight()]);
        } else if (direction === HazeltreeDirection.PREVIOUS) {
            this.query.andWhere(['<=', rightColumn, isIncludingSelf === true ? node.getRight() : node.getLeft()]);
        } else if (isIncludingSelf === false) {
            this.query.andWhere(['<>', leftColumn, node.getLeft()]);
        }

        if (isIncludingDescendants === false) {
            this.query.andWhere({ [levelColumn]: isRoot === true ? 1 : node.getLevel() });
        }
    }

    protected applyTreeConditions(model: IHazeltreeNode): void {
        const { node, scope } = this.navigation;
        const leftColumn = this.qualifyColumn(model, model.leftColumn());

        if (scope === HazeltreeScope.ROOTS) {
            this.applyRootsConditions(model);
        } else if (node !== null) {
            const rightColumn = this.qualifyColumn(model, node.rightColumn());
            const levelColumn = this.qualifyColumn(model, node.levelColumn());

            if (scope === HazeltreeScope.CHILDREN) {
                this.applyChildrenConditions(node, leftColumn, rightColumn, levelColumn);
            } else if (scope === HazeltreeScope.PARENT) {
                this.applyParentConditions(node, leftColumn, rightColumn, levelColumn);
            } else if (scope === HazeltreeScope.SIBLINGS) {
                this.applySiblingsConditions(node, leftColumn, rightColumn, levelColumn);
            } else if (scope === HazeltreeScope.EXCLUDING) {
                this.applyExcludingConditions(node, leftColumn, rightColumn);
            }
        }

        if (this.query.getOrderBy().size === 0) {
            this.query.orderBy({ [leftColumn]: this.getDefaultSortDirection() });
        }
    }

    /**
     * The direction of the order of the tree: ascending, descending with `previous()`; `reverse()` turns it round.
     */
    protected getDefaultSortDirection(): SortDirection {
        const isDescending = this.navigation.direction === HazeltreeDirection.PREVIOUS;

        return isDescending === this.navigation.isReversed ? SortDirection.ASC : SortDirection.DESC;
    }

    /**
     * A column of the tree, qualified by the alias of the query when it has one, by the table of the model otherwise.
     */
    protected qualifyColumn(model: IHazeltreeNode, column: string): string {
        const [first] = this.query.getFrom();
        const qualifier = first !== undefined && typeof first[0] === 'string' ? first[0] : model.tableName();

        return `${qualifier}.[[${column}]]`;
    }
}
