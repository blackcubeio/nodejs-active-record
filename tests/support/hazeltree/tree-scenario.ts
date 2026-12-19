/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { Connection } from '@blackcube/nodejs-query';
import { properties } from '../elastic/elastic-models';
import { TreeNode, TreeNodeFactory } from './tree-models';

/**
 * A step of a scenario: an operation, the name of the node it is about, and its arguments. A target is the name of a
 * node, or a path after an `@`.
 */
export type IScenarioStep = [operation: string, name: string, ...values: Array<string | number>];

/**
 * A scenario measured on the PHP (`php-hazeltree-write.json`): the nodes the table starts with — a name, a path,
 * and its bounds and its level when they are not the ones of the path — then the steps.
 */
export interface IScenario {
    tree: Array<[name: string, path: string, left?: number, right?: number, level?: number]>;
    steps: IScenarioStep[];
}

/**
 * What a step leaves: what it returns or what it throws, the node and the target as the scenario holds them, and
 * the rows of the table that are not what they were after the step before — `name|path|left|right|level` by id.
 */
export interface IStepRecord {
    result?: unknown;
    failure?: string;
    message?: string | null;
    node: Record<string, unknown> | null;
    target: Record<string, unknown> | null;
    changed: Record<string, string>;
    removed: string[];
}

/**
 * The tree properties of a node a scenario holds, and whether it is new.
 */
function nodeValues(node: TreeNode | null): Record<string, unknown> | null {
    return node === null ? null : {
        path: node.getPath(),
        left: node.getLeft(),
        right: node.getRight(),
        level: node.getLevel(),
        isNew: node.isNew(),
    };
}

/**
 * Play a scenario on the table of `TreeNode`, step by step, as the probe plays it on the PHP. A node is kept under
 * its name from one step to the next, as a test keeps its variables; it is read by its name the first time.
 *
 * @param rowsSql the statement that reads the rows of the table, the bounds as the database writes them
 */
export async function playScenario(connection: Connection, scenario: IScenario, rowsSql: string): Promise<IStepRecord[]> {
    const factory = new TreeNodeFactory(connection);
    const nodes = new Map<string, TreeNode | null>();
    const records: IStepRecord[] = [];
    let previous: Record<string, string> = {};

    const node = async (name: string): Promise<TreeNode> => {
        if ((nodes.get(name) ?? null) === null) {
            nodes.set(name, await TreeNode.query().where({ name }).one());
        }

        return nodes.get(name) as TreeNode;
    };
    const target = async (given: string): Promise<TreeNode | string> => (given.startsWith('@') === true ? given.slice(1) : await node(given));

    for (const [name, path, left, right, level] of scenario.tree) {
        await factory.insert(name, path, left ?? null, right ?? null, level ?? null);
    }

    for (const [operation, name, argument, mode, maxLevel] of scenario.steps) {
        const record: IStepRecord = { node: null, target: null, changed: {}, removed: [] };
        const current: Record<string, string> = {};

        try {
            if (operation === 'new') {
                const created = new TreeNode();

                created.setName(name);
                nodes.set(name, created);
                record.result = null;
            } else if (operation === 'load') {
                nodes.set(name, await TreeNode.query().where({ name }).one());
                record.result = (nodes.get(name) ?? null) !== null;
            } else if (operation === 'path') {
                const written = await node(name);

                written.protectHazeltree(false);
                properties(written).path = argument;
                written.protectHazeltree(true);
                record.result = null;
            } else if (operation === 'save') {
                await (await node(name)).save();
                record.result = null;
            } else if (operation === 'into') {
                record.result = await (await node(name)).saveInto(await target(String(argument)));
            } else if (operation === 'before') {
                record.result = await (await node(name)).saveBefore(await target(String(argument)));
            } else if (operation === 'after') {
                record.result = await (await node(name)).saveAfter(await target(String(argument)));
            } else if (operation === 'delete') {
                record.result = await (await node(name)).delete();
            } else if (operation === 'refresh') {
                record.result = await (await node(name)).refresh();
            } else if (operation === 'depth') {
                record.result = await (await node(name)).getSubtreeDepth();
            } else if (operation === 'maxBefore') {
                record.result = await (await node(name)).getMaxLevelIfMoveBefore(await node(String(argument)));
            } else if (operation === 'maxAfter') {
                record.result = await (await node(name)).getMaxLevelIfMoveAfter(await node(String(argument)));
            } else if (operation === 'maxInto') {
                record.result = await (await node(name)).getMaxLevelIfMoveInto(await node(String(argument)));
            } else if (operation === 'exceed') {
                record.result = await (await node(name)).wouldExceedMaxLevel(await node(String(argument)), String(mode), Number(maxLevel));
            } else {
                throw new RangeError(`Unknown operation of a scenario: ${operation}`);
            }
        } catch (error: unknown) {
            // An error of the database is a `QueryError` itself, not one of the errors that extend it.
            const isDatabaseError = (error as Error).constructor.name === 'QueryError';

            record.failure = isDatabaseError === true ? 'database' : (error as Error).constructor.name;
            record.message = isDatabaseError === true ? null : (error as Error).message;
        }

        record.node = nodeValues(nodes.get(name) ?? null);
        record.target = typeof argument === 'string' && argument.startsWith('@') === false ? nodeValues(nodes.get(argument) ?? null) : null;

        for (const row of await connection.createCommand(rowsSql).queryAll()) {
            current[String(row.id)] = [row.name, row.path, row.left, row.right, row.level].join('|');
        }

        record.changed = Object.fromEntries(Object.entries(current).filter(([id, values]) => previous[id] !== values));
        record.removed = Object.keys(previous).filter((id) => Object.hasOwn(current, id) === false);
        previous = current;
        records.push(record);
    }

    return records;
}

/**
 * A record of the PHP as a record of here: the name of an exception is the one of the error that stands for it, an
 * exception of the database is told as one.
 */
export function expectedRecord(record: IStepRecord): IStepRecord {
    let expected = record;

    if (record.failure !== undefined) {
        expected = record.message === null
            ? { ...record, failure: 'database' }
            : { ...record, failure: record.failure.replace(/Exception$/, 'Error') };
    }

    return expected;
}
