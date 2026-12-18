/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import type { ActiveQuery } from '../src/active-query';
import { ConnectionProvider } from '../src/connection-provider';
import type { IHazeltreeQuery } from '../src/hazeltree/hazeltree.interfaces';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { methods, properties } from './support/elastic/elastic-models';
import { fixture } from './support/fixture-helper';
import { TreeNode, TreeNodeFactory, treeNodesTable } from './support/hazeltree/tree-models';

const TABLE = '{{%nodeArHazeltreeQueryNodes}}';

const TREE: Array<[name: string, path: string]> = [
    ['Root A', '1'],
    ['Child A1', '1.1'],
    ['Grandchild A1a', '1.1.1'],
    ['Grandchild A1b', '1.1.2'],
    ['Child A2', '1.2'],
    ['Child A3', '1.3'],
    ['Root B', '2'],
    ['Child B1', '2.1'],
];

/**
 * A query of tree nodes, with the navigation in the tree.
 */
type ITreeQuery = ActiveQuery<TreeNode> & IHazeltreeQuery;

/**
 * What a call gives in the PHP: its value, or the class and the message of what it throws.
 */
interface IOutcome {
    value?: unknown;
    failure?: string;
    message?: string;
}

/**
 * What the PHP gives for the tree (`php-hazeltree-query.json`).
 */
interface IMeasure {
    steps: {
        nodes: Record<string, Record<string, unknown>>;
        new: Record<string, unknown>;
        canMove: Record<string, boolean>;
        protection: Record<string, IOutcome | boolean | Record<string, unknown>>;
        unprotected: Record<string, IOutcome | boolean | Record<string, unknown>>;
        protectedAgain: IOutcome;
        navigations: Record<string, IOutcome>;
        builtTwice: Record<string, unknown>;
        one: Record<string, string | null>;
    };
}

/**
 * What a call gives here, written as the measure writes it.
 */
function outcome(call: () => unknown): IOutcome {
    let result: IOutcome;

    try {
        result = { value: call() };
    } catch (error: unknown) {
        result = { failure: (error as Error).constructor.name, message: (error as Error).message };
    }

    return result;
}

/**
 * The four tree properties of a node, read by their names.
 */
function values(read: TreeNode): Record<string, unknown> {
    return {
        path: properties(read).path,
        left: properties(read).left,
        right: properties(read).right,
        level: properties(read).level,
    };
}

/**
 * `HazeltreeQueryTrait/HazeltreeQueryTraitCest` of blackcube/active-record, case for case, on a real database, then
 * what the PHP gives for the properties of a node, their protection and 78 navigations — the SQL and the paths read,
 * in order. The table is created again before each case, with the tree of the Cest:
 *
 *     1 (Root A)
 *       1.1 (Child A1)
 *         1.1.1 (Grandchild A1a)
 *         1.1.2 (Grandchild A1b)
 *       1.2 (Child A2)
 *       1.3 (Child A3)
 *     2 (Root B)
 *       2.1 (Child B1)
 */
