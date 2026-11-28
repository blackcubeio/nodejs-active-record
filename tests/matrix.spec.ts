/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { Matrix } from '../src/hazeltree/helpers/matrix';

/**
 * `assertEqualsWithDelta()` of the PHP suite.
 */
function expectWithDelta(expected: bigint | number, actual: bigint | number, delta: number): void {
    expect(Math.abs(Number(actual) - Number(expected))).toBeLessThanOrEqual(delta);
}

/**
 * `MatrixCest` of blackcube/active-record, case for case. An integer of the PHP is a `bigint` here, a float a
 * `number`.
 */
describe('Matrix', () => {
    it('testConstructor', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(2n);
        expect(matrix.c).toBe(3n);
        expect(matrix.d).toBe(4n);
    });

    it('testToArray', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);

        expect(matrix.toArray()).toEqual([1n, 2n, 3n, 4n]);
    });

    it('testDeterminantStandard', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);

        expect(matrix.getDeterminant()).toBe(-2n);
    });

    it('testDeterminantIdentityMatrix', () => {
        const matrix = new Matrix([1n, 0n, 0n, 1n]);

        expect(matrix.getDeterminant()).toBe(1n);
    });

    it('testDeterminantZero', () => {
        const matrix = new Matrix([2n, 4n, 4n, 8n]);

        expect(matrix.getDeterminant()).toBe(0n);
    });

    it('testDeterminantNegative', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);

        expect(matrix.getDeterminant()).toBe(-2n);
        expect(matrix.getDeterminant() < 0).toBe(true);
    });

    it('testDeterminantWithFloats', () => {
        const matrix = new Matrix([1.5, 2.5, 3.0, 4.0]);

        expectWithDelta(-1.5, matrix.getDeterminant(), 0.0001);
    });

    it('testMultiplyByPositiveInteger', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.multiply(2n);

        expect(result.a).toBe(2n);
        expect(result.b).toBe(4n);
        expect(result.c).toBe(6n);
        expect(result.d).toBe(8n);

        expect(matrix.a).toBe(1n);
    });

    it('testMultiplyByNegativeInteger', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.multiply(-2n);

        expect(result.a).toBe(-2n);
        expect(result.b).toBe(-4n);
        expect(result.c).toBe(-6n);
        expect(result.d).toBe(-8n);
    });

    it('testMultiplyByZero', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.multiply(0n);

        expect(result.a).toBe(0n);
        expect(result.b).toBe(0n);
        expect(result.c).toBe(0n);
        expect(result.d).toBe(0n);
    });

    it('testMultiplyByFloat', () => {
        const matrix = new Matrix([2n, 4n, 6n, 8n]);
        const result = matrix.multiply(0.5);

        expect(result.a).toBe(1);
        expect(result.b).toBe(2);
        expect(result.c).toBe(3);
        expect(result.d).toBe(4);
    });

    it('testMultiplyByMatrix', () => {
        const matrix1 = new Matrix([1n, 2n, 3n, 4n]);
        const matrix2 = new Matrix([5n, 6n, 7n, 8n]);

        const result = matrix1.multiply(matrix2);

        expect(result.a).toBe(19n);
        expect(result.b).toBe(22n);
        expect(result.c).toBe(43n);
        expect(result.d).toBe(50n);

        expect(matrix1.a).toBe(1n);
    });

    it('testMultiplyByIdentityMatrix', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const identity = new Matrix([1n, 0n, 0n, 1n]);

        const result = matrix.multiply(identity);

        expect(result.a).toBe(1n);
        expect(result.b).toBe(2n);
        expect(result.c).toBe(3n);
        expect(result.d).toBe(4n);
    });

    it('testMultiplyByInverseGivesIdentity', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const inverse = matrix.inverse();

        const result = matrix.multiply(inverse);

        expectWithDelta(1, result.a, 0.0001);
        expectWithDelta(0, result.b, 0.0001);
        expectWithDelta(0, result.c, 0.0001);
        expectWithDelta(1, result.d, 0.0001);
    });

    it('testMultiplyNonCommutative', () => {
        const a = new Matrix([1n, 2n, 3n, 4n]);
        const b = new Matrix([5n, 6n, 7n, 8n]);

        const ab = a.multiply(b);
        const ba = b.multiply(a);

        expect(ab.a).not.toBe(ba.a);
        expect(ab.b).not.toBe(ba.b);
    });

    it('testAdjugate', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.adjugate();

        expect(result.a).toBe(4n);
        expect(result.b).toBe(-2n);
        expect(result.c).toBe(-3n);
        expect(result.d).toBe(1n);

        expect(matrix.a).toBe(1n);
    });

    it('testDoubleAdjugateEqualsOriginal', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.adjugate().adjugate();

        expect(result.a).toBe(matrix.a);
        expect(result.b).toBe(matrix.b);
        expect(result.c).toBe(matrix.c);
        expect(result.d).toBe(matrix.d);
    });

    it('testInverse', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.inverse();

        expect(result.a).toBe(-2);
        expect(result.b).toBe(1);
        expect(result.c).toBe(1.5);
        expect(result.d).toBe(-0.5);

        expect(matrix.a).toBe(1n);
    });

    it('testInverseOfInverseEqualsOriginal', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.inverse().inverse();

        expectWithDelta(matrix.a, result.a, 0.0001);
        expectWithDelta(matrix.b, result.b, 0.0001);
        expectWithDelta(matrix.c, result.c, 0.0001);
        expectWithDelta(matrix.d, result.d, 0.0001);
    });

    it('testTranspose', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.transpose();

        expect(result.a).toBe(1n);
        expect(result.b).toBe(3n);
        expect(result.c).toBe(2n);
        expect(result.d).toBe(4n);

        expect(matrix.b).toBe(2n);
    });

    it('testDoubleTransposeEqualsOriginal', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);
        const result = matrix.transpose().transpose();

        expect(result.a).toBe(matrix.a);
        expect(result.b).toBe(matrix.b);
        expect(result.c).toBe(matrix.c);
        expect(result.d).toBe(matrix.d);
    });

    it('testFluentInterface', () => {
        const matrix = new Matrix([1n, 2n, 3n, 4n]);

        const result = matrix.adjugate().multiply(2n);

        expect(matrix.a).toBe(1n);

        expect(result.a).toBe(8n);
        expect(result.b).toBe(-4n);
        expect(result.c).toBe(-6n);
        expect(result.d).toBe(2n);
    });
});
