# Release gaps

RecallOS runs at https://recallos-ecru.vercel.app backed by Neon. It remains a partial implementation of the original brief.

1. Accounts use passwords without verified email, recovery, MFA, OAuth or member roles. Data is stored in Neon and handled by Vercel. Backups, recovery and independent security review are not verified. Hosted tenant-isolation checks cover selected cases only.
2. Retrieval uses term overlap and hashed trigrams. No live Gemini, semantic encoder, streaming generation, conversational reasoning or claim-level verifier is configured. Answers quote retrieved passages and can be incomplete or misleading. The supplied API key was shared in chat and should be replaced before use.
3. Processing has reduced upload limits, no resumable jobs, antivirus, original downloads or OCR. Parser limits cannot eliminate resource exhaustion. URL imports accept public text and HTML. JSON import restores documents and preferences only.
4. Preferences are approved and displayed alongside answers, with no consolidation or personalization. Task extraction uses limited English date rules. Graph suggestions use shared words, and flashcards use fixed intervals. Promise resolution, briefing, decision reconstruction, temporal snapshots and many insight features are not built.
5. Google Drive, Calendar and GitHub OAuth integrations, comprehensive hosted security testing, performance monitoring, full accessibility review and independent evaluation remain outstanding. Google and GitHub OAuth credentials were not yet supplied.

Gmail, Notion, audio transcription, automation, larger teams, native apps, collaborative editing and a marketplace are outside this release. See TESTING.md and STATUS.md for verification details.
