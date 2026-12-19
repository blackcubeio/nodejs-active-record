/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpUcfirst } from '@blackcube/nodejs-php-compat';
import type { IRow } from '@blackcube/nodejs-query';
import type { ActiveQuery, IModelSource } from './active-query';
import type { AbstractActiveRecord } from './active-record';
import type { IProperties } from './active-record.interfaces';
import { Hazeltree, TREE } from './hazeltree/hazeltree';
import type { IHazeltree, IHazeltreeQuery } from './hazeltree/hazeltree.interfaces';
import { HAZELTREE } from './hazeltree/is-hazeltree';
import { MagicActiveRecord } from './magic-active-record';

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
 *     await home.save();                                // a new node without a path is the next root: '1'
 *     await about.saveInto(home);                       // '1.1', the last child of the home page
 *     await news.saveBefore(about);                     // '1.1', and about is '1.2'
 *     await contact.saveAfter('1.2');                   // '1.3': a target is a node or a path
 *     await about.saveInto(contact);                    // an existing node is moved with its subtree
 *     await news.delete();                              // the node and its descendants; the next siblings move back
 *
 *     page.getPath();                                   // '1.2', or page.path
 *     page.getLevel();                                  // 2
 *     page.isRoot();                                    // false
 *     await page.relativeQuery().children().all();      // the navigation of AbstractHazeltreeQuery
 *
 * The four properties are read-only from outside: writing one raises an error, unless `protectHazeltree(false)` was
 * called. The query of the model is to be a query of a tree, as `AbstractHazeltreeQuery`.
 *
 * Each write of the tree runs in a transaction. A node moved into itself or into its own subtree is saved, and not
 * moved.
 */
export abstract class AbstractHazeltreeActiveRecord extends MagicActiveRecord implements IHazeltree {
    readonly [HAZELTREE] = true;

    [TREE]: Hazeltree = new Hazeltree(this);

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

    async getMaxLevelIfMoveAfter(target: IHazeltree): Promise<number> {
        return await this[TREE].getMaxLevelIfMoveAfter(target);
    }

    async getMaxLevelIfMoveBefore(target: IHazeltree): Promise<number> {
        return await this[TREE].getMaxLevelIfMoveBefore(target);
    }

    async getMaxLevelIfMoveInto(target: IHazeltree): Promise<number> {
        return await this[TREE].getMaxLevelIfMoveInto(target);
    }

    getPath(): string | null {
        return this[TREE].getPath();
    }

    getRight(): number | null {
        return this[TREE].getRight();
    }

    async getSubtreeDepth(): Promise<number> {
        return await this[TREE].getSubtreeDepth();
    }

    /**
     * Insert the model as a new row; a node without a path is the next root.
     */
    override async insert(properties: IProperties | null = null): Promise<void> {
        await this[TREE].ensureRootPath();
        await super.insert(properties);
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
     * Insert the model when it is new, update it otherwise; a new node without a path is the next root.
     */
    override async save(properties: IProperties | null = null): Promise<void> {
        await this[TREE].ensureRootPath();
        await super.save(properties);
    }

    async saveAfter(target: IHazeltree | string, attributeNames: IProperties | null = null): Promise<boolean> {
        return await this[TREE].saveAfter(target, attributeNames);
    }

    async saveBefore(target: IHazeltree | string, attributeNames: IProperties | null = null): Promise<boolean> {
        return await this[TREE].saveBefore(target, attributeNames);
    }

    async saveInto(target: IHazeltree | string, attributeNames: IProperties | null = null): Promise<boolean> {
        return await this[TREE].saveInto(target, attributeNames);
    }

    /**
     * Insert the row of the model, or update it when it exists; a node without a path is the next root.
     */
    override async upsert(insertProperties: IProperties | null = null, updateProperties: IProperties | boolean = true): Promise<void> {
        await this[TREE].ensureRootPath();
        await super.upsert(insertProperties, updateProperties);
    }

    async wouldExceedMaxLevel(target: IHazeltree, mode: string, maxLevel: number): Promise<boolean> {
        return await this[TREE].wouldExceedMaxLevel(target, mode, maxLevel);
    }

    /**
     * Delete the node and its descendants; the next siblings move back by one.
     */
    protected override async deleteInternal(): Promise<number> {
        return await this[TREE].deleteNode();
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
