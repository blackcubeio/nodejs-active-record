/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { Connection } from '@blackcube/query';
import { AbstractHazeltreeActiveRecord } from '../../../src/abstract-hazeltree-active-record';
import { AbstractHazeltreeQuery } from '../../../src/abstract-hazeltree-query';
import type { IModelSource } from '../../../src/active-query';
import type { AbstractActiveRecord } from '../../../src/active-record';
import { TreeHelper } from '../../../src/hazeltree/helpers/tree-helper';

/**
 * The statements that drop and create a table of tree nodes, as the migration of the Cests creates it
 * (`tests/Support/Hazeltree/Migrations/M241205120000CreateTreeNodes.php`).
 */
export function treeNodesTable(table: string): string[] {
    return [
        `DROP TABLE IF EXISTS ${table}`,
        `CREATE TABLE ${table} ([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NOT NULL, [[path]] VARCHAR(255) NOT NULL UNIQUE, [[left]] DOUBLE NOT NULL, [[right]] DOUBLE NOT NULL, [[level]] INT NOT NULL)`,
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
 * Writes tree nodes straight in the table, as `TreeNodeFactory` of the Cests does: the bounds and the level are
 * computed from the path by `TreeHelper`.
 */
export class TreeNodeFactory {
    constructor(private readonly connection: Connection) {
    }

    /**
     * Insert a node by its name and its path, as `1.2.3`.
     */
    async insert(name: string, path: string): Promise<void> {
        const matrix = TreeHelper.convert(path);
        const command = await this.connection.createCommand().insert(TreeNode.table, {
            name,
            path,
            left: TreeHelper.getLeft(matrix),
            right: TreeHelper.getRight(matrix),
            level: TreeHelper.getLevel(path),
        });

        await command.execute();
    }
}
