/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { access } from 'node:fs/promises';
import { PHP_ASCII_SPACE } from '@blackcube/php-js-toolkit';
import { ActiveQuery, type IModelSource } from '../active-query';
import type { AbstractActiveRecord } from '../active-record';
import { DefaultDateTimeOnInsert } from '../events/handlers/default-date-time-on-insert';
import { SetDateTimeOnUpdate } from '../events/handlers/set-date-time-on-update';
import { MagicActiveRecord } from '../magic-active-record';

/**
 * What separates the words of the name of a view: `-`, `_` and the spaces of ASCII.
 */
const VIEW_SEPARATORS = new RegExp(`(?:[-_]|${PHP_ASCII_SPACE})+`, 'g');

/**
 * A JSON Schema that describes the elastic properties of models: a row of the table `{{%elasticSchemas}}`
 * (`Blackcube\ActiveRecord\Elastic\ElasticSchema`).
 */
export class ElasticSchema extends MagicActiveRecord {
    /** The table of the schemas. */
    static table = '{{%elasticSchemas}}';

    protected id?: number;

    protected name = '';

    protected schema: string | null = null;

    protected view: string | null = null;

    @DefaultDateTimeOnInsert()
    protected dateCreate?: Date;

    @DefaultDateTimeOnInsert()
    @SetDateTimeOnUpdate()
    protected dateUpdate: Date | null = null;

    static override query<TModel extends AbstractActiveRecord>(this: new () => TModel, modelClass: IModelSource<TModel> | null = null): ActiveQuery<TModel> {
        return new ActiveQuery<TModel>(modelClass ?? this);
    }

    getDateCreate(): Date | null {
        return this.dateCreate ?? null;
    }

    getDateUpdate(): Date | null {
        return this.dateUpdate;
    }

    /**
     * The path of the view that displays the models of the schema: its `view`, or its name in snake case, with the
     * separators brought to `_` and the accents removed.
     *
     * @param basePath where the views are; `null` gives no view
     * @param asPath `true` gives the path even when the file does not exist
     * @param extension the extension of the views
     * @returns the path of the view, `false` when there is none
     */
    async getDisplayView(basePath: string | null, asPath = false, extension = '.html'): Promise<string | false> {
        let displayView: string | false = false;

        if (basePath !== null) {
            const view = this.getView();
            const targetView = (view === null || view === '' || view === '0' ? this.toUnderscore(this.getName()) : view)
                .replace(VIEW_SEPARATORS, '_')
                .normalize('NFD')
                .replace(/\p{Mn}/gu, '')
                .normalize('NFC');
            const filePath = `${basePath}/${targetView}${extension}`;

            if (asPath === true || await this.fileExists(filePath) === true) {
                displayView = filePath;
            }
        }

        return displayView;
    }

    getId(): number | null {
        return this.id ?? null;
    }

    getName(): string {
        return this.name;
    }

    getSchema(): string | null {
        return this.schema;
    }

    getView(): string | null {
        return this.view;
    }

    setName(name: string): void {
        this.name = name;
    }

    setSchema(schema: string | null): void {
        this.schema = schema;
    }

    setView(view: string | null): void {
        this.view = view;
    }

    override tableName(): string {
        return (this.constructor as typeof ElasticSchema).table;
    }

    /**
     * Whether a file exists.
     */
    protected async fileExists(filePath: string): Promise<boolean> {
        let exists = true;

        try {
            await access(filePath);
        } catch (error: unknown) {
            exists = false;
        }

        return exists;
    }

    /**
     * Set a property the model declares; the other columns of the table are left out.
     */
    protected override populateProperty(name: string, value: unknown): void {
        if (Object.hasOwn(this, name) === true) {
            super.populateProperty(name, value);
        }
    }

    /**
     * A name in camel case, in snake case: an `_` before each capital of ASCII but the first, all in lower case.
     */
    protected toUnderscore(input: string): string {
        return input.replace(/(?<!^)[A-Z]/g, '_$&').replace(/[A-Z]/g, (capital) => capital.toLowerCase());
    }
}
