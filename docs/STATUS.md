> Historical record from before the audit branch. For current behavior and release gates, see the [QA report](QA_REPORT.md), [runtime settings](ENVIRONMENT.md) and [open checks](KNOWN_LIMITATIONS.md).

# RecallOS • 2026-12-19

F = [2026-12-18-final.txt](test-reports/2026-12-18-final.txt). E = [2026-12-18-eval.txt](test-reports/2026-12-18-eval.txt). TESTED is limited to the named capability. See [limitations](LIMITATIONS.md) and [outstanding suites](TESTING.md).

| Capability | Status | Evidence and boundary |
|---|---|---|
| Clean install, typecheck, lint, audit | TESTED | F |
| Responsive interface and accessibility | PARTIAL | [Dark UI checks](test-reports/2026-12-18-dark-ui.txt), automated desktop checks and Today widths only |
| Pins, task edits, reopening and review queue | TESTED | [Chrome journeys](test-reports/2026-12-18-dark-ui.txt) |
| Accounts and workspaces | PARTIAL | F, local password and ownership only |
| Local restart and account purge | TESTED | F |
| Authorization and security | PARTIAL | F, selected RLS, CSRF, upload, injection and SSRF cases, no member matrix |
| Browser OCR, batch review, cited outlines, comparison and study cards | TESTED | [Reader run](test-reports/2026-12-19-reader.txt), Chrome and synthetic English fixtures |
| PDF, DOCX, CSV, Markdown, TXT and notes | PARTIAL | F, reduced limits, no resilient jobs |
| Web ingestion | PARTIAL | F, simulated network only |
| Local hybrid ranking and abstention | TESTED | F and E |
| PDF citation inspection and source deletion | TESTED | F |
| Answers and history | PARTIAL | F, independent extractive turns only |
| Synthetic evaluation and ablations | TESTED | E, template benchmark only |
| Preferences | PARTIAL | F, explicit approval and display only |
| Tasks and Today | PARTIAL | Daily counts of tasks, cards and pending suggestions. Limited deadline rules |
| Studio and paced reading | TESTED | [Studio suite](test-reports/2026-12-19-studio.txt), Chrome, generated sample text |
| Notebook | TESTED | Studio suite, selection, edit, Markdown export, workspace isolation, sharing exclusion and restore |
| Graph and timeline | PARTIAL | Term-based graph, import-date search, suggested decisions and sentence differences |
| Cards | PARTIAL | F, fixed intervals |
| Local collection links and revocation | TESTED | F |
| Export and import | PARTIAL | F, document, notebook, score and preference restoration |
| Google Drive and Calendar | PARTIAL | 2026-12-18-google-routes.txt, simulated provider only |
| Promises, advanced insights and GitHub ingestion | PLANNED | No complete workflows |
| Hosted deployment | PARTIAL | 2026-12-18-hosted.txt, smoke tests only |