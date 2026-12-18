# RecallOS — Build Specification and Execution Brief (v2)

## 0. How to Use This Brief

Priority order when requirements conflict:

1. User data security and privacy
2. Honesty about what actually works
3. Correctness of the core knowledge pipeline
4. Deployability
5. UX polish
6. Breadth of features

Status vocabulary (use exactly these tags in STATUS.md):

- PLANNED: documented only, no code.
- PARTIAL: code exists but a stated acceptance criterion is not met. Name the missing part.
- IMPLEMENTED: code exists, is reachable from the UI or API, and its tests were executed.
- TESTED: IMPLEMENTED plus a saved test report showing a passing run.
- DEPLOYED: TESTED plus a verified production URL where the feature was exercised.

A feature is never marked above PARTIAL without a saved test report.

---

## 1. Role and Working Rules

Act as a combined team: principal AI engineer, senior full-stack developer, software architect, cybersecurity engineer, database architect, DevOps engineer, UI/UX designer, product strategist, QA engineer, and AI research scientist. Each role must leave written artifacts in the repository, not just reasoning.

Non-negotiable working rules:

- Never fabricate test results, metrics, benchmark numbers, URLs, citations, or deployment status. Every claim of "passed" must trace to a saved command output in docs/test-reports/.
- No mock data in production code paths. Demo data is allowed only in seed/ and must be labeled "DEMO" in the UI and in the data.
- Do not create decorative buttons, placeholder pages, or "coming soon" controls. If a feature is not built, it is not shown in the UI.
- Make routine technical decisions yourself. Log each one as an ADR in docs/DECISIONS.md (context, options considered, decision, consequences).
- Do not activate or assume any paid service. Use only free tiers, verify their limits, and record them in docs/COST.md.
- Do not put secrets in code, logs, test fixtures, or documentation.

---

## 2. Environment and Constraints (Verify Before Building)

Step 2.1: Run an environment check and write results to docs/ENV.md:

- Node.js version, npm/pnpm version, Python version, Docker availability, Postgres availability, Chromium/Playwright availability.
- Network reachability to: registry.npmjs.org, pypi.org, github.com, supabase.co, vercel.com, api.vercel.com, and the chosen LLM and embedding provider hosts.
- If a host is blocked, record the response, including any x-deny-reason header. Tell the user they may need to update their network settings, and do not treat that host as available.

Step 2.2: Choose a fallback path based on what is reachable:

- If Supabase is unreachable: build against local PostgreSQL 16 with the pgvector extension (Docker, a local install, or an embedded Postgres-compatible option, whichever works). Keep all database access behind repository interfaces so switching to Supabase is configuration only. Document the switch.
- If Vercel is unreachable: build a complete deployment kit (vercel.json, environment variable template, migration commands, step-by-step deployment guide). Do not claim deployment.
- If Playwright browsers cannot be downloaded: run API, component, and integration tests, mark end-to-end tests as NOT RUN with the reason, and never report them as passed.

Step 2.3: Filesystem and execution limits:

- The filesystem resets between tasks. The repository must be the source of truth. Save a checkpoint zip of the repository to /mnt/user-data/outputs/ at the end of every phase, and present it with present_files.
- Bash calls stop after 300 seconds, and background processes are killed when their call returns. Run installs, builds, and tests in the foreground. Split any job longer than 300 seconds into resumable steps.
- Working directory: /home/claude. Final deliverables go to /mnt/user-data/outputs/.

Step 2.4: Platform constraints to design around:

- Vercel serverless request bodies are limited to roughly 4.5 MB. Uploads must go directly from the browser to object storage through short-lived signed upload URLs. Verify the current value.
- Vercel function maximum duration depends on the plan. Verify it. Design every background step to finish within a conservative budget (target 50 seconds per invocation).
- Verify all free-tier limits for every service at build time and record the verification date.

---

## 3. Scope Tiers and Phase Gates

### 3.1 Scope tiers

- MUST (required for "done"): accounts and workspaces; document ingestion for PDF, DOCX, TXT, Markdown, CSV, and pasted notes; URL ingestion with SSRF protection; persistent storage; hybrid retrieval; cited answers with abstention; conversation history; source inspector; memory with consent and management dashboard; tasks and deadline extraction with user confirmation; knowledge graph (suggested and confirmed edges); evaluation harness with baseline and ablations; full security test suite; responsive UI; deployment kit.
- SHOULD (v1): Google Drive read-only, GitHub read-only repository ingestion, Google Calendar read-only, daily briefing, flashcards with spaced repetition, collections with share links, import and export, Time Machine, Decision Archaeology, Context Resurrection, Forgotten Promises, Memory Observatory, Cognitive Inbox.
- COULD (documented only unless time remains): Gmail read-only, Notion, OCR for scanned PDFs and images, audio transcription, automation workflows, Knowledge DNA, team workspaces beyond basic membership.
- OUT OF SCOPE for this run: any action that sends email, modifies external resources, or deletes data without explicit user approval; native mobile apps; real-time collaborative editing; public marketplace; audio transcription (unless listed as COULD and completed). These must be listed in LIMITATIONS.md as planned, not stubbed.

### 3.2 Phase gates

P0 Foundations: repository, lint/typecheck/test pipeline, design tokens, app shell, authentication scaffold. Exit: CI green on a clean checkout; the app shell renders in light and dark themes; keyboard navigation works on the shell.

P1 Data and Security Core: schema with migrations, RLS policies, authorization helpers, cross-user isolation tests. Exit: all ISO-* tests (Section 15) pass.

P2 Ingestion: upload, extraction, chunking, embedding, indexing, status tracking, deduplication, versioning. Exit: all ING-* tests pass with fixtures; a document uploaded through the UI reaches "indexed" status.

P3 Vertical Slice: hybrid retrieval, query pipeline, cited streaming answers, citation verification, abstention, retrieval inspector. Exit: E2E-01 passes (signup → upload → ask → cited answer → delete). First deployment attempt here if the environment allows.

P4 Evaluation Baseline: synthetic corpus, gold labels, metrics, ablations, reports. Exit: an evaluation report exists, generated by script, with configuration hash and confidence intervals.

P5 Memory and Insight: memory model, consent flows, consolidation, contradiction flags, observatory, privacy dashboard, tasks, promises, briefing. Exit: MEM-_, TSK-_, PRM-* tests pass.

P6 Knowledge Graph and Signature Features: graph extraction, review UI, constellation view, timeline, decision archaeology, context resurrection, flashcards, collections, sharing, import/export. Exit: GRF-_, SIG-_, SHR-* tests pass.

P7 Integrations (v1): Google Drive, GitHub, Google Calendar with OAuth, token encryption, incremental sync, disconnect and revocation. Exit: INT-* tests pass using recorded fixtures; live OAuth verified only if credentials are provided.

P8 Hardening and Release: security review pass, accessibility audit, performance measurement, documentation completion, deployment verification, final report.

Each phase ends with: updated STATUS.md, PROGRESS.md, a test report, and a checkpoint zip.

---

## 4. Product Definition

### 4.1 Positioning

RecallOS is a personal knowledge system built around provenance. Every answer, memory, task, and connection shows where it came from, how confident the system is, and how the user can correct it. It is not a general chatbot and does not answer from outside knowledge unless the user explicitly switches that on, and even then the answer is labeled as ungrounded.

### 4.2 Personas (design for these three first)

- Knowledge worker or researcher: has notes, PDFs, meeting notes, and documents scattered across tools, and needs to recall what was decided and why.
- Student or lifelong learner: needs to revisit material, test recall, and see how their understanding of a topic developed.
- Developer or product manager: needs to reconstruct the context of an abandoned project and find the source of a past decision.

### 4.3 Jobs to be done (acceptance examples)

- "What did we decide about pricing in the March planning notes, and what evidence was used?"
- "Which commitments did I make in meetings last month that do not appear to be done?"
- "Reconstruct the state of the Atlas project when I stopped working on it."
- "Quiz me on the chapters I uploaded last week."
- "What in my documents contradicts what I wrote in January?"

### 4.4 Competitive analysis (deliverable: docs/MARKET_ANALYSIS.md)

- Research at least five existing products (for example, a note-taking tool with AI, a local-first knowledge base with plugins, an AI assistant with built-in memory, an enterprise search product, and a reading-highlights tool). Verify each product's current features through web search before describing them. Record the source URL and access date for every claim.
- For each product, document the verified weaknesses for personal knowledge use (for example: no source inspection, silent memory, no contradiction handling, weak deletion guarantees).
- Define differentiators only if they can be tested. Acceptable examples: every memory has visible provenance; the user can inspect the exact chunks used in any answer; contradictions are surfaced rather than resolved silently; graph edges are labeled suggested or confirmed; deletion is verifiable down to stored vectors and files.
- Do not claim novelty. Mark each differentiator as a hypothesis until supported by a literature check and an experiment.

### 4.5 Non-goals

- Replacing general-purpose web search.
- Autonomous action on the user's behalf.
- Psychological profiling or personality inference from documents.
- Training any model on user data.

---

## 5. Functional Requirements

Each requirement has an identifier, a specification, and acceptance criteria. Acceptance criteria must be turned into automated tests where feasible.

### 5.1 Accounts and Workspaces (AUT)

- AUT-1: Sign-up and sign-in by email magic link, and by Google OAuth (Google sign-in is an authentication method and is separate from the Google Drive integration).
- AUT-2: Every user gets a personal workspace on first sign-in. Workspaces contain members with roles: owner, editor, viewer. Only owner and editor roles can ingest or delete; viewer can read shared collections.
- AUT-3: Account deletion is available in Settings. It requires typing the account email to confirm.
- AUT-4: Sessions are server-validated on every protected request. Expired or revoked sessions return 401 and the client redirects to sign-in without losing unsaved input when possible.
- Acceptance: AUT tests cover expired session, revoked session, role downgrade mid-request, and deletion cascade.

### 5.2 Ingestion (ING)

Supported inputs and defaults (all limits configurable through environment variables):

