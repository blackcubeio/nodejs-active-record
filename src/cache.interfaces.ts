/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

/**
 * A cache: values kept under a key for a time, in the memory of the process, in Redis or anywhere else. What is kept
 * in it can be dropped from outside — by another process, by the application that changes the data — by deleting
 * its key.
 *
 * The values are plain data: what a JSON holds.
 */
export interface ICache {
    /**
     * Drop the value kept under a key.
     */
    delete(key: string): Promise<void>;

    /**
     * The value kept under a key, `null` when there is none or when its time is over.
     */
    get<TValue = unknown>(key: string): Promise<TValue | null>;

    /**
     * Keep a value under a key.
     *
     * @param ttl for how many seconds; `null` (when absent) for as long as the cache lives
     */
    set(key: string, value: unknown, ttl?: number | null): Promise<void>;
}
