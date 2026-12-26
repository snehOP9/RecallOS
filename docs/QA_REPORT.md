# RecallOS audit remediation

**Review decision — keep this branch in preview.** The 36 findings reconcile to 8 high, 23 medium and 5 low. Regression evidence supports 34 fixes, including 7 high. CP03 awaits a real external preview. AU02 is blocked on hosted email. Two audit findings remain open. Additional release checks are tracked separately.

[Full 36-row matrix](REMEDIATION_TRACKER.md) · [Release gates](RELEASE_CHECKLIST.md) · [Open checks](KNOWN_LIMITATIONS.md)

## Scope

- Session invalidation, session controls, optional authenticator, link verification and password reset. Encrypted drafts use a workspace-specific secret and tab storage. Offline reading requires an explicit passphrase-protected snapshot.
- Today, Library, Ask, Study, Tasks and More lead the desktop rail. Direct secondary shortcuts remain available. Phones use five tabs. The header provides workspace access, Quick find, account options and contextual actions. The Library combines passage search, tags and organization. Study includes practice history, review and interval scheduling.
- Source revisions preserve earlier citations. Trash supports undo, dependent recovery, cancellation and revoked links. Version 2 export restores the active graph with new identifiers. Users renew approval of preferences.
- Additional features include research, reading and meeting note templates, scoped Markdown downloads, bulk task review, an optional daily in-app reminder, Light and System settings, narrow reading and an offline shell. Ask retrieves cited passages. It does not call a generative model.

## Feature update

- Planner shows tasks and card reviews by workspace date. Schedule a task, export open work for seven days as ICS, or start a 15, 25 or 45 minute focus timer.
- Bookmark an exact passage to resume in Today or Planner. Save encrypted searches in Library on the current browser. Account deletion clears those searches for the removed workspaces in that browser.
- Check a shared collection’s actual title, description and cover before sending the link. The hosted check confirmed the generic card and revoked the link. A separate external social client still needs verification.
- Create a one-use password recovery key in Account security before losing access. It works without email and preserves authenticator requirements. The local tests check rotation, expiry, reuse and invalidation of old sessions. The Google callback now follows the validated deployment host.

## Reproduction and test results

Windows, Node 26.13.1, local PGlite and Chrome with synthetic data. The earlier baseline f34fafa had [41 passing tests](test-reports/baseline-summary.txt). The preview runs b057a2f, following 8f3e6a7, 00c74c9, 5cc4a9f and 4c14566. The release branch is audit/remediation.

| Command | Outcome |
| --- | --- |
| `npm run check` on 2026-12-26 | Type checking and lint passed. All 56 tests passed with no skips, including [migration rollback and authenticator recovery after a local snapshot restore](DATABASE_MIGRATIONS.md). The three-engine mobile walkthrough and [Chrome keyboard checks](ACCESSIBILITY_REPORT.md) also passed. Hosted restore remains open. |
| `node ci.mjs` | [Clean install, assets, npm audit, type check, Biome and 55 tests](test-reports/audit-ci.txt). 55 passed, 0 failed, 0 cancelled, 0 skipped. No known npm audit vulnerabilities. npm warned about the optional Tesseract funding script. OCR passed. |
| `node acceptance.mjs` | [Touch, accessibility, calendar, sign-out and account-boundary checks](test-reports/acceptance.txt) passed. |
| `node interruption.mjs` | [Offline retry, dropped response, actual 540-task restore and no-JS checks](test-reports/interruption.txt) passed. |
| `node engines.mjs` | [Chrome, Firefox and WebKit](test-reports/engines.txt) passed signup, sample, Ask, citation, Planner, More, Settings and logout. |
| `node performance.mjs` | [Three local samples](test-reports/feature-performance.txt), including a cold interaction outlier. |
| `node capture.mjs` | 67 screenshots and 85.28 s WebM. Gallery opened in Chromium and video playback advanced. Google lists are simulated in the demo. |

Tests include text and scanned PDFs, images, OCR correction, Word and CSV, invalid and oversized input, shared link revocation, scoped database access, expiry, offline snapshots, stale writes, recovery and rollback. A 100-source backup over 4.5 MB before compression imported. Source 101 failed with a capacity explanation. No unexpected application errors were reported by the monitored console journeys. The failed-script and interruption fixtures deliberately fail selected network requests. These tests do not constitute production monitoring.

[Responsive checks](RESPONSIVE_TEST_MATRIX.md) · [Accessibility](ACCESSIBILITY_REPORT.md) · [Performance](PERFORMANCE_REPORT.md) · [Database and recovery](DATABASE_MIGRATIONS.md) · [Environment](ENVIRONMENT.md) · [Deployment and rollback](DEPLOY.md)

## Additional findings

Seven distinct issues surfaced during implementation and retesting. Six were corrected and checked. The cold interaction remains open.

| Issue | Action and evidence |
| --- | --- |
| Linked items could disappear when restoring in an unexpected order | Keep unresolved dependencies in Trash. recovery.test.ts verifies both sources and links. |
| Some exports exceeded the request cap | Bound gzip transport and reject oversize input explicitly. journeys.test.ts restores a compressible 100-source backup. The [documented size limits](DATABASE_MIGRATIONS.md) remain. |
| Bulk dismissal omitted immediate Trash state | Refresh the returned Trash entries and allow Undo. interruption.mjs checks the resulting 540 tasks. |
| New-note and version drafts could collide | Separate draft keys per revision. journeys.test.ts restores the right content after inserting a meeting template. |
| Light theme account deletion text had insufficient contrast | Darken the label and rerun axe on 13 routes. |
| Planner’s New task label blended into the button | Limit the secondary button color rule and test the rendered foreground and background independently of axe. |
| Slow first interaction | The earlier cold sample reached 1,296 ms. The newest three runs measured 232, 16 and 16 ms. Investigate under production-like device and network conditions. |

## Visual evidence

| Earlier entry at 360 × 640 | Revised entry at 360 × 640 |
| --- | --- |
| ![Before, sign-in below the fold](evidence/before.png) | ![After, both paths visible](evidence/after.png) |

[Today](evidence/Today.png) · [Library](evidence/Library-360.png) · [More](evidence/More-390.png) · [Light](evidence/Light.png) · [Citation](evidence/Citation.png) · [Changes](evidence/Changes.png) · [Review](evidence/Review.png) · [Capacity](evidence/Capacity.png) · [Notebook](evidence/notebook.png)

[Planner](evidence/Planner.png) · [Mobile planner](evidence/Planner-mobile.png) · [Saved search](evidence/Saved-search.png) · [Share preview](evidence/Link-preview.png)

Local evidence is under Screenshots/Features and Screenshots/Audit. The before capture covers signed-out entry. There is no matching pre-change image for every feature. Contact sheets were inspected and selected mobile screens checked at full size. The gallery uses fictional data.

## Deployment

[Vercel preview](https://recallos-2xdr9dkyo-snehs-projects-d7f0f403.vercel.app) built successfully with protection intact. Anonymous access redirected with HTTP 302. With Vercel access the browser received HTTP 200 and completed signup, sample ingestion, Ask, citation opening, loading a saved search after reload, collection preview, link revocation, bookmarking, Planner, authenticator setup and recovery key issuance. The preview uses a dedicated factor key. Purging the disposable account returned HTTP 200. Test records used recall_audit_preview on the shared Neon server. No production user records were used.

[Public site](https://recallos-ecru.vercel.app) returned HTTP 200 for the previous homepage. The audit branch has not been promoted. No public-schema migration was applied. See [release checklist](RELEASE_CHECKLIST.md) for required follow-up.
