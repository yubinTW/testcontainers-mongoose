#!/usr/bin/env sh
# Verify the actual npm tarball with a bundler-compatible consumer.
set -eu
fixture=$(mktemp -d .pack-smoke.XXXXXX)
trap 'rm -rf "$fixture"' EXIT
npm pack --ignore-scripts --pack-destination "$fixture" --json > "$fixture/pack.json"
archive=$(node -p "require('./$fixture/pack.json')[0].filename")
mkdir -p "$fixture/node_modules"
tar -xzf "$fixture/$archive" -C "$fixture"
mv "$fixture/package" "$fixture/node_modules/testcontainers-mongoose"
cat > "$fixture/package.json" <<'JSON'
{
  "name": "pack-consumer",
  "private": true,
  "type": "module"
}
JSON
cat > "$fixture/consumer.ts" <<'TS'
import * as helper from 'testcontainers-mongoose'
import type { StartedMongoTestContainer } from 'testcontainers-mongoose'

const factory: () => Promise<StartedMongoTestContainer> = helper.startedMongoTestContainerOf
for (const fn of [factory, helper.connect, helper.clearDatabase, helper.closeDatabase, helper.getMongodbConnectionString]) {
  if (typeof fn !== 'function') throw new Error('Missing public package export')
}
TS
./node_modules/.bin/tsc --noEmit --skipLibCheck --strict --target ESNext --module ESNext --moduleResolution bundler "$fixture/consumer.ts"
# Use the explicit Vite dependency, not vite-node (no longer provided by Vitest).
# Set root to the fixture directory and leave SSR externalization at its default
# so Vite resolves the packed CommonJS tarball instead of self-referencing the repo.
node --input-type=module - "$fixture" <<'JS'
import path from 'node:path'
import { createServer } from 'vite'

const server = await createServer({
  root: path.resolve(process.argv[2]),
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false }
})
try {
  await server.ssrLoadModule('/consumer.ts')
} finally {
  await server.close()
}
JS