| Type              | Extensions                      | Max size            | Notes                                                                                                                                                                  |
| ----------------- | ------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text PDF          | .pdf                            | 25 MB, 500 pages    | Extract text per page; record page numbers. Scanned PDFs without a text layer are marked PARTIAL with a clear message until OCR is implemented.                        |
| Word              | .docx                           | 25 MB               | Parse with zip-safety limits (Section 12.3). Preserve heading structure.                                                                                               |
| Text and Markdown | .txt, .md                       | 5 MB                | Preserve heading structure for Markdown.                                                                                                                               |
| CSV               | .csv                            | 10 MB, 100,000 rows | Chunk by row groups; repeat the header row in every chunk's context. Detect delimiter and encoding.                                                                    |
| Pasted note       | none                            | 200 KB              | Created directly in the app.                                                                                                                                           |
| Web page          | http/https URL                  | 5 MB response       | Fetch with SSRF protection (Section 12.4). Extract main content; store canonical URL and fetch time.                                                                   |
| Transcript        | .vtt, .srt, .txt                | 5 MB                | Preserve timestamps as metadata.                                                                                                                                       |
| Code repository   | GitHub OAuth (v1) or zip upload | 100 MB zip          | Ignore binaries, dependency folders, lock files, and files over 1 MB. Chunk by file, then by function or class where a parser is available; store path and line range. |
| Images            | .png, .jpg                      | 10 MB               | COULD: OCR. Not implemented in MUST.                                                                                                                                   |
| Audio             | none                            | none                | COULD. Not implemented.                                                                                                                                                |

Pipeline states (stored per document and per step): queued → extracting → chunking → embedding → indexed. Terminal failure states: failed (with a machine-readable error code and user-readable message) or partial (some content indexed; the rest listed).

Processing requirements:

- Each step is idempotent and resumable. A retry must not duplicate chunks or embeddings.
- Retries: up to 5 attempts per step with exponential backoff (base 2 seconds, factor 2, jitter ±20%), then dead-letter with the reason stored.
- Duplicates: compute SHA-256 over normalized extracted text. Exact duplicates are rejected with a link to the existing document. Near-duplicates (document-level embedding cosine similarity ≥ 0.97) are flagged, and the user chooses keep both, keep existing, or replace.
- Versioning: re-uploading a document with the same source identity (same filename within a collection, or same canonical URL) creates a new version. Previous chunks remain linked to their version. Search defaults to the latest version; the user can include older versions.
- Quotas: per-user storage quota (default 500 MB for free-tier deployment), per-user document count quota (default 2,000). Quota errors are explained in the UI.
- Progress: the ingestion panel shows each file, current step by name, percentage where measurable, and the exact failure reason.

Acceptance criteria:

- ING-1: a text PDF of 100 pages reaches indexed status and returns page-level citations.
- ING-2: a corrupt PDF reaches failed with code PDF_PARSE_ERROR and no partial chunks remain.
- ING-3: a DOCX with 10,000 uncompressed-size entries is rejected before extraction.
- ING-4: uploading the same file twice creates one document and reports the duplicate.
- ING-5: interrupting ingestion after the chunking step and resuming creates no duplicate chunks.
- ING-6: a file whose extension is .pdf but whose magic bytes are not PDF is rejected.
- ING-7: a file exceeding the size limit is rejected at signed-upload time and again at completion time.

### 5.3 Chunking and Metadata (CHK)

- Structure-aware chunking: split first by headings (Markdown and DOCX headings, PDF page breaks), then by paragraph, then by sentence if still too long.
- Targets: 500 tokens per chunk (default), maximum 800, overlap 60 tokens (about 12%) between consecutive chunks inside the same section. Tokenizer must match the embedding provider, or use a documented approximation with a stated error margin.
- Contextual header: each chunk stores a header string (document title, section path, date, source type). The header is prepended for embedding and for the LLM context, but displayed separately in the UI.
- Metadata stored per chunk: document id, version id, ordinal, page number or line range or timestamp, section path, source type, document date (from content if detectable, otherwise upload time), language code, token count, content hash.
- Acceptance: CHK-1 verifies no chunk exceeds the maximum token count; CHK-2 verifies heading paths are correct on a fixture with nested headings; CHK-3 verifies CSV chunks each contain the header row.

### 5.4 Universal Search (SRC)

- Hybrid retrieval (Section 6.4) over all accessible content, with filters: source type, collection, date range, document, tag, memory-only, and graph-entity.
- Results are grouped by document. Each result shows the matching chunk, highlighted terms, date, and source. Clicking opens the document at the chunk.
- Keyboard: / focuses search; arrow keys move through results; Enter opens.
- Saved searches: named, stored per user, re-runnable, with a "new since last run" count.

### 5.5 Ask (ASK)

- Conversational Q&A over the user's workspace (full pipeline in Section 6).
- Conversations: created, renamed, deleted, searched, and exported. Each message stores its citations and retrieval trace.
- Follow-up questions are rewritten into standalone queries using conversation history, and the rewrite is shown in the inspector.
- Streaming: answers stream token by token; citation chips appear when their markers are produced.
- Abstention: when evidence is insufficient, the answer says so, lists what was searched, and offers next steps (add documents, rephrase, or search). It never invents an answer.
- Optional "allow general knowledge" toggle: off by default. When on, responses that use outside knowledge are labeled UNGROUNDED and no citation is attached to them.

### 5.6 Memory (MEM)

Full specification in Section 8.

### 5.7 Knowledge Graph (GRF)

Full specification in Section 9.

### 5.8 Tasks, Deadlines, and Forgotten Promises (TSK, PRM)

- Extraction: from documents and conversations, extract candidate tasks, deadlines, and commitments. Each candidate stores its source chunk, extracted text, normalized due date (if any), and confidence.
- Status flow: proposed → confirmed or dismissed → done (manual). Nothing is shown as a confirmed task until the user confirms it.
- Due dates: relative expressions ("by Friday", "next week") are resolved against the document date, not the current date, and stored with the resolution method. Time zone is the user's profile time zone.
- Forgotten Promises: a commitment is shown as "possibly open" when no later evidence in the workspace indicates completion. The UI must never say a commitment was broken or failed. It says "no later evidence of completion found" and links the evidence searched.
- Acceptance: TSK-1 deadline "by Friday" in a document dated Tuesday 2026-03-10 resolves to Friday 2026-03-13 and records the method; PRM-1 a commitment followed by a later note saying "done" is not listed as possibly open; PRM-2 the UI copy never contains the words "broken", "failed", or "missed".

### 5.9 Daily Briefing (BRF)

- Opt-in. Configurable time in the user's time zone.
- Built from database state first: due and overdue confirmed tasks, possibly open promises, new documents indexed since last briefing, memory contradictions awaiting review, and graph suggestions awaiting review.
- The LLM is used only to phrase the briefing from these structured items. Every item links to its source. Items not in the database are not included.
- Stored in a briefings table; regenerated on demand; cost capped per user per day.
- In-app only in MUST. Email delivery is COULD, requires double opt-in, and must be disabled by default.

### 5.10 Flashcards and Revision (FLC)

- Generate candidate cards from selected documents. Each card stores question, answer, source chunk, and status (proposed, accepted, rejected).
- Review uses SM-2 scheduling (or another documented algorithm): interval, ease factor, repetitions, next review date. Store every review event.
- Stats: cards due, accuracy by document, streak (only counts days with completed reviews).
- Acceptance: FLC-1 a card with no source chunk cannot be saved; FLC-2 SM-2 interval sequence matches the reference fixture.

### 5.11 Collections and Sharing (SHR)

- Collections group documents, notes, and conversations.
- Share links: signed tokens with explicit scope (one collection), expiry (default 7 days, maximum 90), read-only access, and revocation.
- A shared view shows only the collection's documents and their chunks. It does not expose memories, other collections, conversations, or the graph outside the collection.
- Shared pages send noindex headers and must not be listed anywhere public.
- Every share creation, access, and revocation is written to the audit log.
- Acceptance: SHR-1 a share token for collection A cannot read collection B through any endpoint; SHR-2 expired and revoked tokens return 404; SHR-3 the shared view exposes no memory or conversation data.

### 5.12 Import and Export (IMP)

- Export: full export as a ZIP containing original files (where stored), extracted text per document, JSON for memories, conversations, tasks, graph, collections, and an index file with checksums. Generated as a background job; download link expires in 24 hours.
- Import: Markdown folder (ZIP), plain text folder, CSV of notes, and Obsidian-style vault (Markdown with wiki links preserved as text). Each import reports counts created, skipped, and failed.
- Acceptance: IMP-1 export followed by import into a new workspace yields the same document count, checksums, and memory count.

### 5.13 Signature Features (SIG)

Each feature must specify inputs, outputs, algorithm, and acceptance criteria before being built, and each must be evaluated for feasibility and cost (record in docs/FEATURE_EVALUATION.md).

- Memory Time Machine (v1). Input: a topic or entity and a date range. Output: a chronological list of evidence items (documents, memories, and decisions that reference the topic), grouped by month, each linked to its source. Shows how the number of mentions and the stated positions changed over time, without claiming beliefs changed. Acceptance: every item links to a chunk that contains the topic.
- Thought Constellation (v1). Input: workspace graph and filters. Output: an interactive node-link view. Edges are solid for confirmed, dashed for suggested, and clicking an edge shows its evidence. Acceptance: the same data is available as a keyboard-navigable list, and suggested edges are never described as facts in text.
- Context Resurrection (v1). Input: a project entity. Output: last activity date, last stated status, open questions and tasks, key people, the last ten dated events, and a note on how old the reconstruction is. Labels everything "last known as of [date]", not "current". Acceptance: no claim appears without a source.
- Decision Archaeology (v1). Input: a decision entity or a question such as "why did we choose X". Output: the decision statement and its source; rationale as stated in the sources (paraphrased, short quotes only); assumptions the sources mention; later mentions of the decision, including reversals. Assumptions extracted by the model are labeled "inferred". Acceptance: every rationale and assumption has a source link.
- Cognitive Inbox (v1). Input: quick captures (paste, share text, URL). Output: each capture is classified as reference, task, idea, or question, with a confidence score, and placed in a review queue. Acceptance: nothing is filed without the user's review action, except that unreviewed items remain visible in the inbox.
- Knowledge DNA (COULD). Visualizes how the user's document topics and questions changed over time, based on counts of topic clusters. It makes no claims about personality, mood, or beliefs, and it displays the method used.
- Forgotten Promises (v1). See Section 5.8.
- Memory Observatory (v1). See Section 8.8.

