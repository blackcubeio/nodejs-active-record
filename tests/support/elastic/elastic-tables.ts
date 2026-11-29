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

/**
 * The statements that drop and create the table of the elastic test models, as the Cests of the PHP create it
 * (`tests/Support/Elastic/DatabaseCestTrait.php`).
 *
 * @param column the name of its text column
 */
export function modelsTable(table: string, column = 'title'): string[] {
    return [
        `DROP TABLE IF EXISTS ${table}`,
        `CREATE TABLE ${table} ([[id]] INT PRIMARY KEY AUTO_INCREMENT, [[${column}]] VARCHAR(255) NOT NULL, [[elasticSchemaId]] BIGINT, [[_extras]] TEXT)`,
    ];
}

/**
 * The statements that drop and create a table of the integration test models — articles, products, tags — as the
 * migrations of the Cests create them: a name column, a schema column that follows the table of the schemas, a JSON
 * column in a `TEXT`.
 *
 * @param columns the names of the name column, of the schema column and of the JSON column
 */
export function integrationTable(table: string, schemas: string, columns: [name: string, schema: string, json: string]): string[] {
    const [name, schema, json] = columns;
    const constraint = `fk-${table.replace(/[{}%]/g, '')}-${schema}`;

    return [
        `DROP TABLE IF EXISTS ${table}`,
        `CREATE TABLE ${table} ([[id]] BIGINT PRIMARY KEY AUTO_INCREMENT, [[${name}]] VARCHAR(255) NOT NULL, [[${schema}]] BIGINT, [[${json}]] TEXT, CONSTRAINT [[${constraint}]] FOREIGN KEY ([[${schema}]]) REFERENCES ${schemas}([[id]]) ON DELETE SET NULL ON UPDATE CASCADE)`,
    ];
}

/**
 * The statements that drop and create the table of the test models that combine the elastic properties with other
 * properties of their own: its JSON column is a `JSON`, and its schema a foreign key.
 */
export function combinedModelsTable(table: string, schemas: string): string[] {
    return [
        `DROP TABLE IF EXISTS ${table}`,
        `CREATE TABLE ${table} ([[id]] INT AUTO_INCREMENT PRIMARY KEY, [[name]] VARCHAR(255) NOT NULL, [[elasticSchemaId]] BIGINT NULL, [[_extras]] JSON NULL, CONSTRAINT [[fk-nodeArElasticCombined-schema]] FOREIGN KEY ([[elasticSchemaId]]) REFERENCES ${schemas}([[id]]) ON DELETE SET NULL)`,
    ];
}
