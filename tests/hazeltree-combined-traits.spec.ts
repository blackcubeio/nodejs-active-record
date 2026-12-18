/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../src/active-query';
import { ConnectionProvider } from '../src/connection-provider';
import { ElasticSchema } from '../src/elastic/elastic-schema';
import { ElasticSchemaCache } from '../src/elastic/elastic-schema-cache';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { methods, properties } from './support/elastic/elastic-models';
import { schemasTable } from './support/elastic/elastic-tables';
import { fixture } from './support/fixture-helper';
import { Category, CombinedTraitsModel } from './support/hazeltree/combined-models';

const SCHEMAS = '{{%nodeArHazeltreeElasticSchemas}}';

const REPLAY_TIMEOUT = 120_000;

/**
 * What a call gives in the PHP: its value, or the class and the message of what it throws.
 */
interface IOutcome {
    value?: unknown;
    failure?: string;
    message?: string;
}

/**
 * What the PHP gives for a model that is a node of a tree and has elastic properties
 * (`php-hazeltree-elastic.json`): the statements of the table, the JSON Schemas, and for each step what it gives
 * and the rows of the table after it.
 */
interface IMeasure {
    setup: string[];
    clear: string;
    rowsSql: string;
    teardown: string[];
    schemas: Record<string, string>;
    steps: Record<string, { outcome: IOutcome; rows: Array<Record<string, unknown>> }>;
}

/**
 * What a call gives here, written as the measure writes it.
 */
async function outcome(call: () => Promise<unknown>): Promise<IOutcome> {
    let result: IOutcome;

    try {
        result = { value: await call() };
    } catch (error: unknown) {
        result = { failure: (error as Error).constructor.name, message: (error as Error).message };
    }

    return result;
}

/**
 * What the measure gives, with the class of an error under the name it has here.
 */
function expected(measured: IOutcome): IOutcome {
    return measured.failure === undefined ? measured : { ...measured, failure: measured.failure.replace(/Exception$/, 'Error') };
}

/**
 * The four tree properties of a node, read by their names.
 */
function tree(model: Category): Record<string, unknown> {
    const read = properties(model);

    return { path: read.path, left: read.left, right: read.right, level: read.level };
}

/**
 * The four elastic properties of the schema `main`, read by their names.
 */
function elastic(model: Category): Record<string, unknown> {
    const read = properties(model);

    return { title: read.title, description: read.description, price: read.price, active: read.active };
}

/**
 * The tree properties and the elastic properties of a node.
 */
function state(model: Category): Record<string, unknown> {
    return { ...tree(model), ...elastic(model) };
}

/**
 * `HazeltreeCombinedTraits/CombinedTraitsCest` of blackcube/active-record, case for case, on a real database — with
 * the real elastic properties where the Cest has a stand-in —, then what the PHP gives for
 * `AbstractHazeltreeElasticActiveRecord` and `AbstractHazeltreeElasticQuery`: what each step returns, the rows of
 * the table after it, the SQL of the queries and the nodes they read. The tables are created again before each
 * case.
 */
