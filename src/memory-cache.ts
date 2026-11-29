/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { ICache } from './cache.interfaces';

const MILLISECONDS_PER_SECOND = 1000;

/**
 * What the cache keeps under a key.
 */
interface IKept {
    value: unknown;
    /** When the value is no longer given, in milliseconds since the epoch; `null` for never. */
    expiresAt: number | null;
}

/**
 * A cache in the memory of the process: the cache used when no other is given.
 */
export class MemoryCache implements ICache {
    protected readonly kept = new Map<string, IKept>();

    async delete(key: string): Promise<void> {
        this.kept.delete(key);

        await Promise.resolve();
    }

    async get<TValue = unknown>(key: string): Promise<TValue | null> {
        const kept = this.kept.get(key);
        let value: TValue | null = null;

        if (kept !== undefined && (kept.expiresAt === null || kept.expiresAt > Date.now())) {
            value = kept.value as TValue;
        } else if (kept !== undefined) {
            this.kept.delete(key);
        }

        return await Promise.resolve(value);
    }

    async set(key: string, value: unknown, ttl: number | null = null): Promise<void> {
        this.kept.set(key, { value, expiresAt: ttl === null ? null : Date.now() + ttl * MILLISECONDS_PER_SECOND });

        await Promise.resolve();
    }
}
