/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { SortDirection } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '../src/connection-provider';
import { dbDescribe, testConnection, type TestConnection } from './support/database-helper';
import { TreeNode, treeNodesTable } from './support/hazeltree/tree-models';

const TABLE = '{{%nodeArHazeltreeContributorNodes}}';

const WORKFLOW_TIMEOUT = 120_000;

/**
 * `HazeltreeTrait/ContributorIntegrationCest` of blackcube/active-record, case for case, on a real database: a
 * contributor builds a site — a home page and its sections, a blog, a catalog — then moves pages, reorders them and
 * deletes sections, and the tree is checked after each stage. The table is created again before each case.
 */
dbDescribe('ContributorIntegrationCest', () => {
    let connection: TestConnection;

    const createNode = (name: string): TreeNode => {
        const node = new TreeNode();

        node.setName(name);

        return node;
    };

    const byName = async (name: string): Promise<TreeNode | null> => await TreeNode.query().where({ name }).one();

    const named = async (name: string): Promise<TreeNode> => await byName(name) as TreeNode;

    const names = (nodes: TreeNode[]): string[] => nodes.map((node) => node.getName());

    const children = async (node: TreeNode): Promise<TreeNode[]> => await node.relativeQuery().children().all() as TreeNode[];

    const roots = async (): Promise<TreeNode[]> => await TreeNode.query().roots().all() as TreeNode[];

    /**
     * Siblings do not overlap; two that follow each other touch, the right bound of one is the left of the next.
     */
    const assertNoOverlap = (siblings: TreeNode[]): void => {
        for (let first = 0; first < siblings.length; first++) {
            for (let second = first + 1; second < siblings.length; second++) {
                const a = siblings[first];
                const b = siblings[second];
                const isApart = (a.getRight() as number) <= (b.getLeft() as number) || (b.getRight() as number) <= (a.getLeft() as number);

                expect(isApart).toBe(true);
            }
        }
    };

    /**
     * The tree holds: each node is between its bounds, its descendants are inside them, its children do not overlap.
     */
    const assertTreeIntegrity = async (): Promise<void> => {
        const allNodes = await TreeNode.query().orderBy({ left: SortDirection.ASC }).all() as TreeNode[];

        for (const node of allNodes) {
            expect(node.getLeft() as number).toBeLessThan(node.getRight() as number);

            for (const descendant of await node.relativeQuery().children().includeDescendants().all() as TreeNode[]) {
                expect(descendant.getLeft() as number).toBeGreaterThan(node.getLeft() as number);
                expect(descendant.getRight() as number).toBeLessThan(node.getRight() as number);
            }
        }

        assertNoOverlap(await roots());

        for (const node of allNodes) {
            assertNoOverlap(await children(node));
        }
    };

    beforeAll(() => {
        connection = testConnection();
        ConnectionProvider.set(connection);
        TreeNode.table = TABLE;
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

    it('testCompleteContributorWorkflow', async () => {
        const homepage = createNode('Homepage');

        await homepage.save();

        expect(homepage.getPath()).toBe('1');
        expect(homepage.getLevel()).toBe(1);

        const blog = createNode('Blog');

        await blog.save();

        expect(blog.getPath()).toBe('2');

        const products = createNode('Products');

        await products.save();

        expect(products.getPath()).toBe('3');
        expect(await roots()).toHaveLength(3);

        const about = createNode('About Us');

        expect(await about.saveInto(homepage)).toBe(true);
        expect(about.getPath()).toBe('1.1');
        expect(about.getLevel()).toBe(2);

        let services = createNode('Services');

        expect(await services.saveInto(homepage)).toBe(true);
        expect(services.getPath()).toBe('1.2');

        const contact = createNode('Contact');

        expect(await contact.saveInto(homepage)).toBe(true);
        expect(contact.getPath()).toBe('1.3');

        let webDev = createNode('Web Development');

        expect(await webDev.saveInto(services)).toBe(true);
        expect(webDev.getPath()).toBe('1.2.1');

        const mobileDev = createNode('Mobile Development');

        expect(await mobileDev.saveInto(services)).toBe(true);
        expect(mobileDev.getPath()).toBe('1.2.2');

        let consulting = createNode('Consulting');

        expect(await consulting.saveInto(services)).toBe(true);
        expect(consulting.getPath()).toBe('1.2.3');
        expect(names(await children(homepage))).toEqual(['About Us', 'Services', 'Contact']);
        expect(await children(services)).toHaveLength(3);

        const techCategory = createNode('Technology');
        let lifestyleCategory = createNode('Lifestyle');

        expect(await techCategory.saveInto(blog)).toBe(true);
        expect(await lifestyleCategory.saveInto(blog)).toBe(true);
        expect(await createNode('News').saveInto(blog)).toBe(true);
        expect(await createNode('Introduction to PHP 8.3').saveInto(techCategory)).toBe(true);
        expect(await createNode('Understanding Nested Sets').saveInto(techCategory)).toBe(true);
        expect(await createNode('Yii3 Framework Guide').saveInto(techCategory)).toBe(true);
        expect(await createNode('Work-Life Balance Tips').saveInto(lifestyleCategory)).toBe(true);
        expect(await createNode('Remote Work Best Practices').saveInto(lifestyleCategory)).toBe(true);
        expect(await children(blog)).toHaveLength(3);
        expect(await blog.relativeQuery().children().includeDescendants().all()).toHaveLength(8);

        let electronics = createNode('Electronics');
        let phones = createNode('Phones');
        const laptops = createNode('Laptops');
        let iphone = createNode('iPhone 15');

        expect(await electronics.saveInto(products)).toBe(true);
        expect(await createNode('Clothing').saveInto(products)).toBe(true);
        expect(await phones.saveInto(electronics)).toBe(true);
        expect(await laptops.saveInto(electronics)).toBe(true);
        expect(await iphone.saveInto(phones)).toBe(true);
        expect(await createNode('Samsung Galaxy').saveInto(phones)).toBe(true);
        expect(await createNode('MacBook Pro').saveInto(laptops)).toBe(true);

        await assertTreeIntegrity();

        let ancestorNames = names(await iphone.relativeQuery().parent().includeAncestors().all() as TreeNode[]);

        expect(ancestorNames).toHaveLength(3);
        expect(ancestorNames).toEqual(expect.arrayContaining(['Products', 'Electronics', 'Phones']));

        const siblingNames = names(await techCategory.relativeQuery().siblings().all() as TreeNode[]);

        expect(siblingNames).toHaveLength(2);
        expect(siblingNames).toEqual(expect.arrayContaining(['Lifestyle', 'News']));
        expect((await techCategory.relativeQuery().siblings().next().one() as TreeNode | null)?.getName()).toBe('Lifestyle');
        expect((await lifestyleCategory.relativeQuery().siblings().previous().one() as TreeNode | null)?.getName()).toBe('Technology');

        const article5 = await named('Remote Work Best Practices');

        expect(await article5.saveInto(techCategory)).toBe(true);

        await article5.refresh();

        expect(article5.getPath()?.startsWith('2.1.')).toBe(true);
        expect(await children(techCategory)).toHaveLength(4);

        await lifestyleCategory.refresh();

        expect(await children(lifestyleCategory)).toHaveLength(1);

        await assertTreeIntegrity();

        consulting = await named('Consulting');
        webDev = await named('Web Development');

        expect(await consulting.saveBefore(webDev)).toBe(true);

        await services.refresh();

        expect(names(await children(services))).toEqual(['Consulting', 'Web Development', 'Mobile Development']);

        await assertTreeIntegrity();

        webDev = await named('Web Development');

        expect(await createNode('UI/UX Design').saveAfter(webDev)).toBe(true);

        await services.refresh();

        expect(names(await children(services))).toEqual(['Consulting', 'Web Development', 'UI/UX Design', 'Mobile Development']);

        await assertTreeIntegrity();

        const techProducts = createNode('Tech Products');

        await techProducts.saveInto(products);
        electronics = await named('Electronics');

        expect(await electronics.saveInto(techProducts)).toBe(true);

        await electronics.refresh();
        phones = await named('Phones');
        iphone = await named('iPhone 15');

        expect(electronics.getLevel()).toBe(3);
        expect(phones.getLevel()).toBe(4);
        expect(iphone.getLevel()).toBe(5);

        ancestorNames = names(await iphone.relativeQuery().parent().includeAncestors().all() as TreeNode[]);

        expect(ancestorNames).toEqual(expect.arrayContaining(['Tech Products', 'Electronics', 'Phones', 'Products']));

        await assertTreeIntegrity();

        const newsCategory = await byName('News');

        expect(newsCategory).not.toBeNull();

        await newsCategory?.delete();

        expect(await byName('News')).toBeNull();

        await blog.refresh();

        expect(await children(blog)).toHaveLength(2);

        await assertTreeIntegrity();
        await (await named('Phones')).delete();

        expect(await byName('iPhone 15')).toBeNull();
        expect(await byName('Samsung Galaxy')).toBeNull();

        const remainingElectronics = await byName('Electronics');

        expect(remainingElectronics).not.toBeNull();
        expect(names(await children(remainingElectronics as TreeNode))).toEqual(['Laptops']);

        await assertTreeIntegrity();

        lifestyleCategory = await named('Lifestyle');

        for (const article of await children(lifestyleCategory)) {
            await techCategory.refresh();
            await article.saveInto(techCategory);
        }

        await lifestyleCategory.refresh();
        await lifestyleCategory.delete();
        await techCategory.refresh();

        expect(await children(techCategory)).toHaveLength(5);

        await assertTreeIntegrity();

        expect(Number(await TreeNode.query().count())).toBeGreaterThan(15);
        expect(names(await roots())).toEqual(['Homepage', 'Blog', 'Products']);

        const reloadedHomepage = await named('Homepage');

        expect((await reloadedHomepage.relativeQuery().children().includeDescendants().includeSelf().all()).length).toBeGreaterThan(5);
        expect(names(await services.relativeQuery().children().reverse().all() as TreeNode[])).toEqual(['Mobile Development', 'UI/UX Design', 'Web Development', 'Consulting']);

        await assertTreeIntegrity();

        const movedAbout = await named('About Us');
        const aboutOldPath = movedAbout.getPath();

        await movedAbout.saveBefore(reloadedHomepage);
        await movedAbout.refresh();
        await reloadedHomepage.refresh();

        expect(movedAbout.getLevel()).toBe(1);
        expect(movedAbout.getPath()).not.toBe(aboutOldPath);

        services = await named('Services');
        webDev = await named('Web Development');

        expect(services.canMove(webDev.getPath() as string)).toBe(false);
        expect(movedAbout.canMove(blog.getPath() as string)).toBe(true);

        await assertTreeIntegrity();
    }, WORKFLOW_TIMEOUT);

    it('testDeepTreeStructure', async () => {
        const root = createNode('Level 1');

        await root.save();

        let parent = root;

        for (let level = 2; level <= 10; level++) {
            const node = createNode(`Level ${level}`);

            await node.saveInto(parent);
            parent = node;
        }

        const deepestNode = await named('Level 10');

        expect(deepestNode.getLevel()).toBe(10);
        expect(await deepestNode.relativeQuery().parent().includeAncestors().all()).toHaveLength(9);

        const level5 = await named('Level 5');

        await level5.saveInto(root);
        await level5.refresh();

        expect(level5.getLevel()).toBe(2);

        await deepestNode.refresh();

        expect(deepestNode.getLevel()).toBe(7);

        await assertTreeIntegrity();
    }, WORKFLOW_TIMEOUT);

    it('testMultipleOperationsSequence', async () => {
        const root = createNode('Root');

        await root.save();

        for (let first = 1; first <= 5; first++) {
            const child = createNode(`Child ${first}`);

            await child.saveInto(root);

            for (let second = 1; second <= 3; second++) {
                await createNode(`Child ${first} - Sub ${second}`).saveInto(child);
            }
        }

        await (await named('Child 1')).saveAfter(await named('Child 5'));
        await (await named('Child 3')).saveBefore(await named('Child 2'));
        await (await named('Child 4')).delete();
        await root.refresh();

        const rootChildren = await children(root);

        expect(names(rootChildren)).toEqual(['Child 3', 'Child 2', 'Child 5', 'Child 1']);

        for (const child of rootChildren) {
            expect(await children(child)).toHaveLength(3);
        }

        await assertTreeIntegrity();
    }, WORKFLOW_TIMEOUT);

    it('testSpecialCharactersInNames', async () => {
        const root = createNode('Root <test>');

        await root.save();
        await createNode("Child with 'quotes'").saveInto(root);
        await createNode('Child with "double quotes"').saveInto(root);
        await createNode('Child with émojis').saveInto(root);
        await createNode('Child/with/slashes').saveInto(root);

        expect(await children(root)).toHaveLength(4);
        expect(await byName("Child with 'quotes'")).not.toBeNull();

        await assertTreeIntegrity();
    });
});
