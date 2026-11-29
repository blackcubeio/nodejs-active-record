/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AbstractElasticActiveRecord } from '../../../src/abstract-elastic-active-record';
import { AbstractElasticQuery } from '../../../src/abstract-elastic-query';
import type { IModelSource } from '../../../src/active-query';

/**
 * The properties of a model that TypeScript does not know: its elastic properties, read and written by their name.
 */
export function properties(model: object): Record<string, unknown> {
    return model as Record<string, unknown>;
}

/**
 * The methods of a model that TypeScript does not know: the getters and the setters of its elastic properties.
 */
export function methods(model: object): Record<string, (...values: unknown[]) => unknown> {
    return model as Record<string, (...values: unknown[]) => unknown>;
}

/**
 * Test query of the elastic test models: scopes, qualified columns, formulae, and elastic properties where a column
 * is expected.
 */
export class TestModelQuery<TModel extends AbstractElasticActiveRecord = AbstractElasticActiveRecord> extends AbstractElasticQuery<TModel> {
    static create<TModel extends AbstractElasticActiveRecord>(modelClass: IModelSource<TModel>): TestModelQuery<TModel> {
        return new this<TModel>(modelClass);
    }
}

/**
 * Test model with elastic properties. Each suite gives it a table of its own.
 */
export class TestModel extends AbstractElasticActiveRecord {
    static table = '{{%testModels}}';

    protected id?: number;

    protected title = '';

    static override query<TModel extends AbstractElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): TestModelQuery<TModel> {
        return TestModelQuery.create(modelClass ?? this);
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getTitle(): string {
        return this.title;
    }

    setTitle(title: string): void {
        this.title = title;
    }

    override tableName(): string {
        return (this.constructor as typeof TestModel).table;
    }
}

/**
 * Test model with labels, hints and placeholders of its own: they come before the ones of the schema.
 */
export class TestModelWithLabels extends TestModel {
    getPropertyHints(): Record<string, string> {
        return { subject: 'Model-defined hint' };
    }

    getPropertyLabels(): Record<string, string> {
        return { subject: 'Model-defined label' };
    }

    getPropertyPlaceholders(): Record<string, string> {
        return { subject: 'Model-defined placeholder' };
    }
}

/**
 * Test model with a getter, a setter and a method of its own for names the schema does not have: what is not an
 * elastic property goes on to the model.
 */
export class TestModelWithMagicParent extends TestModel {
    protected kept: unknown = null;

    getMagicTest(): string {
        return 'magic_Test';
    }

    getUnknownProperty(): unknown {
        return this.kept;
    }

    setUnknownProperty(value: unknown): void {
        this.kept = value;
    }
}

/**
 * Article model, with a JSON column of its own name: `_data`.
 */
export class Article extends AbstractElasticActiveRecord {
    static table = '{{%articles}}';

    protected id?: number;

    protected title = '';

    static override query<TModel extends AbstractElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): TestModelQuery<TModel> {
        return TestModelQuery.create(modelClass ?? this);
    }

    override elasticColumn(): string {
        return '_data';
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getTitle(): string {
        return this.title;
    }

    setTitle(title: string): void {
        this.title = title;
    }

    override tableName(): string {
        return (this.constructor as typeof Article).table;
    }
}

/**
 * Product model, with a JSON column and a schema column of their own names: `data` and `sid`.
 */
export class Product extends AbstractElasticActiveRecord {
    static table = '{{%products}}';

    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): TestModelQuery<TModel> {
        return TestModelQuery.create(modelClass ?? this);
    }

    override elasticColumn(): string {
        return 'data';
    }

    override elasticSchemaColumn(): string {
        return 'sid';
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
        return (this.constructor as typeof Product).table;
    }
}

/**
 * Tag model, with the default names of the two columns.
 */
export class Tag extends AbstractElasticActiveRecord {
    static table = '{{%tags}}';

    protected id?: number;

    protected name = '';

    static override query<TModel extends AbstractElasticActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): TestModelQuery<TModel> {
        return TestModelQuery.create(modelClass ?? this);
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
        return (this.constructor as typeof Tag).table;
    }
}

const MOCK_PROPERTIES = ['mockLeft', 'mockRight', 'mockLevel'];

/**
 * Test model that combines the elastic properties with other properties read and written by their name, as a tree
 * model does: its own properties first, the elastic ones after.
 */
export class CombinedTraitsModel extends AbstractElasticActiveRecord {
    static table = '{{%combinedModels}}';

    protected id?: number;

    protected name = '';

    protected mock: Record<string, number | null> = { mockLeft: null, mockRight: null, mockLevel: null };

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
        return (this.constructor as typeof CombinedTraitsModel).table;
    }

    protected override magicGet(name: string): unknown {
        const property = `${name.charAt(3).toLowerCase()}${name.slice(4)}`;
        let value: unknown;

        if (MOCK_PROPERTIES.includes(name) === true) {
            value = this.mock[name];
        } else if (name.startsWith('get') === true && MOCK_PROPERTIES.includes(property) === true) {
            value = (): number | null => this.mock[property];
        } else if (name.startsWith('set') === true && MOCK_PROPERTIES.includes(property) === true) {
            value = (given: unknown = null): void => {
                this.mock[property] = given === null ? null : Number(given);
            };
        } else if (name === 'isLeaf') {
            value = (): boolean => Number(this.mock.mockRight) - Number(this.mock.mockLeft) === 1;
        } else {
            value = super.magicGet(name);
        }

        return value;
    }

    protected override magicIsset(name: string): boolean {
        return MOCK_PROPERTIES.includes(name) === true ? this.mock[name] !== null : super.magicIsset(name);
    }

    protected override magicSet(name: string, value: unknown): boolean {
        let isSet = true;

        if (MOCK_PROPERTIES.includes(name) === true) {
            this.mock[name] = value === null ? null : Number(value);
        } else {
            isSet = super.magicSet(name, value);
        }

        return isSet;
    }
}
