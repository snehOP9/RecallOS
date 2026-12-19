# Deployment and rollback

[Public site](https://recallos-ecru.vercel.app) · [Settings](ENVIRONMENT.md) · [Release gates](RELEASE_CHECKLIST.md) · [Database procedure](DATABASE_MIGRATIONS.md)

Run `npm ci`, `npm run check`, `node acceptance.mjs` and `node engines.mjs`. The production asset command is `node assets.mjs`. Vercel serves public/ and routes /api, Google callback and collection shares through api/index.ts. Work from audit/remediation. Keep all .env files and Screenshots outside deployment.

For an initial hosted setup use a dedicated Neon database with the schema, rate_limits table, vector extension and archive_client role membership. Review migrate.mjs for fresh setup only. The preview initializer `node --env-file=.env.neon preview-db.mjs` creates recall_audit_preview on the configured database. Preview transactions restrict their search path to that schema and pg_catalog. This separates records but shares database credentials. Use a separate database role and database branch before wider testing.

Run `vercel deploy --scope snehs-projects-d7f0f403 --yes` from the linked project for a protected preview. Supply temporary Vercel access privately and run `node preview-check.mjs <deployment-origin>` against the deployment-specific URL. Check the synthetic account purge result. The production Google callback is `https://recallos-ecru.vercel.app/api/oauth/google/callback`. A preview must use matching provider configuration before exercising real consent.

Do not promote the isolated preview. After the release checklist, approval and migration rehearsal, deploy the reviewed commit with production configuration in a controlled window. Check anonymous startup, signed-in access, source upload, Ask and citation, logout, tenant isolation and provider redirects. Compare server errors and document counts to baseline. On failures stop writes, retain the previous deployment and follow the database rollback procedure. Avoid serving an older build that bypasses a newly enabled factor.
