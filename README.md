# RecallOS

Your knowledge. Connected. Remembered. Alive.

Local Windows archive for searching documents and checking the passages behind answers. [Feature evidence](docs/STATUS.md) · [Limitations](docs/LIMITATIONS.md) · [Evaluation](docs/EVAL.md)

## Run locally

Use a trusted computer with Node 26.13.1 and npm 11.20.0. From the extracted folder in PowerShell run

    npm.cmd ci
    npm.cmd start

Open http://127.0.0.1:4317 and create a local account with a unique password. Email is a local identifier. No messages are sent and no password recovery is available. Use Add source to index a small text PDF or paste a note. Open Ask, use specific terms from the document and follow a citation to its page. Review suggestions in Today. Open Settings to switch workspaces by name, export JSON or delete your account.

Keep data/ private and backed up. Deletions take effect immediately. A share link grants anyone on this computer with the link access to the selected text. Use only trusted documents. Avoid sensitive data and public hosting. See [recovery](docs/RECOVERY.md).

For tests install Chrome, then run npm.cmd run check. See [CI](docs/TESTING.md) and [architecture](docs/ARCHITECTURE.md). Code is licensed under Apache-2.0 and original documentation under CC BY 4.0. The supplied specification remains its author's material.
