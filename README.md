# @blackcube/active-record

The models of Blackcube for Node, on `@blackcube/query`: a row of a table as an object, queries that give models,
relations and events — with named scopes, Elastic (dynamic properties described by a JSON Schema, stored in one JSON
column) and Hazeltree (trees on rational numbers). The port of `yiisoft/active-record` and of `blackcube/active-record`:
the same method names, the same SQL, the same rows. No framework. MySQL and MariaDB.

Documentation: [docs/](docs/index.md) for developers, [llm-doc/](llm-doc/index.md) for LLMs — both shipped in the
package.

## Installation

```bash
npm install @blackcube/active-record @blackcube/query
```

The decorators are the ones of TypeScript: `"experimentalDecorators": true` in `tsconfig.json`.

## Usage

```typescript
import { Connection } from '@blackcube/query';
import { ActiveRecord, ConnectionProvider } from '@blackcube/active-record';

ConnectionProvider.set(new Connection({ url: 'mysql://login:password@127.0.0.1:3306/blackcube' }));

class Contact extends ActiveRecord {
    id?: number;
    name: string | null = null;
    email: string | null = null;

    override tableName(): string {
        return '{{%contacts}}';
    }
}

const contact = new Contact();
contact.name = 'Qiang';
await contact.save();                                            // INSERT; contact.id is the key the table gave

const found = await Contact.query().where({ id: contact.id }).one();
```

| | |
|---|---|
| [docs/models.md](docs/models.md) | models, queries, relations, events, access decorators |
| [docs/api.md](docs/api.md) | named scopes, column qualification, formulae |
| [docs/elastic.md](docs/elastic.md) | dynamic properties from a JSON Schema |
| [docs/hazeltree.md](docs/hazeltree.md) | trees on rational numbers |
| [docs/installation.md](docs/installation.md), [docs/integration.md](docs/integration.md) | the connection, the tables, the wiring by feature |

## Related packages

| Package | |
|---|---|
| [`blackcube/active-record`](https://packagist.org/packages/blackcube/active-record) ([GitHub](https://github.com/blackcubeio/active-record)) | the PHP original |
| [`@blackcube/nestjs-active-record`](https://www.npmjs.com/package/@blackcube/nestjs-active-record) ([GitHub](https://github.com/blackcubeio/nestjs-active-record)) | the validation of the Elastic properties of these models in a NestJS application, errors by property |
| [`blackcube-hazeltree`](https://crates.io/crates/blackcube-hazeltree) ([GitHub](https://github.com/blackcubeio/rust-hazeltree)) | the Hazeltree alone, for Rust |

## Tests

`npm test`: the Cests of the PHP package, case for case, and what the PHP gave for the same calls, on a real
database. `DB_URL` (`mysql://login:password@host:port/databaseName`) and `DB_TABLE_PREFIX`, in a `.env` file or in the
environment; the suite creates and drops tables of its own, named `nodeAr...`. Without `DB_URL` the cases that need a
database are skipped.

## License

BSD-3-Clause, see [LICENSE.md](LICENSE.md).
