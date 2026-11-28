/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { IMatrixData, IMatrixValue } from '../src/hazeltree/hazeltree.interfaces';
import { Matrix } from '../src/hazeltree/helpers/matrix';
import { TreeHelper } from '../src/hazeltree/helpers/tree-helper';
import { fixture } from './support/fixture-helper';

interface IMeasuredPath {
    path: string;
    [measure: string]: unknown;
}

interface IMeasuredMove {
    from: string;
    to: string;
    bump: string;
    matrix: unknown;
    determinant: unknown;
}

interface IMeasuredMatrix {
    matrix: string[];
    [measure: string]: unknown;
}

interface IMeasuredHelpers {
    paths: IMeasuredPath[];
    moves: IMeasuredMove[];
    ancestors: unknown[];
    matrices: IMeasuredMatrix[];
    scalars: string[];
    segments: Array<[string, unknown]>;
    bumps: Array<[string, unknown]>;
    root: string[];
    separator: string;
}

/**
 * The errors of the PHP, by the name of the error raised here.
 */
const PHP_ERRORS: Record<string, string> = {
    DivisionByZeroError: 'DivisionByZeroError',
    InvalidSegmentError: 'Blackcube\\ActiveRecord\\Hazeltree\\Exceptions\\InvalidSegmentException',
};

/**
 * The value PHP wrote: `i:<digits>` is an integer, `f:<8 bytes in hexadecimal>` a float.
 */
function value(written: string): IMatrixValue {
    const content = written.slice(2);

    return written.startsWith('i:') === true ? BigInt(content) : Buffer.from(content, 'hex').readDoubleBE(0);
}

/**
 * A result written as the PHP wrote its own: an integer `i:<digits>`, a float `f:<8 bytes in hexadecimal>`, a matrix
 * its four values, a list each of its items.
 */
function written(result: unknown): unknown {
    let text: unknown = result;

    if (typeof result === 'bigint') {
        text = `i:${result}`;
    } else if (typeof result === 'number') {
        const bytes = Buffer.alloc(8);

        bytes.writeDoubleBE(result, 0);
        text = `f:${bytes.toString('hex')}`;
    } else if (result instanceof Matrix) {
        text = result.toArray().map((item) => written(item));
    } else if (Array.isArray(result) === true) {
        text = (result as unknown[]).map((item) => written(item));
    }

    return text;
}

/**
 * What a call gives, or the error it raises under the name and the message of the PHP.
 */
function measured(call: () => unknown): unknown {
    let result: unknown;

    try {
        result = written(call());
    } catch (error: unknown) {
        if (error instanceof TypeError) {
            result = 'e:TypeError';
        } else if (error instanceof Error) {
            result = `e:${PHP_ERRORS[error.name] ?? error.name}:${error.message}`;
        } else {
            result = 'e:unknown';
        }
    }

    return result;
}

/**
 * Everything the PHP measured for a path.
 */
function pathMeasures(path: string): IMeasuredPath {
    return {
        path,
        matrix: measured(() => TreeHelper.convert(path)),
        determinant: measured(() => TreeHelper.convert(path).getDeterminant()),
        inverse: measured(() => TreeHelper.convert(path).inverse()),
        left: measured(() => TreeHelper.getLeft(path)),
        right: measured(() => TreeHelper.getRight(path)),
        level: measured(() => BigInt(TreeHelper.getLevel(path))),
        matrixLevel: measured(() => BigInt(TreeHelper.getLevel(TreeHelper.convert(path)))),
        lastSegment: measured(() => TreeHelper.getLastSegment(path)),
        matrixLastSegment: measured(() => TreeHelper.getLastSegment(TreeHelper.convert(path))),
        basePath: measured(() => TreeHelper.getBasePath(path)),
        matrixBasePath: measured(() => TreeHelper.getBasePath(TreeHelper.convert(path))),
        parent: measured(() => TreeHelper.getParent(path)),
        back: measured(() => TreeHelper.convert(TreeHelper.convert(path))),
        ancestorMatrices: measured(() => {
            const matrix = TreeHelper.convert(path);

            return TreeHelper.getAncestorMatrices(matrix.a, matrix.c);
        }),
        ancestorPaths: measured(() => TreeHelper.getAncestorPaths(path)),
    };
}

