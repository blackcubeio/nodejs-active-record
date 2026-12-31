/**
 * The test suite of the package — a real MySQL / MariaDB database, real rows, no mock.
 *
 * The tests run as ES modules (`--experimental-vm-modules` in `npm test`, `useESM` here), as the package is one. The
 * spec files are in `tests/`. They run one after the other (`maxWorkers: 1`): each suite drops and creates its tables
 * in its hooks, and thirty-two of them at once on one server go past the time a hook is given.
 */
export default {
    maxWorkers: 1,
    moduleFileExtensions: ['js', 'json', 'ts'],
    rootDir: '.',
    roots: ['<rootDir>/tests'],
    testRegex: '.*\\.spec\\.ts$',
    extensionsToTreatAsEsm: ['.ts'],
    transform: {
        '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.spec.json', useESM: true }],
    },
    testEnvironment: 'node',
};
