/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AbstractScopableQuery } from '../../src/abstract-scopable-query';
import type { ActiveQuery, IModelSource } from '../../src/active-query';
import { type AbstractActiveRecord, ActiveRecord } from '../../src/active-record';
import { MagicActiveRecord } from '../../src/magic-active-record';

/**
 * Test query whose `each()` reads by batches, as the queries of the applications do.
 */
export class EachTestQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractScopableQuery<TModel> {
    static create<TModel extends AbstractActiveRecord>(modelClass: IModelSource<TModel>): EachTestQuery<TModel> {
        return new this<TModel>(modelClass);
    }
}

/**
 * Detail model: what the `hasOne` and `hasMany` relations of an owner give (foreign key `ownerId`).
 */
export class Detail extends ActiveRecord {
    protected id?: number;

    protected ownerId?: number;

    protected label = '';

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): EachTestQuery<TModel> {
        return EachTestQuery.create(modelClass ?? this);
    }

    getId(): number | null {
        return this.id ?? null;
    }

    setLabel(label: string): void {
        this.label = label;
    }

    setOwnerId(ownerId: number): void {
        this.ownerId = ownerId;
    }

    override tableName(): string {
        return '{{%nodeArEagerDetails}}';
    }
}

/**
 * Label model: what the relation of an owner through `OwnerLabel` gives.
 */
export class Label extends ActiveRecord {
    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): EachTestQuery<TModel> {
        return EachTestQuery.create(modelClass ?? this);
    }

    getId(): number | null {
        return this.id ?? null;
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return '{{%nodeArEagerLabels}}';
    }
}

/**
 * The model between an owner and a label, for the relation that goes through it.
 */
export class OwnerLabel extends ActiveRecord {
    protected id?: number;

    protected ownerId?: number;

    protected labelId?: number;

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): EachTestQuery<TModel> {
        return EachTestQuery.create(modelClass ?? this);
    }

    setLabelId(labelId: number): void {
        this.labelId = labelId;
    }

    setOwnerId(ownerId: number): void {
        this.ownerId = ownerId;
    }

    override tableName(): string {
        return '{{%nodeArEagerOwnerLabels}}';
    }
}

/**
 * Owner model, with three relations read by batches: `detail` (`hasOne`), `details` (`hasMany`) and `labels`
 * (`hasMany` through `ownerLabels`).
 */
export class Owner extends MagicActiveRecord {
    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): EachTestQuery<TModel> {
        return EachTestQuery.create(modelClass ?? this);
    }

    getDetailQuery(): ActiveQuery<Detail> {
        return this.hasOne(Detail, { ownerId: 'id' });
    }

    getDetailsQuery(): ActiveQuery<Detail> {
        return this.hasMany(Detail, { ownerId: 'id' });
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getLabelsQuery(): ActiveQuery<Label> {
        return this.hasMany(Label, { id: 'labelId' }).via('ownerLabels');
    }

    getOwnerLabelsQuery(): ActiveQuery<OwnerLabel> {
        return this.hasMany(OwnerLabel, { ownerId: 'id' });
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return '{{%nodeArEagerOwners}}';
    }
}
