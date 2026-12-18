# Cost scenarios

Estimate in USD recalculated 2026-12-18. The local configuration has **$0 monthly provider fees** on an existing machine. Electricity, hardware, operator time and internet access are excluded. No remote inference or hosted persistence runs by default. No paid service has been activated.

## Workload assumptions

For each monthly active user assume 100 documents, 250 KB each, five chunks per document at 300 tokens each, five questions per day for 30 days. A future hosted version retaining originals needs 25 MB object storage plus an assumed 3 MB database allocation per user including chunk text, vector representations and overhead. Allow about 250 archive item rows (100 documents with embedded chunks and 150 chats), excluding auxiliary records. Assume 2.5 MB returned per question for a full archive response, or 375 MB monthly egress per user. Decimal units. This is a sizing scenario, not observed traffic. Unbounded history, account exports and repeated archive refreshes could exceed it.

For U users, monthly uncached transfer = 0.375U GB, database = 0.003U GB and objects = 0.025U GB. At these rates the first [Supabase Free](https://supabase.com/pricing) quota crossed is 5 GB egress with user 14. Cached allowances are excluded. Free also allows 500 MB database per project, 1 GB files and 50,000 MAU. For comparison, one Pro project has a modeled floor of $25 + 0.09 × max(transfer GB − 250, 0) + 0.125 × max(database GB − 8, 0) + 0.0213 × max(object GB − 100, 0) per month. This excludes additional compute, workers, observability, backups beyond plan, taxes and frontend hosting. The figures below are storage and transfer planning estimates only.

| Tier           | DB / objects / transfer GB | Free fit and first bottleneck          | Monthly provider estimate | Largest sensitivity                                                |
| -------------- | -------------------------- | -------------------------------------- | ------------------------- | ------------------------------------------------------------------ |
| Development, 1 | 0.003 / 0.025 / 0.375      | Fits locally, hosted egress would lead | $0                        | Archive refresh frequency                                          |
| Pilot, 100     | 0.3 / 2.5 / 37.5           | No, transfer first then files          | $25 minimum               | Paginating responses and omitting originals could restore free fit |
| Growth, 1,000  | 3 / 25 / 375               | No, transfer first                     | $36.25 minimum            | Response size                                                      |
| Scale, 10,000  | 30 / 250 / 3,750           | No, transfer first                     | $345.95 rounded minimum   | Transfer and unpriced database compute                             |

At scale, measure peak concurrency before sizing dedicated Postgres memory and IOPS, move parsing into isolated external workers, use a shared rate limit store and negotiate throughput and privacy terms. No estimate here establishes service capacity. [Vercel plan limits](https://vercel.com/docs/plans/hobby) are separate and the present local service requires architectural changes for that host.

## AI sensitivity and controls

Local billed tokens, remote reranker calls per query, remote memory extraction calls per document and integration sync frequency are all zero. A hypothetical API run would embed 150,000U tokens once per full corpus version, then the same for each complete re-index. At 2,000 input and 300 output tokens per query, daily query usage would be 10,000U input and 1,500U output. At [catalog prices](PROVIDERS.md), embedding would add $0.03 per user per index and questions $0.2025 per user per month. These amounts are excluded above. Free tiers change and inference cannot be assumed unlimited or permanent.

Before integrating remote AI, require atomic reservations against daily user and monthly workspace budgets, alert at 80%, block at 100%, preserve lexical search and provide a global disable switch. These are design requirements. Recalculate after any price, quota, model, workload or retention change.
