/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpUcfirst } from '@blackcube/php-js-toolkit';
import type { IRow } from '@blackcube/query';
import type { ActiveQuery, IModelSource } from './active-query';
import type { AbstractActiveRecord } from './active-record';
import { Hazeltree } from './hazeltree/hazeltree';
import type { IHazeltreeNode, IHazeltreeQuery } from './hazeltree/hazeltree.interfaces';
import { HAZELTREE } from './hazeltree/is-hazeltree';
import { MagicActiveRecord } from './magic-active-record';

/**
 * Where a model keeps its place in the tree: a key no column of a table can have.
 */
const TREE: unique symbol = Symbol('@blackcube/active-record.tree');

/**
 * A model that is a node of a tree (`Blackcube\ActiveRecord\AbstractHazeltreeActiveRecord`, `HazeltreeTrait`). Its
 * table has four columns the model computes from the path — `path`, `left`, `right`, `level`:
 *
 *     class Page extends AbstractHazeltreeActiveRecord {
 *         protected id?: number;
 *         protected name = '';
 *
 *         static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): PageQuery<TModel> {
 *             return new PageQuery(modelClass ?? this);
 *         }
 *     }
 *
 *     page.getPath();                                   // '1.2', or page.path
 *     page.getLevel();                                  // 2
 *     page.isRoot();                                    // false
 *     await page.relativeQuery().children().all();      // the navigation of AbstractHazeltreeQuery
 *
 * The four properties are read-only from outside: writing one raises an error, unless `protectHazeltree(false)` was
 * called. The query of the model is to be a query of a tree, as `AbstractHazeltreeQuery`.
 */
export abstract class AbstractHazeltreeActiveRecord extends MagicActiveRecord implements IHazeltreeNode {
    readonly [HAZELTREE] = true;

    private [TREE]: Hazeltree = new Hazeltree(this);

    canMove(targetPath: string): boolean {
        return this[TREE].canMove(targetPath);
    }

    override clone(): this {
        const clone = super.clone();

        clone[TREE] = this[TREE].clone(clone);

        return clone;
    }

    getLeft(): number | null {
        return this[TREE].getLeft();
    }

    getLevel(): number | null {
        return this[TREE].getLevel();
    }

    getPath(): string | null {
        return this[TREE].getPath();
    }

    getRight(): number | null {
        return this[TREE].getRight();
    }

    isRoot(): boolean {
        return this[TREE].isRoot();
    }

    leftColumn(): string {
        return 'left';
    }

    levelColumn(): string {
        return 'level';
    }

    pathColumn(): string {
        return 'path';
    }

    override populateRecord(row: IRow): this {
        this[TREE].protectInternal(false);

        const result = super.populateRecord(row);

        this[TREE].protectInternal(true);

        return result;
    }

    /**
     * Let the four tree properties be written from outside (`false`), or protect them again (`true`).
     */
    protectHazeltree(protect: boolean): void {
        this[TREE].protect(protect);
    }

    /**
     * A query of the model that starts from this node: the navigation of the tree is relative to it.
     */
    relativeQuery(): ActiveQuery<this> & IHazeltreeQuery {
        const query = this.createQuery(this.constructor as IModelSource<this>);
        const forNode: unknown = Reflect.get(query, 'forNode');

        if (typeof forNode === 'function') {
            Reflect.apply(forNode, query, [this]);
        }

        return query as ActiveQuery<this> & IHazeltreeQuery;
    }

    rightColumn(): string {
        return 'right';
    }

    /**
     * A tree property by the name of its column, or by its reader (`getLeft`); anything else is the model's.
     */
    protected override magicGet(name: string): unknown {
        const tree = this[TREE];

        return tree.isProperty(name) === true ? tree.get(name) : tree.call(name) ?? super.magicGet(name);
    }

    protected override magicIsset(name: string): boolean {
        const tree = this[TREE];

        return tree.isProperty(name) === true ? tree.get(name) !== null : super.magicIsset(name);
    }

    /**
     * Write a tree property by the name of its column.
     *
     * @throws Error while the tree properties are protected
     */
    protected override magicSet(name: string, value: unknown): boolean {
        const tree = this[TREE];
        let isSet = true;

        if (tree.isProperty(name) === true) {
            if (tree.isProtected() === true) {
                throw tree.readOnlyError(name);
            }

            tree.protectInternal(false);
            this.populateProperty(name, value);
            tree.protectInternal(true);
        } else {
            isSet = super.magicSet(name, value);
        }

        return isSet;
    }

    /**
     * Set the value of a property: by the setter of the model when it has one, as a tree property, on the model
     * itself otherwise.
     */
    protected override populateProperty(name: string, value: unknown): void {
        const setter = this.method(`set${phpUcfirst(name)}`);

        if (setter !== null) {
            setter.call(this, value);
        } else if (this[TREE].populateProperty(name, value) === false) {
            super.populateProperty(name, value);
        }
    }

    protected override propertyValuesInternal(): Record<string, unknown> {
        return this[TREE].propertyValues(super.propertyValuesInternal());
    }

    protected override refreshInternal(record: AbstractActiveRecord | IRow | null = null): boolean {
        this[TREE].protectInternal(false);

        const result = super.refreshInternal(record);

        this[TREE].protectInternal(true);

        return result;
    }
}
