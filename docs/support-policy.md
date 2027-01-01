# Runtime support and quality gates

## v5.0.0 development (not yet published)

- Node.js: `^22.22.0 || ^24.0.0`. CI checks the minimum and latest patch in both lines (Linux). Node.js 18/20 and other Node majors are outside the v5 support policy.
- Mongoose: 9.x, initially locked to 9.14.2 with MongoDB Node.js Driver 7.10.1 (a transitive dependency of Mongoose, not a new direct dependency).
- Both upstream packages require Node.js >=20.19.0; the stricter project engine is intentional.
- Testcontainers and @testcontainers/mongodb: 12.x, initially locked together to 12.2.4. Core requires Node.js >=22.22; the existing engine policy is unchanged. Vitest 3 remains transitional until #46.
- The package version is 5.0.0-dev.0 to identify development of breaking changes. This is not a release, tag or npm publication.

## Migration from v4

The v4 CI matrix covered Node.js 18, 20, 22 and 24 with Mongoose 8. Upgrade the consumer runtime and Mongoose to 9 before adopting v5; consumers that rely on older APIs must remain on v4 with its known security limitations. No new v4 maintenance or security backport commitment is made here.

Review the [Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html) (middleware no longer uses the next callback, among other breaking changes) and [MongoDB driver upgrade guide](https://www.mongodb.com/docs/drivers/node/current/upgrade/). This helper uses promise-based connect, close and deleteMany and does not use middleware callbacks or the removed driver APIs. Continue using directConnection: true with manual connections; the cleanup ownership guard is unchanged.

Mongoose's [server compatibility table](https://mongoosejs.com/docs/compatibility.html) lists MongoDB 6/7/8/9 for Mongoose 9. Driver 7.10.1 still declares a minimum wire protocol corresponding to MongoDB 4.4; that alone does not establish upstream Mongoose support. The legacy default mongo:4.4.26 is retained and tested for regression only, not recommended or guaranteed for v5. The ownership and CRUD integration regressions also exercise mongo:8.0. Select a supported image explicitly for new tests. The complete server/architecture matrix and new default remain tracked in #40; the dependency/peer dependency model remains tracked in #37.

Testcontainers 11 removed default module images; both helper paths already pass an explicit image, so their public defaults and custom image arguments are preserved. Testcontainers 12 changes the generic default readiness strategy to prefer image health checks; the MongoDB module explicitly configures a replica-set health check and selects `mongo` or `mongosh` based on the image tag. Use versioned image tags (custom registries are supported; non-version tags may select the wrong shell). The module now waits for a writable replica-set primary instead of the old log/exec initialization. See the [upstream release notes](https://github.com/testcontainers/testcontainers-node/releases) and [MongoDB module documentation](https://node.testcontainers.org/modules/mongodb/). Continue to use a supported, accessible Docker runtime with current Docker Engine/Desktop; this project validates Linux Docker in CI, not every Docker version or alternative runtime. See the [runtime documentation](https://node.testcontainers.org/supported-container-runtimes/). Lifecycle failure handling, isolated APIs, and the default server image remain separate in #34, #35 and #40.

Native Node ESM/CJS loading of the published-style dist artifact has a pre-existing extensionless-import issue (#36). A packed tarball smoke check verifies the public exports and TypeScript declarations with the current Vite-compatible consumer workflow; it is not a claim of native Node module compatibility. Resolve #36 before releasing v5.

## Security

The locked Mongoose 9.14.2 / Driver 7.10.1 pair addresses the driver advisories tracked by #44 (GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj). Mongoose 8.24.15 pins Driver ~6.20.0 and cannot receive the necessary fixes within that constraint. The Testcontainers 12.2.4 upgrade replaces the affected dependency chain: undici 5.29.0 → 8.14.1, dockerode 4.x → 5.0.1, and removal of @fastify/busboy and the runtime archiver/glob/minimatch chain. The previous 10.x dependency range cannot resolve the patched undici 6.29.1+ advisories without an unsupported major override. The locked runtime audit on 2027-01-01 reports 0 package-level findings (previously 2 high and 6 moderate). This is a point-in-time audit of npm dependencies, not a guarantee of security or a scan of Docker images, the daemon, or the Node runtime. Continue to use trusted disposable test endpoints, images and registries. The full audit reports 13 development-only package-level findings (2 critical: vitest/tinypool; 11 moderate: tooling including typescript-eslint and coverage). Development-only findings and tooling updates remain tracked by #46; rerun both audits before release.

## Local checks

Install locked dependencies with `npm ci`, then run:

```sh
npm run lint
npm run format:check
npm run typecheck
npm run build
npm run test:pack
npm test
npm audit --omit=dev
npm audit
```

The integration tests require Docker. The packed artifact check requires a POSIX shell and tar (as provided by Linux CI). Type checking includes source, tests and Vitest configuration.

## Recommended GitHub rules (not applied)

Require the **Quality gate** check on pull requests to the default branch. This requires lint, formatting, type-check, build, packed artifact smoke checks and real-container tests across the Node matrix. Configure review and bypass rules with the maintainer.

The separate runtime and full dependency audits remain advisory until #45–#46 are resolved; then evaluate making high/critical findings blocking. Verify an actual successful CodeQL run before making it required. No ruleset, permission, workflow activation, npm publication or release is changed by this work.
