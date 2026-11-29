/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

/**
 * The statements that drop and create a table of elastic schemas, as the migration of the PHP creates it
 * (`Elastic/Migrations/M000000000000CreateElasticSchemas.php`). Each suite has one under a name of its own: the test
 * base holds the table of the applications, which the suite leaves alone.
 */
export function schemasTable(table: string): string[] {
    return [
        `DROP TABLE IF EXISTS ${table}`,
        `CREATE TABLE ${table} ([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[name]] VARCHAR(255) NOT NULL UNIQUE, [[schema]] TEXT, [[view]] VARCHAR(255), [[dateCreate]] DATETIME NOT NULL, [[dateUpdate]] DATETIME)`,
    ];
}
