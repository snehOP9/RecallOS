# Release checklist

- [x] Isolate audit/remediation and establish baseline f34fafa.
- [x] Reconcile 36 audit IDs and link checks and evidence.
- [x] Run clean install, dependency audit, asset build, strict type check, lint and all Node tests.
- [x] Run three browser engines, accessibility scans, touch, interruption and large-list checks.
- [x] Exercise legacy upgrade twice, fresh schema, broken restore rollback, compressed import and private links.
- [x] Verify [local migration rollback and snapshot recovery](DATABASE_MIGRATIONS.md) with authenticator sign-in and separate accounts.
- [x] Check synthetic preview signup, sample import, citation, saved search, sharing and revocation, bookmark, Planner, authenticator setup, recovery key issuance and temporary account purge.
- [ ] Complete AU02 hosted delivery and CP03 external preview verification. See [open checks](KNOWN_LIMITATIONS.md).
- [ ] Exercise live OAuth with separate preview registration, real mobile devices and assistive technology. Confirm all important keyboard workflows and focus states.
- [ ] Review cold interaction latency and production observability. Confirm backup size distribution before migration.
- [ ] Validate least-privilege database and secret configuration. Rehearse a production-like restore and rollback with new factors enabled. Confirm monitoring, owner and maintenance window.
- [ ] Obtain release approval, apply the reviewed migration and deploy a production build, keeping the database rollback precautions in [DEPLOY](DEPLOY.md).
- [ ] Verify real production startup, account and workspace isolation, password lifecycle, import, citation, sharing, revocation and logout.
