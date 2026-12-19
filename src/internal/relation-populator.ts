/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpNumber } from '@blackcube/nodejs-php-compat';
import type { IIndexBy, IKeyedList, IRow } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../active-query';
import type { AbstractActiveRecord, IRelatedRecords } from '../active-record';
import type { ILink } from '../active-record.interfaces';
import { isActiveRecord } from '../is-active-record';
import { ArArrayHelper } from './ar-array-helper';
import { JunctionRowsFinder } from './junction-rows-finder';
import { ModelRelationFilter } from './model-relation-filter';

/**
 * A model, or a row of a query that gives arrays.
 */
type IModelOrRow = AbstractActiveRecord | IRow;

/**
 * The related models of a key of the link: a list, or the models by key when the relation is indexed.
 */
type IBucket = IModelOrRow[] | IKeyedList<IModelOrRow>;

/**
 * For each key a related model is linked by, the keys of the models it belongs to, through the relation in between.
 */
type IViaMap = Map<string, Set<string>>;

/**
 * Reads the models of a relation for a set of models, in one query, and gives each model its own
 * (`Yiisoft\ActiveRecord\Internal\RelationPopulator`).
 */
export class RelationPopulator {
    /**
     * Read the related models and set the relation of each primary model.
     *
     * @param query the query of the relation, without a primary model
     * @param name the name of the relation
     * @returns the related models
     */
    static async populate(query: ActiveQuery, name: string, primaryModels: IModelOrRow[]): Promise<IModelOrRow[]> {
        const [models] = await RelationPopulator.populateInternal(query, name, primaryModels);

        return models;
    }

    /**
     * The related models by the key of their link. Through another relation, a related model goes under the keys of
     * the primary models the relation in between links it to.
     */
    protected static buildBuckets(link: ILink, models: IModelOrRow[], via: [IModelOrRow[], ActiveQuery, IViaMap] | null = null): [Map<string, IModelOrRow[]>, IViaMap] {
        const buckets = new Map<string, IModelOrRow[]>();
        const linkKeys = Object.keys(link);
        let map: IViaMap = new Map();

        if (via === null) {
            for (const model of models) {
                for (const key of RelationPopulator.getModelKeys(model, linkKeys)) {
                    buckets.set(key, [...(buckets.get(key) ?? []), RelationPopulator.held(model)]);
                }
            }
        } else {
            const [viaModels, viaQuery, viaMap] = via;
            const viaLinkKeys = Object.keys(viaQuery.getLink());

            for (const viaModel of viaModels) {
                const primaryKeys = RelationPopulator.getModelKeys(viaModel, viaLinkKeys);

                for (const relatedKey of RelationPopulator.getModelKeys(viaModel, Object.values(link))) {
                    map.set(relatedKey, new Set([...(map.get(relatedKey) ?? []), ...primaryKeys]));
                }
            }

            if (viaMap.size > 0) {
                map = new Map([...map].map(([relatedKey, keys]) => [relatedKey, new Set([...keys].flatMap((key) => [...(viaMap.get(key) ?? [])]))]));
            }

            for (const model of models) {
                const primaryKeys = new Set(RelationPopulator.getModelKeys(model, linkKeys).flatMap((key) => [...(map.get(key) ?? [])]));

                for (const key of primaryKeys) {
                    buckets.set(key, [...(buckets.get(key) ?? []), RelationPopulator.held(model)]);
                }
            }
        }

        return [buckets, map];
    }

    /**
     * What a relation holds of a model or of a row: the model itself, a copy of the row. An array of the PHP is
     * copied where it is assigned: a row held by a relation does not change with the row it comes from.
     */
    protected static held(model: IModelOrRow): IModelOrRow {
        return isActiveRecord(model) === true ? model : { ...model };
    }

    /**
     * The keys of a model for the properties of a link, in strings: none when it has no value, the values of a
     * property that holds a list, one key for several properties together.
     */
    protected static getModelKeys(model: IModelOrRow, properties: string[]): string[] {
        const key: Array<string | string[]> = [];

        for (const property of properties) {
            const value = isActiveRecord(model) === true ? model.get(property) : (model as IRow)[property];

            if (value !== null && value !== undefined) {
                key.push(Array.isArray(value) === true ? (value as unknown[]).map((item) => RelationPopulator.keyString(item)) : RelationPopulator.keyString(value));
            }
        }

        let keys: string[] = [];

        if (key.length === 1) {
            keys = Array.isArray(key[0]) === true ? key[0] as string[] : [key[0] as string];
        } else if (key.length > 1) {
            keys = [JSON.stringify(key)];
        }

        return keys;
    }

    /**
     * The buckets with their models by key.
     */
    protected static indexBuckets(buckets: Map<string, IModelOrRow[]>, indexBy: IIndexBy): Map<string, IBucket> {
        return new Map([...buckets].map(([key, models]) => [key, ArArrayHelper.index(models, indexBy)]));
    }

    /**
     * A value as the key the PHP makes of it: the string it casts it to.
     */
    protected static keyString(value: unknown): string {
        let key = String(value);

        if (typeof value === 'number') {
            key = phpNumber(value);
        } else if (typeof value === 'boolean') {
            key = value === true ? '1' : '';
        }

        return key;
    }

