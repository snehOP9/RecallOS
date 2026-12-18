import type { Transaction } from "@electric-sql/pglite";
import { hash, Fault } from "./db.ts";
export function due(line: string, source: string, now = new Date()) {
	const anchor =
		source.match(/\b\d{4}-\d\d-\d\d\b/)?.[0] ?? now.toISOString().slice(0, 10);
	const explicit = line.match(/\b(?:by|due)\s+(\d{4}-\d\d-\d\d)/i);
	if (explicit) return explicit[1];
	const weekday = line
		.match(
			/\bby (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i,
		)?.[1]
		?.toLowerCase();
	if (!weekday) return "";
	const date = new Date(anchor + "T12:00Z");
	if (!Number.isFinite(+date)) return "";
	date.setUTCDate(
		date.getUTCDate() +
			(([
				"sunday",
				"monday",
				"tuesday",
				"wednesday",
				"thursday",
				"friday",
				"saturday",
			].indexOf(weekday) -
				date.getUTCDay() +
				7) %
				7 || 7),
	);
	return date.toISOString().slice(0, 10);
}
export async function shared(t: Transaction, token: string) {
	const [c] = (
		await t.query<{ space: string; title: string; body: string }>(
			"select space,title,body from items where kind='collection' and share_hash=$1 and valid_until>now()",
			[hash(token)],
		)
	).rows;
	if (!c) throw new Fault(404, "Link unavailable.");
	const docs = (
		await t.query<{ title: string; body: { chunks: { text: string }[] } }>(
			"select title,body from items where space=$1 and kind='doc' and id=any($2::uuid[])",
			[c.space, "{" + JSON.parse(c.body).join(",") + "}"],
		)
	).rows;
	return [
		c.title,
		...docs.map((d) =>
			[d.title, ...d.body.chunks.map((x) => x.text)].join("\n\n"),
		),
	].join("\n\n────────────────\n\n");
}
