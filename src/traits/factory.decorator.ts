/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { ActiveQuery, IModelSource } from '../active-query';
import type { AbstractActiveRecord } from '../active-record';
import type { IModelFactory } from './traits.interfaces';

/**
 * Where a model keeps its factory.
 */
const FACTORY: unique symbol = Symbol.for('@blackcube/nodejs-active-record.factory');

/**
 * A model that may keep a factory.
 */
interface IFactoryHolder extends AbstractActiveRecord {
    [FACTORY]?: IModelFactory;
}

/**
 * A model that may be handed a factory.
 */
type IFactoryTaker = AbstractActiveRecord & { withFactory?: (factory: IModelFactory) => AbstractActiveRecord };

/**
 * The two methods of the trait, as the class holds them.
 */
interface IFactoryMethods {
    createQuery: (this: AbstractActiveRecord, modelClass: IModelSource | null) => ActiveQuery;
    withFactory: <TModel extends IFactoryHolder>(this: TModel, factory: IModelFactory) => TModel;
}

/**
 * A model whose queries create their models by a factory (`Yiisoft\ActiveRecord\Trait\FactoryTrait`): the function
 * the application gives, with what it injects, in place of `new`. The interface of the same name as the class gives
 * the types:
 *
 *     @Factory()
 *     class Customer extends ActiveRecord {}
 *     interface Customer extends IFactory {}
 *
 *     const customer = new Customer().withFactory((modelClass) => container.get(modelClass));
 *     await customer.relation('orders');           // each `Order` comes from the factory
 *
 * `withFactory()` gives a copy of the model, the model itself keeps none. A query asked for a class creates its
 * model by the factory; the model of a query — created, given, or the copy itself — is handed the factory when its
 * class is `@Factory()` too, and the models the query reads keep it.
 */
export function Factory() {
    return (modelClass: abstract new (...values: never[]) => AbstractActiveRecord): void => {
        const prototype = modelClass.prototype as unknown as IFactoryMethods;
        const inherited = prototype.createQuery;

        prototype.createQuery = function (this: IFactoryHolder, modelSource: IModelSource | null = null): ActiveQuery {
            const factory = this[FACTORY];
            let query: ActiveQuery;

            if (factory === undefined) {
                query = inherited.call(this, modelSource);
            } else {
                const model: IFactoryTaker = typeof modelSource === 'function' ? factory(modelSource) : modelSource ?? this;

                query = inherited.call(this, typeof model.withFactory === 'function' ? model.withFactory(factory) : model);
            }

            return query;
        };
        prototype.withFactory = function <TModel extends IFactoryHolder>(this: TModel, factory: IModelFactory): TModel {
            const clone = this.clone();

            clone[FACTORY] = factory;

            return clone;
        };
    };
}
