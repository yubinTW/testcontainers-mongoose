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
node --input-type=module - "$fixture" <<'JS'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  ssr: { noExternal: ['testcontainers-mongoose'] }
})
try {
  await server.ssrLoadModule(`/${process.argv[2]}/consumer.ts`)
} finally {
  await server.close()
}
JS
