# NOT DEPLOYED • 2026-12-18

No permission to create or link a hosted project or modify external resources. No database connection supplied. A reachable host is insufficient for release. This server uses a local filesystem database and accepts only loopback origins. Uploading it unchanged to a function host would risk data loss.

## Local deployment kit

Extract into a private directory on persistent storage. Install Node 26 and Chrome, run node ci.mjs in a fresh copy, then npm start. The startup migration is schema.sql. Use http://127.0.0.1:4317 exactly. Exercise signup, upload, citation inspection, revoke a link, restart and verify contents before trusting any new version. Back up first per RECOVERY.md.

## Remote migration still required

Authorize separate preview and production projects. Replace db.ts with a pooled PostgreSQL adapter, review schema.sql against the target vector extension and apply reviewed migrations with a dedicated role. Restrict application privileges and implement hosted authentication and private object storage with short-lived direct uploads. Replace local parsing with budgeted jobs, paginate responses and enforce HTTPS, secure cookies and trusted origin configuration. Repeat the entire isolation, SSRF, upload, purge and accessibility matrix on preview before considering release. Verify anonymous entry, authenticated flows, link expiry, rate limits, logs and rollback on production. There is no working Vercel target in this package.
