/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IActiveRecordConstructor } from '../../src/active-record.interfaces';
import type { IScopableQuery, IScope, IScopeParameters } from '../../src/scope.interfaces';

/**
 * Test scope: filter by the active flag.
 */
export class TestActiveScope implements IScope {
    static name(): string {
        return 'active';
    }

    process(query: IScopableQuery, modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        if ('active' in new modelClass()) {
            query.andWhere({ active: parameters?.value('active') ?? true });
        }
    }
}

/**
 * Test scope: filter by `languageId`.
 */
export class TestLanguageScope implements IScope {
    static name(): string {
        return 'language';
    }

    process(query: IScopableQuery, modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        const languageId = parameters?.value('languageId') ?? null;

        if ('languageId' in new modelClass() && languageId !== null) {
            query.andWhere({ languageId });
        }
    }
}

/**
 * Test scope: stores a value in the state of the query.
 */
export class TestStateScope implements IScope {
    static name(): string {
        return 'withState';
    }

    process(query: IScopableQuery, _modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        const key = parameters?.value('key') ?? null;
        const val = parameters?.value('val') ?? null;

        if (key !== null) {
            query.setState(key as string, val);
        }
    }
}

/**
 * Test scope: stores a reference date in the state of the query (example of the documentation).
 */
export class TestAtDateScope implements IScope {
    static name(): string {
        return 'atDate';
    }

    process(query: IScopableQuery, _modelClass: IActiveRecordConstructor, parameters: IScopeParameters | null = null): void {
        query.setState('referenceDate', parameters?.value('date') ?? null);
    }
}

/**
 * Test scope: reads the reference date from the state of the query (example of the documentation).
 */
export class TestAvailableScope implements IScope {
    static name(): string {
        return 'available';
    }

    process(query: IScopableQuery): void {
        const referenceDate = query.getState('referenceDate');

        if (referenceDate !== null) {
            query.setState('availableUsedDate', referenceDate);
        }
    }
}
