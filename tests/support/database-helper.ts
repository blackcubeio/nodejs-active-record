/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Connection, type IStatementResult, type Param } from '@blackcube/nodejs-query';

/**
 * Whether the suite has a test database: `DB_URL`, read from `.env` (see `.env.example`).
 */
export const hasDatabase = (process.env.DB_URL ?? '') !== '';

/**
 * The cases that read and write a real database; skipped without one.
 */
export const dbDescribe = hasDatabase === true ? describe : describe.skip;

/**
 * A connection that keeps the statements it sends to the server: a case checks with it that nothing was sent, or
 * what was.
 */
export class TestConnection extends Connection {
    private sent: string[] = [];

    /**
     * The number of statements sent since the connection was created.
     */
    getStatementCount(): number {
        return this.sent.length;
    }

    /**
     * The statements sent since the connection was created, each with its values in it.
     */
    getStatements(): string[] {
        return [...this.sent];
    }

    override async send(sql: string, params: Record<string, Param> = {}): Promise<IStatementResult> {
        this.sent.push(this.createCommand(sql, params).getRawSql());

        return await super.send(sql, params);
    }
}

/**
 * A connection to the test database. The suite drops and creates its own tables in it, under names of its own.
 */
export function testConnection(): TestConnection {
    return new TestConnection({ url: process.env.DB_URL as string, tablePrefix: process.env.DB_TABLE_PREFIX ?? '' });
}
