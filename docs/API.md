# RecallOS API

Run `node generate.mjs` after a schema edit. [OpenAPI](openapi.yaml) covers action inputs and common response shapes. Server validation and integration tests define additional constraints.

POST /api expects application/json and the exact origin. Requests use an HTTP-only session cookie. Clients attach X-Recall-Space to guard against implicit workspace switches and X-Recall-Revision for stale-write rejection. Use revision to check for changes and state to load the full workspace. A 409 means refresh and review changes before retrying.

Signup and login set an 8-hour or 30-day session. State returns no account when signed out. Forgot and verify use a mail provider. confirmEmail and reset consume single-use tokens. Account security exposes session expirations and verification state. signOthers revokes other sessions. Password and factor changes invalidate existing sessions. Purge requires email confirmation and deletes the account. Logout revokes the current session.

Switch opens or creates a workspace. Ingest accepts text, base64 files, pages or a supported public URL. Ask returns extractive hits with citations. Add creates a task, card, preference, connection or collection. Connections and collection bodies serialize UUID arrays. Update changes allowed states or grades. Remove moves items to Trash. Recover and erase act on Trash identifiers. Share creates a confidential seven-day collection path. Revoke disables the link.

GET /share/{token} returns public selected source text or HTML until expiry or revocation. Keep the path confidential. Restore validates a versioned backup in an empty workspace. Use X-Recall-Compression set to gzip only for compressed restore bodies. See [limits](DATABASE_MIGRATIONS.md) and [configuration](ENVIRONMENT.md).
