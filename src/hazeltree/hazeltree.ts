/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { phpFloatval, phpInteger, phpLcfirst } from '@blackcube/php-js-toolkit';
import type { IHazeltreeColumns } from './hazeltree.interfaces';
import type { Matrix } from './helpers/matrix';
import { TreeHelper } from './helpers/tree-helper';

/**
 * A method of the model a tree property is read by: `getLeft()`.
 */
export type IHazeltreeMethod = (...values: unknown[]) => unknown;

/**
 * The place of a model in a tree on rational numbers (`Blackcube\ActiveRecord\Hazeltree\BaseHazeltreeTrait`): its
 * path, its two bounds and its level. The model holds one of these and hands it what concerns the tree; see
 * `AbstractHazeltreeActiveRecord`.
 *
 * The four values are computed from the path. They are read-only from outside: the model lifts the protection while
 * it reads a row, and `protect(false)` lifts it for the developer.
 */
export class Hazeltree {
    /** Whether the developer has lifted the protection. */
    protected devOverride = false;

    protected left: number | null = null;

    protected level: number | null = null;

    /** The matrix of the path, once computed. */
    protected nodeMatrix: Matrix | null = null;

    protected path: string | null = null;

    protected right: number | null = null;

    /** Whether the model protects the four properties: it does, but while it reads a row. */
    protected systemProtected = true;

    constructor(protected model: IHazeltreeColumns) {
    }

    /**
     * What a name the model does not have gives when it is the reader or the writer of a tree property: `getLeft`
     * reads the value, `setLeft` raises the error of a protected property. `null` for any other name, and for a
     * writer once the protection is lifted.
     */
    call(name: string): IHazeltreeMethod | null {
        const property = name.length > 3 ? phpLcfirst(name.slice(3)) : '';
        let method: IHazeltreeMethod | null = null;

        if (this.isProperty(property) === true) {
            if (name.startsWith('get') === true) {
                method = (): unknown => this.get(property);
            } else if (name.startsWith('set') === true && this.isProtected() === true) {
                method = (): never => {
                    throw this.readOnlyError(property);
                };
            }
        }

        return method;
    }

    /**
     * Whether the node can be moved to a path: the target is neither the node nor one of its descendants.
     */
    canMove(targetPath: string): boolean {
        const isSelfOrDescendant = targetPath === this.path
            || targetPath.startsWith(`${this.path ?? ''}${TreeHelper.PATH_SEPARATOR}`) === true;

        return isSelfOrDescendant === false;
    }

    /**
     * The same place in the tree for a copy of the model.
     */
    clone(model: IHazeltreeColumns): Hazeltree {
        const clone = new Hazeltree(model);

        clone.devOverride = this.devOverride;
        clone.left = this.left;
        clone.level = this.level;
        clone.nodeMatrix = this.nodeMatrix;
        clone.path = this.path;
        clone.right = this.right;
        clone.systemProtected = this.systemProtected;

        return clone;
    }

    /**
     * The value of a tree property, by the name of its column; `null` for any other name.
     */
    get(name: string): number | string | null {
        let value: number | string | null = null;

        if (name === this.model.leftColumn()) {
            value = this.left;
        } else if (name === this.model.rightColumn()) {
            value = this.right;
        } else if (name === this.model.pathColumn()) {
            value = this.path;
        } else if (name === this.model.levelColumn()) {
            value = this.level;
        }

        return value;
    }

    getLeft(): number | null {
        return this.left;
    }

    getLevel(): number | null {
        return this.level;
    }

    getPath(): string | null {
        return this.path;
    }

    getRight(): number | null {
        return this.right;
    }

    /**
     * Whether a name is the one of a column of the tree.
     */
    isProperty(name: string): boolean {
        return name === this.model.leftColumn()
            || name === this.model.rightColumn()
            || name === this.model.pathColumn()
            || name === this.model.levelColumn();
    }

    /**
     * Whether the four properties are protected for now.
     */
    isProtected(): boolean {
        return this.devOverride === true ? false : this.systemProtected;
    }

    /**
     * Whether the node is a root: its level is 1.
     */
    isRoot(): boolean {
        return this.level === 1;
    }

    /**
     * Set a tree property, as the model reads it from a row: the bounds as floats, the level as an integer.
     *
     * @returns whether the name is a tree property
     * @throws Error while the properties are protected
     */
    populateProperty(name: string, value: unknown): boolean {
        const isProperty = this.isProperty(name);

        if (isProperty === true) {
            if (this.isProtected() === true) {
                throw this.readOnlyError(name);
            }

            if (name === this.model.leftColumn()) {
                this.left = value === null || value === undefined ? null : phpFloatval(value);
            } else if (name === this.model.rightColumn()) {
                this.right = value === null || value === undefined ? null : phpFloatval(value);
            } else if (name === this.model.pathColumn()) {
                this.setPath(value);
            } else {
                this.level = value === null || value === undefined ? null : Number(phpInteger(value));
            }
        }

        return isProperty;
    }

    /**
     * The values of the properties of the model, with the four of the tree after them.
     */
    propertyValues(values: Record<string, unknown>): Record<string, unknown> {
        return {
            ...values,
            [this.model.leftColumn()]: this.left,
            [this.model.rightColumn()]: this.right,
            [this.model.pathColumn()]: this.path,
            [this.model.levelColumn()]: this.level,
        };
    }

    /**
     * Let the developer write the four properties (`false`), or protect them again (`true`).
     */
    protect(protect: boolean): void {
        this.devOverride = protect === false;
    }

    /**
     * Lift the protection of the model (`false`), or set it again (`true`).
     */
    protectInternal(protect: boolean): void {
        this.systemProtected = protect;
    }

    /**
     * The error a write of a protected tree property raises.
     */
    readOnlyError(name: string): Error {
        return new Error(`Cannot set read-only tree property ${this.model.constructor.name}::$${name}. Use saveInto(), saveBefore() or saveAfter(), or protectHazeltree(false).`);
    }

    /**
     * Set the path alone; its matrix is computed again when it is asked for.
     *
     * @throws TypeError for a path that is neither a string nor `null`
     */
    protected setPath(value: unknown): void {
        if (value !== null && value !== undefined && typeof value !== 'string') {
            throw new TypeError(`${this.model.constructor.name}::setPathInternal(): Argument #1 ($value) must be of type ?string, ${typeof value} given`);
        }

        this.path = value ?? null;
        this.nodeMatrix = null;
    }
}
