/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpUcfirst } from '@blackcube/nodejs-php-compat';
import type { IRow } from '@blackcube/nodejs-query';
import { AbstractElasticActiveRecord, ELASTIC } from './abstract-elastic-active-record';
import type { ActiveQuery, IModelSource } from './active-query';
import type { AbstractActiveRecord } from './active-record';
import type { IProperties } from './active-record.interfaces';
import { UNHANDLED } from './elastic/elastic';
import { Hazeltree, TREE } from './hazeltree/hazeltree';
import type { IHazeltree, IHazeltreeQuery } from './hazeltree/hazeltree.interfaces';
import { HAZELTREE } from './hazeltree/is-hazeltree';

/**
 * A model that is a node of a tree and has elastic properties
 * (`Blackcube\ActiveRecord\AbstractHazeltreeElasticActiveRecord`, `HazeltreeElasticTrait`): what
 * `AbstractElasticActiveRecord` and `AbstractHazeltreeActiveRecord` give, together.
 *
 *     class Category extends AbstractHazeltreeElasticActiveRecord {
 *         protected id?: number;
 *         protected name = '';
 *
 *         static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): CategoryQuery<TModel> {
 *             return new CategoryQuery(modelClass ?? this);
 *         }
 *     }
 *
 *     const category = new Category();
 *     await category.readTableSchema();
 *     category.elasticSchemaId = schema.getId();
 *     category.title = 'Books';                          // an elastic property
 *     await category.saveInto(root);                     // a node of the tree: '1.1'
 *     await category.relativeQuery().children().andWhere({ price: 25.5 }).all();
 *
 * A name the model does not have as a member is an elastic property first, then a tree property, then what
 * `MagicActiveRecord` reads. The query of the model is to be a query of a tree, as `AbstractHazeltreeElasticQuery`.
 */
export abstract class AbstractHazeltreeElasticActiveRecord extends AbstractElasticActiveRecord implements IHazeltree {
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
     * An elastic property, then a tree property by the name of its column or by its reader (`getLeft`); anything
     * else is the model's.
     */
    protected override magicGet(name: string): unknown {
        const elastic = this[ELASTIC];
        const tree = this[TREE];
        let value = elastic.get(name);

        if (value === UNHANDLED) {
            value = elastic.call(name);
        }
        if (value === UNHANDLED) {
            value = tree.isProperty(name) === true ? tree.get(name) : tree.call(name) ?? super.magicGet(name);
        }

        return value;
    }

    protected override magicIsset(name: string): boolean {
        const tree = this[TREE];
        const isElasticSet = this[ELASTIC].isset(name);
        let isSet: boolean;

        if (isElasticSet !== UNHANDLED) {
            isSet = isElasticSet;
        } else if (tree.isProperty(name) === true) {
            isSet = tree.get(name) !== null;
        } else {
            isSet = super.magicIsset(name);
        }

        return isSet;
    }

    /**
     * Write an elastic property, or a tree property by the name of its column.
     *
     * @throws Error while the JSON column or the tree properties are protected
     */
    protected override magicSet(name: string, value: unknown): boolean {
        const tree = this[TREE];
        let isSet = this[ELASTIC].set(name, value);

        if (isSet === false && tree.isProperty(name) === true) {
            if (tree.isProtected() === true) {
                throw tree.readOnlyError(name);
            }

            tree.protectInternal(false);
            this.populateProperty(name, value);
            tree.protectInternal(true);
            isSet = true;
        } else if (isSet === false) {
            isSet = super.magicSet(name, value);
        }

        return isSet;
    }

    /**
     * Set the value of a property: by the setter of the model when it has one, as a tree property, or as
     * `AbstractElasticActiveRecord` sets it. The JSON column and the id of the schema are no tree property: taking
     * the tree first gives what the PHP gives.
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
