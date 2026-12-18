/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import {
    phpAdd,
    phpDivide,
    phpIntdiv,
    phpMultiply,
    phpSubtract,
} from '@blackcube/nodejs-php-compat';
import type { IMatrixData, IMatrixValue } from '../hazeltree.interfaces';

/**
 * Immutable matrix 2x2.
 *
 *  Matrix | a, b | is written in array [a, b, c, d]
 *         | c, d |
 *
 * Correspondence with Dan Hazel's paper "Using rational numbers to key nested sets":
 *  - a = nv  (Numerator Value) - numerator of the node
 *  - b = snv (Sibling Numerator Value) - numerator of the next sibling
 *  - c = dv  (Denominator Value) - denominator of the node
 *  - d = sdv (Sibling Denominator Value) - denominator of the next sibling
 *
 * Key property: for all Hazeltree nodes, det(M) = a*d - b*c = -1
 *
 * The values are computed as PHP computes them: a `bigint` is an integer, exact up to the 64 bits, a `number` is a
 * float. The matrix of a node holds integers only.
 *
 * @see https://arxiv.org/abs/0806.3115v1
 */
export class Matrix {
    /** a11 = nv (Numerator Value) */
    readonly a: IMatrixValue;

    /** a12 = snv (Sibling Numerator Value) */
    readonly b: IMatrixValue;

    /** a21 = dv (Denominator Value) */
    readonly c: IMatrixValue;

    /** a22 = sdv (Sibling Denominator Value) */
    readonly d: IMatrixValue;

    /**
     * @param data the values in format [a, b, c, d]
     */
    constructor(data: IMatrixData) {
        [this.a, this.b, this.c, this.d] = data;
    }

    /**
     * The adjugate matrix.
     */
    adjugate(): Matrix {
        return new Matrix([
            this.d,
            phpMultiply(-1n, this.b),
            phpMultiply(-1n, this.c),
            this.a,
        ]);
    }

    getDeterminant(): IMatrixValue {
        return phpSubtract(phpMultiply(this.a, this.d), phpMultiply(this.b, this.c));
    }

    /**
     * The inverse matrix.
     *
     * Optimized for Hazeltree where det(M) = ±1: integer arithmetic only, no division needed.
     *
     * Standard inverse formula: M⁻¹ = (1/det) * adjugate(M)
     * adjugate(M) = | d  -b |
     *               |-c   a |
     *
     * For det = 1:  M⁻¹ = [d, -b, -c, a]
     * For det = -1: M⁻¹ = [-d, b, c, -a]
     *
     * @throws DivisionByZeroError when the determinant is zero
     */
    inverse(): Matrix {
        const determinant = this.getDeterminant();
        let inverse: Matrix;

        if (determinant === 1n || determinant === -1n) {
            inverse = new Matrix([
                phpIntdiv(this.d as bigint, determinant),
                phpIntdiv(phpMultiply(this.b, -1n) as bigint, determinant),
                phpIntdiv(phpMultiply(this.c, -1n) as bigint, determinant),
                phpIntdiv(this.a as bigint, determinant),
            ]);
        } else {
            inverse = this.adjugate().multiply(phpDivide(1n, determinant));
        }

        return inverse;
    }

    /**
     * Multiply the matrix by another matrix or by a scalar.
     */
    multiply(element: Matrix | IMatrixValue): Matrix {
        let product: Matrix;

        if (element instanceof Matrix) {
            product = new Matrix([
                phpAdd(phpMultiply(this.a, element.a), phpMultiply(this.b, element.c)),
                phpAdd(phpMultiply(this.a, element.b), phpMultiply(this.b, element.d)),
                phpAdd(phpMultiply(this.c, element.a), phpMultiply(this.d, element.c)),
                phpAdd(phpMultiply(this.c, element.b), phpMultiply(this.d, element.d)),
            ]);
        } else {
            product = new Matrix([
                phpMultiply(this.a, element),
                phpMultiply(this.b, element),
                phpMultiply(this.c, element),
                phpMultiply(this.d, element),
            ]);
        }

        return product;
    }

    toArray(): IMatrixData {
        return [
            this.a,
            this.b,
            this.c,
            this.d,
        ];
    }

    /**
     * The transposed matrix.
     */
    transpose(): Matrix {
        return new Matrix([
            this.a,
            this.c,
            this.b,
            this.d,
        ]);
    }
}
