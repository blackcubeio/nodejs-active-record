/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidArgumentError, SortDirection } from '@blackcube/nodejs-query';
import { ActiveQuery } from '../src/active-query';
import { ConnectionProvider } from '../src/connection-provider';
import { InvalidItemConfigurationError } from '../src/hazeltree/hazeltree.errors';
import { TreeHelper } from '../src/hazeltree/helpers/tree-helper';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { methods, properties } from './support/elastic/elastic-models';
import { fixture } from './support/fixture-helper';
import { NodeWithParentMagic, SimpleNode, TreeNode, TreeNodeFactory, treeNodesTable } from './support/hazeltree/tree-models';
import { expectedRecord, type IScenario, type IStepRecord, playScenario } from './support/hazeltree/tree-scenario';

const TABLE = '{{%nodeArHazeltreeTraitNodes}}';

const REPLAY_TIMEOUT = 120_000;

/**
 * What the PHP writes in a tree (`php-hazeltree-write.json`): the two tables the scenarios run on, the statement
 * that reads their rows, the scenarios, and what each step leaves.
 */
interface IMeasure {
    tables: Record<string, { table: string; bounds: string }>;
    rows: string;
    scenarios: Record<string, IScenario>;
    results: Record<string, Record<string, IStepRecord[]>>;
}

/**
 * `HazeltreeTrait/HazeltreeTraitCest` of blackcube/active-record, case for case, on a real database, then the
 * scenarios measured on the PHP: nodes saved, moved and deleted, with the rows of the table after each step, the
 * bounds in a `DOUBLE` and in a `DECIMAL(25,22)`. The table is created again before each case.
 *
 * `SimpleNode` of the Cests uses the trait without a model; here it holds the place in the tree a model holds, and
 * the cases read and write it by that.
 */
