/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { TestConnection } from './database-helper';
import { fixture } from './fixture-helper';

/**
 * What the PHP gives for `each()` read by batches: the models read, and the statements sent.
 */
export interface IEagerMeasure {
    owners: number;
    populated: number;
    related: number;
    statements: string[];
}

/**
 * `php-scopable.json`: what blackcube/active-record gives for a scopable query, by suite — the statements that
 * create the tables of each suite, the SQL of the conditions, the formulae, the statements `each()` sends.
 */
export interface IScopableMeasure {
    setup: Record<string, string[]>;
    teardown: string[];
    steps: {
        qualify: Record<string, string>;
        scope: Record<string, string | string[]>;
        formulae: Record<string, string | [string, Record<string, unknown>]>;
        doc: Record<string, string>;
        eager: Record<string, IEagerMeasure> & { errors: Record<string, string[]> };
    };
}

export async function scopableMeasure(): Promise<IScopableMeasure> {
    return await fixture<IScopableMeasure>('php-scopable.json');
}

/**
 * Drop and create the tables of a suite.
 */
export async function createTables(connection: TestConnection, statements: string[]): Promise<void> {
    for (const sql of statements) {
        await connection.createCommand(sql).execute();
    }

    connection.getSchema().refresh();
}

/**
 * Drop the tables of a suite.
 */
export async function dropTables(connection: TestConnection, statements: string[]): Promise<void> {
    for (const sql of statements.filter((statement) => statement.startsWith('DROP ') === true)) {
        await connection.createCommand(sql).execute();
    }
}
