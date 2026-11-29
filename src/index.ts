/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

export { AbstractElasticActiveRecord } from './abstract-elastic-active-record';
export { AbstractElasticQuery } from './abstract-elastic-query';
export { AbstractHazeltreeActiveRecord } from './abstract-hazeltree-active-record';
export { AbstractHazeltreeElasticActiveRecord } from './abstract-hazeltree-elastic-active-record';
export { AbstractHazeltreeElasticQuery } from './abstract-hazeltree-elastic-query';
export { AbstractHazeltreeQuery } from './abstract-hazeltree-query';
export { AbstractScopableQuery } from './abstract-scopable-query';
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
export { BatchedDataReader } from './batched-data-reader';
export { type ICache } from './cache.interfaces';
export { ConnectionProvider } from './connection-provider';
export {
    Elastic,
    type IElasticLogger,
    type IElasticMethod,
    type IElasticModel,
} from './elastic/elastic';
export { ElasticSchema } from './elastic/elastic-schema';
export { ElasticSchemaCache, type IElasticAttributeNames } from './elastic/elastic-schema-cache';
export {
    type IElastic,
    type IElasticQuery,
} from './elastic/elastic.interfaces';
export { ElasticRulesManager } from './elastic/validator/elastic-rules-manager';
export { JsonSchemaRuleMapper } from './elastic/validator/json-schema-rule-mapper';
export { RuleType } from './elastic/validator/rule.enums';
export {
    type IBooleanRule,
    type IEmailRule,
    type IInRule,
    type IIntegerRule,
    type IIpRule,
    type ILengthRule,
    type INumberRule,
    type IRegexRule,
    type IRequiredRule,
    type IRule,
    type IStringRule,
    type IUrlRule,
} from './elastic/validator/rule.interfaces';
export { AbstractEvent } from './events/abstract-event';
export { AfterCreateQuery } from './events/after-create-query';
export { AfterDelete } from './events/after-delete';
export { AfterInsert } from './events/after-insert';
export { AfterPopulate } from './events/after-populate';
export { AfterSave } from './events/after-save';
export { AfterUpdate } from './events/after-update';
export { AfterUpsert } from './events/after-upsert';
export { BeforeCreateQuery } from './events/before-create-query';
export { BeforeDelete } from './events/before-delete';
export { BeforeInsert } from './events/before-insert';
export { BeforePopulate } from './events/before-populate';
export { BeforeSave } from './events/before-save';
export { BeforeUpdate } from './events/before-update';
export { BeforeUpsert } from './events/before-upsert';
export { EventDispatcher } from './events/event-dispatcher';
export { EventDispatcherProvider } from './events/event-dispatcher-provider';
export {
    type IEventClass,
    type IEventDispatcher,
    type IEventHandler,
    type IEventHandlersDecorator,
    type IEventListener,
    type IEventValue,
} from './events/events.interfaces';
export { AttributeHandlerProvider } from './events/handlers/attribute-handler-provider';
export { DefaultDateTimeOnInsert, DefaultDateTimeOnInsertHandler } from './events/handlers/default-date-time-on-insert';
export { DefaultValue, DefaultValueHandler } from './events/handlers/default-value';
export { DefaultValueOnInsert, DefaultValueOnInsertHandler } from './events/handlers/default-value-on-insert';
export { EventHandlers } from './events/handlers/event-handlers.decorator';
export { SetDateTimeOnUpdate, SetDateTimeOnUpdateHandler } from './events/handlers/set-date-time-on-update';
export { SetValueOnUpdate, SetValueOnUpdateHandler } from './events/handlers/set-value-on-update';
export { SoftDelete, SoftDeleteHandler } from './events/handlers/soft-delete';
export {
    Hazeltree,
    type IHazeltreeMethod,
    type IHazeltreeRecord,
    type IHazeltreeRecordQuery,
    TREE,
} from './hazeltree/hazeltree';
export { HazeltreeQuery, type IHazeltreeNavigable } from './hazeltree/hazeltree-query';
export { HazeltreeDirection, HazeltreeScope } from './hazeltree/hazeltree.enums';
export {
    InvalidItemConfigurationError,
    InvalidSegmentError,
} from './hazeltree/hazeltree.errors';
export {
    type IHazeltree,
    type IHazeltreeColumns,
    type IHazeltreeNavigation,
    type IHazeltreeNode,
    type IHazeltreeQuery,
    type IMatrixData,
    type IMatrixValue,
} from './hazeltree/hazeltree.interfaces';
export { Matrix } from './hazeltree/helpers/matrix';
export { TreeHelper } from './hazeltree/helpers/tree-helper';
export { HAZELTREE, isHazeltree } from './hazeltree/is-hazeltree';
export { ACTIVE_RECORD, isActiveRecord } from './is-active-record';
export { JoinWith } from './join-with';
export { MagicActiveRecord } from './magic-active-record';
export { MemoryCache } from './memory-cache';
export {
    isOptimisticLock,
    OptimisticLockError,
    type IOptimisticLock,
} from './optimistic-lock';
export { PopulateProperty } from './populate-property.decorator';
export { ScopeParameters } from './scope-parameters';
export {
    type IFormulaeExpression,
    type IScopableQuery,
    type IScope,
    type IScopeConstructor,
    type IScopeParameters,
} from './scope.interfaces';
export { ArrayAccess } from './traits/array-access.decorator';
export { ArrayIterator } from './traits/array-iterator.decorator';
export { Arrayable } from './traits/arrayable.decorator';
export { CustomConnection } from './traits/custom-connection.decorator';
export { CustomTableName } from './traits/custom-table-name.decorator';
export { Factory } from './traits/factory.decorator';
export { ARRAYABLE, isArrayable } from './traits/is-arrayable';
export {
    type IArrayAccess,
    type IArrayIterator,
    type IArrayable,
    type ICustomConnection,
    type ICustomTableName,
    type IFactory,
    type IFieldDefinition,
    type IFields,
    type IModelFactory,
} from './traits/traits.interfaces';
