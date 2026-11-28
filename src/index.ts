/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

export {
    ActiveQuery,
    type IModelSource,
    type IRelationSetter,
    type IViaRelation,
    type IWithRelations,
} from './active-query';
export { AbstractActiveRecord, ActiveRecord, type IRelatedRecords } from './active-record';
export {
    InvalidCallError,
    InvalidConfigError,
    UnknownPropertyError,
    UnknownScopeError,
} from './active-record.errors';
export {
    type IActiveQuery,
    type IActiveQueryResult,
    type IActiveRecord,
    type IActiveRecordConstructor,
    type IJoinWith,
    type ILink,
    type IModelClass,
    type IPrimaryKeyValue,
    type IPrimaryKeyValues,
    type IProperties,
    type IPropertyValues,
    type IRelated,
    type IRelationCallback,
    type IRelations,
    type IUpdateFrom,
    type IVia,
    type IWith,
} from './active-record.interfaces';
export { ConnectionProvider } from './connection-provider';
export {
    type IElastic,
    type IElasticQuery,
} from './elastic/elastic.interfaces';
export {
    InvalidItemConfigurationError,
    InvalidSegmentError,
} from './hazeltree/hazeltree.errors';
export {
    type IHazeltree,
    type IHazeltreeQuery,
    type IMatrixData,
    type IMatrixValue,
} from './hazeltree/hazeltree.interfaces';
export { Matrix } from './hazeltree/helpers/matrix';
export { TreeHelper } from './hazeltree/helpers/tree-helper';
export { ACTIVE_RECORD, isActiveRecord } from './is-active-record';
export { JoinWith } from './join-with';
export { MagicActiveRecord } from './magic-active-record';
export {
    isOptimisticLock,
    OptimisticLockError,
    type IOptimisticLock,
} from './optimistic-lock';
export { PopulateProperty } from './populate-property.decorator';
export {
    type IFormulaeExpression,
    type IScopableQuery,
    type IScope,
    type IScopeConstructor,
    type IScopeParameters,
} from './scope.interfaces';