    /**
     * Read the related models, through the relation in between when there is one.
     *
     * @returns the related models, and what links them to the primary models through the relation in between
     */
    protected static async populateInternal(query: ActiveQuery, name: string, primaryModels: IModelOrRow[]): Promise<[IModelOrRow[], IViaMap]> {
        const via = query.getVia();
        let viaMap: IViaMap = new Map();
        let viaModels: IModelOrRow[] | null = null;
        let viaQuery: ActiveQuery | null = null;
        let result: [IModelOrRow[], IViaMap];

        await query.getModel().readTableSchema();

        if (Array.isArray(via) === true) {
            const [viaName, relation] = via as [string, ActiveQuery, boolean];

            viaQuery = relation;

            if (viaQuery.isAsArray() === null) {
                viaQuery.asArray(query.isAsArray());
            }

            viaQuery.primaryModel(null);
            [viaModels, viaMap] = await RelationPopulator.populateInternal(viaQuery, viaName, primaryModels);
            ModelRelationFilter.apply(query, viaModels);
        } else if (via !== null) {
            viaQuery = via as ActiveQuery;
            viaModels = await JunctionRowsFinder.find(viaQuery, primaryModels);
            ModelRelationFilter.apply(query, viaModels);
        } else {
            ModelRelationFilter.apply(query, primaryModels);
        }

        if (query.isMultiple() === false && primaryModels.length === 1) {
            const model = await query.one<IModelOrRow>();
            const models = model === null ? [] : [model];
            const [primaryModel] = primaryModels;

            RelationPopulator.populateInverseRelation(query, models, primaryModels);

            if (isActiveRecord(primaryModel) === true) {
                primaryModel.populateRelation(name, model);
            } else {
                (primaryModel as IRow)[name] = model;
            }

            result = [models, new Map()];
        } else {
            const indexBy = query.getIndexBy();

            query.indexBy(null);

            const models = await query.all<IModelOrRow>() as IModelOrRow[];

            RelationPopulator.populateInverseRelation(query, models, primaryModels);

            const [buckets, returnMap] = RelationPopulator.buildBuckets(
                query.getLink(),
                models,
                viaModels !== null && viaQuery !== null ? [viaModels, viaQuery, viaMap] : null,
            );

            query.indexBy(indexBy);

            let link = query.getLink();
            let deepVia = viaQuery?.getVia() ?? null;

            if (viaQuery !== null) {
                let deepViaQuery = viaQuery;

                while (deepVia !== null) {
                    deepViaQuery = Array.isArray(deepVia) === true ? (deepVia as [string, ActiveQuery, boolean])[1] : deepVia as ActiveQuery;
                    deepVia = deepViaQuery.getVia();
                }

                link = deepViaQuery.getLink();
            }

            RelationPopulator.populateRelationFromBuckets(
                query,
                primaryModels,
                indexBy !== null && query.isMultiple() === true ? RelationPopulator.indexBuckets(buckets, indexBy) : buckets,
                name,
                link,
            );

            result = [models, returnMap];
        }

        return result;
    }

    /**
     * Give the related models the primary models they belong to, in the relation that goes back to them.
     */
    protected static populateInverseRelation(query: ActiveQuery, models: IModelOrRow[], primaryModels: IModelOrRow[]): void {
        const name = query.getInverseOf();

        if (name !== null && models.length > 0) {
            const [model] = models;
            const relation = isActiveRecord(model) === true ? model.relationQuery(name) : query.getModel().relationQuery(name);
            const link = relation.getLink();
            const indexBy = relation.getIndexBy();
            const [buckets] = RelationPopulator.buildBuckets(link, primaryModels);

            RelationPopulator.populateRelationFromBuckets(
                relation,
                models,
                indexBy !== null && relation.isMultiple() === true ? RelationPopulator.indexBuckets(buckets, indexBy) : buckets,
                name,
                link,
            );
        }
    }

    /**
     * Set the relation of each model from the buckets: a list — empty when it has none — for a relation to several
     * models, the first model or `null` for a relation to one.
     */
    protected static populateRelationFromBuckets(query: ActiveQuery, models: IModelOrRow[], buckets: Map<string, IBucket>, name: string, link: ILink): void {
        const isMultiple = query.isMultiple();
        const properties = Object.values(link);

        for (const model of models) {
            const keys = RelationPopulator.getModelKeys(model, properties);
            let value: IRelatedRecords = isMultiple === true ? [] : null;

            if (keys.length === 1 && isMultiple === true) {
                value = buckets.get(keys[0]) ?? [];
            } else if (keys.length === 1) {
                value = (buckets.get(keys[0]) as IModelOrRow[] | undefined)?.[0] ?? null;
            } else if (keys.length > 1 && isMultiple === true) {
                const found = keys.flatMap((key) => (buckets.has(key) === true ? [buckets.get(key) as IBucket] : []));

                value = query.getIndexBy() === null
                    ? (found as IModelOrRow[][]).flat()
                    : new Map((found as Array<IKeyedList<IModelOrRow>>).flatMap((bucket) => [...bucket]));
            }

            if (isActiveRecord(model) === true) {
                model.populateRelation(name, value);
            } else {
                (model as IRow)[name] = value;
            }
        }
    }
}
