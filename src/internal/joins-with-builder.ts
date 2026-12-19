/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type ICondition, type IJoin, LogicError } from '@blackcube/nodejs-query';
import type { ActiveQuery, IRelationSetter } from '../active-query';
import type { AbstractActiveRecord } from '../active-record';
import type { JoinWith } from '../join-with';
import { tableNameAndAlias } from './table-name-and-alias';

/**
 * Whether a condition, a list or a set of parameters holds something.
 */
function isSet(value: unknown): boolean {
    return value !== null && value !== undefined && value !== '' && (typeof value !== 'object' || Object.keys(value).length > 0);
}

/**
 * The entries of a list keyed by alias, as the methods of a query take them: an entry without an alias as it is,
 * an entry under an alias in an object.
 */
function entries(keyed: Map<string | number, unknown>): unknown[] {
    return [...keyed].map(([key, value]) => (typeof key === 'number' ? value : { [key]: value }));
}

/**
 * Builds the joins of a query of models from the relations it is joined with
 * (`Yiisoft\ActiveRecord\Internal\JoinsWithBuilder`).
 */
export class JoinsWithBuilder {
    /**
     * Add to the query the joins of its relations, before the joins it already has, and the relations to load with
     * the models. A join that comes twice, or that joins a table already joined, is kept once.
     */
    static build(query: ActiveQuery): void {
        const joins = query.getJoins();
        const model = query.getModel();

        query.setJoins([]);

        for (const joinWith of query.getJoinsWith()) {
            JoinsWithBuilder.joinWithRelations(query, model, joinWith);
            query.with(entries(joinWith.getWith()));
        }

        const unique = new Map(query.getJoins().map((join) => [JSON.stringify(join), join]));
        const uniqueByTable = new Map<string, IJoin>();

        for (const join of unique.values()) {
            const table = JSON.stringify(join[1]);

            if (uniqueByTable.has(table) === false) {
                uniqueByTable.set(table, join);
            }
        }

        // The joins the query had come after the ones of its relations.
        query.setJoins([...uniqueByTable.values(), ...joins]);
    }

    /**
     * Join a child query to its parent in the query: the tables by the link of the relation, with the condition of
     * the relation, then its `WHERE`, its sorts, its parameters and its own joins.
     *
     * @throws LogicError when the relation groups, has a `HAVING` or a `UNION`
     */
    protected static joinWithRelation(query: ActiveQuery, parent: ActiveQuery, child: ActiveQuery, joinType: string): void {
        if (isSet(child.getHaving()) === true || child.getGroupBy().length > 0 || child.getUnions().length > 0) {
            throw new LogicError('Joining with a relation that has GROUP BY, HAVING, or UNION is not supported.');
        }

        const via = child.getVia();

        child.resetVia();

        if (via !== null) {
            const viaQuery = Array.isArray(via) === true ? (via as [string, ActiveQuery, boolean])[1] : via as ActiveQuery;

            JoinsWithBuilder.joinWithRelation(query, parent, viaQuery, joinType);
            JoinsWithBuilder.joinWithRelation(query, viaQuery, child, joinType);
        } else {
            const [, parentAlias] = tableNameAndAlias(parent);
            const [childTable, childAlias] = tableNameAndAlias(child);
            const quoted = (alias: string): string => (alias.includes('{{') === true ? alias : `{{${alias}}}`);
            const link = Object.entries(child.getLink());
            const childOn = child.getOn();
            let on: ICondition | null = childOn;

            if (link.length > 0) {
                const linked = link.map(([childColumn, parentColumn]) => `${quoted(parentAlias)}.[[${parentColumn}]] = ${quoted(childAlias)}.[[${childColumn}]]`).join(' AND ');

                on = isSet(childOn) === true ? ['and', linked, childOn] : linked;
            }

            const from = entries(child.getFrom());

            query.join(joinType, from.length === 0 ? childTable : from.length === 1 ? from[0] : from, on ?? '');

            const where = child.getWhere();

            if (isSet(where) === true) {
                query.andWhere(where as ICondition);
            }

            if (child.getOrderBy().size > 0) {
                query.addOrderBy(entries(child.getOrderBy()));
            }

            if (isSet(child.getParams()) === true) {
                query.addParams(child.getParams());
            }

            if (child.getJoins().length > 0) {
                query.setJoins([...query.getJoins(), ...child.getJoins()]);
            }
        }
    }

    /**
     * Join the relations of a `joinWith()` to the query: a name written `a.b` joins `a`, then `b` from the model of
     * `a`; what sets a relation is called with its query before the relation is joined.
     */
    protected static joinWithRelations(query: ActiveQuery, model: AbstractActiveRecord, joinWith: JoinWith): void {
        const relations = new Map<string, ActiveQuery>();

        for (const [key, value] of joinWith.relations) {
            const callback = typeof key === 'number' ? null : value as IRelationSetter | null;
            const names = (typeof key === 'number' ? value as string : key).split('.');
            const name = names.pop() as string;
            let primaryModel = model;
            let parent = query;
            let prefix = '';

            for (const parentName of names) {
                const parentFullName = prefix === '' ? parentName : `${prefix}.${parentName}`;
                let relation = relations.get(parentFullName);

                if (relation === undefined) {
                    relation = primaryModel.relationQuery(parentName);
                    relations.set(parentFullName, relation);
                    JoinsWithBuilder.joinWithRelation(query, parent, relation, joinWith.getJoinType(parentFullName));
                }

                primaryModel = relation.getModel();
                parent = relation;
                prefix = parentFullName;
            }

            const fullName = prefix === '' ? name : `${prefix}.${name}`;

            if (relations.has(fullName) === false) {
                const relation = primaryModel.relationQuery(name);

                relations.set(fullName, relation);

                if (callback !== null) {
                    callback(relation);
                }

                if (relation.getJoinsWith().length > 0) {
                    JoinsWithBuilder.build(relation);
                }

                JoinsWithBuilder.joinWithRelation(query, parent, relation, joinWith.getJoinType(fullName));
            }
        }
    }
}
