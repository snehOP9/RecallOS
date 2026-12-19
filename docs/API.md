# RecallOS API

Run `node generate.mjs` after a schema edit. [OpenAPI](openapi.yaml) covers action inputs and common response shapes. Server validation and integration tests define additional constraints.

POST /api expects application/json and the exact origin. Requests use an HTTP-only session cookie. Clients attach X-Recall-Space to guard against implicit workspace switches and X-Recall-Revision for stale-write rejection. Use revision to check for changes and state to load the full workspace. A 409 means refresh and review changes before retrying.

Signup and login set an 8-hour or 30-day session. State returns no account when signed out. Forgot and verify use a mail provider. confirmEmail and reset consume single-use tokens. Account security exposes session expirations and verification state. signOthers revokes other sessions. Password and factor changes invalidate existing sessions. Purge requires email confirmation, deletes the account and returns removedSpaces so the client can clear its encrypted searches for those workspaces. Logout revokes the current session.

The security action returns mailReady and ticketExpiry. The recoveryKey action requires the current password and any enabled second factor. It replaces a previous key, stores a digest and returns the one-time ticket and its expiry. The redeemKey action requires email, ticket, new password and any active second factor. It invalidates all sessions and outstanding reset credentials. Keep tickets out of logs.

The bookmark action accepts a source id and zero-based ordinal. Pass null to remove the position. The position belongs to the private document and is omitted from public collection pages.

Switch opens or creates a workspace. Ingest accepts text, base64 files, pages or a supported public URL. Ask returns extractive hits with citations. Add creates a task, card, preference, connection or collection. Connections and collection bodies serialize UUID arrays. Update changes allowed states or grades. Remove moves items to Trash. Recover and erase act on Trash identifiers. Share creates a confidential seven-day collection path. Revoke disables the link.

GET /share/{token} returns public selected source text or HTML until expiry or revocation. Keep the path confidential. Restore validates a versioned backup in an empty workspace. Use X-Recall-Compression set to gzip only for compressed restore bodies. See [limits](DATABASE_MIGRATIONS.md) and [configuration](ENVIRONMENT.md).
