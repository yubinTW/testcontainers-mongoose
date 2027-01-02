# Testcontainers-mongoose

[![Node.js CI](https://github.com/yubinTW/testcontainers-mongoose/actions/workflows/node.js.yml/badge.svg)](https://github.com/yubinTW/testcontainers-mongoose/actions/workflows/node.js.yml)
[![NPM version](https://img.shields.io/npm/v/testcontainers-mongoose.svg?style=flat)](https://www.npmjs.com/package/testcontainers-mongoose)

a mongoose helper for using testcontainers with mongodb

https://www.npmjs.com/package/testcontainers-mongoose

## Installation

```
npm i -D testcontainers-mongoose
```

if using mongoose `7.x` version

```
npm i -D testcontainers-mongoose@2.2.2
```

## Node.js support and development

The main branch is developing v5.0.0 (not yet published). It requires Node.js 22.22.0+ within 22.x or Node.js 24.x and uses Mongoose 9 / MongoDB Node.js Driver 7 and Testcontainers 12. For existing Node.js 18/20 or Mongoose 8 projects, remain on v4.x subject to its known security limitations. See the [runtime support policy and migration notes](docs/support-policy.md). For new tests, explicitly select a supported MongoDB server image with a versioned tag, such as `mongo:8.0` (the Testcontainers MongoDB health check selects the shell based on the image tag); the legacy default is retained pending #40. Development uses Vitest 5 with V8 coverage, and the CI Quality gate includes a blocking high/critical npm dependency audit.

## Module format and supported imports

`testcontainers-mongoose` ships compiled CommonJS (`dist/index.js`) with TypeScript declarations (`dist/index.d.ts`) and an explicit `"exports"` map for `'testcontainers-mongoose'`.

- **ESM** (`.mjs` or `"type": "module"`):
  - `import * as dbHandler from 'testcontainers-mongoose'`
  - `import { connect, closeDatabase, clearDatabase, getMongodbConnectionString, startedMongoTestContainerOf } from 'testcontainers-mongoose'`
  - `import dbHandler from 'testcontainers-mongoose'`
- **CommonJS** (`.cjs` or `"type": "commonjs"`):
  - `const dbHandler = require('testcontainers-mongoose')`
  - `const { connect, closeDatabase, clearDatabase, getMongodbConnectionString, startedMongoTestContainerOf } = require('testcontainers-mongoose')`
- **TypeScript**:
  - Supports `moduleResolution` `"nodenext"` / `"node16"`, `"bundler"`, and `"node"`, including type imports such as `import type { StartedMongoTestContainer } from 'testcontainers-mongoose'`.

Internal subpath imports (such as `testcontainers-mongoose/dist/...`) are not part of the public `"exports"` map; always import from `'testcontainers-mongoose'`.

## Configuration

[Reference](https://github.com/testcontainers/testcontainers-node#configuration)

### Logs

- `DEBUG=testcontainers` Enable testcontainers logs
- `DEBUG=testcontainers:containers` Enable container logs
- `DEBUG=testcontainers*` Enable all logs

## Testcontainers

- `TESTCONTAINERS_RYUK_DISABLED=true` Disable ryuk
- `RYUK_CONTAINER_IMAGE=registry.mycompany.com/mirror/ryuk:0.3.0` Custom image for ryuk

## Usage

Testing with Vitest

```typescript
import * as dbHandler from 'testcontainers-mongoose'
import { describe, beforeAll, afterAll, afterEach, it, expect } from 'vitest'

describe('testcontainers-mongoose test', () => {
  beforeAll(async () => {
    await dbHandler.connect('harbor.yourcompany.com/mongo:8.0')
    // ...
  })
  afterAll(async () => {
    await dbHandler.closeDatabase()
  })

  afterEach(async () => {
    await dbHandler.clearDatabase()
  })

  it('some test using mongoose', async () => {
    // ...
  })
})
```

## Start Mongo Container without connect with mongoose

In case you want to connect the mongo by yourself

using `startedMongoTestContainerOf`

Get the mongo connection string by `.getUri()`.

### Cleanup and connection ownership

- The cleanup helpers only act on a connected default Mongoose connection using a direct connection to the exact endpoint of the running test container. Use `mongoose.connect(container.getUri(), { directConnection: true })` when connecting manually.
- `clearDatabase()` rejects if the default connection cannot be verified as belonging to the test container; it clears the registered Mongoose collections in the verified database.
- `closeDatabase()` closes only a verified default connection and stops the container. It does not drop a database or disconnect unrelated Mongoose connections.
- Automatic `connect()` owns a single container lifecycle. Concurrent or repeated calls while that lifecycle exists reject; call `closeDatabase()` before connecting again. A failed initialization attempts safe connection cleanup and container stop before reporting the original error.
- `closeDatabase()` is safe before initialization and on repeated calls. Concurrent teardown calls share one attempt. If container stop fails, teardown rejects and the container remains unavailable for new operations; call `closeDatabase()` again (or the manual handle's `stop()` / `closeDatabase()`) to retry. If connection close fails, container stop is still attempted, and both errors are retained in an `AggregateError` if both operations fail.
- Manual `stop()` stops only the container; it does not close connections. For concurrent manual `stop()` and `closeDatabase()`, the first teardown request determines whether connection cleanup is attempted. Once stop succeeds, later teardown calls are no-ops.
- If you use `mongoose.createConnection()` or a separate MongoDB client, manage that connection and its data yourself, then call `stop()` to stop the container.

Example

```typescript
import { startedMongoTestContainerOf, StartedMongoTestContainer } from 'testcontainers-mongoose'
import mongoose from 'mongoose'
import { describe, beforeAll, afterAll, afterEach, it, expect } from 'vitest'

describe('testcontainers-mongoose test', () => {
  let mongoTestContainer: StartedMongoTestContainer
  beforeAll(async () => {
    mongoTestContainer = await startedMongoTestContainerOf('harbor.yourcompany.com/mongo:8.0')
    await mongoose.connect(mongoTestContainer.getUri(), { directConnection: true })
  })
  afterAll(async () => {
    await mongoTestContainer.closeDatabase()
  })

  afterEach(async () => {
    await mongoTestContainer.clearDatabase()
  })

  it('some test case', async () => {
    // ...
  })
})
```
