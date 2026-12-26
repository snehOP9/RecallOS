# Environment variables

Use Node 26 locally, installed Chrome and npm. Run `npm ci` to prepare the PDF and English OCR assets. `npm start` listens on 127.0.0.1 port 4317 and uses a private data directory. Never commit credentials, local state, backups or temporary access links.

| Name | Purpose |
| --- | --- |
| DATABASE_URL | Neon connection for the hosted API. Use a role with archive_client membership. |
| DATABASE_URL_UNPOOLED | Optional direct connection for the isolated preview setup. |
| VERCEL_ENV, VERCEL_URL, VERCEL_PROJECT_PRODUCTION_URL | Platform settings. Preview must resolve to the preview schema. |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Google web OAuth client. Enable Drive and Calendar. Use the exact callback in DEPLOY. |
| GOOGLE_REDIRECT_URI | Optional exact match for the current HTTPS origin plus /api/oauth/google/callback. A mismatch disables this flow. Register the correct callback separately for each environment. |
| GOOGLE_TOKEN_ENCRYPTION_KEY | Base64 encoding of 32 random bytes. Encrypts Google refresh tokens. |
| RECALL_FACTOR_KEY | Stable base64 encoding of 32 random bytes for authenticator encryption. Without a dedicated key the code derives a separate per-user key from GOOGLE_TOKEN_ENCRYPTION_KEY. Set the final key before enrollment. Changing it requires migrating existing seeds. |
| RESEND_API_KEY, RECALL_FROM, RECALL_ORIGIN | Transactional email API credential, verified sender and exact deployment origin without trailing slash. All three required for verification and reset delivery. |
| RECALL_TEST_MAIL | Use yes only for local in-memory tests. Hosted recovery ignores the test mailbox. |
| PREVIEW_SHARE | Temporary protected Vercel link consumed from the environment by preview-check.mjs. Never print or persist it. |
| AUDIT_SHOTS, RECALL_STUDIO_SHOTS | Set to yes during local browser tests to save synthetic evidence. |
| RECALL_TEST_URL | Explicit test host used by hosted-check.mjs. This creates disposable data. |

Keep separate credentials per environment, stored as server-side secrets. The current preview uses a separate schema on a shared Neon server. It needs its own OAuth callback configuration for live Google tests. There is no Gemini inference path in the application.
