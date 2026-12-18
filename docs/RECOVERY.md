# Restore a local archive

The installation has no automatic backups or point-in-time recovery. Stop the process before copying the entire data directory to an encrypted offline volume. Keep the exact code version with each snapshot. Record the timestamp and verify the copy in an isolated directory. Never copy into a running installation.

To roll back, stop the service, preserve the current folder separately, restore a complete snapshot into a fresh installation of the matching version, run npm ci and npm start and compare document counts and known quotes. Old sessions, share links and deleted content can reappear. Invalidate restored sessions and shares and reconcile deletions before permitting access. No automated reconciliation exists. Recovery time depends on copy speed and archive size and has not been measured.

No separate objects need orphan reconciliation. Source binaries cannot be recovered from the archive. A small JSON export can move documents and pending preferences to a fresh empty workspace. Import recomputes vectors using the installed encoder. For an incompatible encoder change, keep the previous installation until counts and citations agree. Large or complete restores require the directory snapshot.

## Hosted database

Hosted data is held by Neon. Local data-folder backups do not cover the hosted account. The current Neon plan and recovery options must be checked in its dashboard. A timed backup and restore drill has not been performed. Export contains selected workspace data and the current import restores documents and preferences only. Keep a separate, encrypted copy of original files.
