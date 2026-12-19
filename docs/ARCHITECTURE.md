> Historical record from before the audit branch. For current behavior and release gates, see the [QA report](QA_REPORT.md), [runtime settings](ENVIRONMENT.md) and [open checks](KNOWN_LIMITATIONS.md).

# Local system
```mermaid
flowchart LR
 Browser -->|same origin JSON| Node
 Node -->|session lookup| SQL[(PGlite)]
 Node -->|scoped role| SQL
 Node -->|file| Worker
 Worker -->|text chunks| Node
 Node -->|validated pinned address| Web
 Node -->|workspace chunks| Ranker
 Ranker -->|quotes and evidence| Node
 Guest -->|opaque capability| Node
```

Login uses a fresh random session after password verification. A session points at an owned workspace. The server selects it before each archive transaction and restricts the database role. Switching creates a workspace if absent. Guest reads have a separate privileged query constrained by token digest, expiry, collection IDs and workspace.

Upload checks the session before processing and repeats the check and workspace comparison at commit. A bounded worker extracts text and page positions. URL extraction follows individually validated redirects. Notes and web pages are chunked in process. Section-aware windows get SHA-256 digests and hashed character trigram vectors. A unique workspace fingerprint prevents duplicate chunk sequences. Same-title revisions remain searchable. Task rules suggest actions and weekday dates. Shared long words propose links. Review changes their state. No external action runs.

Ask loads scoped documents, computes term overlap and vector cosine ranks, fuses them by reciprocal rank, applies token coverage and selects passages. Quotes come from matching sentences. The response carries source IDs, page, passage and scores. No match yields an evidence warning. History stores the query and evidence, excluding the separately returned approved preference titles. Removal of a source deletes dependent histories, tasks, edges, collections and share capabilities after confirmation. See [evaluation](EVAL.md).

Document text and metadata are stored together. The browser receives the full current workspace except embeddings and server internals. Export serializes this snapshot. Import validates document chunks, rebuilds vectors and returns preferences to pending. No external sync or background scheduler runs.
