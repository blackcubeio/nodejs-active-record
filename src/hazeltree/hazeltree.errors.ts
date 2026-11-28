/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

/**
 * A segment of a tree path that is not greater than 0.
 */
export class InvalidSegmentError extends Error {
    constructor(message = 'Tree segment must be greater than 0', options?: ErrorOptions) {
        super(message, options);
        this.name = 'InvalidSegmentError';
    }
}

/**
 * A node that cannot be saved where it is asked to: a target that does not exist, a new node that already has a path.
 */
export class InvalidItemConfigurationError extends Error {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'InvalidItemConfigurationError';
    }
}
