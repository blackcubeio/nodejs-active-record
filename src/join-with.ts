/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IWithRelations } from './active-query';

/**
 * Relations joined to a query (`Yiisoft\ActiveRecord\JoinWith`): which ones, which of them are loaded with the
 * models, and how each is joined.
 */
export class JoinWith {
    /**
     * @param relations the relations: a name under an index, what sets the query of a relation under its name
     * @param eagerLoading whether the relations are loaded with the models, or the names of the ones that are
     * @param joinType the join of all the relations, or the join of each by its name
     */
    constructor(
        readonly relations: IWithRelations,
        private readonly eagerLoading: string[] | boolean,
        private readonly joinType: Record<string, string> | string,
    ) {
    }

    /**
     * The join of a relation, as it is written in the SQL: `INNER JOIN` for a relation the joins by name leave out.
     */
    getJoinType(name: string): string {
        return typeof this.joinType === 'string' ? this.joinType : this.joinType[name] ?? 'INNER JOIN';
    }

    /**
     * The relations to load with the models.
     */
    getWith(): IWithRelations {
        const eagerLoading = this.eagerLoading;
        let loaded: IWithRelations = new Map();

        if (Array.isArray(eagerLoading) === true) {
            loaded = new Map([...this.relations].filter(([key, relation]) => (eagerLoading as string[]).includes(typeof key === 'number' ? relation as string : key) === true));
        } else if (eagerLoading === true) {
            loaded = this.relations;
        }

        return loaded;
    }

    /**
     * The same relations, none of them loaded with the models.
     */
    withoutEagerLoading(): JoinWith {
        return new JoinWith(this.relations, false, this.joinType);
    }
}
