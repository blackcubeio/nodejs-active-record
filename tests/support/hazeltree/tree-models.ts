/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { Connection } from '@blackcube/nodejs-query';
import { AbstractHazeltreeActiveRecord } from '../../../src/abstract-hazeltree-active-record';
import { AbstractHazeltreeQuery } from '../../../src/abstract-hazeltree-query';
import type { IModelSource } from '../../../src/active-query';
import type { AbstractActiveRecord } from '../../../src/active-record';
import { Hazeltree, type IHazeltreeRecord } from '../../../src/hazeltree/hazeltree';
import type { IHazeltreeColumns } from '../../../src/hazeltree/hazeltree.interfaces';
import { TreeHelper } from '../../../src/hazeltree/helpers/tree-helper';

/**
 * The statements that drop and create a table of tree nodes, as the migration of the Cests creates it
 * (`tests/Support/Hazeltree/Migrations/M241205120000CreateTreeNodes.php`).
 *
 * @param bounds the type of the two bounds: `DOUBLE` as the Cests have it, `DECIMAL(25,22)` as the applications do
 */
export function treeNodesTable(table: string, bounds = 'DOUBLE'): string[] {
    return [
        `DROP TABLE IF EXISTS ${table}`,
        `CREATE TABLE ${table} ([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NOT NULL, [[path]] VARCHAR(255) NOT NULL UNIQUE, [[left]] ${bounds} NOT NULL, [[right]] ${bounds} NOT NULL, [[level]] INT NOT NULL)`,
    ];
}

/**
 * Test query of the tree nodes: scopes, qualified columns, and the navigation in the tree.
 */
export class TreeNodeQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractHazeltreeQuery<TModel> {
    static create<TModel extends AbstractActiveRecord>(modelClass: IModelSource<TModel>): TreeNodeQuery<TModel> {
        return new this<TModel>(modelClass);
    }
}

/**
 * Test model that is a node of a tree. Each suite gives it a table of its own.
 */
export class TreeNode extends AbstractHazeltreeActiveRecord {
    static table = '{{%treeNodes}}';

    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): TreeNodeQuery<TModel> {
        return TreeNodeQuery.create(modelClass ?? this);
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getName(): string {
        return this.name;
    }

    setName(name: string): void {
        this.name = name;
    }

    override tableName(): string {
        return (this.constructor as typeof TreeNode).table;
    }
}

/**
 * Test node with a getter, a setter and two methods of its own for names the tree does not have: what is not a tree
 * property goes on to the model.
 */
export class NodeWithParentMagic extends TreeNode {
    private kept: Map<string, unknown> = new Map<string, unknown>();

    getDynamicAttr(): unknown {
        return this.kept.get('dynamicAttr') ?? null;
    }

    getDynamicProperty(key: string): unknown {
        return this.kept.get(key) ?? null;
    }

    setDynamicAttr(value: unknown): void {
        this.kept.set('dynamicAttr', value);
    }

    setDynamicProperty(key: string, value: unknown): void {
        this.kept.set(key, value);
    }
}

/**
 * The place in a tree of something that is not a model: only the names of the four columns are asked of it. It stands
 * for `SimpleNode` of the Cests, which uses `BaseHazeltreeTrait` without `ActiveRecord`.
 */
export class SimpleNode implements IHazeltreeColumns {
    // The tree reads nothing else of its holder until it writes in the table.
    readonly tree: Hazeltree = new Hazeltree(this as unknown as IHazeltreeRecord);

    leftColumn(): string {
        return 'left';
    }

    levelColumn(): string {
        return 'level';
    }

    pathColumn(): string {
        return 'path';
    }

    /**
     * Set a tree property as a model does when it reads a row: with its protection lifted.
     */
    populate(name: string, value: unknown): void {
        this.tree.protectInternal(false);
        this.tree.populateProperty(name, value);
        this.tree.protectInternal(true);
    }

    rightColumn(): string {
        return 'right';
    }
}

/**
 * Writes tree nodes straight in the table, as `TreeNodeFactory` of the Cests does: the bounds and the level are
 * computed from the path by `TreeHelper`, unless they are given.
 */
export class TreeNodeFactory {
    constructor(private readonly connection: Connection) {
    }

    /**
     * Insert a node by its name and its path, as `1.2.3`.
     */
    async insert(name: string, path: string, left: number | null = null, right: number | null = null, level: number | null = null): Promise<void> {
        const matrix = TreeHelper.convert(path);
        const command = await this.connection.createCommand().insert(TreeNode.table, {
            name,
            path,
            left: left ?? TreeHelper.getLeft(matrix),
            right: right ?? TreeHelper.getRight(matrix),
            level: level ?? TreeHelper.getLevel(path),
        });

        await command.execute();
    }
}
