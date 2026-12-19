/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { Query, QueryBuilder } from '@blackcube/nodejs-query';
import { AbstractElasticQuery } from './abstract-elastic-query';
import type { AbstractHazeltreeElasticActiveRecord } from './abstract-hazeltree-elastic-active-record';
import type { AbstractActiveRecord } from './active-record';
import type { IElasticModel } from './elastic/elastic';
import { HazeltreeQuery } from './hazeltree/hazeltree-query';
import { HazeltreeDirection, HazeltreeScope } from './hazeltree/hazeltree.enums';
import type { IHazeltreeNavigation, IHazeltreeNode, IHazeltreeQuery } from './hazeltree/hazeltree.interfaces';

/**
 * The query of the models that are nodes of a tree and have elastic properties
 * (`Blackcube\ActiveRecord\AbstractHazeltreeElasticQuery`): the scopes, the qualified columns, the formulae and
 * `each()` by batches of `AbstractScopableQuery`, the elastic properties of `AbstractElasticQuery` where a column is
 * expected, and the navigation in the tree of `AbstractHazeltreeQuery`.
 *
 *     class CategoryQuery extends AbstractHazeltreeElasticQuery<Category> {
 *     }
 *
 *     await category.relativeQuery().children().andWhere({ price: 25.5 }).all();
 *     // WHERE JSON_VALUE({{%categories}}.[[_extras]], '$.price') = 25.5
 *     //   AND {{%categories}}.[[left]] > … AND {{%categories}}.[[right]] < … AND {{%categories}}.[[level]] = 2
 *
 * The columns of the tree are written with their table: they are not taken for elastic properties.
 */
export abstract class AbstractHazeltreeElasticQuery<TModel extends AbstractActiveRecord & Pick<IElasticModel, 'elasticColumn'> = AbstractHazeltreeElasticActiveRecord> extends AbstractElasticQuery<TModel> implements IHazeltreeQuery {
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
