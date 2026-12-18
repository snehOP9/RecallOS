# RecallOS

RecallOS is an archive for searching documents and inspecting the passages behind answers. The current hosted build is at https://recallos-ecru.vercel.app. See docs/STATUS.md for the feature matrix and docs/LIMITATIONS.md for known gaps.

Create an account with a unique password, add a source and ask a question using terms from the document. Answers are extractive and no external AI model is connected. Email is used as an account identifier. Email verification and password recovery are not available. Anyone with a collection share link can read its selected document text until the link is revoked or expires.

## Run locally

Install Node 26 and npm. Run npm ci followed by npm start, then open http://127.0.0.1:4317. The local database is stored in data/. Keep it private and back it up according to docs/RECOVERY.md. Local and hosted accounts are separate.

Run npm run check for the local suite. The hosted isolation test in hosted-check.mjs creates and deletes temporary test accounts against RECALL_TEST_URL. Deployment notes are in docs/DEPLOY.md. Code is Apache-2.0 and original documentation is CC BY 4.0.