/**
 * `Matrix` and `TreeHelper` against the PHP. `php-hazeltree-helpers.json` holds what blackcube/active-record gave
 * with PHP 8.5 for 34 paths — deep ones past the 64 bits and paths that are not paths among them —, 9 moves, the
 * 1 156 pairs of these paths as ancestor and descendant, and 15 matrices of integers and floats.
 */
describe('Matrix and TreeHelper, as the PHP computes them', () => {
    let php: IMeasuredHelpers;

    beforeAll(async () => {
        php = await fixture<IMeasuredHelpers>('php-hazeltree-helpers.json');
    });

    it('gives for every measured path what the PHP gives', () => {
        expect(php.paths.length).toBe(34);
        expect(php.paths.map((path) => pathMeasures(path.path))).toEqual(php.paths);
    });

    it('builds every measured move matrix as the PHP does', () => {
        const moves = php.moves.map((move) => {
            const build = (): Matrix => TreeHelper.buildMoveMatrix(
                TreeHelper.convert(move.from),
                TreeHelper.convert(move.to),
                value(move.bump) as bigint,
            );

            return {
                from: move.from,
                to: move.to,
                bump: move.bump,
                matrix: measured(build),
                determinant: measured(() => build().getDeterminant()),
            };
        });

        expect(php.moves.length).toBe(9);
        expect(moves).toEqual(php.moves);
    });

    it('tells every measured pair of paths ancestor or not as the PHP does', () => {
        const paths = php.paths.map((path) => path.path);
        const ancestors: unknown[] = [];

        for (const ancestorPath of paths) {
            for (const descendantPath of paths) {
                ancestors.push(measured(() => TreeHelper.isAncestorOf(ancestorPath, descendantPath)));
            }
        }

        expect(php.ancestors.length).toBe(1156);
        expect(ancestors).toEqual(php.ancestors);
    });

    it('computes every measured matrix as the PHP does', () => {
        const scalars = php.scalars.map((scalar) => value(scalar));
        const all = php.matrices.map((item) => new Matrix(item.matrix.map((text) => value(text)) as IMatrixData));
        const matrices = all.map((matrix) => ({
            matrix: written(matrix),
            determinant: measured(() => matrix.getDeterminant()),
            adjugate: measured(() => matrix.adjugate()),
            inverse: measured(() => matrix.inverse()),
            transpose: measured(() => matrix.transpose()),
            scaled: scalars.map((scalar) => measured(() => matrix.multiply(scalar))),
            multiplied: all.map((other) => measured(() => matrix.multiply(other))),
            parent: measured(() => TreeHelper.getParent(matrix)),
            lastSegment: measured(() => TreeHelper.getLastSegment(matrix)),
            left: measured(() => TreeHelper.getLeft(matrix)),
            right: measured(() => TreeHelper.getRight(matrix)),
        }));

        expect(php.matrices.length).toBe(15);
        expect(matrices).toEqual(php.matrices);
    });

    it('builds the segment, bump and root matrices as the PHP does', () => {
        const segments = php.segments.map(([segment]) => [segment, measured(() => TreeHelper.buildSegmentMatrix(value(segment) as bigint))]);
        const bumps = php.bumps.map(([offset]) => [offset, measured(() => TreeHelper.buildBumpMatrix(value(offset) as bigint))]);

        expect(segments).toEqual(php.segments);
        expect(bumps).toEqual(php.bumps);
        expect(written(TreeHelper.getRootMatrix())).toEqual(php.root);
        expect(TreeHelper.PATH_SEPARATOR).toBe(php.separator);
    });
});