dbDescribe('HazeltreeTraitCest', () => {
    let connection: TestConnection;
    let factory: TreeNodeFactory;

    const seed = async (tree: Array<[name: string, path: string]>): Promise<void> => {
        for (const [name, path] of tree) {
            await factory.insert(name, path);
        }
    };

    const byName = async (name: string): Promise<TreeNode> => await TreeNode.query().where({ name }).one() as TreeNode;

    const byPath = async (path: string): Promise<TreeNode> => await TreeNode.query().where({ path }).one() as TreeNode;

    const pathOf = async (name: string): Promise<string | null> => (await byName(name)).getPath();

    const created = (name: string): TreeNode => {
        const node = new TreeNode();

        node.setName(name);

        return node;
    };

    const ordered = async (): Promise<TreeNode[]> => await TreeNode.query().orderBy({ left: SortDirection.ASC }).all() as TreeNode[];

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        factory = new TreeNodeFactory(connection);
    });

    beforeEach(async () => {
        TreeNode.table = TABLE;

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

    it('testMagicGetReturnsTreeProperties', async () => {
        await seed([['Test', '1.2.3']]);
        const node = await byName('Test');

        expect(properties(node).path).toBe('1.2.3');
        expect(properties(node).level).toBe(3);
        expect(typeof properties(node).left).toBe('number');
        expect(typeof properties(node).right).toBe('number');
        expect(properties(node).left as number).toBeLessThan(properties(node).right as number);
    });

    it('testMagicSetThrowsForReadonlyProperties', async () => {
        await seed([['Test', '1']]);
        const node = await byName('Test');

        expect(() => { properties(node).path = '1.2.3'; }).toThrow(Error);
        expect(() => { properties(node).left = 1.5; }).toThrow(Error);
        expect(() => { properties(node).right = 2.5; }).toThrow(Error);
        expect(() => { properties(node).level = 3; }).toThrow(Error);
    });

    it('testMagicIsset', async () => {
        const node = new TreeNode();

        expect('path' in node).toBe(false);
        expect('left' in node).toBe(false);

        await seed([['Test', '1']]);
        const loadedNode = await byName('Test');

        expect('path' in loadedNode).toBe(true);
        expect('left' in loadedNode).toBe(true);
    });

    it('testMagicCallGetterWorks', async () => {
        await seed([['Test', '1.2']]);
        const node = await byName('Test');

        expect(node.getPath()).toBe('1.2');
        expect(node.getLevel()).toBe(2);
        expect(typeof node.getLeft()).toBe('number');
        expect(typeof node.getRight()).toBe('number');
    });

    it('testMagicCallSetterThrowsForReadonlyProperties', async () => {
        await seed([['Test', '1']]);
        const node = await byName('Test');

        expect(() => methods(node).setPath('1.2')).toThrow(Error);
        expect(() => methods(node).setLeft(1.0)).toThrow(Error);
        expect(() => methods(node).setRight(2.0)).toThrow(Error);
        expect(() => methods(node).setLevel(2)).toThrow(Error);
    });

    it('testMagicSetDelegatesToParentForNonTreeProperties', () => {
        const node = new NodeWithParentMagic();

        properties(node).dynamicAttr = 'Dynamic Value';

        expect(properties(node).dynamicAttr).toBe('Dynamic Value');
    });

    it('testMagicGetDelegatesToParentForNonTreeProperties', () => {
        const node = new NodeWithParentMagic();

        properties(node).dynamicAttr = 'Test Value';

        expect(properties(node).dynamicAttr).toBe('Test Value');
    });

    it('testMagicIssetDelegatesToParentForNonTreeProperties', () => {
        const node = new NodeWithParentMagic();

        expect('dynamicAttr' in node).toBe(false);

        properties(node).dynamicAttr = 'Value';

        expect('dynamicAttr' in node).toBe(true);
    });

    it('testMagicCallDelegatesToParentForNonTreeMethods', () => {
        const node = new NodeWithParentMagic();

        node.setDynamicProperty('myKey', 'Call Value');

        expect(node.getDynamicProperty('myKey')).toBe('Call Value');
    });

    it('testTreeHelperCalculatesCorrectValues', () => {
        const matrix = TreeHelper.convert('1');

        expect(TreeHelper.getLeft(matrix)).toBe(1);
        expect(TreeHelper.getRight(matrix)).toBe(2);
        expect(TreeHelper.getLevel('1')).toBe(1);
    });

    it('testTreeHelperDeepPath', () => {
        const matrix = TreeHelper.convert('1.2.3');

        expect(TreeHelper.getLevel('1.2.3')).toBe(3);
        expect(TreeHelper.getLeft(matrix)).toBeLessThan(TreeHelper.getRight(matrix));
    });

    it('testIsRootForLevel1', async () => {
        await seed([['Root', '1']]);

        expect((await byName('Root')).isRoot()).toBe(true);
    });

    it('testIsRootForLevel2', async () => {
        await seed([['Root', '1'], ['Child', '1.1']]);

        expect((await byName('Child')).isRoot()).toBe(false);
    });

    it('testSaveAndLoadNode', async () => {
        await seed([['Test Node', '1.2']]);
        const loaded = await byName('Test Node');

        expect(loaded).not.toBeNull();
        expect(loaded.getName()).toBe('Test Node');
        expect(loaded.getPath()).toBe('1.2');
        expect(loaded.getLevel()).toBe(2);
    });

    it('testSaveMultipleNodes', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2']]);

        expect((await ordered()).map((node) => node.getName())).toEqual(['Root', 'Child 1', 'Child 2']);
    });

    it('testCanMoveToUnrelatedBranch', async () => {
        await seed([['Root', '1'], ['Branch 1', '1.1'], ['Branch 2', '1.2']]);
        const node = await byName('Branch 1');

        expect(node.canMove('1.2')).toBe(true);
        expect(node.canMove('1.2.1')).toBe(true);
    });

    it('testCannotMoveIntoOwnSubtree', async () => {
        await seed([['Root', '1'], ['Parent', '1.1'], ['Child', '1.1.1']]);
        const node = await byName('Parent');

        expect(node.canMove('1.1')).toBe(false);
        expect(node.canMove('1.1.1')).toBe(false);
        expect(node.canMove('1.1.2')).toBe(false);
    });

    it('testSaveIntoNewRecord', async () => {
        await seed([['Root', '1']]);
        const child = created('Child');

        await child.saveInto(await byName('Root'));

        expect(child.getPath()).toBe('1.1');
        expect(child.getLevel()).toBe(2);
    });

    it('testSaveIntoWithExistingChildren', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1']]);
        const child2 = created('Child 2');

        await child2.saveInto(await byName('Root'));

        expect(child2.getPath()).toBe('1.2');
    });

    it('testSaveIntoWithPathString', async () => {
        await seed([['Root', '1']]);
        const child = created('Child');

        await child.saveInto('1');

        expect(child.getPath()).toBe('1.1');
        expect(child.getLevel()).toBe(2);
    });

    it('testSaveBeforeWithPathString', async () => {
        await seed([['Root', '1'], ['Child 2', '1.2']]);
        const child1 = created('Child 1');

        await child1.saveBefore('1.2');

        expect(child1.getPath()).toBe('1.2');
        expect(await pathOf('Child 2')).toBe('1.3');
    });

    it('testSaveAfterWithPathString', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1']]);
        const child2 = created('Child 2');

        await child2.saveAfter('1.1');

        expect(child2.getPath()).toBe('1.2');
    });

    it('testSaveIntoWithInvalidPathThrows', async () => {
        await seed([['Root', '1']]);

        await expect(created('Child').saveInto('99.99.99')).rejects.toThrow(InvalidItemConfigurationError);
    });

    it('testSaveIntoExistingNodeWithPathString', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2'], ['Other Parent', '2']]);
        const child2 = await byName('Child 2');

        await child2.saveInto('2');
        await child2.refresh();

        expect(child2.getPath()).toBe('2.1');
    });

    it('testSaveBeforeNewRecord', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1']]);
        const child1 = await byName('Child 1');
        const newChild = created('New Child');

        await newChild.saveBefore(child1);

        expect(newChild.getPath()).toBe('1.1');

        await child1.refresh();

        expect(child1.getPath()).toBe('1.2');
    });

    it('testSaveAfterNewRecord', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1']]);
        const child1 = await byName('Child 1');
        const newChild = created('New Child');

        await newChild.saveAfter(child1);

        expect(newChild.getPath()).toBe('1.2');
        expect(child1.getPath()).toBe('1.1');
    });

    it('testSaveAfterWithExistingNextSibling', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2']]);
        const child1 = await byName('Child 1');
        const child2 = await byName('Child 2');
        const newChild = created('New Child');

        await newChild.saveAfter(child1);

        expect(newChild.getPath()).toBe('1.2');

        await child2.refresh();

        expect(child2.getPath()).toBe('1.3');
    });

    it('testSaveWithoutPathCreatesRootNode', async () => {
        const node = created('Auto Root');

        await node.save();

        expect(node.getPath()).toBe('1');
        expect(node.getLevel()).toBe(1);
        expect(node.isRoot()).toBe(true);
    });

    it('testSaveWithoutPathCreatesNextRoot', async () => {
        await seed([['Root 1', '1']]);
        const node = created('Root 2');

        await node.save();

        expect(node.getPath()).toBe('2');
        expect(node.getLevel()).toBe(1);
        expect(node.isRoot()).toBe(true);
    });

    it('testSaveBeforeRootWorks', async () => {
        await seed([['Root', '1']]);
        const root = await byName('Root');
        const node = created('BeforeRoot');

        await node.saveBefore(root);

        expect(node.getPath()).toBe('1');
        expect(node.getLevel()).toBe(1);

        await root.refresh();

        expect(root.getPath()).toBe('2');
    });

    it('testSaveAfterRootWorks', async () => {
        await seed([['Root', '1']]);
        const root = await byName('Root');
        const node = created('AfterRoot');

        await node.saveAfter(root);

        expect(root.getPath()).toBe('1');
        expect(node.getPath()).toBe('2');
        expect(node.getLevel()).toBe(1);
    });

    it('testFullIntegrationScenario', async () => {
        const root = created('Root');

        await root.save();

        expect(root.getPath()).toBe('1');
        expect(root.getLevel()).toBe(1);

        const node2 = created('Node 2');

        await node2.saveInto(root);

        expect(node2.getPath()).toBe('1.1');
        expect(node2.getLevel()).toBe(2);

        const node3 = created('Node 3');

        await node3.saveInto(node2);

        expect(node3.getPath()).toBe('1.1.1');
        expect(node3.getLevel()).toBe(3);

        const node4 = created('Node 4');

        await node4.saveAfter(node2);

        expect(node4.getPath()).toBe('1.2');

        await node4.saveInto(root);
        await node2.refresh();
        await node3.refresh();
        await node4.refresh();

        expect(node2.getPath()).toBe('1.1');
        expect(node3.getPath()).toBe('1.1.1');
        expect(node4.getPath()).toBe('1.2');

        const node5 = created('Node 5');

        await node5.saveBefore(node2);

        expect(node5.getPath()).toBe('1.1');

        await node2.refresh();
        await node3.refresh();
        await node4.refresh();

        expect(node2.getPath()).toBe('1.2');
        expect(node3.getPath()).toBe('1.2.1');
        expect(node4.getPath()).toBe('1.3');
    });

    it('testDeleteNodeClosesGap', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2'], ['Child 3', '1.3']]);

        await (await byName('Child 2')).delete();

        expect(await pathOf('Child 1')).toBe('1.1');
        expect(await pathOf('Child 3')).toBe('1.2');
        expect(await ordered()).toHaveLength(3);
    });

    it('testDeleteNodeWithChildrenClosesGap', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Grandchild', '1.1.1'], ['Child 2', '1.2']]);

        await (await byName('Child 1')).delete();

        expect(await pathOf('Child 2')).toBe('1.1');
        expect((await ordered()).map((node) => node.getName())).toEqual(['Root', 'Child 2']);
    });

    it('testDeleteLastSiblingDoesNotAffectOthers', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2'], ['Child 3', '1.3']]);

        await (await byName('Child 3')).delete();

        expect(await pathOf('Child 1')).toBe('1.1');
        expect(await pathOf('Child 2')).toBe('1.2');
        expect(await ordered()).toHaveLength(3);
    });

    it('testDeleteRootWorks', async () => {
        await seed([['Root', '1'], ['Child', '1.1']]);
        const root = await byName('Root');
        const rootId = root.getId();

        expect(await root.delete()).toBe(2);
        expect(await TreeNode.query().where({ id: rootId }).one()).toBeNull();
    });

    it('testDeleteFirstSiblingShiftsAll', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2'], ['Child 3', '1.3']]);

        await (await byName('Child 1')).delete();

        expect(await pathOf('Child 2')).toBe('1.1');
        expect(await pathOf('Child 3')).toBe('1.2');
    });

    it('testCreateMultipleRoots', async () => {
        const root1 = created('Root 1');
        const root2 = created('Root 2');
        const root3 = created('Root 3');

        await root1.save();
        await root2.save();
        await root3.save();

        expect([root1.getPath(), root2.getPath(), root3.getPath()]).toEqual(['1', '2', '3']);
        expect([root1.isRoot(), root2.isRoot(), root3.isRoot()]).toEqual([true, true, true]);
    });

    it('testMoveNodeBetweenRoots', async () => {
        await seed([['Root 1', '1'], ['Child 1', '1.1'], ['Grandchild', '1.1.1'], ['Root 2', '2']]);
        const child = await byName('Child 1');

        await child.saveInto('2');
        await child.refresh();

        expect(child.getPath()).toBe('2.1');
        expect(child.getLevel()).toBe(2);
        expect(await pathOf('Grandchild')).toBe('2.1.1');
    });

    it('testMoveNodeFromOneRootToAnother', async () => {
        await seed([['Root 1', '1'], ['Child A', '1.1'], ['Root 2', '2'], ['Child B', '2.1']]);
        const childB = await byName('Child B');

        await childB.saveInto('1');
        await childB.refresh();

        expect(childB.getPath()).toBe('1.2');
        expect(await pathOf('Child A')).toBe('1.1');
    });

    it('testSaveNewNodeIntoSecondRoot', async () => {
        await seed([['Root 1', '1'], ['Root 2', '2']]);
        const newChild = created('New Child');

        await newChild.saveInto('2');

        expect(newChild.getPath()).toBe('2.1');
        expect(newChild.getLevel()).toBe(2);
    });

    it('testCanMoveAcrossRoots', async () => {
        await seed([['Root 1', '1'], ['Child', '1.1'], ['Root 2', '2']]);
        const child = await byName('Child');

        expect(child.canMove('2')).toBe(true);
        expect(child.canMove('2.1')).toBe(true);
        expect(child.canMove('1.1')).toBe(false);
        expect(child.canMove('1.1.1')).toBe(false);
    });

    it('testFindMethodReturnsQueryWithNodeContext', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2']]);

        expect((await byPath('1')).relativeQuery()).toBeInstanceOf(ActiveQuery);
    });

    it('testTreeConsistencyAfterMultipleOperations', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['C', '1.3']]);
        const b = await byName('B');
        const a = await byName('A');

        await b.saveBefore(a);

        for (const node of await TreeNode.query().all() as TreeNode[]) {
            expect(node.getLeft() as number).toBeLessThan(node.getRight() as number);
        }

        const children = await (await byPath('1')).relativeQuery().children().all() as TreeNode[];

        for (let index = 0; index < children.length - 1; index++) {
            expect(children[index].getRight() as number).toBeLessThanOrEqual(children[index + 1].getLeft() as number);
        }
    });

    it('testTreeConsistencyAfterDeleteAndInsert', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['C', '1.3']]);

        await (await byName('B')).delete();
        await created('D').saveInto(await byPath('1'));

        expect((await ordered()).map((node) => node.getPath())).toEqual(['1', '1.1', '1.2', '1.3']);
    });

    it('testSaveAfterExistingNodeMovesIt', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['C', '1.3']]);
        const c = await byName('C');

        await c.saveAfter(await byPath('1.1'));
        await c.refresh();

        expect(c.getPath()).toBe('1.2');
        expect(await pathOf('B')).toBe('1.3');
    });

    it('testSaveAfterExistingNodeWhenTargetIsLastSibling', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['C', '1.3']]);
        const a = await byName('A');
        const c = await byPath('1.3');

        await a.saveAfter(c);
        await a.refresh();
        await c.refresh();

        expect(await pathOf('B')).toBe('1.1');
        expect(c.getPath()).toBe('1.2');
        expect(a.getPath()).toBe('1.3');
    });

    it('testSaveAfterExistingNodeWithChildren', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['B1', '1.2.1'], ['C', '1.3']]);
        const b = await byName('B');
        const c = await byPath('1.3');

        await b.saveAfter(c);
        await b.refresh();

        expect(b.getPath()).toBe('1.3');
        expect(await pathOf('B1')).toBe('1.3.1');

        await c.refresh();

        expect(c.getPath()).toBe('1.2');
    });

    it('testMoveIntoWithExistingSiblingsAfterTarget', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['C', '1.3']]);
        const a = await byName('A');

        await seed([['Root2', '2']]);
        await a.saveInto('2');
        await a.refresh();

        expect(a.getPath()).toBe('2.1');
        expect(await pathOf('B')).toBe('1.1');
        expect(await pathOf('C')).toBe('1.2');
    });

    it('testMoveIntoTargetWithExistingChildren', async () => {
        await seed([['Root1', '1'], ['A', '1.1'], ['B', '1.2'], ['Root2', '2'], ['X', '2.1']]);
        const a = await byName('A');

        await a.saveInto('2');
        await a.refresh();

        expect(a.getPath()).toBe('2.2');
        expect(await pathOf('X')).toBe('2.1');
        expect(await pathOf('B')).toBe('1.1');
    });

    it('testMoveIntoBumpsExistingChildrenWhenInsertingInMiddle', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['A1', '1.1.1'], ['A2', '1.1.2'], ['B', '1.2']]);
        const b = await byName('B');

        await b.saveInto('1.1');
        await b.refresh();

        expect(b.getPath()).toBe('1.1.3');
        expect(await pathOf('A1')).toBe('1.1.1');
        expect(await pathOf('A2')).toBe('1.1.2');
    });

    it('testMoveIntoWithDeepTreeBumpsBackCorrectly', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['A1', '1.1.1'], ['A2', '1.1.2'], ['B', '1.2'], ['B1', '1.2.1'], ['Root2', '2']]);
        const a = await byName('A');

        await a.saveInto('2');
        await a.refresh();

        expect(a.getPath()).toBe('2.1');
        expect(await pathOf('A1')).toBe('2.1.1');
        expect(await pathOf('A2')).toBe('2.1.2');
        expect(await pathOf('B')).toBe('1.1');
        expect(await pathOf('B1')).toBe('1.1.1');
    });

    it('testMoveIntoDoesNotBumpSiblingsBeforeMovedNode', async () => {
        await seed([['Root1', '1'], ['A', '1.1'], ['B', '1.2'], ['C', '1.3'], ['Root2', '2']]);
        const b = await byName('B');

        await b.saveInto('2');
        await b.refresh();

        expect(b.getPath()).toBe('2.1');
        expect(await pathOf('A')).toBe('1.1');
        expect(await pathOf('C')).toBe('1.2');
        expect(await pathOf('Root1')).toBe('1');
        expect(await pathOf('Root2')).toBe('2');
    });

    it('testGetNextSiblingsTreesForRoot', async () => {
        await seed([['Root1', '1'], ['Child1', '1.1'], ['Root2', '2'], ['Child2', '2.1'], ['Root3', '3']]);
        const nextRoots = await (await byPath('1')).relativeQuery().siblings().next().includeDescendants().all() as TreeNode[];
        const paths = nextRoots.map((node) => node.getPath());

        expect(paths).toHaveLength(3);
        expect(paths).toEqual(expect.arrayContaining(['2', '2.1', '3']));
    });

    it('testSaveBeforeExistingNodeMovesIt', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['C', '1.3']]);
        const c = await byName('C');
        const b = await byPath('1.2');

        await c.saveBefore(b);
        await c.refresh();

        expect(c.getPath()).toBe('1.2');

        await b.refresh();

        expect(b.getPath()).toBe('1.3');
    });

    it('testSaveBeforeExistingNodeWithChildrenMovesEntireSubtree', async () => {
        await seed([['Root', '1'], ['A', '1.1'], ['B', '1.2'], ['B1', '1.2.1'], ['B2', '1.2.2'], ['C', '1.3']]);
        const b = await byName('B');
        const a = await byPath('1.1');

        await b.saveBefore(a);
        await b.refresh();

        expect(b.getPath()).toBe('1.1');
        expect(await pathOf('B1')).toBe('1.1.1');
        expect(await pathOf('B2')).toBe('1.1.2');

        await a.refresh();

        expect(a.getPath()).toBe('1.2');
        expect(await pathOf('C')).toBe('1.3');
    });

    it('testStandaloneMagicGetReturnsTreeProperties', () => {
        const node = new SimpleNode();

        node.populate('path', '1.2.3');
        node.populate('level', 3);
        node.populate('left', 1.5);
        node.populate('right', 1.6);

        expect(node.tree.get('path')).toBe('1.2.3');
        expect(node.tree.get('level')).toBe(3);
        expect(node.tree.get('left')).toBe(1.5);
        expect(node.tree.get('right')).toBe(1.6);
    });

    it('testStandaloneMagicGetReturnsNullForUnknownProperty', () => {
        expect(new SimpleNode().tree.get('unknownProperty')).toBeNull();
    });

    it('testStandaloneMagicSetThrowsForReadonlyTreeProperties', () => {
        const node = new SimpleNode();

        expect(() => node.tree.populateProperty('path', '1.2.3')).toThrow(Error);
        expect(() => node.tree.populateProperty('left', 1.5)).toThrow(Error);
        expect(() => node.tree.populateProperty('right', 1.6)).toThrow(Error);
        expect(() => node.tree.populateProperty('level', 3)).toThrow(Error);
    });

    it('testStandaloneMagicSetTriggersWarningForUnknownProperty', () => {
        expect(new SimpleNode().tree.populateProperty('unknownProperty', 'value')).toBe(false);
    });

    it('testStandaloneMagicIssetReturnsTrueForSetProperties', () => {
        const node = new SimpleNode();

        expect(node.tree.get('path')).toBeNull();
        expect(node.tree.get('level')).toBeNull();

        node.populate('path', '1.2');
        node.populate('level', 2);

        expect(node.tree.get('path')).not.toBeNull();
        expect(node.tree.get('level')).not.toBeNull();
    });

    it('testStandaloneMagicIssetReturnsFalseForUnknownProperty', () => {
        expect(new SimpleNode().tree.isProperty('unknownProperty')).toBe(false);
    });

    it('testStandaloneMagicCallGetterWorks', () => {
        const node = new SimpleNode();

        node.populate('path', '1.2');
        node.populate('level', 2);

        expect(node.tree.call('getPath')?.()).toBe('1.2');
        expect(node.tree.call('getLevel')?.()).toBe(2);
    });

    it('testStandaloneMagicCallSetterThrowsForReadonlyProperties', () => {
        const node = new SimpleNode();

        expect(() => node.tree.call('setPath')?.('1.2')).toThrow(Error);
        expect(() => node.tree.call('setLeft')?.(1.0)).toThrow(Error);
        expect(() => node.tree.call('setRight')?.(2.0)).toThrow(Error);
        expect(() => node.tree.call('setLevel')?.(2)).toThrow(Error);
    });

    it('testStandaloneMagicCallThrowsForUnknownMethod', () => {
        expect(new SimpleNode().tree.call('unknownMethod')).toBeNull();
    });

    it('testSetMethodThrowsForTreeProperties', async () => {
        await seed([['Test', '1']]);
        const node = await byName('Test');

        expect(() => node.set('left', 1.5)).toThrow(Error);
        expect(() => node.set('right', 2.5)).toThrow(Error);
        expect(() => node.set('level', 5)).toThrow(Error);
        expect(() => node.set('path', '1.2.3')).toThrow(Error);
    });

    it('testProtectHazeltreeAllowsWriteWhenDisabled', async () => {
        await seed([['Test', '1']]);
        const node = await byName('Test');

        node.protectHazeltree(false);
        properties(node).left = 99.0;
        properties(node).right = 100.0;
        properties(node).level = 42;
        properties(node).path = '9.9.9';

        expect(properties(node).left).toBe(99);
        expect(properties(node).right).toBe(100);
        expect(properties(node).level).toBe(42);
        expect(properties(node).path).toBe('9.9.9');

        node.protectHazeltree(true);

        expect(() => { properties(node).left = 1.0; }).toThrow(Error);
    });

    it('testGetSubtreeDepthNoChildren', async () => {
        await seed([['Root', '1']]);

        expect(await (await byName('Root')).getSubtreeDepth()).toBe(0);
    });

    it('testGetSubtreeDepthOneLevel', async () => {
        await seed([['Root', '1'], ['Child 1', '1.1'], ['Child 2', '1.2']]);

        expect(await (await byName('Root')).getSubtreeDepth()).toBe(1);
    });

    it('testGetSubtreeDepthTwoLevels', async () => {
        await seed([['Root', '1'], ['Child', '1.1'], ['Grandchild', '1.1.1']]);

        expect(await (await byName('Root')).getSubtreeDepth()).toBe(2);
    });

    it('testGetSubtreeDepthFromMiddleNode', async () => {
        await seed([['Root', '1'], ['Child', '1.1'], ['Grandchild 1', '1.1.1'], ['Grandchild 2', '1.1.2'], ['Great-grandchild', '1.1.1.1']]);

        expect(await (await byName('Child')).getSubtreeDepth()).toBe(2);
    });

    it('testGetMaxLevelIfMoveBefore', async () => {
        await seed([['Root', '1'], ['Source', '2'], ['Source Child', '2.1']]);

        expect(await (await byName('Source')).getMaxLevelIfMoveBefore(await byName('Root'))).toBe(2);
    });

    it('testGetMaxLevelIfMoveAfter', async () => {
        await seed([['Root', '1'], ['Source', '2'], ['Source Child', '2.1']]);

        expect(await (await byName('Source')).getMaxLevelIfMoveAfter(await byName('Root'))).toBe(2);
    });

    it('testGetMaxLevelIfMoveInto', async () => {
        await seed([['Root', '1'], ['Source', '2'], ['Source Child', '2.1']]);

        expect(await (await byName('Source')).getMaxLevelIfMoveInto(await byName('Root'))).toBe(3);
    });

    it('testWouldExceedMaxLevelReturnsFalse', async () => {
        await seed([['Root', '1'], ['Source', '2'], ['Source Child', '2.1']]);
        const root = await byName('Root');
        const source = await byName('Source');

        expect(await source.wouldExceedMaxLevel(root, 'into', 5)).toBe(false);
        expect(await source.wouldExceedMaxLevel(root, 'before', 5)).toBe(false);
        expect(await source.wouldExceedMaxLevel(root, 'after', 5)).toBe(false);
    });

    it('testWouldExceedMaxLevelReturnsTrue', async () => {
        await seed([['Root', '1'], ['Source', '2'], ['Source Child', '2.1']]);

        expect(await (await byName('Source')).wouldExceedMaxLevel(await byName('Root'), 'into', 2)).toBe(true);
    });

    it('testWouldExceedMaxLevelExactBoundary', async () => {
        await seed([['Root', '1'], ['Source', '2'], ['Source Child', '2.1']]);

        expect(await (await byName('Source')).wouldExceedMaxLevel(await byName('Root'), 'into', 3)).toBe(false);
    });

    it('testWouldExceedMaxLevelInvalidModeThrows', async () => {
        await seed([['Root', '1'], ['Source', '2']]);

        await expect((await byName('Source')).wouldExceedMaxLevel(await byName('Root'), 'invalid', 5)).rejects.toThrow(InvalidArgumentError);
    });

    it.each(['double', 'decimal'])('writes in a tree what the PHP writes, step by step, the bounds in a %s', async (kind) => {
        const measure = await fixture<IMeasure>('php-hazeltree-write.json');
        const { table, bounds } = measure.tables[kind];
        const rowsSql = measure.rows.replace('%s', table);

        TreeNode.table = table;

        try {
            for (const [name, scenario] of Object.entries(measure.scenarios)) {
                for (const sql of treeNodesTable(table, bounds)) {
                    await connection.createCommand(sql).execute();
                }

                connection.getSchema().refresh();

                expect({ [name]: await playScenario(connection, scenario, rowsSql) }).toEqual({ [name]: measure.results[kind][name].map(expectedRecord) });
            }

            expect(Object.keys(measure.scenarios)).toHaveLength(51);
        } finally {
            await connection.createCommand(treeNodesTable(table, bounds)[0]).execute();
        }
    }, REPLAY_TIMEOUT);
});
