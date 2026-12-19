/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IScopeParameters } from './scope.interfaces';

/**
 * The parameters a scope is called with: values by name, that do not change once given
 * (`Blackcube\ActiveRecord\ScopeParameters`).
 *
 *     const parameters = new ScopeParameters({ active: false });
 *
 *     parameters.value('active');     // false
 *     parameters.value('missing');    // null
 */
export class ScopeParameters implements IScopeParameters {
    protected readonly parameters: Record<string, unknown>;

    /**
     * @param parameters the values, by name
     */
    constructor(parameters: Record<string, unknown> = {}) {
        this.parameters = { ...parameters };
    }

    value(propertyName: string): unknown {
        return this.parameters[propertyName] ?? null;
    }
}
