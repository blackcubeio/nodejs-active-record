/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { InvalidSegmentError } from '../src/hazeltree/hazeltree.errors';
import { Matrix } from '../src/hazeltree/helpers/matrix';
import { TreeHelper } from '../src/hazeltree/helpers/tree-helper';

/**
 * `assertEqualsWithDelta()` of the PHP suite.
 */
function expectWithDelta(expected: number, actual: number, delta: number): void {
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(delta);
}

/**
 * `TreeHelperCest` of blackcube/active-record, case for case. An integer of the PHP is a `bigint` here — a segment,
 * an offset, a value of the matrix of a node — a float is a `number`, and so is a level.
 */
describe('TreeHelper', () => {
    it('testBuildSegmentMatrixForSegment1', () => {
        const matrix = TreeHelper.buildSegmentMatrix(1n);

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(1n);
        expect(matrix.c).toBe(1n);
        expect(matrix.d).toBe(2n);
    });

    it('testBuildSegmentMatrixForSegment2', () => {
        const matrix = TreeHelper.buildSegmentMatrix(2n);

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(1n);
        expect(matrix.c).toBe(2n);
        expect(matrix.d).toBe(3n);
    });

    it('testBuildSegmentMatrixForSegment5', () => {
        const matrix = TreeHelper.buildSegmentMatrix(5n);

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(1n);
        expect(matrix.c).toBe(5n);
        expect(matrix.d).toBe(6n);
    });

    it('testBuildSegmentMatrixThrowsForZero', () => {
        expect(() => TreeHelper.buildSegmentMatrix(0n)).toThrow(InvalidSegmentError);
    });

    it('testBuildSegmentMatrixThrowsForNegative', () => {
        expect(() => TreeHelper.buildSegmentMatrix(-1n)).toThrow(InvalidSegmentError);
    });

    it('testBuildBumpMatrixWithZeroOffset', () => {
        const matrix = TreeHelper.buildBumpMatrix(0n);

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(0n);
        expect(matrix.c).toBe(0n);
        expect(matrix.d).toBe(1n);
    });

    it('testBuildBumpMatrixWithPositiveOffset', () => {
        const matrix = TreeHelper.buildBumpMatrix(3n);

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(0n);
        expect(matrix.c).toBe(3n);
        expect(matrix.d).toBe(1n);
    });

    it('testBuildBumpMatrixWithNegativeOffset', () => {
        const matrix = TreeHelper.buildBumpMatrix(-2n);

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(0n);
        expect(matrix.c).toBe(-2n);
        expect(matrix.d).toBe(1n);
    });

    it('testConvertSingleSegmentPath', () => {
        const matrix = TreeHelper.convert('1');

        expect(matrix.a).toBe(1n);
        expect(matrix.b).toBe(2n);
        expect(matrix.c).toBe(1n);
        expect(matrix.d).toBe(1n);
    });

    it('testConvertPathToMatrix1', () => {
        const matrix = TreeHelper.convert('1');

        expect(TreeHelper.getLeft(matrix)).toBe(1);
        expect(TreeHelper.getRight(matrix)).toBe(2);
    });

    it('testConvertPathToMatrix2', () => {
        const matrix = TreeHelper.convert('2');

        expectWithDelta(2, TreeHelper.getLeft(matrix), 0.0001);
        expectWithDelta(3, TreeHelper.getRight(matrix), 0.0001);
    });

    it('testConvertPathToMatrix1_1', () => {
        const matrix = TreeHelper.convert('1.1');

        const left = TreeHelper.getLeft(matrix);
        const right = TreeHelper.getRight(matrix);

        expect(left).toBeGreaterThan(1);
        expect(right).toBeLessThan(2);
        expect(left).toBeLessThan(right);
    });

    it('testConvertPathToMatrix1_2', () => {
        const matrix = TreeHelper.convert('1.2');

        const left = TreeHelper.getLeft(matrix);
        const right = TreeHelper.getRight(matrix);

        expect(left).toBeGreaterThan(1);
        expect(right).toBeLessThan(2);
        expect(left).toBeLessThan(right);
    });

    it('testConvertPathToMatrixDeep', () => {
        const matrix = TreeHelper.convert('1.2.3');

        const left = TreeHelper.getLeft(matrix);
        const right = TreeHelper.getRight(matrix);

        expect(left).toBeLessThan(right);
    });

    it('testConvertMatrixToPathRoundTrip1', () => {
        const path = '1';
        const matrix = TreeHelper.convert(path);
        const result = TreeHelper.convert(matrix);

        expect(result).toBe(path);
    });

    it('testConvertMatrixToPathRoundTrip2', () => {
        const path = '2';
        const matrix = TreeHelper.convert(path);
        const result = TreeHelper.convert(matrix);

        expect(result).toBe(path);
    });

    it('testConvertMatrixToPathRoundTrip1_1', () => {
        const path = '1.1';
        const matrix = TreeHelper.convert(path);
        const result = TreeHelper.convert(matrix);

        expect(result).toBe(path);
    });

    it('testConvertMatrixToPathRoundTrip1_2_3', () => {
        const path = '1.2.3';
        const matrix = TreeHelper.convert(path);
        const result = TreeHelper.convert(matrix);

        expect(result).toBe(path);
    });

    it('testConvertMatrixToPathRoundTripDeep', () => {
        const path = '3.1.4.1.5';
        const matrix = TreeHelper.convert(path);
        const result = TreeHelper.convert(matrix);

        expect(result).toBe(path);
    });

    it('testGetLastSegmentFromPathSingle', () => {
        expect(TreeHelper.getLastSegment('1')).toBe(1n);
        expect(TreeHelper.getLastSegment('5')).toBe(5n);
    });

    it('testGetLastSegmentFromPathMultiple', () => {
        expect(TreeHelper.getLastSegment('1.2.3')).toBe(3n);
        expect(TreeHelper.getLastSegment('1.2.3.4.5.6.7')).toBe(7n);
    });

    it('testGetLastSegmentFromMatrix', () => {
        const matrix = TreeHelper.convert('1.2.3');

        expect(TreeHelper.getLastSegment(matrix)).toBe(3n);
    });

    it('testGetLastSegmentFromMatrixSingle', () => {
        const matrix = TreeHelper.convert('5');

        expect(TreeHelper.getLastSegment(matrix)).toBe(5n);
    });

    it('testGetBasePathFromPathSingle', () => {
        expect(TreeHelper.getBasePath('1')).toBe('');
    });

    it('testGetBasePathFromPathMultiple', () => {
        expect(TreeHelper.getBasePath('1.2.3')).toBe('1.2');
        expect(TreeHelper.getBasePath('1.2')).toBe('1');
    });

    it('testGetBasePathFromMatrix', () => {
        const matrix = TreeHelper.convert('1.2.3');

        expect(TreeHelper.getBasePath(matrix)).toBe('1.2');
    });

    it('testExtractParentMatrixFromRoot', () => {
        const matrix = TreeHelper.convert('1');
        const parent = TreeHelper.getParent(matrix);

        expect(parent).toBeNull();
    });

    it('testExtractParentMatrixFromLevel2', () => {
        const matrix = TreeHelper.convert('1.2');
        const parent = TreeHelper.getParent(matrix);

        expect(parent).not.toBeNull();
        expect(TreeHelper.convert(parent as Matrix)).toBe('1');
    });

    it('testExtractParentMatrixFromLevel3', () => {
        const matrix = TreeHelper.convert('1.2.3');
        const parent = TreeHelper.getParent(matrix);

        expect(parent).not.toBeNull();
        expect(TreeHelper.convert(parent as Matrix)).toBe('1.2');
    });

    it('testGetLevelFromPathLevel1', () => {
        expect(TreeHelper.getLevel('1')).toBe(1);
        expect(TreeHelper.getLevel('5')).toBe(1);
    });

    it('testGetLevelFromPathLevel2', () => {
        expect(TreeHelper.getLevel('1.2')).toBe(2);
        expect(TreeHelper.getLevel('3.7')).toBe(2);
    });

    it('testGetLevelFromPathDeep', () => {
        expect(TreeHelper.getLevel('1.2.3.4.5')).toBe(5);
    });

    it('testGetLevelFromMatrixLevel1', () => {
        const matrix = TreeHelper.convert('1');

        expect(TreeHelper.getLevel(matrix)).toBe(1);
    });

    it('testGetLevelFromMatrixLevel2', () => {
        const matrix = TreeHelper.convert('1.2');

        expect(TreeHelper.getLevel(matrix)).toBe(2);
    });

    it('testGetLevelFromMatrixDeep', () => {
        const matrix = TreeHelper.convert('1.2.3.4.5');

        expect(TreeHelper.getLevel(matrix)).toBe(5);
    });

    it('testLeftRightOrdering', () => {
        const paths = ['1', '2', '1.1', '1.2', '2.1', '1.2.3'];

        for (const path of paths) {
            const matrix = TreeHelper.convert(path);
            const left = TreeHelper.getLeft(matrix);
            const right = TreeHelper.getRight(matrix);

            expect(left).toBeLessThan(right);
        }
    });

    it('testChildrenNestedWithinParent', () => {
        const parentMatrix = TreeHelper.convert('1');
        const parentLeft = TreeHelper.getLeft(parentMatrix);
        const parentRight = TreeHelper.getRight(parentMatrix);

        const childMatrix = TreeHelper.convert('1.1');
        const childLeft = TreeHelper.getLeft(childMatrix);
        const childRight = TreeHelper.getRight(childMatrix);

        expect(childLeft).toBeGreaterThan(parentLeft);
        expect(childRight).toBeLessThan(parentRight);
    });

    it('testSiblingsDoNotOverlap', () => {
        const sibling1Matrix = TreeHelper.convert('1.1');
        const sibling1Left = TreeHelper.getLeft(sibling1Matrix);
        const sibling1Right = TreeHelper.getRight(sibling1Matrix);

        const sibling2Matrix = TreeHelper.convert('1.2');
        const sibling2Left = TreeHelper.getLeft(sibling2Matrix);
        const sibling2Right = TreeHelper.getRight(sibling2Matrix);

        const noOverlap = (sibling1Right <= sibling2Left) || (sibling2Right <= sibling1Left);

        expect(noOverlap).toBe(true);
    });

    it('testBuildMoveMatrixNoBump', () => {
        const fromMatrix = TreeHelper.convert('1.1');
        const toMatrix = TreeHelper.convert('2.1');

        const moveMatrix = TreeHelper.buildMoveMatrix(fromMatrix, toMatrix, 0n);

        expect(moveMatrix).toBeInstanceOf(Matrix);
    });

    it('testBuildMoveMatrixWithBump', () => {
        const fromMatrix = TreeHelper.convert('1.1');
        const toMatrix = TreeHelper.convert('2.1');

        const moveMatrix = TreeHelper.buildMoveMatrix(fromMatrix, toMatrix, 1n);

        expect(moveMatrix).toBeInstanceOf(Matrix);
    });

    it('testPathSeparatorConstant', () => {
        expect(TreeHelper.PATH_SEPARATOR).toBe('.');
    });

    it('testGetRootMatrixReturnsSwapMatrix', () => {
        const root = TreeHelper.getRootMatrix();

        expect(root.a).toBe(0n);
        expect(root.b).toBe(1n);
        expect(root.c).toBe(1n);
        expect(root.d).toBe(0n);
    });

    it('testGetRootMatrixIsNotIdentity', () => {
        const root = TreeHelper.getRootMatrix();

        expect(root.a === 1n && root.b === 0n && root.c === 0n && root.d === 1n).toBe(false);
    });

    it('testGetRootMatrixDeterminantIsMinusOne', () => {
        const root = TreeHelper.getRootMatrix();

        expect(root.getDeterminant()).toBe(-1n);
    });

    it('testGetParentWithPathStringRoot', () => {
        const parent = TreeHelper.getParent('1');

        expect(parent).toBeNull();
    });

    it('testGetParentWithPathStringLevel2', () => {
        const parent = TreeHelper.getParent('1.2');

        expect(parent).not.toBeNull();
        expect(TreeHelper.convert(parent as Matrix)).toBe('1');
    });

    it('testGetParentWithPathStringLevel3', () => {
        const parent = TreeHelper.getParent('2.4.3');

        expect(parent).not.toBeNull();
        expect(TreeHelper.convert(parent as Matrix)).toBe('2.4');
    });

    it('testGetParentWithPathStringDeep', () => {
        const parent = TreeHelper.getParent('1.2.3.4.5');

        expect(parent).not.toBeNull();
        expect(TreeHelper.convert(parent as Matrix)).toBe('1.2.3.4');
    });

    it('testGetLeftWithPathString', () => {
        const left = TreeHelper.getLeft('1');

        expect(left).toBe(1.0);
    });

    it('testGetRightWithPathString', () => {
        const right = TreeHelper.getRight('1');

        expect(right).toBe(2.0);
    });

    it('testGetLeftRightWithPathStringPath2', () => {
        expect(TreeHelper.getLeft('2')).toBe(2.0);
        expect(TreeHelper.getRight('2')).toBe(3.0);
    });

    it('testGetLeftRightWithPathStringDeep', () => {
        const left = TreeHelper.getLeft('1.2.3');
        const right = TreeHelper.getRight('1.2.3');

        expect(left).toBeLessThan(right);
        expect(left).toBeGreaterThan(1.0);
        expect(right).toBeLessThan(2.0);
    });

    it('testPaperFigure3Path2Values', () => {
        const matrix = TreeHelper.convert('2');

        expect(matrix.a).toBe(2n);
        expect(matrix.b).toBe(3n);
        expect(matrix.c).toBe(1n);
        expect(matrix.d).toBe(1n);
    });

    it('testPaperFigure3Path243Values', () => {
        const matrix = TreeHelper.convert('2.4.3');

        expect(matrix.a).toBe(65n);
        expect(matrix.b).toBe(82n);
        expect(matrix.c).toBe(23n);
        expect(matrix.d).toBe(29n);
    });

    it('testPaperFigure3Path243LeftRight', () => {
        const matrix = TreeHelper.convert('2.4.3');

        expectWithDelta(65 / 23, TreeHelper.getLeft(matrix), 0.0001);
        expectWithDelta(82 / 29, TreeHelper.getRight(matrix), 0.0001);
    });

    it('testDeterminantAlwaysMinusOneForAllPaths', () => {
        const paths = ['1', '2', '3', '10', '1.1', '1.2', '2.4', '1.2.3', '2.4.3', '1.2.3.4.5.6.7.8.9.10'];

        for (const path of paths) {
            const matrix = TreeHelper.convert(path);

            expect(matrix.getDeterminant()).toBe(-1n);
        }
    });

    it('testMatrixMultiplicationChain', () => {
        const root = TreeHelper.getRootMatrix();
        const s2 = TreeHelper.buildSegmentMatrix(2n);
        const s4 = TreeHelper.buildSegmentMatrix(4n);
        const s3 = TreeHelper.buildSegmentMatrix(3n);

        const result = root.multiply(s2).multiply(s4).multiply(s3);
        const expected = TreeHelper.convert('2.4.3');

        expect(result.a).toBe(expected.a);
        expect(result.b).toBe(expected.b);
        expect(result.c).toBe(expected.c);
        expect(result.d).toBe(expected.d);
    });

    it('testGetAncestorMatricesForRootReturnsEmpty', () => {
        const matrix = TreeHelper.convert('1');
        const ancestors = TreeHelper.getAncestorMatrices(matrix.a, matrix.c);

        expect(ancestors).toEqual([]);
    });

    it('testGetAncestorMatricesForLevel2ReturnsOne', () => {
        const matrix = TreeHelper.convert('2.4');
        const ancestors = TreeHelper.getAncestorMatrices(matrix.a, matrix.c);

        expect(ancestors.length).toBe(1);
        expect(TreeHelper.convert(ancestors[0])).toBe('2');
    });

    it('testGetAncestorMatricesForLevel3ReturnsTwo', () => {
        const matrix = TreeHelper.convert('2.4.3');
        const ancestors = TreeHelper.getAncestorMatrices(matrix.a, matrix.c);

        expect(ancestors.length).toBe(2);
        expect(TreeHelper.convert(ancestors[0])).toBe('2');
        expect(TreeHelper.convert(ancestors[1])).toBe('2.4');
    });

    it('testGetAncestorMatricesOrderIsRootToParent', () => {
        const matrix = TreeHelper.convert('1.2.3.4');
        const ancestors = TreeHelper.getAncestorMatrices(matrix.a, matrix.c);

        expect(ancestors.length).toBe(3);
        expect(TreeHelper.convert(ancestors[0])).toBe('1');
        expect(TreeHelper.convert(ancestors[1])).toBe('1.2');
        expect(TreeHelper.convert(ancestors[2])).toBe('1.2.3');
    });

    it('testGetAncestorPathsForRootReturnsEmpty', () => {
        const ancestors = TreeHelper.getAncestorPaths('1');

        expect(ancestors).toEqual([]);
    });

    it('testGetAncestorPathsForLevel2', () => {
        const ancestors = TreeHelper.getAncestorPaths('2.4');

        expect(ancestors).toEqual(['2']);
    });

    it('testGetAncestorPathsForLevel3', () => {
        const ancestors = TreeHelper.getAncestorPaths('2.4.3');

        expect(ancestors).toEqual(['2', '2.4']);
    });

    it('testGetAncestorPathsForDeepPath', () => {
        const ancestors = TreeHelper.getAncestorPaths('1.2.3.4.5');

        expect(ancestors).toEqual(['1', '1.2', '1.2.3', '1.2.3.4']);
    });

    it('testGetAncestorPathsWithLargeSegments', () => {
        const ancestors = TreeHelper.getAncestorPaths('10.20.30');

        expect(ancestors).toEqual(['10', '10.20']);
    });

    it('testIsAncestorOfReturnsTrueForDirectParent', () => {
        expect(TreeHelper.isAncestorOf('2.4', '2.4.3')).toBe(true);
    });

    it('testIsAncestorOfReturnsTrueForGrandparent', () => {
        expect(TreeHelper.isAncestorOf('2', '2.4.3')).toBe(true);
    });

    it('testIsAncestorOfReturnsTrueForRoot', () => {
        expect(TreeHelper.isAncestorOf('1', '1.2.3.4.5')).toBe(true);
    });

    it('testIsAncestorOfReturnsFalseForSameNode', () => {
        expect(TreeHelper.isAncestorOf('2.4.3', '2.4.3')).toBe(false);
    });

    it('testIsAncestorOfReturnsFalseForDescendant', () => {
        expect(TreeHelper.isAncestorOf('2.4.3', '2.4')).toBe(false);
    });

    it('testIsAncestorOfReturnsFalseForDifferentBranch', () => {
        expect(TreeHelper.isAncestorOf('1', '2.4.3')).toBe(false);
        expect(TreeHelper.isAncestorOf('1.1', '1.2.3')).toBe(false);
    });

    it('testIsAncestorOfReturnsFalseForSibling', () => {
        expect(TreeHelper.isAncestorOf('1.1', '1.2')).toBe(false);
        expect(TreeHelper.isAncestorOf('1.2', '1.1')).toBe(false);
    });

    it('testBuildMoveMatrixSameParentNoBump', () => {
        const parent = TreeHelper.convert('1');
        const moveMatrix = TreeHelper.buildMoveMatrix(parent, parent, 0n);

        expect(moveMatrix).toBeInstanceOf(Matrix);
    });

    it('testBuildMoveMatrixPreservesDeterminant', () => {
        const from = TreeHelper.convert('1');
        const to = TreeHelper.convert('2');
        const moveMatrix = TreeHelper.buildMoveMatrix(from, to, 1n);

        const det = moveMatrix.getDeterminant();

        expect(det).toBe(1n);
    });

    it('testBuildMoveMatrixFormula', () => {
        const fromParent = TreeHelper.convert('1.1');
        const toParent = TreeHelper.convert('2.1');

        const moveMatrix = TreeHelper.buildMoveMatrix(fromParent, toParent, 0n);

        const bumpMatrix = TreeHelper.buildBumpMatrix(0n);
        const fromInverse = fromParent.inverse();
        const expected = toParent.multiply(bumpMatrix).multiply(fromInverse);

        expect(moveMatrix.a).toBe(expected.a);
        expect(moveMatrix.b).toBe(expected.b);
        expect(moveMatrix.c).toBe(expected.c);
        expect(moveMatrix.d).toBe(expected.d);
    });

    it('testBuildMoveMatrixWithBumpFormula', () => {
        const parent = TreeHelper.convert('1.1');

        const moveMatrix = TreeHelper.buildMoveMatrix(parent, parent, 2n);

        const bumpMatrix = TreeHelper.buildBumpMatrix(2n);
        const parentInverse = parent.inverse();
        const expected = parent.multiply(bumpMatrix).multiply(parentInverse);

        expect(moveMatrix.a).toBe(expected.a);
        expect(moveMatrix.b).toBe(expected.b);
        expect(moveMatrix.c).toBe(expected.c);
        expect(moveMatrix.d).toBe(expected.d);
    });

    it('testBuildMoveMatrixDeterminantIsOne', () => {
        const testCases = [
            { from: '1.1', to: '2.1', bump: 0n },
            { from: '1.1', to: '1.1', bump: 2n },
            { from: '1.1', to: '1.1', bump: -1n },
            { from: '1.2.3', to: '2.1', bump: 5n },
        ];

        for (const testCase of testCases) {
            const from = TreeHelper.convert(testCase.from);
            const to = TreeHelper.convert(testCase.to);
            const moveMatrix = TreeHelper.buildMoveMatrix(from, to, testCase.bump);

            expect(moveMatrix.getDeterminant()).toBe(1n);
        }
    });

    it('testBuildMoveMatrixIntegerArithmetic', () => {
        const from = TreeHelper.convert('1.2.3');
        const to = TreeHelper.convert('2.1.4');
        const moveMatrix = TreeHelper.buildMoveMatrix(from, to, 2n);

        expect(typeof moveMatrix.a).toBe('bigint');
        expect(typeof moveMatrix.b).toBe('bigint');
        expect(typeof moveMatrix.c).toBe('bigint');
        expect(typeof moveMatrix.d).toBe('bigint');
    });

    it('testDeepPathRoundTrip', () => {
        const path = '1.2.3.4.5.6.7.8.9.10';
        const matrix = TreeHelper.convert(path);
        const result = TreeHelper.convert(matrix);

        expect(result).toBe(path);
    });

    it('testLargeSegmentValues', () => {
        const path = '100.200.300';
        const matrix = TreeHelper.convert(path);

        expect(matrix.getDeterminant()).toBe(-1n);
        expect(matrix.a > 0).toBe(true);
        expect(matrix.c > 0).toBe(true);

        expect(TreeHelper.convert(matrix)).toBe(path);
    });

    it('testNestedSetPropertiesHold', () => {
        const paths = ['1', '1.1', '1.2', '1.1.1', '1.1.2', '1.2.1', '2', '2.1'];

        for (const path of paths) {
            const matrix = TreeHelper.convert(path);
            const left = TreeHelper.getLeft(matrix);
            const right = TreeHelper.getRight(matrix);

            expect(left).toBeLessThan(right);

            const parent = TreeHelper.getParent(path);

            if (parent !== null) {
                const parentLeft = TreeHelper.getLeft(parent);
                const parentRight = TreeHelper.getRight(parent);

                expect(left).toBeGreaterThan(parentLeft);
                expect(right).toBeLessThan(parentRight);
            }
        }
    });

    it('testSiblingsAreContiguousOrTouching', () => {
        const siblings = ['1.1', '1.2', '1.3'];

        for (let i = 0; i < siblings.length - 1; i++) {
            const current = TreeHelper.convert(siblings[i]);
            const next = TreeHelper.convert(siblings[i + 1]);

            const currentRight = TreeHelper.getRight(current);
            const nextLeft = TreeHelper.getLeft(next);

            expectWithDelta(currentRight, nextLeft, 0.0001);
        }
    });

    it('testIntegerArithmeticPreserved', () => {
        const paths = ['1', '2.4.3', '1.2.3.4.5', '10.20.30'];

        for (const path of paths) {
            const matrix = TreeHelper.convert(path);

            expect(typeof matrix.a).toBe('bigint');
            expect(typeof matrix.b).toBe('bigint');
            expect(typeof matrix.c).toBe('bigint');
            expect(typeof matrix.d).toBe('bigint');
        }
    });

    it('testInverseIsIntegerArithmetic', () => {
        const matrix = TreeHelper.convert('2.4.3');
        const inverse = matrix.inverse();

        expect(typeof inverse.a).toBe('bigint');
        expect(typeof inverse.b).toBe('bigint');
        expect(typeof inverse.c).toBe('bigint');
        expect(typeof inverse.d).toBe('bigint');

        const product = matrix.multiply(inverse);

        expect(product.a).toBe(1n);
        expect(product.b).toBe(0n);
        expect(product.c).toBe(0n);
        expect(product.d).toBe(1n);
    });

    it('testGetParentReturnsNullForInvalidMatrix', () => {
        const invalidMatrix = new Matrix([1n, 2n, 0n, 1n]);
        const parent = TreeHelper.getParent(invalidMatrix);

        expect(parent).toBeNull();

        const invalidMatrix2 = new Matrix([1n, 2n, 1n, 0n]);
        const parent2 = TreeHelper.getParent(invalidMatrix2);

        expect(parent2).toBeNull();

        const invalidMatrix3 = new Matrix([1n, 2n, -1n, 1n]);
        const parent3 = TreeHelper.getParent(invalidMatrix3);

        expect(parent3).toBeNull();

        const invalidMatrix4 = new Matrix([1n, 2n, 1n, -1n]);
        const parent4 = TreeHelper.getParent(invalidMatrix4);

        expect(parent4).toBeNull();
    });

    it('testGetParentReturnsNullWhenParentAIsInvalid', () => {
        const rootMatrix = TreeHelper.getRootMatrix();
        const parent = TreeHelper.getParent(rootMatrix);

        expect(parent).toBeNull();
    });
});
