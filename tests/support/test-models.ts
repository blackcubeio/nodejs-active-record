/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { AbstractScopableQuery } from '../../src/abstract-scopable-query';
import type { IModelSource } from '../../src/active-query';
import { type AbstractActiveRecord, ActiveRecord } from '../../src/active-record';
import { TestActiveScope, TestLanguageScope } from './test-scopes';

/**
 * Test query with scopes, qualified columns and formulae. Each scope a test calls has its method.
 */
export class TestScopableQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractScopableQuery<TModel> {
    static create<TModel extends AbstractActiveRecord>(modelClass: IModelSource<TModel>): TestScopableQuery<TModel> {
        return new this<TModel>(modelClass);
    }

    active(parameters: { active?: boolean } = {}): this {
        return this.scope('active', parameters);
    }

    atDate(parameters: { date?: string } = {}): this {
        return this.scope('atDate', parameters);
    }

    available(): this {
        return this.scope('available');
    }

    language(parameters: { languageId?: string } = {}): this {
        return this.scope('language', parameters);
    }

    withState(parameters: { key?: string; val?: unknown } = {}): this {
        return this.scope('withState', parameters);
    }
}

/**
 * Test query with its scopes added when it is created (example of the documentation: `ProductQuery`).
 */
export class TestPreloadedQuery<TModel extends AbstractActiveRecord = AbstractActiveRecord> extends AbstractScopableQuery<TModel> {
    static create<TModel extends AbstractActiveRecord>(modelClass: IModelSource<TModel>): TestPreloadedQuery<TModel> {
        return new this<TModel>(modelClass).addScope(TestActiveScope).addScope(TestLanguageScope);
    }

    active(parameters: { active?: boolean } = {}): this {
        return this.scope('active', parameters);
    }

    language(parameters: { languageId?: string } = {}): this {
        return this.scope('language', parameters);
    }
}

/**
 * Test model with the `active` and `languageId` columns. Each suite gives it a table of its own.
 */
export class TestModel extends ActiveRecord {
    static table = '{{%testModels}}';

    protected id?: number;

    protected title = '';

    protected active = 1;

    protected languageId: string | null = null;

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): TestScopableQuery<TModel> {
        return TestScopableQuery.create(modelClass ?? this);
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getLanguageId(): string | null {
        return this.languageId;
    }

    getTitle(): string {
        return this.title;
    }

    isActive(): boolean {
        return Boolean(this.active);
    }

    setActive(active: boolean): void {
        this.active = Number(active);
    }

    setLanguageId(languageId: string | null): void {
        this.languageId = languageId;
    }

    setTitle(title: string): void {
        this.title = title;
    }

    override tableName(): string {
        return (this.constructor as typeof TestModel).table;
    }
}

/**
 * Test model whose query has its scopes (example of the documentation: `Product.query().active().all()`).
 */
export class TestPreloadedModel extends ActiveRecord {
    static table = '{{%testModels}}';

    protected id?: number;

    protected title = '';

    protected active = 1;

    protected languageId: string | null = null;

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): TestPreloadedQuery<TModel> {
        return TestPreloadedQuery.create(modelClass ?? this);
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getLanguageId(): string | null {
        return this.languageId;
    }

    getTitle(): string {
        return this.title;
    }

    isActive(): boolean {
        return Boolean(this.active);
    }

    setActive(active: boolean): void {
        this.active = Number(active);
    }

    setLanguageId(languageId: string | null): void {
        this.languageId = languageId;
    }

    setTitle(title: string): void {
        this.title = title;
    }

    override tableName(): string {
        return (this.constructor as typeof TestPreloadedModel).table;
    }
}
