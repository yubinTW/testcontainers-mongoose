import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc')
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const EXPECTED_TARBALL_FILES = [
  'README.md',
  'dist/containerLifecycle.d.ts',
  'dist/containerLifecycle.js',
  'dist/index.d.ts',
  'dist/index.js',
  'dist/ownedConnection.d.ts',
  'dist/ownedConnection.js',
  'dist/startedMongoTestContainer.d.ts',
  'dist/startedMongoTestContainer.js',
  'dist/testcontainers-mongoose.d.ts',
  'dist/testcontainers-mongoose.js',
  'package.json'
]

const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })

const writeJson = (filePath, value) => {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

const createFixture = (rootDir, name, type, tarballPath) => {
  const fixtureDir = path.join(rootDir, name)
  fs.mkdirSync(fixtureDir, { recursive: true })
  writeJson(path.join(fixtureDir, 'package.json'), {
    name,
    version: '1.0.0',
    private: true,
    type
  })
  run(npmCmd, ['install', '--no-audit', '--no-fund', '--prefer-offline', tarballPath], fixtureDir)
  return fixtureDir
}

const runRuntimeChecks = (fixtureDir, files) => {
  for (const [filename, source] of Object.entries(files)) {
    const target = path.join(fixtureDir, filename)
    fs.writeFileSync(target, source, 'utf8')
    run(process.execPath, [target], fixtureDir)
  }
}

const verifyTypeScriptConsumer = (fixtureDir, tsconfigName, tsconfig, entryName, source, runCompiled = false) => {
  const tsconfigPath = path.join(fixtureDir, tsconfigName)
  const entryPath = path.join(fixtureDir, entryName)
  writeJson(tsconfigPath, tsconfig)
  fs.writeFileSync(entryPath, source, 'utf8')
  run(process.execPath, [tscBin, '--project', tsconfigPath], fixtureDir)

  if (runCompiled) {
    const outDir = tsconfig.compilerOptions.outDir
    const compiledEntry = path.join(fixtureDir, outDir, entryName.replace(/\.ts$/, '.js'))
    run(process.execPath, [compiledEntry], fixtureDir)
  }
}

const main = () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-mongoose-pack-smoke-'))
  try {
    fs.rmSync(path.join(repoRoot, 'dist'), { recursive: true, force: true })

    const packDir = path.join(tempRoot, 'pack')
    fs.mkdirSync(packDir, { recursive: true })

    // prepack runs `npm run build` automatically before creating the tarball.
    const packOutput = run(npmCmd, ['pack', '--json', '--pack-destination', packDir], repoRoot)
    const [packMeta] = JSON.parse(packOutput)
    const packedFiles = packMeta.files.map((entry) => entry.path).sort()
    assert.deepEqual(packedFiles, EXPECTED_TARBALL_FILES)

    const tarballPath = path.join(packDir, packMeta.filename)
    assert.ok(fs.existsSync(tarballPath), `Missing tarball at ${tarballPath}`)

    const sharedRuntimeAssertions = `
const assert = require('node:assert/strict')
const pkg = require('testcontainers-mongoose')
const {
  connect,
  closeDatabase,
  clearDatabase,
  getMongodbConnectionString,
  startedMongoTestContainerOf
} = require('testcontainers-mongoose')

const expectedExports = [
  'clearDatabase',
  'closeDatabase',
  'connect',
  'getMongodbConnectionString',
  'startedMongoTestContainerOf'
]
assert.deepEqual(Object.keys(pkg).sort(), expectedExports)
for (const fn of [connect, closeDatabase, clearDatabase, getMongodbConnectionString, startedMongoTestContainerOf]) {
  assert.equal(typeof fn, 'function')
}

assert.equal(require('testcontainers-mongoose/package.json').name, 'testcontainers-mongoose')
assert.throws(
  () => require('testcontainers-mongoose/dist/ownedConnection.js'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }
)
assert.throws(() => getMongodbConnectionString(), /Test container is not running/)

;(async () => {
  await assert.rejects(() => clearDatabase(), /test container is not running/)
  await closeDatabase()
  const esm = await import('testcontainers-mongoose')
  assert.equal(esm.connect, pkg.connect)
  assert.equal(esm.startedMongoTestContainerOf, pkg.startedMongoTestContainerOf)
})().catch((err) => {
  console.error(err)
  process.exit(1)
})
`

    const cjsFixture = createFixture(tempRoot, 'cjs-fixture', 'commonjs', tarballPath)
    runRuntimeChecks(cjsFixture, {
      'check.js': sharedRuntimeAssertions,
      'check.cjs': sharedRuntimeAssertions
    })

    verifyTypeScriptConsumer(
      cjsFixture,
      'tsconfig.nodenext.json',
      {
        include: ['consumer-nodenext.ts'],
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
          outDir: 'out-nodenext'
        }
      },
      'consumer-nodenext.ts',
      `import assert from 'node:assert/strict'
import * as dbHandler from 'testcontainers-mongoose'
import dbHandlerReq = require('testcontainers-mongoose')
import {
  connect,
  closeDatabase,
  clearDatabase,
  getMongodbConnectionString,
  startedMongoTestContainerOf,
  type StartedMongoTestContainer
} from 'testcontainers-mongoose'

const verifyTypes = async (): Promise<StartedMongoTestContainer | undefined> => {
  assert.equal(typeof dbHandler.connect, 'function')
  assert.equal(typeof dbHandlerReq.connect, 'function')
  assert.equal(dbHandler.connect, connect)
  assert.equal(typeof closeDatabase, 'function')
  assert.equal(typeof clearDatabase, 'function')
  assert.equal(typeof getMongodbConnectionString, 'function')
  assert.equal(typeof startedMongoTestContainerOf, 'function')
  return undefined
}

void verifyTypes().catch((err) => {
  console.error(err)
  process.exit(1)
})
`,
      true
    )

    verifyTypeScriptConsumer(
      cjsFixture,
      'tsconfig.node10.json',
      {
        include: ['consumer-node10.ts'],
        compilerOptions: {
          target: 'ES2020',
          module: 'CommonJS',
          moduleResolution: 'node',
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
          noEmit: true
        }
      },
      'consumer-node10.ts',
      `import * as dbHandler from 'testcontainers-mongoose'
import { startedMongoTestContainerOf, type StartedMongoTestContainer } from 'testcontainers-mongoose'

export type ContainerAlias = StartedMongoTestContainer
export const refs = [dbHandler.connect, startedMongoTestContainerOf]
`
    )

    const esmRuntimeAssertions = `
import assert from 'node:assert/strict'
import * as ns from 'testcontainers-mongoose'
import def from 'testcontainers-mongoose'
import {
  connect,
  closeDatabase,
  clearDatabase,
  getMongodbConnectionString,
  startedMongoTestContainerOf
} from 'testcontainers-mongoose'

const expectedExports = [
  'clearDatabase',
  'closeDatabase',
  'connect',
  'getMongodbConnectionString',
  'startedMongoTestContainerOf'
]
assert.deepEqual(Object.keys(def).sort(), expectedExports)
for (const name of expectedExports) {
  assert.equal(typeof ns[name], 'function')
  assert.equal(typeof def[name], 'function')
}
for (const fn of [connect, closeDatabase, clearDatabase, getMongodbConnectionString, startedMongoTestContainerOf]) {
  assert.equal(typeof fn, 'function')
}

assert.throws(() => ns.getMongodbConnectionString(), /Test container is not running/)
await assert.rejects(() => clearDatabase(), /test container is not running/)
await closeDatabase()
`

    const esmFixture = createFixture(tempRoot, 'esm-fixture', 'module', tarballPath)
    runRuntimeChecks(esmFixture, {
      'check.js': esmRuntimeAssertions,
      'check.mjs': esmRuntimeAssertions
    })

    const esmTsSource = `import assert from 'node:assert/strict'
import * as dbHandler from 'testcontainers-mongoose'
import dbHandlerDefault from 'testcontainers-mongoose'
import {
  connect,
  closeDatabase,
  clearDatabase,
  getMongodbConnectionString,
  startedMongoTestContainerOf,
  type StartedMongoTestContainer
} from 'testcontainers-mongoose'

const verifyTypes = async (): Promise<StartedMongoTestContainer | undefined> => {
  assert.equal(typeof dbHandler.connect, 'function')
  assert.equal(typeof dbHandlerDefault.connect, 'function')
  assert.equal(dbHandler.connect, connect)
  assert.equal(typeof closeDatabase, 'function')
  assert.equal(typeof clearDatabase, 'function')
  assert.equal(typeof getMongodbConnectionString, 'function')
  assert.equal(typeof startedMongoTestContainerOf, 'function')
  return undefined
}

await verifyTypes()
`

    verifyTypeScriptConsumer(
      esmFixture,
      'tsconfig.nodenext.json',
      {
        include: ['consumer-nodenext.ts'],
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          verbatimModuleSyntax: true,
          esModuleInterop: true,
          skipLibCheck: true,
          outDir: 'out-nodenext'
        }
      },
      'consumer-nodenext.ts',
      esmTsSource,
      true
    )

    verifyTypeScriptConsumer(
      esmFixture,
      'tsconfig.nodenext-nointerop.json',
      {
        include: ['consumer-nodenext-nointerop.ts'],
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          esModuleInterop: false,
          skipLibCheck: true,
          noEmit: true
        }
      },
      'consumer-nodenext-nointerop.ts',
      `import * as dbHandler from 'testcontainers-mongoose'
import {
  connect,
  closeDatabase,
  clearDatabase,
  getMongodbConnectionString,
  startedMongoTestContainerOf,
  type StartedMongoTestContainer
} from 'testcontainers-mongoose'

export type ContainerAlias = StartedMongoTestContainer
export const refs = [
  dbHandler.connect,
  connect,
  closeDatabase,
  clearDatabase,
  getMongodbConnectionString,
  startedMongoTestContainerOf
]
`
    )

    verifyTypeScriptConsumer(
      esmFixture,
      'tsconfig.bundler.json',
      {
        include: ['consumer-bundler.ts'],
        compilerOptions: {
          target: 'ESNext',
          module: 'ESNext',
          moduleResolution: 'bundler',
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
          noEmit: true
        }
      },
      'consumer-bundler.ts',
      esmTsSource
    )

    console.log(`Package smoke tests passed for ${packMeta.filename}`)
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
}

main()
