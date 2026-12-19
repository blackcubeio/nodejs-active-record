# Installation

```bash
npm install @blackcube/nodejs-active-record @blackcube/nodejs-query
```

## Requirements

- Node with ES2022
- TypeScript with `"experimentalDecorators": true` in `tsconfig.json` — the decorators are the legacy TypeScript
  ones, the form NestJS uses
- MySQL/MariaDB (for JSON column support and tree queries)
- `@blackcube/nodejs-query`, `@blackcube/nodejs-php-compat`, `ajv`

## Connection

```typescript
import { Connection } from '@blackcube/nodejs-query';
import { ConnectionProvider } from '@blackcube/nodejs-active-record';

ConnectionProvider.set(new Connection({ url: 'mysql://login:password@127.0.0.1:3306/blackcube', tablePrefix: '' }));
```

Every model takes this connection; `ConnectionProvider.set(connection, 'archive')` keeps another one under a name.
Set the connection before the first model is used; close it (`await connection.close()`) at the end of the process.

## Database setup

This package creates no table and has no migration: the tables are the ones the PHP migrations create.

### Elastic schemas table

```sql
CREATE TABLE `elasticSchemas` (
    `id` BIGINT PRIMARY KEY AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL UNIQUE,
    `schema` TEXT,
    `view` VARCHAR(255),
    `dateCreate` DATETIME NOT NULL,
    `dateUpdate` DATETIME
);
```

The table name is `{{%elasticSchemas}}`, with the prefix of the connection; `ElasticSchema.table` changes it.

### Model tables

For models using **Elastic**, add two columns:

```sql
ALTER TABLE `yourTable`
    ADD `elasticSchemaId` BIGINT NULL,
    ADD `_extras` JSON NULL,
    ADD FOREIGN KEY (`elasticSchemaId`) REFERENCES `elasticSchemas`(`id`) ON DELETE SET NULL;
```

Column names are customizable via `elasticColumn()` and `elasticSchemaColumn()`.

For models using **Hazeltree**, add four columns:

```sql
ALTER TABLE `yourTable`
    ADD `path` VARCHAR(255) NOT NULL UNIQUE,
    ADD `left` DECIMAL(25,22) NOT NULL,
    ADD `right` DECIMAL(25,22) NOT NULL,
    ADD `level` INT NOT NULL,
    ADD INDEX (`left`),
    ADD INDEX (`right`),
    ADD INDEX (`level`);
```

Column names are customizable via `leftColumn()`, `rightColumn()`, `pathColumn()`, `levelColumn()`.