dbDescribe('CombinedTraitsCest', () => {
    let connection: TestConnection;
    let measure: IMeasure;
    let ids: Record<string, number>;

    const category = (name: string, schema: string | null = 'main'): Category => {
        const model = new Category();

        model.setName(name);

        if (schema !== null) {
            properties(model).elasticSchemaId = ids[schema];
        }

        return model;
    };

    const combined = (): CombinedTraitsModel => {
        const model = new CombinedTraitsModel();

        properties(model).elasticSchemaId = ids.main;

        return model;
    };

    const read = async (name: string): Promise<Category> => await Category.query().where({ name }).one() as Category;

    const rows = async (): Promise<Array<Record<string, unknown>>> => {
        const names = new Map(Object.entries(ids).map(([name, id]) => [id, name]));

        return (await connection.createCommand(measure.rowsSql).queryAll())
            .map((row) => ({ ...row, elasticSchemaId: row.elasticSchemaId === null ? null : names.get(Number(row.elasticSchemaId)) }));
    };

    // Root (A, 10.5) > First (B, 25.5), Second (C, 5.5) ; First > Deep (D, 25.5) ; Other (E), a second root.
    const shop = async (): Promise<Record<string, Category>> => {
        const made: Record<string, Category> = {};
        const nodes: Array<[name: string, title: string, price: number, active: boolean, parent: string | null]> = [
            ['Root', 'A', 10.5, true, null],
            ['First', 'B', 25.5, false, 'Root'],
            ['Second', 'C', 5.5, true, 'Root'],
            ['Deep', 'D', 25.5, true, 'First'],
            ['Other', 'E', 1.5, true, null],
        ];

        for (const [name, title, price, active, parent] of nodes) {
            const model = category(name);

            properties(model).title = title;
            properties(model).price = price;
            properties(model).active = active;

            if (parent === null) {
                await model.save();
            } else {
                await model.saveInto(made[parent]);
            }

            made[name] = model;
        }

        return made;
    };

    const measured = async (query: () => ActiveQuery<Category>): Promise<Record<string, unknown>> => ({
        sql: query().createCommand().getRawSql(),
        names: (await query().all() as Category[]).map((model) => model.getName()),
    });

    beforeAll(async () => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        ElasticSchema.table = SCHEMAS;
        measure = await fixture<IMeasure>('php-hazeltree-elastic.json');
    });

    beforeEach(async () => {
        for (const sql of [...schemasTable(SCHEMAS), ...measure.setup]) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
        await Category.clearSchemaCache();
        ids = {};

        for (const [name, json] of Object.entries(measure.schemas)) {
            const schema = new ElasticSchema();

            schema.setName(name);
            schema.setSchema(json);
            await schema.save();
            ids[name] = Number(schema.getId());
        }

        await ElasticSchemaCache.preloadAllSchemas();
        await new Category().readTableSchema();
    });

    afterAll(async () => {
        for (const sql of [...measure.teardown, schemasTable(SCHEMAS)[0]]) {
            await connection.createCommand(sql).execute();
        }

        ConnectionProvider.clear();
        await connection.close();
    });

    it('testHazeltreeSetAndGet', async () => {
        const model = combined();

        model.setName('Test');
        await model.save();

        expect(properties(model).path).toBe('1');
        expect(properties(model).level).toBe(1);
        expect(properties(model).left).not.toBeNull();
        expect(properties(model).right).not.toBeNull();
    });

    it('testHazeltreeIsset', async () => {
        const model = combined();

        model.setName('Test');
        await model.save();

        expect('path' in model).toBe(true);
        expect('left' in model).toBe(true);
        expect('right' in model).toBe(true);
        expect('level' in model).toBe(true);
    });

    it('testHazeltreeCallGetter', async () => {
        const model = combined();

        model.setName('Test');
        await model.save();

        expect(model.getPath()).toBe('1');
        expect(model.getLevel()).toBe(1);
        expect(model.getLeft()).not.toBeNull();
        expect(model.getRight()).not.toBeNull();
    });

    it('testHazeltreeIsRoot', async () => {
        const model = combined();

        model.setName('Root');
        await model.save();

        expect(model.isRoot()).toBe(true);

        const child = combined();

        child.setName('Child');
        await child.saveInto(model);

        expect(child.isRoot()).toBe(false);
    });

    it('testMockElasticSetAndGet', () => {
        const model = combined();

        properties(model).title = 'Test Title';
        properties(model).description = 'Test Description';
        properties(model).price = 99.99;
        properties(model).active = true;

        expect(properties(model).title).toBe('Test Title');
        expect(properties(model).description).toBe('Test Description');
        expect(properties(model).price).toBe(99.99);
        expect(properties(model).active).toBe(true);
    });

    it('testMockElasticIsset', () => {
        const model = combined();

        expect('title' in model).toBe(false);

        properties(model).title = 'Hello';

        expect('title' in model).toBe(true);
    });

    it('testMockElasticCallGetter', () => {
        const model = combined();

        properties(model).title = 'Getter Test';

        expect(methods(model).getTitle()).toBe('Getter Test');
    });

    it('testMockElasticCallSetter', () => {
        const model = combined();

        methods(model).setTitle('Setter Test');

        expect(properties(model).title).toBe('Setter Test');
    });

    it('testBothTraitsWorkTogether', async () => {
        const model = combined();

        model.setName('Combined');
        properties(model).title = 'Combined Test';
        properties(model).price = 100.50;
        await model.save();

        expect(properties(model).path).toBe('1');
        expect(properties(model).level).toBe(1);
        expect(properties(model).title).toBe('Combined Test');
        expect(properties(model).price).toBe(100.50);
    });

    it('testBothTraitsIssetWorkTogether', async () => {
        const model = combined();

        model.setName('Test');
        await model.save();

        expect('path' in model).toBe(true);
        expect('level' in model).toBe(true);
        expect('title' in model).toBe(false);

        properties(model).title = 'Test';

        expect('title' in model).toBe(true);
    });

    it('testBothTraitsCallWorkTogether', async () => {
        const model = combined();

        model.setName('Call Test');
        await model.save();
        methods(model).setTitle('Title via call');
        methods(model).setPrice(50.00);

        expect(model.getPath()).toBe('1');
        expect(model.getLevel()).toBe(1);
        expect(methods(model).getTitle()).toBe('Title via call');
        expect(methods(model).getPrice()).toBe(50.00);
    });

    it('testPriorityHazeltreeOverElastic', async () => {
        const model = combined();

        model.setName('Priority Test');
        await model.save();

        expect(properties(model).path).toBe('1');

        properties(model).title = 'Priority Test';

        expect(properties(model).title).toBe('Priority Test');
    });

    it('testNoConflictBetweenTraits', async () => {
        const model = combined();

        expect(model).toBeInstanceOf(CombinedTraitsModel);

        model.setName('No Conflict');
        await model.save();

        expect(properties(model).path).toBe('1');

        properties(model).title = 'No Conflict Title';

        expect(properties(model).title).toBe('No Conflict Title');
    });

    it('testTreeOperationsWithElasticProperties', async () => {
        const root = combined();

        root.setName('Root');
        properties(root).title = 'Root Category';
        properties(root).active = true;
        await root.save();

        const child = combined();

        child.setName('Child');
        properties(child).title = 'Child Category';
        properties(child).price = 25.00;
        await child.saveInto(root);

        expect(properties(root).path).toBe('1');
        expect(properties(child).path).toBe('1.1');
        expect(properties(root).level).toBe(1);
        expect(properties(child).level).toBe(2);
        expect(properties(root).title).toBe('Root Category');
        expect(properties(child).title).toBe('Child Category');
        expect(properties(root).active).toBe(true);
        expect(properties(child).price).toBe(25.00);
    });

    it('testQueryWithTreeMethods', async () => {
        const root = combined();

        root.setName('Root');
        properties(root).title = 'Root';
        await root.save();

        const first = combined();

        first.setName('Child 1');
        properties(first).title = 'First Child';
        await first.saveInto(root);

        const second = combined();

        second.setName('Child 2');
        properties(second).title = 'Second Child';
        await second.saveInto(root);

        const children = await root.relativeQuery().children().all() as CombinedTraitsModel[];

        expect(children).toHaveLength(2);
        expect(properties(children[0]).path).toBe('1.1');
        expect(properties(children[1]).path).toBe('1.2');
        expect(children[0].getName()).toBe('Child 1');
        expect(children[1].getName()).toBe('Child 2');
    });

    it('testMoveNodeWithElasticProperties', async () => {
        const first = combined();

        first.setName('Root 1');
        await first.save();

        const second = combined();

        second.setName('Root 2');
        await second.save();

        const child = combined();

        child.setName('Child');
        properties(child).title = 'Movable Child';
        properties(child).price = 42.00;
        await child.saveInto(first);

        expect(properties(child).path).toBe('1.1');
        expect(properties(child).title).toBe('Movable Child');

        await child.saveInto(second);

        expect(properties(child).path).toBe('2.1');
        expect(properties(child).title).toBe('Movable Child');
        expect(properties(child).price).toBe(42.00);
    });

    it('testDeleteNodeWithElasticProperties', async () => {
        const root = combined();

        root.setName('Root');
        await root.save();

        const deleted = combined();

        deleted.setName('Child 1');
        properties(deleted).title = 'To Delete';
        await deleted.saveInto(root);

        const kept = combined();

        kept.setName('Child 2');
        properties(kept).title = 'To Keep';
        await kept.saveInto(root);

        await deleted.delete();
        await kept.refresh();

        expect(properties(kept).path).toBe('1.1');
        expect(properties(kept).title).toBe('To Keep');
        expect(await CombinedTraitsModel.query().count()).toBe(2);
    });

    it('gives what the PHP gives, and leaves the rows the PHP leaves', async () => {
        const calls: Record<string, () => Promise<unknown>> = {
            root: async () => {
                const model = category('Root');

                properties(model).title = 'Root Category';
                properties(model).price = 99.5;
                properties(model).active = true;
                await model.save();

                return state(model);
            },
            child: async () => {
                const root = category('Root');

                properties(root).title = 'Root Category';
                properties(root).active = true;
                await root.save();

                const child = category('Child');

                properties(child).title = 'Child Category';
                properties(child).price = 25.5;

                const saved = await child.saveInto(root);

                return [saved, state(root), state(child)];
            },
            move: async () => {
                const first = category('Root 1');

                await first.save();

                const second = category('Root 2');

                await second.save();

                const child = category('Child');

                properties(child).title = 'Movable Child';
                properties(child).price = 42.25;
                await child.saveInto(first);

                const before = state(child);

                await child.saveInto(second);

                return [before, state(child)];
            },
            reorder: async () => {
                const root = category('Root');
                const made: Record<string, Category> = {};

                await root.save();

                for (const name of ['A', 'B', 'C']) {
                    made[name] = category(name);
                    properties(made[name]).title = `Title ${name}`;
                    await made[name].saveInto(root);
                }

                await made.C.saveBefore(made.A);

                return state(made.C);
            },
            delete: async () => {
                const root = category('Root');

                await root.save();

                const deleted = category('Child 1');

                properties(deleted).title = 'To Delete';
                await deleted.saveInto(root);

                const kept = category('Child 2');

                properties(kept).title = 'To Keep';
                await kept.saveInto(root);

                const count = await deleted.delete();

                await kept.refresh();

                return [count, state(kept), await Category.query().count()];
            },
            read: async () => {
                const model = category('Root');

                properties(model).title = 'Stored';
                properties(model).price = 12.5;
                properties(model).active = false;
                await model.save();

                const found = await read('Root');

                return [state(found), found.getElasticValues(), found.isRoot()];
            },
            update: async () => {
                const model = category('Root');

                properties(model).title = 'Before';
                properties(model).price = 12.5;
                await model.save();

                const found = await read('Root');

                properties(found).title = 'After';
                await found.save();

                return state(await read('Root'));
            },
            saveUnchanged: async () => {
                const model = category('Root');

                properties(model).title = 'Same';
                await model.save();
                await (await read('Root')).save();

                return state(await read('Root'));
            },
            withoutSchema: async () => {
                const model = category('Plain', null);

                await model.save();

                return tree(model);
            },
            isset: async () => {
                const model = category('Root');
                const before = ['path', 'level', 'title'].map((name) => name in model);

                properties(model).title = 'Set';
                await model.save();

                return [before, ['path', 'level', 'left', 'right', 'title', 'price'].map((name) => name in model)];
            },
            calls: async () => {
                const model = category('Root');

                await model.save();
                methods(model).setTitle('Title via call');
                methods(model).setPrice(50.5);

                return [model.getPath(), model.getLevel(), methods(model).getTitle(), methods(model).getPrice(), model.isRoot()];
            },
            propertyValues: async () => {
                const model = category('Root');

                properties(model).title = 'Values';
                await model.save();

                return [Object.keys(model.propertyValues()).sort(), model.propertyValues(['name', 'path', 'level', '_extras'])];
            },
            clone: async () => {
                const model = category('Root');

                properties(model).title = 'Original';
                await model.save();

                const copy = model.clone();

                properties(copy).title = 'Copy';

                return [state(model), state(copy)];
            },
            protectedTree: async () => {
                properties(category('Root')).path = '9';

                return await Promise.resolve(true);
            },
            unprotectedTree: async () => {
                const model = category('Root');

                model.protectHazeltree(false);
                properties(model).path = '3.2';

                return await Promise.resolve(tree(model));
            },
            protectedElastic: async () => {
                properties(category('Root'))._extras = '{"title":"x"}';

                return await Promise.resolve(true);
            },
            unprotectedElastic: async () => {
                const model = category('Root');

                model.protectElastic(false);
                properties(model)._extras = '{"title":"x"}';

                return await Promise.resolve(elastic(model));
            },
            collisionNew: async () => {
                const model = category('Clash', 'collision');
                const before = [properties(model).level, 'level' in model, properties(model).path];

                properties(model).level = 7;
                properties(model).title = 'Clash';
                await model.save();

                return [before, properties(model).level, 'level' in model, properties(model).path, model.getElasticValues(), model.isRoot()];
            },
            collisionRead: async () => {
                const model = category('Clash', 'collision');

                properties(model).level = 7;
                await model.save();
                await category('Under', 'collision').saveInto(model);

                const found = await read('Under');

                return [properties(found).level, properties(found).path, found.getElasticValues(), found.isRoot(), found.propertyValues(['path', 'level'])];
            },
            whereElastic: async () => {
                await shop();

                return await measured(() => Category.query().where({ title: 'B' }));
            },
            whereTreeColumn: async () => {
                await shop();

                return await measured(() => Category.query().where({ level: 2 }).orderBy({ left: SortDirection.ASC }));
            },
            childrenWhere: async () => {
                const made = await shop();

                return await measured(() => made.Root.relativeQuery().children().andWhere({ price: 25.5 }));
            },
            descendantsWhere: async () => {
                const made = await shop();

                return await measured(() => made.Root.relativeQuery().children().includeDescendants().andWhere({ price: 25.5 }));
            },
            childrenOrderElastic: async () => {
                const made = await shop();

                return await measured(() => made.Root.relativeQuery().children().orderBy({ price: SortDirection.ASC }));
            },
            rootsWhere: async () => {
                await shop();

                return await measured(() => Category.query().roots().andWhere(['like', 'title', 'E']));
            },
            siblingsNext: async () => {
                const made = await shop();

                return await measured(() => made.First.relativeQuery().siblings().next().andWhere({ title: 'C' }));
            },
            alias: async () => {
                const made = await shop();

                return await measured(() => made.Root.relativeQuery().alias('c').children().andWhere({ price: 25.5 }));
            },
            ancestorsWhere: async () => {
                const made = await shop();

                return await measured(() => made.Deep.relativeQuery().parent().includeAncestors().andWhere(['or', { title: 'A' }, { title: 'Z' }]));
            },
            excludingWhere: async () => {
                const made = await shop();

                return await measured(() => made.First.relativeQuery().excludingDescendants().excludingSelf().andWhere(['>', 'price', 2]));
            },
        };

        expect(Object.keys(calls)).toEqual(Object.keys(measure.steps));

        for (const [name, call] of Object.entries(calls)) {
            await connection.createCommand(measure.clear).execute();

            const given = await outcome(call);

            expect({ [name]: { outcome: given, rows: await rows() } }).toEqual({ [name]: { outcome: expected(measure.steps[name].outcome), rows: measure.steps[name].rows } });
        }
    }, REPLAY_TIMEOUT);
});
