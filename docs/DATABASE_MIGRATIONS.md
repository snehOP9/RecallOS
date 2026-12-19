# Database change and data recovery

## Upgrade

The baseline is f34fafa. Clean local databases use schema.sql through db.ts. Hosted databases already on the baseline use migration.sql. It adds users.verified (false for existing accounts), factor, recovery and last_step, spaces.revision, draft_key and zone (UTC), the unique per-user/per-purpose mail_codes table, and indexes for recent items and session ownership. Existing account identifiers, password digests, spaces and item identifiers are retained. The new release permits existing users to sign in before verification. Recovery mail requires verification.

1. Take a private snapshot or Neon branch and verify the ability to restore it. Record the schema version and item counts per kind. Quiesce writes. Verify the database, role and current schema in the migration connection.
2. On a disposable clone apply migration.sql using a client with stop-on-error. It runs within a transaction. Run it twice. Confirm stable draft keys, identical counts and timezone defaults. Verify grants, row isolation, login, revision checks, import and rollback before requesting release.
3. For an approved production window use the same migration only after backup verification. Never run preview-db.mjs against the production schema. Verify again before opening writes.

recovery.test.ts creates the pre-change schema prefix, inserts a legacy account, space and task, applies the migration twice and checks the preserved task, zone, verification flag and stable key. The suite also runs a clean schema and exercises bad-import rollback. No production upgrade was executed.

## Recovery and rollback

On SQL failure issue ROLLBACK and investigate before retry. Once committed, leave the additive columns in place. Block writes on rollback. A pre-audit server does not enforce authenticator challenges and cannot interpret Trash correctly. Do not serve signed-in traffic from it after enrollment. Roll forward with compatible code or restore the verified pre-release snapshot in an isolated branch, reconcile later writes and only then switch traffic. Keep encryption keys available. Test account, workspace, document, share and session isolation before reopening. Never drop new data to make an old binary start.

## Portable backup

Use Settings → Export JSON. The v2 export covers active workspace documents, extracted passages, metadata, notes, study sessions, tasks, cards and intervals, collections, links between sources, chats, preferences and time zone. Restore into an empty workspace. It maps record identifiers, rebuilds indexes, validates source references, disables sharing and requests renewed preference consent. Original binaries, deleted records, authentication secrets, providers, share tokens, browser drafts, offline copies and browser preferences are excluded. Legacy unversioned backups import documents and preferences only. Check the preview count before confirmation. Verify all counts and open a citation afterward.

Limits are 100 sources, 2,000 records per restore, 32 MiB expanded JSON and 4,300,000 request bytes. Large JSON uses browser gzip. Oversized or incompressible archives can exceed these limits. Keep a database snapshot for disaster recovery. A workspace export cannot replace it.
