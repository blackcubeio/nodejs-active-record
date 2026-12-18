/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import {
    phpAdd,
    phpDivide,
    phpInteger,
    phpIntdiv,
    phpModulo,
    phpMultiply,
    phpSubtract,
} from '@blackcube/nodejs-php-compat';
import { InvalidSegmentError } from '../hazeltree.errors';
import type { IMatrixValue } from '../hazeltree.interfaces';
import { Matrix } from './matrix';

/**
 * Helper class to ease node creation / management.
 *
 * It converts between the path notation (e.g. "1.2.3") and the matrix representation of the nested set algorithm
 * based on Dan Hazel's paper "Using rational numbers to key nested sets". A segment, an offset and the values of
 * the matrix of a node are integers: they are `bigint`.
 *
 * @see https://arxiv.org/abs/0806.3115v1
 */
export class TreeHelper {
    static readonly PATH_SEPARATOR = '.';

    /**
     * Build a bump matrix to shift node positions.
     *
     * @param offset bump size
     */
    static buildBumpMatrix(offset = 0n): Matrix {
        return new Matrix([
            1n,
            0n,
            offset,
            1n,
        ]);
    }

    /**
     * Build a move matrix to relocate a node from one position to another.
     *
     * Formula from Dan Hazel's paper (equation 3.18):
     * moveMatrix = toParent × bumpMatrix × fromParent⁻¹
     *
     * @param fromMatrix parent matrix where the node is detached
     * @param toMatrix parent matrix where the node is attached again
     * @param bump position offset (newSegment - oldSegment)
     */
    static buildMoveMatrix(fromMatrix: Matrix, toMatrix: Matrix, bump = 0n): Matrix {
        const bumpMatrix = TreeHelper.buildBumpMatrix(bump);
        const fromInverse = fromMatrix.inverse();

        return toMatrix.multiply(bumpMatrix).multiply(fromInverse);
    }

    /**
     * Build the matrix of a segment.
     *
     * @param segment segment number (must be > 0)
     * @throws InvalidSegmentError
     */
    static buildSegmentMatrix(segment: bigint): Matrix {
        if (segment <= 0n) {
            throw new InvalidSegmentError();
        }

        return new Matrix([
            1n,
            1n,
            segment,
            phpAdd(segment, 1n),
        ]);
    }

    /**
     * Convert between path and matrix notation.
     *
     * Path to matrix: the root matrix multiplied by the matrix of each segment. Example for path '2.4.3':
     * M = M₀ × S(2) × S(4) × S(3)
     *
     * Matrix to path: the segments are read by walking up the tree.
     *
     * @param element path in dot notation, or matrix
     * @returns the matrix of a path, the path of a matrix
     */
    static convert(element: string): Matrix;
    static convert(element: Matrix): string;
    static convert(element: string | Matrix): Matrix | string {
        let converted: Matrix | string;

        if (typeof element === 'string') {
            let matrix = TreeHelper.getRootMatrix();

            for (const segment of element.split(TreeHelper.PATH_SEPARATOR)) {
                matrix = matrix.multiply(TreeHelper.buildSegmentMatrix(BigInt(phpInteger(segment))));
            }
            converted = matrix;
        } else {
            const nodePath: bigint[] = [];
            let currentMatrix: Matrix | null = element;

            do {
                nodePath.push(TreeHelper.getLastSegment(currentMatrix));
                currentMatrix = TreeHelper.getParent(currentMatrix);
            } while (currentMatrix !== null);
            converted = nodePath.reverse().join(TreeHelper.PATH_SEPARATOR);
        }

        return converted;
    }

    /**
     * Compute the matrices of the ancestors, without the database.
     *
     * This is the Euclidean algorithm of Dan Hazel's paper (section 2.2, figure 4): every ancestor comes from the
     * values of the matrix only.
     *
     * @param numerator the 'a' (nv) value of the node, an integer
     * @param denominator the 'c' (dv) value of the node, an integer
     * @returns the matrices of the ancestors, from the root to the direct parent
     * @throws TypeError when a value is not an integer
     */
    static getAncestorMatrices(numerator: IMatrixValue, denominator: IMatrixValue): Matrix[] {
        if (typeof numerator !== 'bigint' || typeof denominator !== 'bigint') {
            throw new TypeError('TreeHelper.getAncestorMatrices(): the numerator and the denominator must be of type bigint');
        }

        const ancestors: Matrix[] = [];
        let currentNumerator = numerator;
        let currentDenominator = denominator;
        let ancNv: IMatrixValue = 0n;
        let ancDv: IMatrixValue = 1n;
        let ancSnv: IMatrixValue = 1n;
        let ancSdv: IMatrixValue = 0n;

        while (currentNumerator > 0n && currentDenominator > 0n) {
            const div = phpIntdiv(currentNumerator, currentDenominator);
            const mod = phpModulo(currentNumerator, currentDenominator);

            ancNv = phpAdd(ancNv, phpMultiply(div, ancSnv));
            ancDv = phpAdd(ancDv, phpMultiply(div, ancSdv));
            ancSnv = phpAdd(ancNv, ancSnv);
            ancSdv = phpAdd(ancDv, ancSdv);

            ancestors.push(new Matrix([
                ancNv,
                ancSnv,
                ancDv,
                ancSdv,
            ]));

            currentNumerator = mod;
            if (currentNumerator !== 0n) {
                currentDenominator = phpModulo(currentDenominator, mod);
                if (currentDenominator === 0n) {
                    currentDenominator = 1n;
                }
            }
        }

        ancestors.pop();

        return ancestors;
    }