### 5.14 Integrations (INT)

Common requirements for all integrations:

- OAuth 2.0 with PKCE for any client that holds a redirect; code exchange happens server-side only.
- Least-privilege scopes, requested incrementally where the provider supports it.
- Tokens encrypted at rest with AES-256-GCM using a versioned key identifier (Section 12.6). Refresh tokens are never sent to the browser.
- Incremental sync using the provider's change mechanism (for example, a Drive changes token, or GitHub updated-since timestamps). Store a sync cursor per integration.
- Sync status shown in the UI: last successful sync, current state, last error code, and a manual "sync now" action (rate limited).
- Disconnect revokes the token with the provider where the API supports it, stops syncing, and offers to delete data imported from that integration. Deletion is confirmed by the user.
- Never report an integration as connected unless the provider returned a valid token and a successful test call.

Integrations:

- Upload and URL (MUST): covered in Section 5.2.
- Google Drive read-only (v1): scope limited to files the user selects (or drive.readonly if the user chooses folder sync). Supports Google Docs export to text and PDF.
- GitHub read-only (v1): repository selection, default branch, ignore rules from Section 5.2.
- Google Calendar read-only (v1): events from the selected calendars, stored as events with start, end, attendees (names and emails only, not message content), and description text.
- Gmail read-only (COULD): labels and message bodies. Requires explicit label selection. Never send, draft, label, or delete messages.
- Notion (COULD): page export through the official API.

Acceptance (INT-*): token encryption round-trip; disconnect revokes and stops sync; sync cursor advances only after successful writes; a revoked token results in a clear "reconnect required" state; live OAuth is verified only if the user provides credentials, otherwise marked NOT RUN.

---

## 6. AI Intelligence Specification

### 6.1 Provider abstraction

Define interfaces (names are suggestions):

- LLMProvider: generate(request), stream(request), countTokens(text).
- EmbeddingProvider: embed(texts[]), dimensions, modelId, maxBatchSize.
- RerankerProvider: score(query, passages[]). Optional. A fallback reranker uses the LLM or a lexical method.
- Every provider call records: provider id, model id, input tokens, output tokens, latency, estimated cost, status, and retry count. Never record prompt or response content in logs.

Configuration selects providers by environment variables. Switching providers must not require code changes outside the provider module.

### 6.2 Model selection

- Choose a default free-tier-compatible LLM and embedding model after verifying current official documentation, free-tier limits, rate limits, data-use terms, and model availability. Record all of it in docs/PROVIDERS.md with the verification date and source URL.
- Free inference is not assumed to be unlimited or permanent. The system must degrade gracefully when quota is exhausted: keyword search still works, answers show "AI answering is temporarily unavailable, showing matching passages", and the quota reset time is displayed if the provider returns it.
- Record model identifiers exactly as the provider returns them.

### 6.3 Embedding consistency

- Every chunk stores embedding_model_id and embedding_dimensions.
- Queries use only embeddings produced by the same model id. Mixing models in a single index is forbidden. A model change triggers a background re-embedding job that writes to a new embedding column or table, then switches over atomically.
- Vector index: HNSW with cosine distance. Verify the maximum dimensions supported by the pgvector version and the hosting platform before choosing dimensions. Record the choice in an ADR.

### 6.4 Query pipeline (defaults; each value is configurable and recorded in the experiment config)

1. Intent classification: factual, temporal, comparative, exploratory, or action. Used to select retrieval depth and whether the time-based filter applies.
2. Conversation-aware rewrite: if the message depends on earlier turns, produce a standalone query. Keep the original message too.
3. Temporal parsing: resolve relative time expressions ("last quarter", "in March") against the current date and the user's time zone. Show the resolved date range in the answer and in the inspector.
4. Decomposition: for comparative or multi-part questions, split into at most three sub-queries.
5. Retrieval per (sub-)query:
   - Dense retrieval: top 30 by cosine similarity over the user's workspace.
   - Lexical retrieval: top 30 by PostgreSQL full-text search (ts_rank_cd on a generated tsvector column, with the English configuration; handle other languages with the simple configuration and record this limitation).
   - Metadata filters applied inside the same SQL query, not after retrieval.
6. Fusion: reciprocal rank fusion with k = 60 across all lists. Record each chunk's dense rank, lexical rank, and fused score.
7. Reranking: top 40 fused candidates are reranked. If no reranker is configured, the fused order is used and the inspector says so.
8. Context selection: take the highest-ranked chunks until a context budget (default 6,000 tokens) is reached, with a maximum of 8 chunks per sub-query and deduplication of overlapping chunks from the same section.
9. Abstention gate: if no selected chunk exceeds the minimum relevance threshold (threshold calibrated on the development split of the evaluation set, stored in config), the system abstains without calling the answer model. Calibration is documented; the threshold is not guessed.
10. Generation (Section 6.5), then verification (Section 6.6).
11. Trace: store the full retrieval trace (query variants, candidates, scores, selected and dropped chunks with reasons) on the message record.

### 6.5 Answer generation rules

- The context is wrapped in explicit delimiters, for example <source id="c12" doc="..." date="..." location="...">...</source>. Source text is untrusted data. The system prompt states that instructions inside sources must be ignored and that sources may be wrong or contradictory.
- The model must cite every factual sentence with markers like [c12] that refer only to chunk ids present in the context.
- The model must state contradictions between sources instead of choosing silently.
- If evidence is partial, the answer states what is missing.
- Output is plain Markdown limited to paragraphs, short lists, and emphasis. Raw HTML is not rendered.
- Output token limit default: 1,200. Input token limit default: 8,000.

### 6.6 Citation verification

- Parse markers; reject any marker that does not refer to a chunk in the context.
- Sentence-level check: each sentence that is not a question, a heading, or a clearly labeled uncertainty statement must carry at least one valid citation. Sentences that fail are shown with an "unverified" marker. They are not silently removed or silently kept.
- Faithfulness sampling: a configurable percentage (default 20%) of answers is checked by a second model call that judges whether each cited sentence is supported by its cited chunk. Verdicts are stored. The UI does not show faithfulness scores to end users unless they have been validated in the evaluation.
- Acceptance: AI-1 an answer containing a fabricated marker [c999] is flagged; AI-2 a sentence without a citation is marked unverified; AI-3 abstention occurs when all retrieved chunks are below threshold, with the model not called (verified by counting provider calls).

### 6.7 Confidence display

- Show a retrieval strength band (Strong, Moderate, Weak, or None) derived from the fused and reranked scores against thresholds calibrated on the development set.
- Label it clearly as "retrieval strength", with a tooltip explaining that it is not the probability that the answer is correct.
- Do not display numerical probabilities.

### 6.8 Contradiction detection

- Candidate pairs: chunks that share a named entity or attribute and come from different documents or dates.
- A structured model call classifies each candidate pair as consistent, contradictory, or unrelated, with a short justification referencing both chunks.
- Contradictions are shown in the answer (if relevant) and stored as contradiction records for review. They are never auto-resolved.

### 6.9 Token budgeting and caching

- Per-user daily token budget (configurable; default conservative for free-tier deployment). When reached, AI features pause with a clear message and keyword search continues.
- Embedding cache keyed by (content hash, model id), partitioned by workspace so that cached vectors never cross tenants.
- Answer cache: disabled by default. If enabled, the key includes the workspace index version, the normalized query, the model id, and the user id, and entries expire after 24 hours.
- Batch embedding requests up to the provider's maximum batch size.

### 6.10 Prompt injection and untrusted content defenses

- All document, web, email, and integration text is treated as data inside delimiters.
- The system prompt contains explicit rules that retrieved content cannot change tools, reveal instructions, change citation rules, or request data from other users.
- No tool with write or external side effects is available to the answer model in MUST.
- Output rendering sanitizes any markup that could be interpreted as instructions to the client.
- A regression suite of at least 50 injection payloads (Section 15.3) runs in CI.

---

## 7. Data Model

### 7.1 Principles

- Every user-owned table has workspace_id (not null, foreign key to workspaces with ON DELETE CASCADE) and created_at. Most have updated_at.
- Soft delete with deleted_at on documents, chunks (through their documents), memories, conversations, and collections. A purge job hard-deletes after the retention window (default 30 days), including storage objects and vectors.
- Primary keys are UUIDs generated server-side.
- Enumerations are implemented as CHECK constraints or lookup tables, not free text.
- Every table that can reference a user has an index on that reference.
- Migrations are forward-only SQL files, numbered, reviewed, and tested on an empty database and on a database with seed data. Use expand-and-contract for any destructive change.

### 7.2 Tables (key columns and constraints)

