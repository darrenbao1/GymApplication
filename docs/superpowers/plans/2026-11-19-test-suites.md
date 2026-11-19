# Test suite refactor

Goal: preserve existing assertions while separating unit, integration, browser, smoke and helper responsibilities. Use Node 24 node:test reporting without new dependencies.

- [x] Establish baseline unit results.
- [x] Extract disposable environment and shared plan fixtures.
- [x] Move unit tests and split integration/browser/container suites into named tests. Keep dependent business journeys together; isolate suites with their own environment.
- [x] Replace phase naming, preserve command entry points, expose separate CI categories.
- [x] Run unit tests, lint, Docker build and full container/browser suites; review assertion preservation and failure propagation.

Constraints: preserve pinned PostgreSQL image, same-origin enforcement, generated sessions, real worker checks, cleanup and publication gating. Do not modify the pre-existing next-env.d.ts change. No production changes.

Verification: baseline 45 pass/1 optional skip; relocated unit suite 45/45; full container runner 14 pass/1 optional skip across 9 suites; Docker build, typecheck and lint passed. Deliberately missing image returned nonzero and cleaned up. Original 114 assertion lines retained. Review restored lb-profile/kg-workout fixture mismatch so snapshot coverage remains meaningful. Existing TypeScript tests preserved except import paths.

Tradeoff: stateful workout and timer journeys remain coherent scenarios; independent suites use separate environments. No new dependencies or production behavior changes.
