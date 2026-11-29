/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AbstractHazeltreeElasticActiveRecord } from '../../../src/abstract-hazeltree-elastic-active-record';
import { AbstractHazeltreeElasticQuery } from '../../../src/abstract-hazeltree-elastic-query';
import type { IModelSource } from '../../../src/active-query';

export const CATEGORIES = '{{%nodeArHazeltreeElasticCategories}}';

/**
 * Test query of the models that are nodes of a tree and have elastic properties.
 */
export class CategoryQuery<TModel extends AbstractHazeltreeElasticActiveRecord = AbstractHazeltreeElasticActiveRecord> extends AbstractHazeltreeElasticQuery<TModel> {
    static create<TModel extends AbstractHazeltreeElasticActiveRecord>(modelClass: IModelSource<TModel>): CategoryQuery<TModel> {
        return new this<TModel>(modelClass);
    }
}

/**
 * Test model that is a node of a tree and has elastic properties.
 */
export class Category extends AbstractHazeltreeElasticActiveRecord {
    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractHazeltreeElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): CategoryQuery<TModel> {
        return CategoryQuery.create(modelClass ?? this);
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getName(): string {
        return this.name;
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return CATEGORIES;
    }
}

/**
 * The model of `HazeltreeCombinedTraits/CombinedTraitsCest`. The Cest composes the tree with a stand-in for the
 * elastic properties; here the model has the real ones.
 */
export class CombinedTraitsModel extends Category {
}