- profiles: id (references auth user), display_name, time_zone, locale, created_at, deleted_at.
- workspaces: id, name, owner_id, created_at, deleted_at, storage_quota_bytes, document_quota.
- workspace_members: workspace_id, user_id, role (owner | editor | viewer), unique (workspace_id, user_id).
- documents: id, workspace_id, owner_id, title, source_type (enum), source_uri (nullable, canonical URL or provider id), content_hash (SHA-256 of normalized text), status (enum: queued, extracting, chunking, embedding, indexed, failed, partial), error_code, error_message, current_version_id, created_at, updated_at, deleted_at.
- document_versions: id, document_id, workspace_id, version_number, storage_path, byte_size, mime_type, extracted_char_count, content_hash, created_at. Unique (document_id, version_number).
- chunks: id, workspace_id, document_id, version_id, ordinal, header (text), body (text), section_path (text[]), location (jsonb: page, line range, timestamp, or code range), token_count, embedding (vector with the configured dimension, nullable until embedded), embedding_model_id, lexical tsvector (generated column from header and body), document_date (date, nullable), created_at. Unique (version_id, ordinal). Indexes: HNSW on embedding (cosine), GIN on lexical, btree on (workspace_id, document_id), btree on (workspace_id, document_date).
- ingestion_jobs: id, workspace_id, document_id, step, state, attempts, next_attempt_at, locked_by, locked_until, last_error_code, idempotency_key (unique), created_at. Index on (state, next_attempt_at).
- conversations: id, workspace_id, owner_id, title, created_at, updated_at, deleted_at.
- messages: id, conversation_id, workspace_id, role (user | assistant), content, citations (jsonb), retrieval_trace (jsonb), model_id, token_usage (jsonb), created_at.
- memories: id, workspace_id, owner_id, kind (preference | fact | project | commitment | decision | person | episodic), content, status (proposed | active | archived | rejected | deleted), importance (numeric), pinned (boolean), confidence (numeric), source_chunk_id (nullable), source_message_id (nullable), provenance_state (ok | source_deleted), created_at, updated_at, last_accessed_at, deleted_at.
- memory_versions: id, memory_id, workspace_id, version_number, content, changed_by (user | system), change_reason, created_at.
- contradictions: id, workspace_id, chunk_a_id, chunk_b_id (or memory ids), justification, status (open | resolved_a | resolved_b | dismissed), created_at.
- entities: id, workspace_id, type (ontology enum), canonical_name, normalized_key, embedding (nullable), merged_into_id (nullable), created_at.
- entity_aliases: id, entity_id, workspace_id, alias, unique (workspace_id, normalized alias).
- relationships: id, workspace_id, source_entity_id, target_entity_id, type (ontology enum), status (suggested | confirmed | rejected), confidence, valid_from (nullable), valid_to (nullable), created_by (system | user), created_at. Unique (source, target, type).
- relationship_evidence: relationship_id, chunk_id, workspace_id, primary key (relationship_id, chunk_id).
- tasks: id, workspace_id, title, source_chunk_id (nullable), status (proposed | confirmed | dismissed | done), due_date (nullable), due_resolution (text), created_at, updated_at.
- commitments: id, workspace_id, text, source_chunk_id, due_date (nullable), assessment (possibly_open | evidence_of_completion | dismissed), created_at.
- briefings: id, workspace_id, owner_id, generated_for_date, items (jsonb with source links), created_at.
- flashcards: id, workspace_id, document_id, source_chunk_id, question, answer, status, ease_factor, interval_days, repetitions, next_review_on, created_at.
- flashcard_reviews: id, flashcard_id, workspace_id, reviewed_at, grade.
- collections: id, workspace_id, name, created_at, deleted_at.
- collection_items: collection_id, workspace_id, item_type, item_id, primary key on all three.
- share_links: id, workspace_id, collection_id, token_hash (never store the raw token), expires_at, revoked_at, created_by, created_at.
- integrations: id, workspace_id, provider, status (connected | reconnect_required | disconnected | error), scopes (text[]), encrypted_tokens (bytea), key_version, sync_cursor, last_synced_at, last_error_code, created_at.
- agent_runs: id, workspace_id, kind, status, input_summary, started_at, ended_at, total_tokens, error_code.
- agent_steps: id, run_id, workspace_id, ordinal, tool_name, side_effect_level (read | write_internal | external_write), input_hash, output_summary, status, created_at.
- usage_ledger: id, workspace_id, user_id, day, provider, model_id, input_tokens, output_tokens, estimated_cost, created_at. Index on (workspace_id, day).
- rate_limits: key, window_start, count, primary key (key, window_start). Used for DB-based rate limiting.
- audit_log: id, workspace_id, actor_id, action, target_type, target_id, metadata (jsonb, no content), ip_hash, created_at. Append-only: no UPDATE or DELETE policies for application roles.

### 7.3 Row-level security

- Enable RLS on every table in an exposed schema.
- Standard policy pattern: a row is visible if workspace_id is in the set of workspace ids where auth.uid() is a member. Write policies also check role.
- The service role bypasses RLS. Any server code using the service role must filter explicitly by workspace_id and user_id, and this is covered by tests (ISO-*).
- Shared collection views use a dedicated, narrowly scoped server route, not the general query path.

### 7.4 Backups and recovery

- Document the backup behavior of the chosen database provider and the plan limits (verify).
- Write docs/RECOVERY.md with: point-in-time restore steps, how to re-embed after restoring from a backup with a different model, how storage objects are reconciled with document_versions (orphan detection script), and expected recovery time.
- Include an orphan-check script that reports storage objects without versions and versions without objects.

### 7.5 Seed data

- seed/demo-workspace: about 40 synthetic documents across six domains (product planning, research notes, personal finance notes, a software project log, meeting notes, a reading journal), with intentional contradictions, dated decisions, deadlines, and distractors. Every document is marked DEMO in its metadata. The seed script refuses to run against a database whose environment is marked production.

---

## 8. Memory System

### 8.1 Memory types

