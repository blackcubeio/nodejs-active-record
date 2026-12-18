/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { LogicError } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '../src/connection-provider';
import { Detail, type EachTestQuery, Label, Owner, OwnerLabel } from './support/batched-eager-models';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { createTables, dropTables, type IEagerMeasure, type IScopableMeasure, scopableMeasure } from './support/scopable-measure';

/**
 * The error a call raises, under the name it has in the PHP, and its message.
 */
async function failure(call: () => unknown): Promise<string[]> {
    let raised = ['none'];

    try {
        await call();
    } catch (error: unknown) {
        raised = error instanceof LogicError ? ['LogicException', error.message] : ['unknown'];
    }

    return raised;
}

/**
 * `BatchedEagerCest` of blackcube/active-record, case for case, on a real database: `each(20)` over 50 rows walks
 * every batch up to the last partial one, and the relations asked by `with()` are read once for each batch. Each
 * case sends the statements the PHP sends (`php-scopable.json`). The tables are created again before each case.
 */
dbDescribe('BatchedEagerCest', () => {
    let measured: IScopableMeasure;
    let connection: TestConnection;

    /**
     * @returns the ids of the owners created
     */
    const seedOwners = async (count: number): Promise<number[]> => {
        const ownerIds: number[] = [];

        for (let i = 1; i <= count; i += 1) {
            const owner = new Owner();

            owner.setName(`Owner ${i}`);
            await owner.save();
            ownerIds.push(owner.getId() as number);
        }

        return ownerIds;
    };

    const seedDetails = async (ownerIds: number[], count: number): Promise<void> => {
        for (let d = 1; d <= count; d += 1) {
            const detail = new Detail();

            detail.setOwnerId(ownerIds[(d - 1) % ownerIds.length]);
            detail.setLabel(`Detail ${d}`);
            await detail.save();
        }
    };

    /**
     * Read the owners of a query one after the other: how many, how many hold the relation, how many related models,
     * and the statements sent meanwhile.
     */
    const read = async (query: EachTestQuery<Owner>, relation: string, batchSize: number | null): Promise<IEagerMeasure> => {
        const sent = connection.getStatementCount();
        let owners = 0;
        let populated = 0;
        let related = 0;

        for await (const owner of batchSize === null ? query.each() : query.each(batchSize)) {
            owners += 1;

            if (relation !== '') {
                const records = await owner.relation(relation);

                populated += owner.isRelationPopulated(relation) === true ? 1 : 0;
                related += Array.isArray(records) === true ? (records as unknown[]).length : Number(records !== null);
            }
        }

        return { owners, populated, related, statements: connection.getStatements().slice(sent) };
    };

    beforeAll(async () => {
        measured = await scopableMeasure();
        connection = testConnection();
        ConnectionProvider.set(connection);
    });

    beforeEach(async () => {
        await createTables(connection, measured.setup.eager);
    });

    afterAll(async () => {
        await dropTables(connection, measured.setup.eager);
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testHasOneBatchedEager', async () => {
        await seedDetails(await seedOwners(50), 50);

        const result = await read(Owner.query().with('detail'), 'detail', 20);

        expect(result.owners).toBe(50);
        expect(result.populated).toBe(50);
        expect(result.related).toBe(50);
        expect(result).toEqual(measured.steps.eager.hasOne);
    });

    it('testHasManyBatchedEager', async () => {
        await seedDetails(await seedOwners(50), 80);

        const result = await read(Owner.query().with('details'), 'details', 20);

        expect(result.owners).toBe(50);
        expect(result.populated).toBe(50);
        expect(result.related).toBe(80);
        expect(result).toEqual(measured.steps.eager.hasMany);
    });

    it('testViaBatchedEager', async () => {
        const ownerIds = await seedOwners(50);

        for (let k = 0; k < 80; k += 1) {
            const label = new Label();

            label.setName(`Label ${k + 1}`);
            await label.save();

            const ownerLabel = new OwnerLabel();

            ownerLabel.setOwnerId(ownerIds[k % 50]);
            ownerLabel.setLabelId(label.getId() as number);
            await ownerLabel.save();
        }

        const result = await read(Owner.query().with('labels'), 'labels', 20);

        expect(result.owners).toBe(50);
        expect(result.populated).toBe(50);
        expect(result.related).toBe(80);
        expect(result).toEqual(measured.steps.eager.via);
    });

    it('reads without a relation, by batches of 100, and refuses what a batched reader does not do, as the PHP', async () => {
        await seedDetails(await seedOwners(50), 50);

        expect(await read(Owner.query(), '', 20)).toEqual(measured.steps.eager.withoutRelation);
        expect(await read(Owner.query().with('detail'), 'detail', null)).toEqual(measured.steps.eager.defaultSize);
        expect({
            count: await failure(async () => await Owner.query().each(20).count()),
            indexBy: await failure(() => Owner.query().each(20).indexBy('id')),
            resultCallback: await failure(() => Owner.query().each(20).resultCallback(null)),
        }).toEqual(measured.steps.eager.errors);
    });
});
