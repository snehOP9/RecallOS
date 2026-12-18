# Synthetic passage retrieval

Run `node eval.ts` from the repository root. See [generated estimates and confidence intervals](../reports/eval-2026-12-18T07-36-50-365Z.md), [machine-readable output](../reports/eval-2026-12-18T07-36-50-365Z.json), [questions and graded labels](../reports/dataset.json), and [execution log](test-reports/2026-12-18-eval.txt). Use the same checkout to reproduce rankings. Timings vary. Configuration is JSON-compatible YAML. The configuration digest covers the parsed file, while tokenizer, ranking constants and templates are versioned in source. The dataset digest covers JSON-serialized documents and questions.

## Procedure

The seeded generator rotates through domain, project and record type. Questions ask for one record, request that record plus an undocumented budget, or request an unknown founder's salary. The target passage earns the highest grade, other records for the project receive partial credit, and all other passages receive none. Each source fits one chunk. Development uses every fifth question starting at the beginning. The first threshold maximizing correct abstention decisions on development is retained. The held-out split contributes only to reporting.

The index holds local character trigram counts projected into fixed hash buckets. Collisions and similar spellings can distort cosine scores. The lexical ranker divides matching distinct terms by log document length with smoothing. Reciprocal rank fusion sums reciprocal offset ranks across lexical and cosine lists. Hybrid modes gate on the fraction of query terms covered. Vector-only gates on cosine using the same threshold, so its operating point is not independently optimized. Reranking prioritizes coverage over fusion score. Bare mode removes the extra path prefix but original headings remain in passage text. Different chunk sizes produce identical boundaries here. Query decomposition is absent in every run.

## Interpretation

- Recall counts the fraction of relevant passages returned by the cutoff. Precision divides relevant returns by the requested cutoff even if fewer were retrieved.
- MRR averages reciprocal rank of the first positive grade, with zero for a miss. nDCG uses exponential grade gain discounted by binary logarithm of rank plus one and divides by ideal gain at the same depth. These metrics exclude absent questions.
- Abstention precision measures the share of empty results that are truly absent. Recall measures the share of absent questions producing no hits. Partial questions should retrieve evidence.
- Timings measure the local retrieval and excerpt function, excluding server, database and rendering. Intervals resample questions with replacement and take percentile bounds. They do not account for related project clusters.

Lexical retrieval exceeded hybrid on recall at both cutoffs in this run. The trivial absent-question template makes abstention especially easy. The systematic split also overrepresents meeting questions among development examples. Templates overlap heavily and random draws can repeat queries. Results apply only to this configuration and recorded date. Synthetic records cannot establish personal-corpus quality.

No model generation, independent judge, human review, citation support audit, agreement study, memory or agent evaluation, stage-level latency breakdown or provider token accounting was performed. No reviewer acceptance rate exists. Future reviewers should declare authorship and model judges should be checked for bias against blinded independent annotations.

## Local ingestion assumptions

Text splitting counts letter or digit runs of up to twelve code points and single punctuation marks. Whitespace attaches to the preceding unit. The local index does not require a model tokenizer. Error against external tokenizers is unmeasured and could be large. CSV uses character budgets and only accepts UTF-8. PDF timeout is cooperative. DOCX reads only the main document XML and assumes standard Word namespace prefixes. ZIP checks use central directory metadata and cap actual decompression separately. Embedded binary content is never executed. No malware scanner, parser sandbox, OCR or guarantee of detecting disguised nested archives. URL tests simulate transport for the redirect, deadline and byte cap. No public-network success is inferred from them.
