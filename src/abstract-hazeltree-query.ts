/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { Query, QueryBuilder } from '@blackcube/nodejs-query';
import { AbstractScopableQuery } from './abstract-scopable-query';
import type { AbstractActiveRecord } from './active-record';
import { HazeltreeQuery } from './hazeltree/hazeltree-query';
import { HazeltreeDirection, HazeltreeScope } from './hazeltree/hazeltree.enums';
import type { IHazeltreeNavigation, IHazeltreeNode, IHazeltreeQuery } from './hazeltree/hazeltree.interfaces';

/**
 * The query of the models of a tree (`Blackcube\ActiveRecord\AbstractHazeltreeQuery`): the scopes, the qualified
 * columns, the formulae and `each()` by batches of `AbstractScopableQuery`, and the navigation in the tree.
 *
 *     class PageQuery extends AbstractHazeltreeQuery<Page> {
 *     }
 *
 *     const children = await page.relativeQuery().children().all();
 *     const subtree = await page.relativeQuery().children().includeDescendants().includeSelf().all();
 *     const ancestors = await page.relativeQuery().parent().includeAncestors().all();
 *     const next = await page.relativeQuery().siblings().next().one();
 *     const roots = await Page.query().roots().all();
 *
 * One method says which part of the tree is read — `roots()`, `children()`, `parent()`, `siblings()`,
 * `excludingSelf()`, `excludingDescendants()`; the others adjust it — `next()`, `previous()`,
 * `includeDescendants()`, `includeAncestors()`, `includeSelf()`, `natural()`, `reverse()`. They can be called in any
 * order: they only note what is asked for, and the conditions are written when the SQL is built.
 *
 * The nodes come in the order of the tree, `left` ascending, unless the query is given an order of its own.
 */
export abstract class AbstractHazeltreeQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractScopableQuery<TModel> implements IHazeltreeQuery {
    /** What the methods of the navigation have asked for. */
    protected navigation: IHazeltreeNavigation = HazeltreeQuery.initialNavigation();

    /**
     * The children of the node; its whole subtree with `includeDescendants()`.
     */
    children(): this {
        this.navigation = { ...this.navigation, isScoped: true, scope: HazeltreeScope.CHILDREN };

        return this;
    }

    /**
     * Every node but the descendants of the node.
     */
    excludingDescendants(): this {
        this.navigation = { ...this.navigation, isExcludingDescendants: true, isScoped: true, scope: HazeltreeScope.EXCLUDING };

        return this;
    }

    /**
     * Every node but the node itself.
     */
    excludingSelf(): this {
        this.navigation = { ...this.navigation, isExcludingSelf: true, isScoped: true, scope: HazeltreeScope.EXCLUDING };

        return this;
    }

    forNode(node: IHazeltreeNode): this {
        this.navigation = { ...this.navigation, node };

        return this;
    }

    /**
     * With `parent()`: all the ancestors of the node.
     */
    includeAncestors(): this {
        this.navigation = { ...this.navigation, isIncludingAncestors: true };

        return this;
    }

    /**
     * With `children()` and `siblings()`: the descendants of the nodes read.
     */
    includeDescendants(): this {
        this.navigation = { ...this.navigation, isIncludingDescendants: true };

        return this;
    }

    /**
     * The node itself with the nodes read.
     */
    includeSelf(): this {
        this.navigation = { ...this.navigation, isIncludingSelf: true };

        return this;
    }

    natural(): this {
        this.navigation = { ...this.navigation, isReversed: false };

        return this;
    }

    /**
     * With `siblings()`: the ones after the node.
     */
    next(): this {
        this.navigation = { ...this.navigation, direction: HazeltreeDirection.NEXT };

        return this;
    }

    /**
     * The parent of the node; all its ancestors with `includeAncestors()`.
     */
    parent(): this {
        this.navigation = { ...this.navigation, isScoped: true, scope: HazeltreeScope.PARENT };

        return this;
    }

    /**
     * The conditions and the order of the navigation are written in the query, then the query is prepared. They are
     * written each time a SQL is built from the query.
     */
    override prepare(builder: QueryBuilder): Query {
        new HazeltreeQuery(this, this.navigation).apply();

        return super.prepare(builder);
    }

    /**
     * With `siblings()`: the ones before the node, the nearest first.
     */
    previous(): this {
        this.navigation = { ...this.navigation, direction: HazeltreeDirection.PREVIOUS };

        return this;
    }

    reverse(): this {
        this.navigation = { ...this.navigation, isReversed: true };

        return this;
    }

    /**
     * The roots of the tree.
     */
    roots(): this {
        this.navigation = { ...this.navigation, isScoped: true, scope: HazeltreeScope.ROOTS };

        return this;
    }

    /**
     * The siblings of the node, without it.
     */
    siblings(): this {
        this.navigation = { ...this.navigation, isScoped: true, scope: HazeltreeScope.SIBLINGS };

        return this;
    }
}
