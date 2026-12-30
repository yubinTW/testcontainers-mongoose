# Runtime support and quality gates

## Current v4.x compatibility

CI validates the latest patch release available for Node.js 18, 20, 22 and 24 on Linux using npm and real MongoDB containers. Node.js 18 and 20 remain in the matrix for existing consumers; this is a compatibility commitment for the current line, not a recommendation to start new projects on those runtimes. Use a maintained Node.js release and trusted disposable test environments.

No runtime support is removed and no package engine constraint or release version is changed by this CI update. Major dependency updates and remaining npm audit findings are tracked in #44, #45 and #46.

## Proposed v5.0.0 policy (requires maintainer approval)

- Target Node.js 22.22.0 or later in the 22.x line and Node.js 24.x. Recheck the exact minimum against the final dependency versions before release.
- Consider additional maintained Node.js majors only after the full CI suite validates them.
- Dropping Node.js 18/20 or introducing incompatible dependency/API changes requires the v5 major release, migration notes, and explicit maintainer approval.
- Coordinate the proposed Mongoose 9, Testcontainers 12 and Vitest 5 upgrades (#44–#46). These version targets are proposals, not current support claims.
- Validate supported Mongoose/MongoDB combinations (#37, #40) and package import compatibility (#36) before publishing v5.
- Existing users can remain on v4 where necessary, with its known dependency security limitations. A security maintenance branch or backport commitment is a separate maintainer decision; this proposal does not promise security fixes for unsupported upstream runtimes.

## Local checks

Install locked dependencies with `npm ci`, then run:

```sh
npm run lint
npm run format:check
npm run typecheck
npm run build
npm test
npm run test:pack
```

The integration tests require Docker. Type checking includes source, tests and Vitest configuration. ESLint 9 and typescript-eslint 8.52.0 are transitional choices to preserve older Node.js compatibility; the former is deprecated and newer typescript-eslint transitive dependencies require Node.js 20+. Revisit both when moving to v5 (coordinate with #46). At the time of this change, the runtime audit remains at 13 package-level findings and the full audit rises from 18 to 24 because six moderate findings are propagated from the existing minimatch advisory through the new development-only lint dependencies. No new high or critical package-level finding was reported. This is not a clean audit.

## Recommended GitHub rules (not applied)

For the default branch, require a pull request and the **Quality gate** check from Node.js CI. That check requires lint, formatting, type-check, build and successful real-container tests across the entire Node matrix. Configure review/approval and bypass policy with the maintainer; for a solo maintainer, make sure the review requirement does not prevent legitimate merges.

The separate dependency audit reports runtime and full dependency findings without blocking the quality gate while known major-upgrade issues remain. Once #44–#46 are resolved, evaluate making high/critical audit findings blocking. Security scanning is configured in CodeQL; if GitHub has disabled the workflow for inactivity, a maintainer must re-enable it and verify an actual successful run before making it required.

No ruleset, branch protection, permissions, workflow activation, npm publication or release is changed by this proposal.