dbDescribe('HazeltreeQueryTraitCest', () => {
    let connection: TestConnection;

    const ensureTestData = async (): Promise<void> => {
        const factory = new TreeNodeFactory(connection);

        for (const [name, path] of TREE) {
            await factory.insert(name, path);
        }
    };

    const node = async (path: string): Promise<TreeNode> => await TreeNode.query().where({ path }).one() as TreeNode;

    const paths = async (query: ITreeQuery): Promise<Array<string | null>> => (await query.all() as TreeNode[]).map((read) => read.getPath());

    const sorted = async (query: ITreeQuery): Promise<Array<string | null>> => (await paths(query)).sort();

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        TreeNode.table = TABLE;
    });

    beforeEach(async () => {
        for (const sql of treeNodesTable(TABLE)) {
            await connection.createCommand(sql).execute();
        }

        connection.getSchema().refresh();
    });

    afterAll(async () => {
        await connection.createCommand(treeNodesTable(TABLE)[0]).execute();
        ConnectionProvider.clear();
        await connection.close();
    });

    it('testChildrenReturnsDirectChildren', async () => {
        await ensureTestData();
        const root = await node('1');

        expect(await paths(root.relativeQuery().children())).toEqual(['1.1', '1.2', '1.3']);
    });

    it('testChildrenIncludeDescendantsReturnsAll', async () => {
        await ensureTestData();
        const root = await node('1');
        const descendants = await paths(root.relativeQuery().children().includeDescendants());

        expect(descendants).toHaveLength(5);
        expect(descendants).toEqual(expect.arrayContaining(['1.1', '1.1.1', '1.1.2', '1.2', '1.3']));
    });

    it('testChildrenIncludeDescendantsIncludeSelf', async () => {
        await ensureTestData();
        const root = await node('1');
        const nodes = await paths(root.relativeQuery().children().includeDescendants().includeSelf());

        expect(nodes).toHaveLength(6);
        expect(nodes).toContain('1');
    });

    it('testChildrenOfLeafReturnsEmpty', async () => {
        await ensureTestData();
        const leaf = await node('1.1.1');

        expect(await paths(leaf.relativeQuery().children())).toHaveLength(0);
    });

    it('testParentReturnsDirectParent', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const parent = await child.relativeQuery().parent().one() as TreeNode | null;

        expect(parent).not.toBeNull();
        expect(parent?.getPath()).toBe('1');
    });

    it('testParentIncludeAncestorsReturnsAllAncestors', async () => {
        await ensureTestData();
        const grandchild = await node('1.1.1');
        const ancestors = await paths(grandchild.relativeQuery().parent().includeAncestors());

        expect(ancestors).toHaveLength(2);
        expect(ancestors).toEqual(expect.arrayContaining(['1', '1.1']));
    });

    it('testParentIncludeAncestorsIncludeSelf', async () => {
        await ensureTestData();
        const grandchild = await node('1.1.1');
        const nodes = await paths(grandchild.relativeQuery().parent().includeAncestors().includeSelf());

        expect(nodes).toHaveLength(3);
        expect(nodes).toContain('1.1.1');
    });

    it('testParentOfRootReturnsNull', async () => {
        await ensureTestData();
        const root = await node('1');

        expect(await root.relativeQuery().parent().one()).toBeNull();
    });

    it('testSiblingsReturnsAllSiblingsWithoutSelf', async () => {
        await ensureTestData();
        const child = await node('1.2');
        const siblings = await paths(child.relativeQuery().siblings());

        expect(siblings).toHaveLength(2);
        expect(siblings).toEqual(expect.arrayContaining(['1.1', '1.3']));
        expect(siblings).not.toContain('1.2');
    });

    it('testSiblingsIncludeSelfReturnsAllWithSelf', async () => {
        await ensureTestData();
        const child = await node('1.2');
        const siblings = await paths(child.relativeQuery().siblings().includeSelf());

        expect(siblings).toHaveLength(3);
        expect(siblings).toContain('1.2');
    });

    it('testSiblingsNextReturnsFollowingSiblings', async () => {
        await ensureTestData();
        const child = await node('1.1');

        expect(await paths(child.relativeQuery().siblings().next())).toEqual(['1.2', '1.3']);
    });

    it('testSiblingsPreviousReturnsPrecedingSiblings', async () => {
        await ensureTestData();
        const child = await node('1.3');

        expect(await paths(child.relativeQuery().siblings().previous())).toEqual(['1.2', '1.1']);
    });

    it('testSiblingsNextOneReturnsImmediateNextSibling', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const nextSibling = await child.relativeQuery().siblings().next().one() as TreeNode | null;

        expect(nextSibling).not.toBeNull();
        expect(nextSibling?.getPath()).toBe('1.2');
    });

    it('testSiblingsPreviousOneReturnsImmediatePreviousSibling', async () => {
        await ensureTestData();
        const child = await node('1.3');
        const previousSibling = await child.relativeQuery().siblings().previous().one() as TreeNode | null;

        expect(previousSibling).not.toBeNull();
        expect(previousSibling?.getPath()).toBe('1.2');
    });

    it('testSiblingsNextOfLastReturnsEmpty', async () => {
        await ensureTestData();
        const lastChild = await node('1.3');

        expect(await paths(lastChild.relativeQuery().siblings().next())).toHaveLength(0);
    });

    it('testSiblingsPreviousOfFirstReturnsEmpty', async () => {
        await ensureTestData();
        const firstChild = await node('1.1');

        expect(await paths(firstChild.relativeQuery().siblings().previous())).toHaveLength(0);
    });

    it('testSiblingsNextIncludeSelf', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const nodes = await paths(child.relativeQuery().siblings().next().includeSelf());

        expect(nodes).toHaveLength(3);
        expect(nodes).toEqual(expect.arrayContaining(['1.1', '1.2', '1.3']));
    });

    it('testSiblingsPreviousIncludeSelf', async () => {
        await ensureTestData();
        const child = await node('1.3');
        const nodes = await paths(child.relativeQuery().siblings().previous().includeSelf());

        expect(nodes).toHaveLength(3);
        expect(nodes).toEqual(expect.arrayContaining(['1.1', '1.2', '1.3']));
    });

    it('testSiblingsNextIncludeDescendants', async () => {
        await ensureTestData();
        const child = await node('1.1');

        expect(await paths(child.relativeQuery().siblings().next().includeDescendants())).toHaveLength(2);
    });

    it('testRootSiblingsReturnsOtherRoots', async () => {
        await ensureTestData();
        const root = await node('1');

        expect(await paths(root.relativeQuery().siblings())).toEqual(['2']);
    });

    it('testRootSiblingsNextReturnsFollowingRoots', async () => {
        await ensureTestData();
        const root = await node('1');

        expect(await paths(root.relativeQuery().siblings().next())).toEqual(['2']);
    });

    it('testRootSiblingsPreviousOfFirstRootReturnsEmpty', async () => {
        await ensureTestData();
        const root = await node('1');

        expect(await paths(root.relativeQuery().siblings().previous())).toHaveLength(0);
    });

    it('testParentIncludeAncestorsOrderDoesNotMatter', async () => {
        await ensureTestData();
        const grandchild = await node('1.1.1');
        const result1 = await sorted(grandchild.relativeQuery().parent().includeAncestors());
        const result2 = await sorted(grandchild.relativeQuery().includeAncestors().parent());

        expect(result2).toEqual(result1);
    });

    it('testParentIncludeSelfOrderDoesNotMatter', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const result1 = await sorted(child.relativeQuery().parent().includeSelf());
        const result2 = await sorted(child.relativeQuery().includeSelf().parent());

        expect(result2).toEqual(result1);
    });

    it('testParentIncludeAncestorsIncludeSelfOrderDoesNotMatter', async () => {
        await ensureTestData();
        const grandchild = await node('1.1.1');
        const result1 = await sorted(grandchild.relativeQuery().parent().includeAncestors().includeSelf());
        const result2 = await sorted(grandchild.relativeQuery().includeSelf().includeAncestors().parent());
        const result3 = await sorted(grandchild.relativeQuery().includeAncestors().includeSelf().parent());

        expect(result2).toEqual(result1);
        expect(result3).toEqual(result1);
    });

    it('testChildrenIncludeDescendantsOrderDoesNotMatter', async () => {
        await ensureTestData();
        const root = await node('1');
        const result1 = await sorted(root.relativeQuery().children().includeDescendants());
        const result2 = await sorted(root.relativeQuery().includeDescendants().children());

        expect(result2).toEqual(result1);
    });

    it('testChildrenIncludeSelfOrderDoesNotMatter', async () => {
        await ensureTestData();
        const root = await node('1');
        const result1 = await sorted(root.relativeQuery().children().includeSelf());
        const result2 = await sorted(root.relativeQuery().includeSelf().children());

        expect(result2).toEqual(result1);
    });

    it('testChildrenIncludeDescendantsIncludeSelfOrderDoesNotMatter', async () => {
        await ensureTestData();
        const root = await node('1');
        const result1 = await sorted(root.relativeQuery().children().includeDescendants().includeSelf());
        const result2 = await sorted(root.relativeQuery().includeSelf().includeDescendants().children());
        const result3 = await sorted(root.relativeQuery().includeDescendants().includeSelf().children());

        expect(result2).toEqual(result1);
        expect(result3).toEqual(result1);
    });

    it('testSiblingsNextOrderDoesNotMatter', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const result1 = await sorted(child.relativeQuery().siblings().next());
        const result2 = await sorted(child.relativeQuery().next().siblings());

        expect(result2).toEqual(result1);
    });

    it('testSiblingsPreviousOrderDoesNotMatter', async () => {
        await ensureTestData();
        const child = await node('1.3');
        const result1 = await sorted(child.relativeQuery().siblings().previous());
        const result2 = await sorted(child.relativeQuery().previous().siblings());

        expect(result2).toEqual(result1);
    });

    it('testSiblingsNextIncludeSelfOrderDoesNotMatter', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const result1 = await sorted(child.relativeQuery().siblings().next().includeSelf());
        const result2 = await sorted(child.relativeQuery().includeSelf().siblings().next());
        const result3 = await sorted(child.relativeQuery().next().includeSelf().siblings());

        expect(result2).toEqual(result1);
        expect(result3).toEqual(result1);
    });

    it('testSiblingsPreviousIncludeSelfOrderDoesNotMatter', async () => {
        await ensureTestData();
        const child = await node('1.3');
        const result1 = await sorted(child.relativeQuery().siblings().previous().includeSelf());
        const result2 = await sorted(child.relativeQuery().includeSelf().siblings().previous());
        const result3 = await sorted(child.relativeQuery().previous().includeSelf().siblings());

        expect(result2).toEqual(result1);
        expect(result3).toEqual(result1);
    });

    it('testSiblingsIncludeSelfOrderDoesNotMatter', async () => {
        await ensureTestData();
        const child = await node('1.2');
        const result1 = await sorted(child.relativeQuery().siblings().includeSelf());
        const result2 = await sorted(child.relativeQuery().includeSelf().siblings());

        expect(result2).toEqual(result1);
    });

    it('testExcludingSelfExcludesOnlyReferenceNode', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const nodes = await paths(child.relativeQuery().excludingSelf());

        expect(nodes).toHaveLength(7);
        expect(nodes).not.toContain('1.1');
        expect(nodes).toEqual(expect.arrayContaining(['1', '1.1.1', '1.1.2', '1.2', '1.3', '2', '2.1']));
    });

    it('testExcludingSelfOnRootExcludesOnlyRoot', async () => {
        await ensureTestData();
        const root = await node('1');
        const nodes = await paths(root.relativeQuery().excludingSelf());

        expect(nodes).toHaveLength(7);
        expect(nodes).not.toContain('1');
        expect(nodes).toContain('1.1');
    });

    it('testExcludingDescendantsExcludesOnlyDescendants', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const nodes = await paths(child.relativeQuery().excludingDescendants());

        expect(nodes).toHaveLength(6);
        expect(nodes).not.toContain('1.1.1');
        expect(nodes).not.toContain('1.1.2');
        expect(nodes).toEqual(expect.arrayContaining(['1.1', '1', '1.2', '1.3', '2', '2.1']));
    });

    it('testExcludingDescendantsOnRootExcludesAllDescendants', async () => {
        await ensureTestData();
        const root = await node('1');
        const nodes = await paths(root.relativeQuery().excludingDescendants());

        expect(nodes).toHaveLength(3);
        expect(nodes).toEqual(expect.arrayContaining(['1', '2', '2.1']));
        expect(nodes).not.toContain('1.1');
    });

    it('testExcludingDescendantsOnLeafReturnsAll', async () => {
        await ensureTestData();
        const leaf = await node('1.1.1');

        expect(await paths(leaf.relativeQuery().excludingDescendants())).toHaveLength(8);
    });

    it('testExcludingSelfAndDescendantsExcludesBoth', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const nodes = await paths(child.relativeQuery().excludingSelf().excludingDescendants());

        expect(nodes).toHaveLength(5);
        expect(nodes).not.toContain('1.1');
        expect(nodes).not.toContain('1.1.1');
        expect(nodes).not.toContain('1.1.2');
        expect(nodes).toEqual(expect.arrayContaining(['1', '1.2', '1.3', '2', '2.1']));
    });

    it('testExcludingSelfAndDescendantsOrderDoesNotMatter', async () => {
        await ensureTestData();
        const child = await node('1.1');
        const result1 = await sorted(child.relativeQuery().excludingSelf().excludingDescendants());
        const result2 = await sorted(child.relativeQuery().excludingDescendants().excludingSelf());

        expect(result2).toEqual(result1);
    });

    it('testExcludingSelfAndDescendantsOnRootExcludesEntireSubtree', async () => {
        await ensureTestData();
        const root = await node('1');
        const nodes = await paths(root.relativeQuery().excludingSelf().excludingDescendants());

        expect(nodes).toHaveLength(2);
        expect(nodes).toEqual(expect.arrayContaining(['2', '2.1']));
    });

    it('reads the four properties of a node as the PHP does', async () => {
        await ensureTestData();
        const { steps } = await fixture<IMeasure>('php-hazeltree-query.json');
        const replayed: Record<string, unknown> = {};
        const expected: Record<string, unknown> = {};

        for (const [path, measured] of Object.entries(steps.nodes)) {
            const read = await node(path);

            replayed[path] = {
                values: values(read),
                isRoot: read.isRoot(),
                getLeft: read.getLeft(),
                getRight: read.getRight(),
                getPath: read.getPath(),
                getLevel: read.getLevel(),
                isset: ['left' in read, 'right' in read, 'path' in read, 'level' in read],
                get: [read.get('left'), read.get('right'), read.get('path'), read.get('level')],
                propertyNames: Object.keys(read.propertyValues()),
            };
            // JavaScript has one type of number: the types of the PHP are left out.
            expected[path] = { ...measured, types: undefined };
        }

        const created = new TreeNode();
        const child = await node('1.1');

        expect(Object.keys(steps.nodes)).toHaveLength(8);
        expect(replayed).toEqual(expected);
        expect({
            values: values(created),
            isRoot: created.isRoot(),
            isset: ['left' in created, 'right' in created, 'path' in created, 'level' in created],
            canMove: { 1: created.canMove('1'), '.1': created.canMove('.1'), '': created.canMove('') },
        }).toEqual(steps.new);
        expect(Object.fromEntries(Object.keys(steps.canMove).map((target) => [target, child.canMove(target)]))).toEqual(steps.canMove);
    });

    it('protects the four properties of a node as the PHP does', async () => {
        await ensureTestData();
        const { steps } = await fixture<IMeasure>('php-hazeltree-query.json');
        const read = await node('1.2');
        const written = (name: string, value: unknown): IOutcome => outcome(() => {
            properties(read)[name] = value;

            return properties(read)[name];
        });

        // What a name the model does not have gives is the rule of the model, not of the tree: `getUnknown` and
        // `callUnknown` are left out, a property that is not known is `undefined` here.
        expect({
            setLeft: written('left', 0.5),
            setRight: written('right', 0.5),
            setPath: written('path', '9'),
            setLevel: written('level', 7),
            callSetLeft: outcome(() => methods(read).setLeft(0.5)),
            callSetPath: outcome(() => methods(read).setPath('9')),
            setUnknown: written('unknown', 1).message,
            issetUnknown: 'unknown' in read,
            unchanged: values(read),
        }).toEqual({
            setLeft: steps.protection.setLeft,
            setRight: steps.protection.setRight,
            setPath: steps.protection.setPath,
            setLevel: steps.protection.setLevel,
            callSetLeft: steps.protection.callSetLeft,
            callSetPath: steps.protection.callSetPath,
            setUnknown: (steps.protection.setUnknown as IOutcome).message,
            issetUnknown: steps.protection.issetUnknown,
            unchanged: steps.protection.unchanged,
        });

        read.protectHazeltree(false);

        // Without the protection the PHP has no `setLeft()` at all; here the name gives nothing.
        expect({
            setLeft: written('left', 0.5),
            setLeftString: written('left', '0.25'),
            setLeftText: written('left', 'abc'),
            setLeftNull: written('left', null),
            setRightInteger: written('right', 3),
            setLevelString: written('level', '4'),
            setLevelFloat: written('level', 2.7),
            setLevelNull: written('level', null),
            setPath: written('path', '3.4'),
            after: values(read),
            isRoot: read.isRoot(),
        }).toEqual({ ...steps.unprotected, callSetLeft: undefined });
        expect(methods(read).setLeft).toBeUndefined();

        read.protectHazeltree(true);

        expect(written('left', 0.5)).toEqual(steps.protectedAgain);
    });

    it('builds for each navigation the SQL of the PHP, and reads the same nodes in the same order', async () => {
        await ensureTestData();
        const { steps } = await fixture<IMeasure>('php-hazeltree-query.json');
        const nodes = new Map<string, TreeNode>();

        for (const [, path] of TREE) {
            nodes.set(path, await node(path));
        }

        const at = (path: string): TreeNode => nodes.get(path) as TreeNode;
        const navigations: Record<string, () => ITreeQuery> = {
            none: () => TreeNode.query(),
            noneReverse: () => TreeNode.query().reverse(),
            noneReverseNatural: () => TreeNode.query().reverse().natural(),
            nonePrevious: () => TreeNode.query().previous(),
            noneNext: () => TreeNode.query().next(),
            noneOrdered: () => TreeNode.query().orderBy({ name: SortDirection.DESC }),
            noneIncludeSelf: () => TreeNode.query().includeSelf().includeDescendants().includeAncestors(),
            relativeAlone: () => at('1.1').relativeQuery(),
            relativeReverse: () => at('1.1').relativeQuery().reverse(),
            childrenWithoutNode: () => TreeNode.query().children(),
            siblingsWithoutNode: () => TreeNode.query().siblings().previous(),
            roots: () => TreeNode.query().roots(),
            rootsPrevious: () => TreeNode.query().roots().previous(),
            rootsReverse: () => TreeNode.query().roots().reverse(),
            rootsFromNode: () => at('1.1').relativeQuery().roots(),
            children: () => at('1').relativeQuery().children(),
            childrenOfChild: () => at('1.1').relativeQuery().children(),
            childrenOfLeaf: () => at('1.1.1').relativeQuery().children(),
            childrenIncludeDescendants: () => at('1').relativeQuery().children().includeDescendants(),
            childrenIncludeDescendantsIncludeSelf: () => at('1').relativeQuery().children().includeDescendants().includeSelf(),
            childrenIncludeSelf: () => at('1').relativeQuery().children().includeSelf(),
            childrenReverse: () => at('1').relativeQuery().children().reverse(),
            childrenNext: () => at('1').relativeQuery().children().next(),
            childrenPrevious: () => at('1').relativeQuery().children().previous(),
            childrenOrdered: () => at('1').relativeQuery().children().orderBy({ name: SortDirection.DESC }),
            childrenWhere: () => at('1').relativeQuery().children().andWhere(['<>', 'id', 5]).reverse(),
            childrenAlias: () => at('1').relativeQuery().alias('t').children().includeDescendants(),
            childrenIncludeAncestors: () => at('1').relativeQuery().children().includeAncestors(),
            parent: () => at('1.1').relativeQuery().parent(),
            parentOfGrandchild: () => at('1.1.1').relativeQuery().parent(),
            parentOfRoot: () => at('1').relativeQuery().parent(),
            parentIncludeAncestors: () => at('1.1.1').relativeQuery().parent().includeAncestors(),
            parentIncludeAncestorsIncludeSelf: () => at('1.1.1').relativeQuery().parent().includeAncestors().includeSelf(),
            parentIncludeSelf: () => at('1.1').relativeQuery().parent().includeSelf(),
            parentReverse: () => at('1.1.1').relativeQuery().parent().includeAncestors().reverse(),
            parentIncludeDescendants: () => at('1.1').relativeQuery().parent().includeDescendants(),
            siblings: () => at('1.2').relativeQuery().siblings(),
            siblingsIncludeSelf: () => at('1.2').relativeQuery().siblings().includeSelf(),
            siblingsIncludeDescendants: () => at('1.2').relativeQuery().siblings().includeDescendants(),
            siblingsNext: () => at('1.1').relativeQuery().siblings().next(),
            siblingsPrevious: () => at('1.3').relativeQuery().siblings().previous(),
            siblingsNextOfLast: () => at('1.3').relativeQuery().siblings().next(),
            siblingsPreviousOfFirst: () => at('1.1').relativeQuery().siblings().previous(),
            siblingsNextIncludeSelf: () => at('1.1').relativeQuery().siblings().next().includeSelf(),
            siblingsPreviousIncludeSelf: () => at('1.3').relativeQuery().siblings().previous().includeSelf(),
            siblingsNextIncludeDescendants: () => at('1.1').relativeQuery().siblings().next().includeDescendants(),
            siblingsPreviousIncludeDescendants: () => at('1.3').relativeQuery().siblings().previous().includeDescendants(),
            siblingsNextIncludeSelfIncludeDescendants: () => at('1.1').relativeQuery().siblings().next().includeSelf().includeDescendants(),
            siblingsNextReverse: () => at('1.1').relativeQuery().siblings().next().reverse(),
            siblingsPreviousReverse: () => at('1.3').relativeQuery().siblings().previous().reverse(),
            siblingsPreviousNatural: () => at('1.3').relativeQuery().siblings().previous().reverse().natural(),
            siblingsOfGrandchild: () => at('1.1.2').relativeQuery().siblings().includeSelf(),
            rootSiblings: () => at('1').relativeQuery().siblings(),
            rootSiblingsIncludeSelf: () => at('1').relativeQuery().siblings().includeSelf(),
            rootSiblingsIncludeDescendants: () => at('1').relativeQuery().siblings().includeDescendants(),
            rootSiblingsNext: () => at('1').relativeQuery().siblings().next(),
            rootSiblingsPrevious: () => at('1').relativeQuery().siblings().previous(),
            rootSiblingsPreviousOfSecond: () => at('2').relativeQuery().siblings().previous(),
            rootSiblingsNextIncludeSelf: () => at('1').relativeQuery().siblings().next().includeSelf(),
            rootSiblingsPreviousIncludeSelf: () => at('2').relativeQuery().siblings().previous().includeSelf(),
            rootSiblingsNextIncludeDescendants: () => at('1').relativeQuery().siblings().next().includeDescendants(),
            excludingSelf: () => at('1.1').relativeQuery().excludingSelf(),
            excludingSelfOnRoot: () => at('1').relativeQuery().excludingSelf(),
            excludingDescendants: () => at('1.1').relativeQuery().excludingDescendants(),
            excludingDescendantsOnRoot: () => at('1').relativeQuery().excludingDescendants(),
            excludingDescendantsOnLeaf: () => at('1.1.1').relativeQuery().excludingDescendants(),
            excludingBoth: () => at('1.1').relativeQuery().excludingSelf().excludingDescendants(),
            excludingBothOtherOrder: () => at('1.1').relativeQuery().excludingDescendants().excludingSelf(),
            excludingBothOnRoot: () => at('1').relativeQuery().excludingSelf().excludingDescendants(),
            excludingReverse: () => at('1.1').relativeQuery().excludingSelf().reverse(),
            excludingThenChildren: () => at('1').relativeQuery().excludingSelf().children(),
            childrenThenExcluding: () => at('1').relativeQuery().children().excludingSelf(),
            modifiersFirst: () => at('1.1.1').relativeQuery().includeSelf().includeAncestors().parent(),
            directionFirst: () => at('1.1').relativeQuery().next().includeSelf().siblings(),
            newNodeChildren: () => new TreeNode().relativeQuery().children(),
            newNodeParent: () => new TreeNode().relativeQuery().parent().includeAncestors(),
            newNodeExcluding: () => new TreeNode().relativeQuery().excludingSelf(),
            newNodeSiblings: () => new TreeNode().relativeQuery().siblings(),
        };
        const replayed: Record<string, IOutcome> = {};
        const expected: Record<string, IOutcome> = {};

        for (const [name, navigation] of Object.entries(navigations)) {
            const measured = steps.navigations[name];

            try {
                replayed[name] = { value: { sql: navigation().createCommand().getRawSql(), paths: await paths(navigation()) } };
            } catch (error: unknown) {
                replayed[name] = { failure: (error as Error).constructor.name, message: (error as Error).message };
            }

            // The messages of the PHP name its classes with their namespaces.
            expected[name] = measured.message === undefined ? measured : { ...measured, message: measured.message.replace(/(\w+\\)+/g, '') };
        }

        expect(Object.keys(steps.navigations)).toEqual(Object.keys(navigations));
        expect(replayed).toEqual(expected);
    });

    it('writes the navigation again each time a SQL is built, and reads one node, as the PHP does', async () => {
        await ensureTestData();
        const { steps } = await fixture<IMeasure>('php-hazeltree-query.json');
        const twice = (await node('1')).relativeQuery().children();
        const one = async (query: ITreeQuery): Promise<string | null> => (await query.one() as TreeNode | null)?.getPath() ?? null;

        expect({
            first: twice.createCommand().getRawSql(),
            second: twice.createCommand().getRawSql(),
            paths: await paths(twice),
            count: Number(await twice.count()),
        }).toEqual(steps.builtTwice);
        expect({
            siblingsNext: await one((await node('1.1')).relativeQuery().siblings().next()),
            siblingsPrevious: await one((await node('1.3')).relativeQuery().siblings().previous()),
            parent: await one((await node('1.1')).relativeQuery().parent()),
            parentOfRoot: await one((await node('1')).relativeQuery().parent()),
            lastChild: await one((await node('1')).relativeQuery().children().reverse()),
            lastRoot: await one(TreeNode.query().roots().previous()),
        }).toEqual(steps.one);
    });
});