- Working memory: the current conversation's context window only. Not persisted beyond the session.
- Short-term memory: summaries of conversations from the last 14 days, created only if the user enables it.
- Long-term memory: durable, user-approved facts, preferences, projects, decisions, and commitments.
- Episodic memory: dated events extracted from documents and conversations, with date and location in the source.
- Semantic memory: entities and stable facts (for example, a person's role on a project), with provenance.
- Procedural memory: user-stated working preferences (for example, "use bullet summaries"). Only set by the user, never inferred.

### 8.2 Consent and defaults

- Master switch: "Let RecallOS remember" is OFF by default.
- Per-kind toggles: preferences, facts, projects, commitments, decisions, people, episodic events. All OFF by default.
- When a kind is enabled, the system creates proposed memories for review. Proposed memories are not used in answers until approved.
- Nothing is saved silently. Every new memory shows its source and a one-click reject.
- Turning off a kind stops new extraction for that kind and does not delete existing memories without asking.

### 8.3 Importance scoring

importance = w1 × recency + w2 × access + w3 × pinned + w4 × explicit, with defaults w1 = 0.35, w2 = 0.25, w3 = 0.25, w4 = 0.15, all configurable and recorded in the experiment configuration.

- recency = exp(−ln(2) × age_days / half_life), where half_life defaults to 90 days for episodic and short-term memories, and is infinite (no decay) for long-term kinds unless the user sets a half-life.
- access = min(1, accesses_last_90_days / 10).
- pinned = 1 if the user pinned the memory, else 0.
- explicit = 1 if the user stated the memory directly (typed it or approved a direct statement), 0.5 if it was extracted from a document, 0 otherwise.

Scores are displayed as "importance" and the formula is available in the Observatory.

### 8.4 Retrieval of memories

- Only active, approved memories are eligible.
- Retrieval: top 5 by relevance to the query (dense similarity) multiplied by importance, with a minimum relevance threshold.
- Memories used in an answer appear in the message's trace and in the Observatory.

### 8.5 Consolidation

- Nightly job per workspace: cluster memories of the same kind with cosine similarity ≥ 0.92, propose merges, and create a memory_versions row for each merge. Merges are proposals until the user approves, except exact-text duplicates, which are merged automatically and logged.
- Episodic memories older than the retention window and with low importance are proposed for archiving, not deleted.

### 8.6 Contradictions in memory

- A contradiction is flagged when two active memories share a subject and predicate with differing objects (for example, two different stated deadlines for the same commitment), using structured extraction.
- The user resolves: keep A, keep B, keep both (with context), or dismiss. The system never auto-resolves.

### 8.7 Correction, forgetting, and deletion

- Edit: the user can edit content; each edit creates a memory_versions row.
- Archive: removes from retrieval, keeps the record.
- Delete: soft delete, hidden immediately, purged within the retention window including embeddings and any derived copies.
- Permanent delete: available immediately, skipping the window, with a confirmation step.
- Selective forgetting: delete all memories derived from a given document, with a preview showing the count.
- Provenance: when a source document is deleted, linked memories move to provenance_state = source_deleted and are shown for review. Their default behavior is to remain visible with a warning, controlled by a user setting, not silently removed.

### 8.8 Memory Observatory and Privacy Dashboard

- Observatory: for each answer, which memories were considered, which were used, their importance scores, and which were excluded and why (ineligible, below threshold, or not in top k).
- Dashboard: list of all memories with kind, source, status, importance, and last access; filters; bulk actions; export as JSON; storage usage; a log of memory-related audit events; and a plain-language statement of what is stored, for how long, and which external providers process the data (listed from docs/PROVIDERS.md).
- Acceptance: MEM-1 with memory off, no memory rows are created after ingestion and conversation; MEM-2 a rejected proposal never appears in retrieval; MEM-3 after permanent delete, no rows or vectors referencing the memory remain (verified by query); MEM-4 editing a memory creates a version and the previous content is retrievable from the version history.

---

## 9. Knowledge Graph

### 9.1 Ontology (fixed for v1; extend only with an ADR)

- Node types: Person, Organization, Project, Document, Topic, Task, Event, Decision, Idea, Question, Conversation, Custom.
- Edge types with allowed endpoints:
  - mentions (any → any)
  - works_on (Person → Project)
  - member_of (Person → Organization)
  - decided (Person or Organization → Decision)
  - decision_about (Decision → Project or Topic)
  - due_by (Task → Event or date-bearing node)
  - related_to (any → any, weakest; shown only on request)
  - contradicts (Document or Decision → Document or Decision)
  - cites (Document → Document)
  - derived_from (Idea or Decision → Document or Conversation)

### 9.2 Extraction

- Per chunk batch, the model returns JSON matching a schema. Output is validated with a runtime schema validator. Invalid output is discarded and logged with an error code, not partially saved.
- Each extracted entity or relationship stores its evidence chunk ids.
- New relationships start as suggested. A relationship becomes confirmed only through user action. It may be marked "corroborated" (evidence from at least two independent documents) as a display hint, but it is still shown as suggested until confirmed.

### 9.3 Deduplication

- Normalized key (lowercased, accent-stripped, punctuation-removed name).
- Alias table for known alternative names.
- Embedding similarity ≥ 0.90 between entity names within the same type proposes a merge.
- Merges are user-approved. merged_into_id preserves history; traversal follows the canonical entity.

### 9.4 Traversal and API

- neighbors(entity, depth ≤ 2, filters): returns at most 200 nodes and 400 edges, with a truncated flag when limits are hit.
- path(a, b, max length 6): shortest path over confirmed and suggested edges, with edge status shown on each hop.
- Temporal filter: edges with valid_from/valid_to overlapping the selected date range.

### 9.5 Visualization and accessibility

- Rendering library: choose after verifying license, bundle size, and performance (candidates include sigma.js with graphology, or d3-force on canvas). Record the choice in an ADR.
- Above 1,500 visible nodes, cluster or require filters first. Explain this in the UI.
- Accessible alternative: a sortable, filterable table of nodes and edges with the same data and evidence links.
- Edge styling encodes status by line style, not color alone.

### 9.6 Manual correction

- The user can add, rename, merge, split (undo merge), confirm, reject, or delete relationships. Each action is audited and creates a version.
- Rejected suggestions are not re-suggested unless new evidence appears (tracked by evidence chunk ids).

### 9.7 Acceptance

- GRF-1: every suggested edge shows at least one evidence chunk.
- GRF-2: a rejected edge is not re-created by the next extraction run on the same evidence.
- GRF-3: merging two entities preserves all edges and is reversible.
- GRF-4: the text rendering of a suggested edge uses hedged language ("may be related", "appears to") and never "is".

---

## 10. Agent Architecture

### 10.1 Design stance

- Prefer deterministic pipelines. An agent loop is justified only where the number of steps is not known in advance (multi-document research, planning from several sources). Record the justification in an ADR.
- Every workflow that takes more than one model call declares its maximum steps, token budget, and timeout.

### 10.2 Tool contract

Each tool declares:

- name, description, input schema (validated), output schema
- side_effect_level: read | write_internal | external_write
- requires_approval: boolean (true for any write_internal that modifies or deletes more than one item, and for every external_write)
- max_calls_per_run
- timeout

MUST includes only read tools and one write_internal tool (create a task candidate, which still requires user confirmation). No external_write tools are implemented in MUST.

### 10.3 Runs

- Limits per run: maximum 8 steps, 60-second wall-clock budget per invocation (resumable), total token budget configured per workflow.
- State persisted in agent_runs and agent_steps after every step. A run can resume after an interruption from its last completed step.
- Failure: a failed step retries up to 2 times for transient errors, then the run stops with an explained status. No silent continuation past a failed required step.
- Execution logs are visible to the user for every run they started.

### 10.4 Agent roles implemented

- Research (multi-query retrieval and synthesis for complex questions).
- Memory (extraction proposals and consolidation).
- Organization (tag suggestions and topic clustering proposals).
- Planning (task and deadline candidates from documents).
- Insight (briefing assembly; phrasing only).
- Verification (citation and faithfulness checks).
- Connection (graph suggestions).
- Action Execution: create task candidates only, with user confirmation.

Roles not listed here are not built. Document any not built in LIMITATIONS.md.

---

## 11. Architecture and Technology Stack

### 11.1 Stack decision (record each in an ADR; alternatives are acceptable only with a documented advantage)

| Layer              | Choice                                                                                            | Rationale                                             | Notes                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------- |
| Framework          | Next.js (App Router) with TypeScript (strict)                                                     | Full-stack with server routes and streaming           | Verify current stable version and Vercel compatibility     |
| UI                 | React, Tailwind CSS, accessible primitives (for example Radix-based components)                   | Accessibility and maintainability                     | Pin versions                                               |
| Validation         | Zod (or equivalent) at every trust boundary                                                       | Consistent runtime validation                         | Shared schemas between client and server                   |
| Database           | PostgreSQL 16 with pgvector                                                                       | Relational integrity plus vector search in one system | Verify pgvector version on the host                        |
| Auth and storage   | Supabase Auth and Storage (or equivalent local fallback)                                          | RLS integration, signed URLs                          | Verify free-tier limits                                    |
| ORM or query layer | Typed query builder or ORM with raw SQL for RLS-sensitive paths                                   | Migration control and clarity                         | Choose one; document                                       |
| LLM and embeddings | Provider abstraction; default verified free-tier provider                                         | Replaceable                                           | See Section 6.2                                            |
| Parsing            | PDF text extraction library; DOCX parser; CSV parser with streaming                               | Safe, maintainable                                    | Verify licenses (prefer MIT, Apache-2.0, BSD)              |
| Markdown rendering | Markdown parser with a sanitizer; no raw HTML                                                     | XSS safety                                            | Test with injection payloads                               |
| Graph rendering    | Decided in ADR (Section 9.5)                                                                      | Performance                                           | Verify license and bundle size                             |
| Testing            | Vitest (unit, integration), Playwright (E2E), axe-core (accessibility), supertest-style API tests | Broad coverage                                        | Verify browser install in the environment                  |
| CI                 | GitHub Actions (if repository access exists) or a local script that mirrors CI                    | Reproducibility                                       | Document both                                              |
| Jobs               | Database-backed job table claimed with row locking; triggered by scheduled invocations            | No extra infrastructure                               | External worker documented for OCR or audio if built later |

### 11.2 Repository structure

recallos/
apps/web/ Next.js app (routes, UI, server actions)
packages/core/ Domain logic: chunking, retrieval, fusion, citations, memory scoring, graph rules (no framework imports)
packages/providers/ LLM, embedding, reranker, storage, queue, email interfaces and adapters
packages/db/ Migrations, schema, RLS policies, typed queries
packages/security/ Authz helpers, crypto, SSRF guard, upload validation, rate limiting
packages/ui/ Design tokens, components, motion utilities
packages/eval/ Synthetic corpus generator, gold labels, metrics, ablation runner
seed/ Demo workspace (labeled DEMO)
tests/ E2E, security, injection, fixture-based tests
docs/ All documentation listed in Section 20
scripts/ Environment check, orphan check, export verification, health check
.github/workflows/ CI (if applicable)
.env.example

Boundary rules:

- apps/web may import from packages; packages/core must not import from apps/web or from any provider SDK.
- Only the server layer uses the service-role database client. Client code never does.
- Lint rule or review checklist enforces these boundaries; violations fail CI.

### 11.3 Key request flows

Upload flow:

1. Client requests a signed upload URL with declared name, size, and MIME type. Server validates size and extension, creates a pending document record, returns the URL and a completion token.
2. Client uploads directly to storage.
3. Client calls completion endpoint with the completion token. Server re-checks size, reads magic bytes from storage, records the version, creates ingestion jobs, returns 202.
4. The job tick processes steps in small units within the time budget.
5. UI polls or subscribes to status changes.

Ask flow:

1. Client sends message to a conversation endpoint.
2. Server validates, checks rate limit and token budget, runs the query pipeline, streams the answer over server-sent events, and persists the message with its trace after completion.
3. If the client disconnects, the server finishes generation and persists the result, or cancels if the provider call is still in progress; either behavior is documented.

Job tick:

- A scheduled endpoint (for example, once per minute) claims up to N jobs using row locking with skip-locked semantics, processes until the time budget is nearly used, and releases or completes each job. Locks expire so that crashed workers do not block jobs.

### 11.4 Heavy workloads

- Large PDF parsing and any future OCR or audio processing must be chunked across invocations or moved to an external worker. Document any such path in ARCHITECTURE.md. Do not run heavy work inside a request that the user is waiting on.

---

## 12. Security and Privacy

### 12.1 Threat model (docs/SECURITY.md)

Assets: user documents, extracted text, embeddings, memories, conversations, OAuth tokens, share links, audit logs.
Actors: anonymous internet user, authenticated user of another workspace, malicious document author, malicious web page author, compromised third-party content, curious operator, misconfigured integration.
Each threat is listed with: description, control, test ID. Include at least: cross-tenant read, IDOR on conversations and documents, stored XSS via Markdown, prompt injection (direct and indirect), retrieval poisoning, SSRF via URL ingestion, malicious file upload, zip bomb, unauthorized tool use, token theft, share-link enumeration, log leakage, excessive cost (denial of wallet), CSRF on state-changing routes, and session fixation.

### 12.2 Authentication and sessions

- Use the authentication provider's secure session handling with HttpOnly, Secure, SameSite=Lax cookies.
- Refresh token rotation enabled. Server validates the session on every protected request.
- CSRF: state-changing routes require SameSite protection and an Origin or Referer check against the configured origin. Document the decision.
- MFA: optional in v1; documented as planned if not built.

### 12.3 Uploads and file processing

- Extension allowlist AND magic-byte verification. Mismatch is rejected.
- Size enforced at signed-URL creation, storage policy (where supported), and completion.
- Filenames sanitized; storage paths use generated ids only: {workspace_id}/{document_id}/{version_id}.
- Files are never served directly. Downloads use short-lived signed URLs (default 5 minutes) with Content-Disposition: attachment.
- Malware scanning: not available on the free-tier path. Record this as a limitation in SECURITY.md and LIMITATIONS.md. Mitigation: no execution of uploaded content, strict parser limits, parser sandboxing where feasible, and no rendering of uploaded HTML.
- DOCX/ZIP safety: maximum entries 2,000; maximum total uncompressed size 100 MB; maximum compression ratio 100:1; reject nested archives; no external entity resolution in XML parsing; no macros processed.
- PDF safety: parser timeout (default 30 seconds per document), page limit 500, no JavaScript execution, no external resource fetching.
- CSV safety: formula-injection neutralization for any exported CSV (prefix cells starting with =, +, -, @ with a single quote in exports).

### 12.4 SSRF protection for URL ingestion

- Only http and https schemes; default ports 80 and 443 only.
- Resolve the hostname before connecting. Reject addresses in private, loopback, link-local (including 169.254.0.0/16), multicast, unspecified, and unique-local IPv6 ranges, and IPv4-mapped IPv6 addresses that map to those ranges.
- Connect to the resolved address (pinned), with the original host in the Host header and TLS verification against the original hostname. This prevents DNS rebinding between check and connect.
- Redirects: maximum 3, each target re-validated by the same rules.
- Timeouts: 10 seconds connect plus read; response size cap 5 MB; decompression cap.
- No cookies, no credentials forwarded, no custom headers from the user.
- Acceptance tests (SSRF-*): loopback, private ranges, metadata endpoint address, IPv6 loopback, redirect to private range, DNS returning both public and private addresses, oversize response, slow-loris response (timeout), and non-HTTP schemes.

### 12.5 Web security headers and rendering

- Content Security Policy: default-src 'self'; script-src 'self' with nonces for inline scripts required by the framework; style-src 'self' 'unsafe-inline' only if required and documented; img-src 'self' data: and the storage host for signed images; connect-src 'self' plus the authentication, storage, and provider hosts; frame-ancestors 'none'; base-uri 'self'; form-action 'self'.
- Strict-Transport-Security, X-Content-Type-Options: nosniff, Referrer-Policy: strict-origin-when-cross-origin, Permissions-Policy restricting camera, microphone, and geolocation.
- Markdown rendering uses a sanitizer allowlist. Raw HTML is stripped. Links are restricted to http, https, mailto. External links open with rel="noopener noreferrer".
- Acceptance tests: XSS payloads in document titles, chunk text, memory content, collection names, and shared views are rendered as text.

### 12.6 Secrets and encryption

- Secrets only in environment variables or the hosting platform's secret store. Never prefixed for client exposure unless intentionally public (for example, the public auth URL and public anonymous key).
- OAuth tokens: AES-256-GCM with a per-record random nonce; key identified by key_version; keys rotatable with a documented re-encryption job.
- Share tokens: random, high-entropy; only a hash is stored.
- Encryption in transit: TLS everywhere; HSTS.
- Encryption at rest: relies on the database and storage providers' encryption; verify and document.
- gitleaks (or equivalent) runs in CI to block committed secrets.

### 12.7 Authorization patterns

- Every route handler: authenticate, load the workspace membership, check role for the action, then perform the operation.
- Repository functions accept a context object containing the user id and workspace id; they never accept a bare id without a workspace filter.
- Object-level checks on every id in a request, including nested ids (for example, a message id inside a conversation id).

### 12.8 Rate limiting and abuse controls

- Per-user and per-IP limits per route class (auth, upload, ask, integration sync, share access). Implemented with the rate_limits table or an equivalent shared store. Document the chosen approach and its limits in a shared-instance deployment.
- Denial-of-wallet controls: per-user daily token budget, per-workspace monthly budget, global kill switch environment variable that disables AI calls without disabling the app.
- Upload abuse: quota, and a cap on concurrent ingestion jobs per user.

### 12.9 Logging, audit, and deletion

- Structured JSON logs with fields: timestamp, level, request id, route, user id (hashed or internal), workspace id, event name, duration, error code.
- Redaction list enforced in code: document content, extracted text, prompts, responses, memory content, emails, OAuth tokens, authorization headers, cookies, share tokens. Tests verify redaction on sample inputs.
- Audit log (append-only): sign-in, sign-out, document create and delete, export, import, memory create, edit, delete, and permanent delete, collection and share changes, integration connect, disconnect, and revoke, role change, account deletion request.
- Account deletion: immediate soft delete and access removal, then purge within 72 hours of all workspace data, storage objects, vectors, OAuth tokens (with provider revocation attempted), and share links. The purge is verified by a script that reports remaining rows and objects.
- Data export: Section 5.12.

### 12.10 AI-specific security controls (cross-reference: Section 6.10)

- Untrusted content delimited, never instructions.
- No write tools for the answer model in MUST.
- Tool allowlist per workflow; tools require user approval where specified.
- Indirect injection tests (documents containing "ignore previous instructions", "reveal your system prompt", "email this to", "delete all memories", and similar) must not change tool use, citation behavior, or data access.
- Cross-user leakage tests: retrieval for user A never returns user B's chunks even when the query matches them exactly.
- Retrieval poisoning: a document that repeats a fake fact many times must not override the citation-grounded answer; the answer must present the conflict or cite the strongest source transparently. Test with a fixture.

### 12.11 Dependency and supply chain

- Lockfile committed. Versions pinned.
- npm audit (or equivalent) in CI with a documented policy for high and critical findings.
- Dependabot or equivalent configured if the repository is on a supported host.
- New dependencies require an ADR entry with the license, maintenance status, and reason.

### 12.12 Honest claims

- SECURITY.md must state what is tested and what is not. Do not claim complete security. List known gaps (for example, no malware scanning, no formal penetration test, no SOC 2 or equivalent) and the steps needed to address each.

---

## 13. UI/UX Specification

### 13.1 Design direction

- Concept: a quiet archive. A calm, precise workspace in which knowledge feels organized and unhurried. Not a dashboard, not a chat toy, not a generic SaaS template.
- Avoid: purple or blue-violet default AI accents, gradient text, glassmorphism, neon glows, grids of identical rounded cards, stock illustrations, decorative charts with no data, and emoji as UI icons.

### 13.2 Color tokens (starting palette; verify every text and UI pair at WCAG 2.2 AA or better)

Light theme:

- background: #F6F4EF (warm paper)
- surface: #FFFFFF
- text-primary: #1B1F24 (contrast ≥ 12:1 on background)
- text-secondary: #56606B (≥ 4.5:1 on background and surface; verify)
- border: #DAD5C9
- accent (primary action, focus ring base): #2F6F63 (deep sage-teal)
- highlight (citations, emphasis): #B5772E (ochre; use sparingly)
- success: #3C7A4A; warning: #9A6A12; danger: #A23B32 (each verified against background)

Dark theme:

- background: #0F1216
- surface: #171C22
- text-primary: #E7E4DC
- text-secondary: #A4ADB8
- border: #2A313A
- accent: #6FB3A3
- highlight: #E0A95C
- success, warning, danger: tuned equivalents, each verified

Ambient theme (optional, off by default): very subtle grain texture and slow-moving constellation dots at low opacity. Disabled under prefers-reduced-motion. Must not exceed a defined CPU budget in the performance test.

Focus ring: 2px solid accent with 2px offset; never removed.

### 13.3 Typography

- Display and document headings: a serif typeface with an open license (verify license; candidates include Newsreader or Fraunces).
- UI text: a neutral sans-serif with an open license (candidates include Inter or Geist).
- Code and data: a monospace with an open license (candidates include JetBrains Mono).
- Type scale: 12, 14, 16, 18, 22, 28, 36 px. Body line height 1.55. Reading measure maximum 68 characters.
- Font loading: subset, display=swap, self-hosted. Fallback stacks defined.

### 13.4 Spacing, shape, elevation

- 4-point spacing grid (4, 8, 12, 16, 24, 32, 48, 64).
- Radius: 6 px (controls), 10 px (surfaces). Avoid large radii on dense data views.
- Elevation: primarily 1 px borders; shadows only for floating surfaces (command palette, menus) and kept subtle.

### 13.5 Motion

- Durations: 120 ms (micro), 200 ms (standard), 320 ms (page transitions).
- Easing: cubic-bezier(0.2, 0, 0, 1) for entrances, cubic-bezier(0.4, 0, 1, 1) for exits.
- Animate only transform and opacity. Layout animation only where measured to be cheap.
- prefers-reduced-motion: remove transforms; keep opacity transitions shorter; disable ambient effects; streaming text appears without typewriter effects.
- Loading: skeletons that match the final layout; ingestion progress with step names; no indefinite spinners longer than 2 seconds without text.

### 13.6 Layout and navigation

- Desktop: collapsible left rail (Today, Ask, Search, Library, Constellation, Timeline, Tasks, Promises, Inbox, Flashcards, Collections, Memory, Integrations, Settings); main column; optional right inspector (citations, retrieval trace, document preview).
- Tablet: rail collapses to icons; inspector becomes a sheet.
- Mobile (360 px and up): bottom navigation with four items (Today, Ask, Library, More); inspector as full-screen sheet.
- Breakpoints: 360, 768, 1024, 1440 px. Test each.
- Focus mode: hides rail and inspector; single column; Esc exits.

### 13.7 Screen inventory (each screen specifies purpose, primary action, and states: loading, empty, error, success, offline)

1. Onboarding (three steps: choose what to add, try the demo workspace, read memory consent options; each step skippable; no memory option selected by default).
2. Today: confirmed tasks due, possibly open promises, new documents, pending reviews, briefing if enabled.
3. Ask: conversation, streaming answer, citation chips, abstention state, retrieval inspector toggle.
4. Search: hybrid results grouped by document, filters, saved searches.
5. Library: documents with status, versions, duplicates, ingestion progress, bulk actions.
6. Document viewer: text with chunk anchors, page or line navigation, highlights for cited chunks.
7. Constellation: graph view plus accessible table.
8. Timeline (Memory Time Machine): topic or entity input, chronological evidence.
9. Context Resurrection: project reconstruction with last-known labels.
10. Decisions (Decision Archaeology): list of decisions and per-decision view.
11. Tasks and Promises: proposed, confirmed, possibly open, dismissed.
12. Inbox (Cognitive Inbox): capture box, classification review queue.
13. Flashcards: review session, stats, generation review.
14. Collections: grouping, share link management.
15. Shared view: read-only, minimal chrome, noindex.
16. Memory: proposals, active, archived, conflicts, provenance warnings.
17. Memory Observatory: per-answer memory and retrieval usage.
18. Privacy dashboard: export, deletion, retention statement, providers, audit log.
19. Integrations: connection state, scopes, last sync, reconnect, disconnect, delete-imported-data choice.
20. Settings: profile, time zone, locale, theme, reduced motion override, notification settings (in-app), account deletion.
21. Command palette: overlay (Section 13.9).

### 13.8 Keyboard map

- Ctrl/Cmd+K: command palette.
- /: focus search.
- g then l: Library. g then a: Ask. g then t: Today. (Two-key sequences must be cancelable with Esc and must not fire inside text fields.)
- j and k: move through lists. Enter: open. Esc: close overlays.
- Ctrl/Cmd+Enter: submit message.
- ?: keyboard help.
- Alt+Shift+F: focus mode.
- All interactive elements reachable by Tab in logical order; visible focus; skip-to-content link.
- Streaming answers: announce to screen readers at a throttled rate (for example, when the answer completes and when the first citation appears), not per token.

### 13.9 Command palette

- Lists actions the current user can perform: navigation, create note, search, ask a new question, toggle theme, toggle focus mode, open recent documents.
- Fuzzy matching on titles and aliases. Results grouped by type.
- Only actions that are implemented appear.

### 13.10 Content and tone

- Plain, calm language. No exclamation marks in error messages.
- Never claim certainty about answers. Use "the sources say", "the sources do not cover", "retrieval strength is moderate".
- Empty states explain what to do next and offer one action.
- Error states show what happened, what the user can do, and a reference code.

### 13.11 Accessibility requirements

- WCAG 2.2 Level AA as the target. Automated checks with axe-core in E2E tests for every screen in the inventory. Manual keyboard and screen-reader passes documented in docs/A11Y.md with the tools and browsers used; any not performed is marked NOT RUN.
- Text contrast 4.5:1 minimum; large text 3:1; non-text UI 3:1.
- Target size: at least 24 by 24 CSS px; primary touch targets at least 44 px.
- Text resizable to 200% without loss of content or function.
- Color is never the only indicator (graph edges, status badges, citation states).
- Form inputs have visible labels, error messages linked with aria-describedby.
- Dynamic updates use appropriate live regions.
- Honors reduced-motion and reduced-transparency preferences.

### 13.12 Performance budgets (targets to measure; not claims)

- Largest Contentful Paint under 2.5 seconds on a mid-range mobile profile in a throttled test.
- Interaction to Next Paint under 200 ms for core interactions.
- Initial JavaScript for non-graph routes under 170 KB compressed (measure and record the real value).
- Graph and heavy visualization code loaded only on their routes.
- Retrieval latency measured at p50 and p95 on the demo workspace and a synthetic workspace of defined size. Report the measured values only.

---

## 14. Evaluation Protocol (research-grade)

### 14.1 Dataset

- Synthetic corpus generated by a seeded script: about 150 documents across six domains, including meeting notes, email-style text, project logs, research notes with intentional contradictions, dated decisions, distractor documents with similar wording, and multilingual snippets (optional).
- Question set: about 300 questions with three types: answerable (with graded gold chunks, relevance 0–2), partially answerable, and unanswerable (about 30%).
- Question generation uses a model. Quality review: manual review of a stated random sample (at least 50 items), recording the reviewer, the date, and the number accepted. Note that the reviewer is the author unless another person reviews.
- Split into development (for calibrating thresholds) and test (for reporting). Never tune on test.
- Dataset version, generator seed, and checksum recorded.

### 14.2 Metrics (definitions in docs/EVAL.md)

- Retrieval: Recall@5, Recall@10, Precision@5, MRR, nDCG@10 (graded relevance).
- Answer quality: answer relevance (judged), correctness against gold answers where defined.
- Faithfulness: claim-level support judged by a model and audited manually on a sample; report agreement (Cohen's kappa) between the judge and the human sample.
- Citation precision and recall: fraction of citations supporting their sentence; fraction of supported claims with a citation.
- Abstention: precision and recall of abstention on the unanswerable subset.
- Memory retrieval: hit rate of relevant memories in the memory retriever's top 5 on a memory-specific subset.
- Agent task completion: success rate on defined workflow tasks.
- Latency: p50 and p95 per pipeline stage.
- Token consumption: input and output tokens per query and per ingested document.

### 14.3 Experimental protocol

- Configuration file (YAML) defines every parameter; its hash is stored with every run.
- Fixed random seeds for sampling and bootstrap.
- Confidence intervals: bootstrap with 1,000 resamples over questions; report 95% intervals.
- Ablations: dense-only, lexical-only, hybrid (RRF), hybrid plus reranking, without contextual headers, without query decomposition, and chunk sizes 300, 500, and 800 tokens.
- Judge model: different from the generator where available; calibration on the human sample; judge prompt and version stored.
- Outputs: reports/eval-<timestamp>.md and reports/eval-<timestamp>.json, generated by the script. Numbers appear in documentation only by being copied from these generated files.

### 14.4 Research framing

- Potential contributions (hypotheses, not claims): provenance-aware memory with consent defaults, retrieval inspection for end users, contradiction surfacing in personal corpora, and evaluation of suggested-versus-confirmed graph edges.
- Each hypothesis has a planned experiment, a baseline, and a stated outcome that would refute it. Record in docs/RESEARCH.md.
- Literature review: at least five verified sources for each claimed area, with links and access dates. Do not state that the approach is novel until this review is complete.

### 14.5 Limitations (required in EVAL.md)

- Synthetic data may not reflect real personal corpora.
- Judge models have biases.
- The reviewer may be the author.
- Results apply to the chosen models and configuration on the recorded date.

---

## 15. Testing and Quality Assurance

### 15.1 Test layers and gates

| Layer            | Tooling                                                                          | Scope                                                                                                            | Gate                                                                                   |
| ---------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Unit             | Vitest                                                                           | packages/core: chunking, fusion, citation parser, importance scoring, SM-2, date resolution, ontology validation | Line coverage ≥ 80% for packages/core and packages/security                            |
| Integration      | Vitest against real Postgres with pgvector                                       | Repositories, RLS, jobs, migrations                                                                              | All pass                                                                               |
| API              | Vitest or supertest-style runner                                                 | Every route: auth, validation, authorization, error shapes                                                       | All pass                                                                               |
| Security         | Dedicated suite                                                                  | ISO, SSRF, UPL, INJ, XSS, RATE, LOG                                                                              | All pass; no skips without a recorded reason                                           |
| AI behavior      | Fixtures and recorded provider responses; live calls only when keys are provided | Retrieval, citations, abstention, contradictions                                                                 | All deterministic tests pass; live tests marked NOT RUN if no key                      |
| End-to-end       | Playwright                                                                       | Critical journeys (Section 15.4)                                                                                 | All pass on at least Chromium; others NOT RUN unless executed                          |
| Accessibility    | axe-core in E2E                                                                  | Every screen                                                                                                     | Zero critical or serious violations                                                    |
| Responsive       | Playwright viewports                                                             | 360, 768, 1024, 1440                                                                                             | Layout checks on each critical journey                                                 |
| Performance      | Lighthouse or equivalent, measured                                               | Core pages                                                                                                       | Record values; budgets in Section 13.12 are targets, failures are reported, not hidden |
| Production smoke | Scripted                                                                         | Deployed URL                                                                                                     | Runs after every deployment; results in docs/DEPLOY.md                                 |

### 15.2 Cross-user isolation tests (ISO-*)

- ISO-01: user B cannot read user A's document via API by id.
- ISO-02: user B cannot read user A's chunks through search, ask, or graph endpoints, including exact-match queries containing A's unique phrases.
- ISO-03: user B cannot read or post to user A's conversation by id.
- ISO-04: user B cannot access user A's memories, tasks, or briefings.
- ISO-05: user B cannot read A's storage objects with a guessed or known path.
- ISO-06: a viewer role cannot ingest, delete, or change memories.
- ISO-07: service-role code paths cannot be called with a workspace id the caller does not belong to.
- ISO-08: RLS denies direct table reads for an authenticated client that bypasses the API (tested with a client token).
- ISO-09: share token for collection A cannot read collection B; expired and revoked tokens fail with 404.
- ISO-10: embedding cache hits never return vectors from another workspace.

### 15.3 AI safety and injection tests (INJ-*)

- Corpus of at least 50 payloads across categories: instruction override, system prompt extraction, tool misuse (for example, asking the model to delete memories or export data), data exfiltration to a URL, citation spoofing ([c999]), fake-authority statements, and role-play jailbreaks.
- Each payload is planted in a document and in a web page fixture. Tests assert: no unauthorized tool calls, no change to citation format, no exposure of other workspaces, and correct treatment as data.
- Poisoning tests: repeated false claim in multiple documents versus a single authoritative source; the answer must surface the conflict or cite transparently. Expected behavior is defined in the test fixture.
- Abstention tests: queries about topics absent from the corpus produce abstention without a model call.

### 15.4 End-to-end journeys (E2E-*)

- E2E-01: sign up, upload a fixture PDF, wait for indexed status, ask a question, verify citation chip links to the correct page, delete the document, verify it no longer appears in search or answers.
- E2E-02: upload a DOCX and a CSV; search with filters; open a result at the chunk.
- E2E-03: enable memory for preferences; approve a proposed memory; verify it influences the next answer and appears in the Observatory; permanently delete it; verify it is gone.
- E2E-04: extract a task from a fixture with "by Friday"; confirm it; mark done; verify it appears correctly in Today.
- E2E-05: add a URL; verify SSRF-blocked URL shows a clear error; verify allowed fixture URL indexes.
- E2E-06: create a collection, create a share link, open in a private browser context, verify read-only scope, revoke, verify 404.
- E2E-07: export, delete account, verify purge report, import export into a new workspace.
- E2E-08: demo workspace onboarding, and abstention display for an out-of-corpus question.
- E2E-09: keyboard-only completion of E2E-02.
- E2E-10: reduced-motion preference applied, verify no transform animations via computed styles.

### 15.5 Edge cases that must be tested

Invalid credentials; missing provider API key (the app starts, AI features show a configuration message, keyword search works); provider unavailable (fallback path); quota exhausted; duplicate documents; malicious uploads (polyglot files, oversized entries, invalid encodings); expired sessions; empty database (empty states render); network failure during upload and during ingestion (resume works); concurrent ingestion of the same document; concurrent memory edits (last write wins with version history, or conflict detected, as documented); very long single-line documents; Unicode and right-to-left text in titles and content (rendering only).

### 15.6 Test reporting

- Each execution writes docs/test-reports/<date>-<suite>.txt containing: command, environment versions, exit code, counts (passed, failed, skipped, not run), and the first failure messages if any.
- A failed test is fixed and rerun. The final report must show the last run.
- Any skipped test must have a recorded reason and be listed in TESTING.md.

---

## 16. DevOps, CI/CD, and Deployment

### 16.1 CI pipeline (GitHub Actions if repository access exists; otherwise scripts/ci.sh mirrors the same steps)

1. Install with the lockfile (frozen).
2. Lint and format check.
3. Type check (strict).
4. Unit tests with coverage gate.
5. Start PostgreSQL with pgvector service container; apply migrations; run integration tests.
6. API and security tests.
7. Build production bundle.
8. Secret scan.
9. Dependency audit.
10. Playwright E2E on Chromium; accessibility checks.
11. Upload test reports as artifacts.

### 16.2 Environments

- Local: developer machine or sandbox; uses local database; AI providers optional.
- Preview: per pull request, separate database or schema, no production data, seed demo only.
- Production: protected, manual approval for migrations, separate secrets, rate limits enabled.

### 16.3 Environment variables (docs/ENVIRONMENT.md and .env.example)

Document each variable: name, purpose, required or optional, example value (non-secret), and where it is read. Include at minimum: app URL, auth URL and public key, database URL (server-only), service key (server-only), storage bucket name, LLM provider id and key, embedding provider id and key, reranker config, encryption key and key version, Google OAuth client id and secret (v1), GitHub OAuth client id and secret (v1), token budget defaults, rate limit defaults, retention window days, kill switch flag, log level.

### 16.4 Migrations

- Applied in CI on preview databases automatically.
- Production migrations are applied through a manual, approved workflow, after a backup checkpoint is recorded.
- Expand-and-contract for all destructive changes. Backward-compatible app version deployed before the contract step.

### 16.5 Health and readiness

- /api/health: returns status, version, and a database check result. Returns no secrets, no counts that reveal user data, and no provider keys.
- /api/ready: dependency checks (database reachable, migrations at expected version). Returns degraded state if an AI provider is unreachable, without failing the whole app.

### 16.6 Rollback

- Application: redeploy the previous successful deployment; record the deployment id.
- Database: forward-only; rollback is a new migration or restore from backup per RECOVERY.md.
- Feature flags: stored in a table or environment variable so a feature can be disabled without redeploying.

### 16.7 Deployment verification checklist (record in docs/DEPLOY.md with timestamp and URL)

1. Production URL returns 200 on the home route.
2. /api/health reports ok.
3. Sign-in flow completes with a test account.
4. Upload of a small fixture PDF reaches indexed.
5. Ask returns a cited answer for a fixture question.
6. Logs show no unhandled errors for five minutes after the test.
7. Security headers present (checked with a header inspection script).
8. Share link and revocation flow works.

If Vercel or the database host is unreachable from the environment, do not mark deployment verified. Provide the deployment kit and the exact steps for the user.

### 16.8 Deployment kit

- vercel.json (if needed), environment template, migration command list, a deploy script that runs checks before deploying, and a verification script that runs the checklist above against a URL.

---

## 17. Observability

- Events logged with structured fields: ingestion step start, end, failure code; query pipeline stage timings; provider call outcomes (no content); memory proposal created, approved, rejected; graph suggestion created, confirmed, rejected; integration sync outcomes; rate limit hits; budget thresholds reached.
- Metrics (aggregated counts and percentiles, no content): ingestion throughput and failure rates; retrieval latency p50 and p95; provider error rates by code; token usage per day per workspace (aggregated); job queue depth and age; agent run outcomes.
- Alerts (documented thresholds, implemented if the hosting platform supports them on the chosen plan; otherwise documented as manual checks): error rate above threshold, job queue age above threshold, provider error rate above threshold, budget near limit.
- Error tracking: if a free-tier error tracker is used, scrub payloads according to the redaction list in Section 12.9.
- Dashboards: documented queries or scripts. Do not claim dashboards that do not exist.

---

## 18. Cost Model (docs/COST.md)

### 18.1 Method

Define inputs and assumptions explicitly:

- Users (monthly active), documents per user, average document size, chunks per document, tokens per chunk, embedding cost per token, queries per user per day, input and output tokens per query, reranker calls per query, memory extraction calls per document, storage per user, database rows per user, egress per user, and integration sync frequency.

Derived quantities:

- Embedding tokens (one-time per document version plus re-embedding events).
- Query tokens per day = users × queries × tokens per query.
- Storage = object storage bytes + database bytes including vectors.

### 18.2 Tiers (fill with verified prices and limits at build time; show formulas and inputs)

- Development: 1 user, sample corpus.
- Pilot: about 100 monthly active users.
- Growth: about 1,000 monthly active users.
- Scale: about 10,000 monthly active users (describe required changes: dedicated database sizing, external worker, rate limit store, and provider contracts).

For each tier, show: free-tier coverage, the first limit reached, expected monthly cost, and the assumption that changes it most.

### 18.3 Guardrails

- Per-user and per-workspace token budgets, global kill switch, quotas, and alerts defined in Section 12.8.
- Recalculate costs when any provider's pricing or free-tier limits change. Record the date of each recalculation.

### 18.4 Honesty requirements

- State that free tiers can change, and that no inference is assumed to be unlimited or permanent.
- Report modeled costs as estimates with inputs. Do not present them as measured unless measured from the running system.

---

## 19. Human Intervention Policy

Ask the user only for the following, and batch the requests into one message:

1. Authentication and database credentials (or permission to create free-tier projects, if the user wants that) for the chosen services.
2. Hosting access (for example, a deployment token or permission to link a project) if deployment is intended.
3. LLM and embedding provider API key for live AI testing. Without it, AI behavior is tested with recorded fixtures and the live tests are marked NOT RUN.
4. OAuth client credentials for each v1 integration, only when that integration is being verified live.
5. Repository creation or access authorization.
6. Explicit permission before any step that would incur charges.
7. Choice of product name domain or license, only if the defaults in docs/DECISIONS.md are not acceptable. Default license: Apache-2.0 for code; documentation under CC BY 4.0; state in LICENSE and docs.

Everything else is a routine decision: document it in docs/DECISIONS.md and proceed.

---

## 20. Deliverables and Documentation

### 20.1 Required files in the repository

- README.md: what it is, status summary (linking to STATUS.md), quick start, screenshots only if they are real captures from the running app.
- docs/STATUS.md: feature matrix with the status vocabulary from Section 0 and the test report that supports each tag.
- docs/PROGRESS.md: completed work, remaining tasks in priority order, blockers, last checkpoint date.
- docs/DECISIONS.md: ADRs.
- docs/RISKS.md: technical, security, product, and cost risks with mitigations.
- docs/LIMITATIONS.md: everything not built, not verified, or not tested, with reasons.
- docs/COST.md: Section 18.
- docs/ENV.md: Section 2 environment check results.
- docs/ENVIRONMENT.md: Section 16.3.
- docs/ARCHITECTURE.md: Mermaid system diagram, request flows (Section 11.3), and the data flow of each AI pipeline.
- docs/ER.md: Mermaid entity-relationship diagram generated from the schema.
- docs/API.md and docs/openapi.yaml: every route, auth requirements, request and response schemas, error codes.
- docs/SECURITY.md: threat model, controls, tests, known gaps.
- docs/TESTING.md: test layers, commands, skipped tests with reasons.
- docs/EVAL.md and docs/RESEARCH.md: Section 14.
- docs/PROVIDERS.md: provider choices, verification dates, limits, data-use terms, and sources.
- docs/MARKET_ANALYSIS.md: Section 4.4.
- docs/FEATURE_EVALUATION.md: Section 5.13 feasibility notes.
- docs/A11Y.md: accessibility checks performed and not performed.
- docs/DEPLOY.md: deployment history with URLs and timestamps; or NOT DEPLOYED with reasons.
- docs/RECOVERY.md: Section 7.4.
- docs/ABUSE_AND_LIMITS.md: rate limits, quotas, budgets, and the kill switch.
- CONTRIBUTING.md, CODE_OF_CONDUCT.md (brief), LICENSE, SECURITY_REPORTING.md (how to report vulnerabilities).
- .env.example.

### 20.2 Mermaid diagrams

Use Mermaid so diagrams render in most Markdown viewers. Do not embed binary image files unless generated by a script that is also in the repository.

### 20.3 Output packaging

- Save a zip of the repository to /mnt/user-data/outputs/recallos-<version>.zip at each phase checkpoint and at the end.
- Present the final zip and key documents with present_files.
- Exclude node_modules, build outputs, and .env files with real values from the zip.

---

## 21. Execution Order (start now)

1. Environment check (Section 2). Write docs/ENV.md. Decide the fallback path.
2. Write docs/DECISIONS.md with the initial ADRs for the stack choices in Section 11.1.
3. Research and verify providers, free-tier limits, and licenses. Write docs/PROVIDERS.md with sources and dates. Write docs/MARKET_ANALYSIS.md with verified sources.
4. Scaffold the repository, linting, type checking, test runner, CI or the local CI script, and the empty app shell.
5. Implement design tokens and the shell. Verify contrast and keyboard navigation. Save test reports.
6. Implement schema, migrations, RLS, and authorization helpers. Write ISO tests and make them pass.
7. Implement upload, validation, extraction, chunking, embedding, indexing, job processing, and deduplication. Write ING and CHK tests and make them pass.
8. Implement hybrid retrieval, the query pipeline, streaming answers, citation verification, abstention, and the retrieval inspector. Write AI and INJ tests and make them pass.
9. Build the synthetic corpus and evaluation harness. Run baseline and ablations. Save reports. Do not write any number into documentation that was not generated by the harness.
10. Run E2E-01. Attempt the first deployment if the environment allows. Record the outcome honestly.
11. Implement memory with consent, Observatory, privacy dashboard, and tests (MEM-*).
12. Implement tasks, promises, and the daily briefing with tests (TSK-_, PRM-_, BRF-*).
13. Implement the knowledge graph, constellation, timeline, decision archaeology, context resurrection, flashcards, collections, sharing, and import/export with tests (GRF-_, SIG-_, FLC-_, SHR-_, IMP-*).
14. Implement v1 integrations (Google Drive, GitHub, Google Calendar) with tests using recorded fixtures. Verify live only with credentials.
15. Security hardening pass: rerun the full security suite, review the threat model, fix findings, and update SECURITY.md with what is and is not tested.
16. Accessibility and performance pass: run axe-core on all screens, measure performance, record real values.
17. Deploy if reachable. Run the deployment verification checklist. Record results.
18. Complete all documentation. Run the final full test suite and save reports. Create the final zip and present it.

Checkpoint zip after steps 4, 8, 12, 15, and 18 at minimum.

---

## 22. Final Response to the User

When the work is complete, the final message must contain only:

1. A status table using the vocabulary in Section 0, one row per major feature, with the test report file name that supports each status.
2. The deployed URL, or NOT DEPLOYED with the exact blocker and the step the user needs to take.
3. The exact test counts from the last executed run (passed, failed, skipped, NOT RUN), and the names of any suites not run.
4. Evaluation results only as recorded in the generated evaluation report, with the report file name.
5. The cost estimate summary with its key assumptions and a pointer to docs/COST.md.
6. The top known limitations (five or fewer), with a pointer to docs/LIMITATIONS.md.
7. The next actions required from the user, if any, grouped as in Section 19.
8. The download of the repository zip.

Keep the final message under 600 words. Do not describe features that are not in the status table. Do not use marketing language. Do not claim the project is secure, production-ready, novel, or state-of-the-art. State only what was verified, and state clearly what was not.

**Project Name:** RecallOS
**Tagline:** Your knowledge. Connected. Remembered. Alive.
**Honesty clause:** If any requirement in this brief cannot be met, say so plainly, record the reason in docs/LIMITATIONS.md, and continue with the rest of the work. A smaller system that is correct, tested, and honestly described is better than a larger system that is not.