    /**
     * Compute the paths of the ancestors, without the database.
     *
     * @returns the paths of the ancestors, from the root to the direct parent
     */
    static getAncestorPaths(path: string): string[] {
        const matrix = TreeHelper.convert(path);
        const ancestorMatrices = TreeHelper.getAncestorMatrices(matrix.a, matrix.c);

        return ancestorMatrices.map((ancestorMatrix) => TreeHelper.convert(ancestorMatrix));
    }

    /**
     * The base path: the path without its last segment.
     */
    static getBasePath(element: Matrix | string): string {
        const path = element instanceof Matrix ? TreeHelper.convert(element) : element;
        const elements = path.split(TreeHelper.PATH_SEPARATOR);

        elements.pop();

        return elements.join(TreeHelper.PATH_SEPARATOR);
    }

    /**
     * The last segment number of a path or of a matrix.
     */
    static getLastSegment(element: Matrix | string): bigint {
        let lastSegment: bigint;

        if (element instanceof Matrix) {
            lastSegment = BigInt(phpInteger(phpDivide(element.a, phpSubtract(element.b, element.a))));
        } else {
            const path = element.split(TreeHelper.PATH_SEPARATOR);

            lastSegment = BigInt(phpInteger(path[path.length - 1]));
        }

        return lastSegment;
    }

    /**
     * The left border value of a path or of a matrix.
     */
    static getLeft(element: string | Matrix): number {
        const matrix = typeof element === 'string' ? TreeHelper.convert(element) : element;

        return Number(phpDivide(matrix.a, matrix.c));
    }

    /**
     * The level of a path or of a matrix, starting at 1.
     */
    static getLevel(element: string | Matrix): number {
        const path = element instanceof Matrix ? TreeHelper.convert(element) : element;

        return path.split(TreeHelper.PATH_SEPARATOR).length;
    }

    /**
     * The matrix of the parent of a path or of a matrix, `null` when the element is a root.
     */
    static getParent(element: string | Matrix): Matrix | null {
        const matrix = typeof element === 'string' ? TreeHelper.convert(element) : element;
        let parentMatrix: Matrix | null = null;

        if (matrix.c > 0 && matrix.d > 0) {
            const leafMatrix = TreeHelper.buildSegmentMatrix(TreeHelper.getLastSegment(matrix));
            const candidateMatrix = matrix.multiply(leafMatrix.inverse());

            if (candidateMatrix.a > 0) {
                parentMatrix = candidateMatrix;
            }
        }

        return parentMatrix;
    }

    /**
     * The right border value of a path or of a matrix.
     */
    static getRight(element: string | Matrix): number {
        const matrix = typeof element === 'string' ? TreeHelper.convert(element) : element;

        return Number(phpDivide(matrix.b, matrix.d));
    }

    /**
     * The root matrix (swap matrix M₀): the starting point of every conversion of a path to a matrix.
     * IMPORTANT: this is NOT an identity matrix!
     *
     * Per Dan Hazel's paper (equation 3.5):
     * M₀ = | 0  1 |
     *      | 1  0 |
     *
     * This "swap" matrix ensures det(M) = -1 for all nodes, which keeps the inverse in integers.
     */
    static getRootMatrix(): Matrix {
        return new Matrix([
            0n,
            1n,
            1n,
            0n,
        ]);
    }

    /**
     * Whether a path is an ancestor of another, without the database.
     */
    static isAncestorOf(ancestorPath: string, descendantPath: string): boolean {
        const ancestorPaths = TreeHelper.getAncestorPaths(descendantPath);

        return ancestorPaths.includes(ancestorPath) === true;
    }
}
