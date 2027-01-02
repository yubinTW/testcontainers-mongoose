# Runtime support and quality gates

## v5.0.0 development (not yet published)

- Node.js: `^22.22.0 || ^24.0.0`. CI checks the minimum and latest patch in both lines (Linux). Node.js 18/20 and other Node majors are outside the v5 support policy.
- Mongoose: 9.x, initially locked to 9.14.2 with MongoDB Node.js Driver 7.10.1 (a transitive dependency of Mongoose, not a new direct dependency).
- Both upstream packages require Node.js >=20.19.0; the stricter project engine is intentional.
- Testcontainers and @testcontainers/mongodb: 12.x, initially locked together to 12.2.4. Core requires Node.js >=22.22; the existing engine policy is unchanged. Development tests use Vitest and @vitest/coverage-v8 5.1.2 together. Vitest 5 requires Node.js ^22.12.0 or ^24.0.0 (or >=26), and Vite >=6.4.0; this project retains its stricter Node policy and Vite 6.4.6.
- The package version is 5.0.0-dev.0 to identify development of breaking changes. This is not a release, tag or npm publication.

## Migration from v4

The v4 CI matrix covered Node.js 18, 20, 22 and 24 with Mongoose 8. Upgrade the consumer runtime and Mongoose to 9 before adopting v5; consumers that rely on older APIs must remain on v4 with its known security limitations. No new v4 maintenance or security backport commitment is made here.

Review the [Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html) (middleware no longer uses the next callback, among other breaking changes) and [MongoDB driver upgrade guide](https://www.mongodb.com/docs/drivers/node/current/upgrade/). This helper uses promise-based connect, close and deleteMany and does not use middleware callbacks or the removed driver APIs. Continue using directConnection: true with manual connections; the cleanup ownership guard is unchanged.

Mongoose's [server compatibility table](https://mongoosejs.com/docs/compatibility.html) lists MongoDB 6/7/8/9 for Mongoose 9. Driver 7.10.1 still declares a minimum wire protocol corresponding to MongoDB 4.4; that alone does not establish upstream Mongoose support. The legacy default mongo:4.4.26 is retained and tested for regression only, not recommended or guaranteed for v5. The ownership and CRUD integration regressions also exercise mongo:8.0. Select a supported image explicitly for new tests. The complete server/architecture matrix and new default remain tracked in #40; the dependency/peer dependency model remains tracked in #37.

Testcontainers 11 removed default module images; both helper paths already pass an explicit image, so their public defaults and custom image arguments are preserved. Testcontainers 12 changes the generic default readiness strategy to prefer image health checks; the MongoDB module explicitly configures a replica-set health check and selects `mongo` or `mongosh` based on the image tag. Use versioned image tags (custom registries are supported; non-version tags may select the wrong shell). The module now waits for a writable replica-set primary instead of the old log/exec initialization. See the [upstream release notes](https://github.com/testcontainers/testcontainers-node/releases) and [MongoDB module documentation](https://node.testcontainers.org/modules/mongodb/). Continue to use a supported, accessible Docker runtime with current Docker Engine/Desktop; this project validates Linux Docker in CI, not every Docker version or alternative runtime. See the [runtime documentation](https://node.testcontainers.org/supported-container-runtimes/). Failure-safe lifecycle management (#34) rolls back a failed automatic startup, preserves ownership checks, shares concurrent teardown, and retains failed stops for retry; no new public API is introduced. Isolated APIs and the default server image remain separate in #35 and #40.

Native Node ESM/CJS loading of the published `dist` artifact is supported via the NodeNext CommonJS build and explicit `"exports"` map (#36). `npm run test:pack` runs both the Vite SSR packed-package check (`scripts/check-packed.sh`, using `root` set to the fixture directory with default SSR externalization for CommonJS) and the native ESM/CJS/TypeScript tarball smoke tests (`scripts/smoke-pack.mjs`).

## Security

The locked Mongoose 9.14.2 / Driver 7.10.1 pair addresses the driver advisories tracked by #44 (GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj). Mongoose 8.24.15 pins Driver ~6.20.0 and cannot receive the necessary fixes within that constraint. The Testcontainers 12.2.4 upgrade replaces the affected dependency chain: undici 5.29.0 → 8.14.1, dockerode 4.x → 5.0.1, and removal of @fastify/busboy and the runtime archiver/glob/minimatch chain. The previous 10.x dependency range cannot resolve the patched undici 6.29.1+ advisories without an unsupported major override. The locked runtime audit on 2027-01-01 reports 0 package-level findings (previously 2 high and 6 moderate). This is a point-in-time audit of npm dependencies, not a guarantee of security or a scan of Docker images, the daemon, or the Node runtime. Continue to use trusted disposable test endpoints, images and registries. 

The #46 development dependency upgrade updates Vitest/coverage together from 3.2.7 to 5.1.2 and typescript-eslint from 8.52.0 to 8.79.0. It removes the affected tinypool, test-exclude and glob dependencies and resolves minimatch 11.0.33 for the updated tooling. Both audit scopes on 2027-01-02 report 0 package-level findings (full audit: 13 → 0, including 2 critical and 11 moderate; runtime: 0 → 0). No runtime dependency versions or runtime support are changed. ESLint 9.39.5 and @eslint/js 9.39.5 are unchanged: ESLint 9 is deprecated and its separate major upgrade should be reviewed rather than bundled with this remediation. The previous Vitest/mocker advisories include [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) and [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8); tinypool advisories include [GHSA-5gmw-xhrv-c9v3](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3) and [GHSA-85c8-ppgw-ccpr](https://github.com/advisories/GHSA-85c8-ppgw-ccpr). Rerun audits before release, and continue avoiding untrusted test code and unauthenticated/public development or Vitest UI servers. A clean registry audit is not proof of absence of vulnerabilities.

See the [Vitest migration guide](https://vitest.dev/guide/migration/). Vitest 5 uses Vite as a peer and clears mock histories between tests by default; the existing mock tests explicitly set up their own spies. Coverage includes all `src/**/*.ts`, including unexecuted files, and produces text, JSON summary and HTML reports. Coverage instrumentation/counting changed across Vitest majors, so compare uncovered behavior rather than assuming identical percentages; meaningful coverage thresholds remain tracked in #38. The packed consumer smoke check runs Vite's SSR loader directly (rather than relying on Vitest 3's transitive vite-node CLI) alongside `scripts/smoke-pack.mjs` for native ESM/CJS and TypeScript consumer resolution (#36).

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

The **Security quality gate** job runs both `npm audit --omit=dev --audit-level=high` and `npm audit --audit-level=high`. High or critical findings in either scope (including development dependencies), audit service errors, and canceled/skipped dependency-audit jobs block the aggregate **Quality gate**. Lower severities are still reported for triage, but do not alone fail the check. This threshold balances actionable security risks against CI availability; investigate failures rather than bypassing them, and consider tightening to moderate after the team agrees on a remediation policy. See [npm audit exit-code behavior](https://docs.npmjs.com/cli/commands/npm-audit). CodeQL remains a separate workflow; require its analysis check in branch protection if desired. Repository-level enforcement requires the maintainer to configure required checks, since a workflow failure alone does not prevent merging. No ruleset, permission, workflow activation, npm publication or release is changed by this work.
