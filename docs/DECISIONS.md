> Historical record from before the audit branch. For current behavior and release gates, see the [QA report](QA_REPORT.md), [runtime settings](ENVIRONMENT.md) and [open checks](KNOWN_LIMITATIONS.md).

# Decisions • 2026-12-18

1. For an offline Windows install without Docker or cloud credentials use Node 26 native TypeScript, strict tsc and vanilla browser modules over Next/React. No bundler or hydration, at the cost of a persistent server. CSS tokens replace Tailwind. Use native controls and textContent instead of Markdown HTML.
2. Use embedded PGlite and vector extension with parameterized SQL and RLS over a hosted ORM. One process serializes transactions. Local password hashing and session cookies replace Supabase Auth. Keep extracted text only. Small synchronous uploads avoid a separate object service but preclude large files and serverless hosting.
3. Choose deterministic retrieval and quotations over hosted generation to avoid disclosure and charges. Use explicit consent for preferences. Use structured links over a graph dependency to limit bundle size.
4. Use built-in node:test with Playwright and axe over Vitest for direct execution without transpilation. Local CI as no remote authorized. Default Apache-2.0 code and CC BY 4.0 original documentation.

5. For isolated local collections use revocable random token digests instead of signed URLs. No signing key to store. Every access needs a database check. Account and document deletion are immediate after confirmation to minimize retention, with no undo.
6. Use 512 signed trigram bins to bound storage and permit offline execution. Ranking runs in process, so SQL ANN limits are irrelevant to this version. Parser workers bound duration without a separate job service. Cards use one or four days and weekdays use UTC to support deterministic checks.
