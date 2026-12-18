# Verification

Run node ci.mjs in a fresh copy with Node 26 and Chrome installed, or use powershell.exe -ExecutionPolicy Bypass -File clean.ps1 from a Windows git working tree. npm ci replaces node_modules in the test copy. Run npm test for tests alone. CI executes lockfile install, audit, strict typecheck, Biome lint at error severity, and Node tests. No compile step. Schema runs per test server. Browser fixtures run on random local ports. See test-reports/2026-12-19-reader.txt for the release run. Earlier logs include failed development attempts. Bootstrap and disk probes are supplemental. See EVAL.md for separate evaluation.

## NOT RUN

Count five outstanding complete journeys from section 15.4 plus six additional suite groups, not individual unwritten assertions. API or partial tests do not imply completion.

- E2E-03 consent-driven personalization and Observatory, E2E-05 successful HTTP fixture in browser, E2E-07 full purge report and restoration journey, E2E-08 demo onboarding, E2E-09 keyboard-only filtered search. Missing features or browser fixtures. Export/import and purge have separate checks.
- Six additional groups are live model calls, live public web extraction (mock transport only), full OAuth and sync journeys, broader browser matrix (Chrome only), full adversarial and fault-injection matrix (missing role, parser, network recovery and load cases), full production regression coverage.
- Coverage thresholds, secret scanning, human accessibility audit, provider policy validation in a real tenant and field performance budgets remain unverified. No coverage gate is enforced.

Hosted isolation evidence is in test-reports/2026-12-18-hosted-isolation.txt. Reproduce with RECALL_TEST_URL set to the production URL and node hosted-check.mjs. It creates and removes temporary accounts. It covers a subset of ISO and share cases. It does not replace the unrun hosted security suite.
The reader journey uses generated files in a temporary folder. Run `node --test reading.test.ts` locally. Setting RECALL_READER_SHOTS=yes saves synthetic captures under Screenshots/Reader. Setting RECALL_READER_LIVE=yes explicitly runs the journey against the hosted site and creates and purges an isolated test account.
