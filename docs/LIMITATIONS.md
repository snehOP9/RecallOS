> Historical record from before the audit branch. For current behavior and release gates, see the [QA report](QA_REPORT.md), [runtime settings](ENVIRONMENT.md) and [open checks](KNOWN_LIMITATIONS.md).

# Release gaps

RecallOS runs at https://recallos-ecru.vercel.app backed by Neon. It remains a partial implementation of the original brief.

1. Accounts use passwords without verified email, recovery, MFA, OAuth or member roles. Data is stored in Neon and handled by Vercel. Backups, recovery and independent security review are not verified. Hosted tenant-isolation checks cover selected cases only.
2. Retrieval uses term overlap and hashed trigrams. No live Gemini, semantic encoder, streaming generation, conversational reasoning or claim-level verifier is configured. Answers quote retrieved passages and can be incomplete or misleading.
3. Processing has reduced upload limits, no resumable jobs, antivirus or original downloads. Browser OCR is limited to English, 25 scanned pages and 500 total PDF pages per file. Limit extracted text to 200,000 characters per page and 800,000 per file. The five-minute reader timeout, request size, workspace size and available device memory can lower these limits. Drive imports do not run browser OCR. Parser limits cannot eliminate resource exhaustion. URL imports accept public text and HTML. JSON import restores documents with their notes and scores, plus preferences.
4. Preferences are approved and displayed alongside answers, with no consolidation or personalization. Task extraction uses limited English date rules. Graph suggestions use shared words, and flashcards use fixed intervals. Today summarizes counts. The timeline flags possible decisions by matching English wording. Promise resolution, full decision reconstruction and temporal snapshots remain open. Quizzes practice recall of words from the source and can include ambiguous blanks.
5. GitHub OAuth ingestion, live Google consent verification, comprehensive hosted security testing, performance monitoring, full accessibility review and independent evaluation remain outstanding. GitHub OAuth credentials were not yet supplied.

Gmail, Notion, audio transcription, automation, larger teams, native apps, collaborative editing and a marketplace are outside this release. See TESTING.md and STATUS.md for verification details.

## Google Drive and Calendar

In Settings, connect Drive or Calendar separately. RecallOS requests read-only scopes. Drive lists up to 50 files and imports individually selected PDF, DOCX, TXT, Markdown, CSV and Google Docs as text, with a 3 MiB limit. Calendar displays up to 30 upcoming events from the primary calendar. There is no automatic sync or pagination. Tokens are encrypted in Neon and refreshed when requested. Disconnect attempts Google revocation. Deleting a RecallOS account removes stored tokens but does not call Google's revocation endpoint. Review and revoke app access in your Google account if needed. Google consent, real API data and provider revocation have not yet been verified live.