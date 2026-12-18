import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chunk, answer } from "./core.ts";

const config = JSON.parse(readFileSync("eval.yaml", "utf8"));
const hash = (data: unknown) =>
	createHash("sha256").update(JSON.stringify(data)).digest("hex");
let state: number = config.seed;
function pick(n: number) {
	state = (Math.imul(1664525, state) + 1013904223) >>> 0;
	return Math.floor((state * n) / 4294967296);
}
const topics = [
	"finance",
	"design",
	"operations",
	"ecology",
	"research",
	"education",
];
const kinds = ["meeting", "email", "log", "study", "decision"];
const docs = Array.from({ length: 150 }, (_, i) => {
	const domain = topics[Math.floor(i / 25)]!,
		project = "atlas" + Math.floor(i / 5),
		kind = kinds[i % 5]!;
	const value = ["proceed", "defer", "pause", "repeat"][pick(4)];
	const date = "2026-11-" + String(1 + pick(27)).padStart(2, "0");
	const templates = [
		"Meeting minutes. The team proposed " + value + ".",
		"From the coordinator. Please " + value + " until review.",
		"Status log. Requested action was " + value + ".",
		"Study results. The evidence suggests we " +
			value +
			". Other notes disagree.",
		"Decision recorded. We agreed to " + value + ".",
	];
	const title = domain + " " + project + " " + kind;
	return {
		id: String(i),
		title,
		body:
			"# " +
			title +
			"\n" +
			date +
			" " +
			templates[i % 5] +
			" The next review concerns atlas" +
			((Math.floor(i / 5) + 1) % 30) +
			".",
	};
});
const questions = Array.from({ length: 300 }, (_, i) => {
	const id = i < 150 ? i : pick(150),
		d = docs[id]!,
		group = i < 150 ? "full" : i < 210 ? "partial" : "absent";
	const query =
		group === "full"
			? "What was the " + d.title + "?"
			: group === "partial"
				? d.title + " and budget"
				: "unlisted" + i + " founder salary " + topics[pick(6)];
	const gold = docs.map((x) =>
		group === "absent"
			? 0
			: x.id === d.id
				? 2
				: Math.floor(Number(x.id) / 5) === Math.floor(id / 5)
					? 1
					: 0,
	);
	return { query, group, gold, split: i % 5 === 0 ? "dev" : "test" };
});
type Question = (typeof questions)[number];
function score(q: Question, ids: number[]) {
	const rel = ids.map((id) => q.gold[id]!),
		positive = q.gold.filter(Boolean).length;
	const recall = (k: number) =>
		rel.slice(0, k).filter(Boolean).length / positive;
	const dcg = (a: number[]) =>
		a.slice(0, 10).reduce((s, g, i) => s + (2 ** g - 1) / Math.log2(i + 2), 0);
	const rank = rel.findIndex((g) => g > 0);
	return {
		recall5: recall(5),
		recall10: recall(10),
		precision5: rel.slice(0, 5).filter(Boolean).length / 5,
		mrr: rank === -1 ? 0 : 1 / (rank + 1),
		ndcg10: dcg(rel) / dcg([...q.gold].sort((a, b) => b - a)),
	};
}
function run(mode: string, size: number, threshold: number, split: string) {
	const index = docs.map((d) => ({ ...d, chunks: chunk(d.body, 1, size) }));
	return questions
		.filter((q) => q.split === split)
		.map((q) => {
			const start = performance.now();
			const { hits } = answer(q.query, index, mode, threshold);
			const ms = performance.now() - start;
			return {
				empty: hits.length === 0,
				absent: q.group === "absent",
				ms,
				metrics:
					q.group === "absent"
						? null
						: score(
								q,
								hits.map((h) => Number(h.id)),
							),
			};
		});
}
type Row = ReturnType<typeof run>[number];
function aggregate(rows: Row[]) {
	const valid = rows.filter((r) => r.metrics),
		abstain = rows.filter((r) => r.empty),
		tp = abstain.filter((r) => r.absent).length;
	const metrics: Record<string, number> = {};
	for (const key of [
		"recall5",
		"recall10",
		"precision5",
		"mrr",
		"ndcg10",
	] as const)
		metrics[key] =
			valid.reduce((s, r) => s + r.metrics![key], 0) / valid.length;
	const times = rows.map((r) => r.ms).sort((a, b) => a - b);
	return {
		...metrics,
		abstentionPrecision: tp / (abstain.length || 1),
		abstentionRecall: tp / rows.filter((r) => r.absent).length,
		p50ms: times[Math.ceil(rows.length * 0.5) - 1]!,
		p95ms: times[Math.ceil(rows.length * 0.95) - 1]!,
	} as Record<string, number>;
}
const dev = config.thresholds.map((t: number) => {
	const rows = run("hybrid", 500, t, "dev");
	return {
		t,
		accuracy: rows.filter((r) => r.empty === r.absent).length / rows.length,
	};
});
const threshold = dev.reduce(
	(a: { accuracy: number }, b: { accuracy: number }) =>
		a.accuracy >= b.accuracy ? a : b,
).t;
const results = [];
for (const [mode, size] of config.runs) {
	const rows = run(mode, size, threshold, "test");
	const avg = aggregate(rows),
		boots = Array.from({ length: config.bootstrap }, () =>
			aggregate(rows.map(() => rows[pick(rows.length)]!)),
		);
	const metrics = Object.fromEntries(
		Object.entries(avg).map(([key, mean]) => {
			const dist = boots.map((r) => r[key]!).sort((a, b) => a - b);
			return [
				key,
				[
					mean,
					dist[Math.floor(config.bootstrap * 0.025)],
					dist[Math.floor(config.bootstrap * 0.975)],
				],
			];
		}),
	);
	results.push({ mode, size, metrics });
}
const date = new Date().toISOString(),
	configHash = hash(config),
	checksum = hash({ docs, questions });
const file = "reports/eval-" + date.replace(/[:.]/g, "-");
mkdirSync("reports", { recursive: true });
writeFileSync(
	file + ".json",
	JSON.stringify(
		{ date, config, configHash, checksum, dev, threshold, results },
		null,
		2,
	),
);
writeFileSync(
	"reports/dataset.json",
	JSON.stringify({ docs, questions }, null, 2),
);
const keys = Object.keys(results[0]!.metrics);
writeFileSync(
	file + ".md",
	[
		"# Local synthetic retrieval benchmark",
		date,
		"",
		"Configuration " + configHash,
		"",
		"Dataset " + checksum,
		"",
		"Development grid " +
			JSON.stringify(dev) +
			". Selected threshold " +
			threshold +
			".",
		"",
		docs.length +
			" documents, " +
			questions.length +
			" questions, " +
			questions.filter((q) => q.split === "test").length +
			" held out. Seed " +
			config.seed +
			".",
		"",
		config.bootstrap +
			" bootstrap samples. Entries show estimate [95% percentile interval].",
		"",
		"| Mode | Size | " + keys.join(" | ") + " |",
		"|---".repeat(keys.length + 2) + "|",
		...results.map(
			(r) =>
				"| " +
				r.mode +
				" | " +
				r.size +
				" | " +
				keys
					.map((k) => {
						const [m, l, u] = r.metrics[k]!.map((v: number) => v.toFixed(4));
						return m + " [" + l + ", " + u + "]";
					})
					.join(" | ") +
				" |",
		),
		"",
		"Short templated documents fit every chunk size. See docs/EVAL.md for limitations.",
	].join("\n"),
);
console.log(file, threshold, results[0]);
