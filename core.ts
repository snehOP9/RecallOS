import { lookup } from "node:dns/promises";
import { get as http } from "node:http";
import { get as https } from "node:https";
import { inflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";
import { Parser } from "htmlparser2";
import { parse as csv } from "csv-parse/sync";
import ip from "ipaddr.js";

export type Chunk = {
	text: string;
	page: number;
	section?: string;
	hash?: string;
	vector?: string;
};
export type Source = { id: string; title: string; chunks: Chunk[] };
const MB = 1024 ** 2;
function guard(
	ok: unknown,
	msg = "Unsupported or invalid document",
): asserts ok {
	if (!ok) throw new Error(msg);
}
function decode(bytes: Uint8Array) {
	const s = new TextDecoder("utf8", { fatal: true }).decode(bytes);
	// biome-ignore lint/suspicious/noControlCharactersInRegex: Reject binary content in text uploads.
	guard(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s));
	return s;
}
function vector(s: string) {
	const v = new Int16Array(512);
	for (const w of terms(s)) {
		const t = " " + w + " ";
		for (let i = 2; i < t.length; i++) {
			const n =
				(t.charCodeAt(i - 2) * 961 +
					t.charCodeAt(i - 1) * 31 +
					t.charCodeAt(i)) %
				512;
			v[n] = (v[n] ?? 0) + 1;
		}
	}
	return v;
}
export function piece(text: string, page: number, section: string): Chunk {
	return {
		text,
		page,
		section,
		hash: createHash("sha256").update(text).digest("hex"),
		vector: Buffer.from(vector(section + " " + text).buffer).toString("base64"),
	};
}
export function chunk(text: string, page = 1, size = 500) {
	guard(
		size >= 100 && size <= 800 && text.length <= 10 * MB,
		"Text exceeds indexing limit",
	);
	const result: Chunk[] = [],
		path: string[] = [];
	let buf = "";
	function flush() {
		const content = buf.trim();
		buf = "";
		const parts = content.match(/\s+|[\p{L}\p{N}]{1,12}|[^\s]/gu) ?? [];
		const units: string[] = [];
		for (const p of parts) {
			if (/^\s/.test(p) && units.length) units[units.length - 1] += p;
			else units.push(p);
		}
		for (let i = 0; i < units.length; ) {
			let end = Math.min(i + size, units.length);
			if (end < units.length) {
				for (let j = end; j > i + size * 0.8; j--)
					if (/[.!?]\s|\n/.test(units[j - 1] ?? "")) {
						end = j;
						break;
					}
			}
			result.push(
				piece(
					units.slice(i, end).join("").trim(),
					page,
					path.filter(Boolean).join(" / "),
				),
			);
			guard(result.length <= 5000, "Too many chunks");
			if (end === units.length) break;
			i = end - 60;
		}
	}
	for (const line of text.split(/\r?\n/)) {
		const heading = /^(#{1,6})\s+(.+)/.exec(line);
		if (heading) {
			flush();
			path.length = heading[1]!.length - 1;
			path.push(heading[2]!.slice(0, 160));
		}
		buf += line + "\n";
	}
	flush();
	return result;
}

// Only inflate the document part, with a cap independent of ZIP declarations.
function word(b: Buffer) {
	const end = b.lastIndexOf(Buffer.from("504b0506", "hex"));
	guard(end >= 0 && b.readUInt16LE(end + 10) <= 2000, "Unsafe ZIP directory");
	let offset = b.readUInt32LE(end + 16),
		total = 0,
		xml = "";
	for (let k = 0; k < b.readUInt16LE(end + 10); k++) {
		guard(b.readUInt32LE(offset) === 0x02014b50);
		const len = b.readUInt16LE(offset + 28),
			name = b.toString("utf8", offset + 46, offset + 46 + len);
		const packed = b.readUInt32LE(offset + 20),
			raw = b.readUInt32LE(offset + 24);
		total += raw;
		guard(
			total <= 100 * MB &&
				raw <= packed * 100 &&
				!/(\.\.|\\|^\/|\.(zip|7z|rar|docx|xlsx|pptx|bin)$)/i.test(name),
			"Unsafe ZIP entry",
		);
		if (name === "word/document.xml") {
			const local = b.readUInt32LE(offset + 42),
				method = b.readUInt16LE(offset + 10);
			guard(
				!xml &&
					b.readUInt32LE(local) === 0x04034b50 &&
					[0, 8].includes(method) &&
					raw <= 16 * MB,
			);
			const start =
				local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
			const data = b.subarray(start, start + packed);
			const decoded =
				method === 0
					? data
					: inflateRawSync(data, { maxOutputLength: 16 * MB });
			guard(decoded.length === raw);
			xml = decode(decoded);
		}
		offset +=
			46 + len + b.readUInt16LE(offset + 30) + b.readUInt16LE(offset + 32);
	}
	guard(xml && !/<!DOCTYPE|<!ENTITY/i.test(xml));
	let out = "",
		active = false;
	new Parser(
		{
			onopentag(n, a) {
				active = n === "w:t";
				if (n === "w:pStyle") {
					const h = /^heading\s*([1-6])$/i.exec(a["w:val"] ?? "");
					if (h) out += "#".repeat(Number(h[1])) + " ";
				}
				if (n === "w:tab") out += "\t";
			},
			ontext(s) {
				if (active) out += s;
			},
			onclosetag(n) {
				if (n === "w:t") active = false;
				if (n === "w:p") out += "\n";
			},
		},
		{ xmlMode: true },
	).end(xml);
	return out;
}

async function pdf(b: Buffer) {
	const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
	const job = getDocument({
		data: Uint8Array.from(b),
		stopAtErrors: true,
		verbosity: 0,
		useSystemFonts: false,
		disableFontFace: true,
	});
	const timer = setTimeout(() => void job.destroy(), 30000);
	try {
		const doc = await job.promise,
			all: Chunk[] = [];
		guard(doc.numPages <= 500);
		for (let i = 1; i <= doc.numPages; i++) {
			const p = await doc.getPage(i);
			const { items } = await p.getTextContent();
			all.push(
				...chunk(
					items
						.map((t) => ("str" in t ? t.str + (t.hasEOL ? "\n" : "") : ""))
						.join(" "),
					i,
				),
			);
			guard(all.length <= 5000);
			p.cleanup();
		}
		return all;
	} catch {
		throw new Error("PDF_PARSE_ERROR");
	} finally {
		clearTimeout(timer);
		await job.destroy();
	}
}

export async function parse(name: string, b: Buffer) {
	guard(
		!/[\\/\0]/.test(name) &&
			name.length <= 255 &&
			/\.(txt|md|docx|csv|pdf)$/i.test(name),
	);
	const ext = name.split(".").pop()!.toLowerCase();
	guard(
		b.length &&
			b.length <=
				(["pdf", "docx"].includes(ext) ? 25 : ext === "csv" ? 10 : 5) * MB,
		"Invalid file size",
	);
	const magic = b.toString("latin1", 0, 5);
	guard(
		(ext === "pdf") === (magic === "%PDF-") &&
			(ext === "docx") === magic.startsWith("PK\x03\x04"),
		"File signature mismatch",
	);
	let out: Chunk[] = [];
	if (ext === "pdf") out = await pdf(b);
	else if (ext === "docx") out = chunk(word(b));
	else if (ext === "csv") {
		const s = decode(b);
		const first = s.split(/\r?\n/, 1)[0]!;
		const delimiter = [",", ";", "\t"].sort(
			(a, b) => first.split(b).length - first.split(a).length,
		)[0]!;
		const rows: string[][] = csv(s, {
			delimiter,
			skip_empty_lines: true,
			max_record_size: 65536,
			to: 100002,
		});
		guard(
			rows.length >= 2 && rows.length <= 100001,
			"CSV needs a header and 1–100000 rows",
		);
		const header = rows.shift()!.join(" | ");
		guard(header.length <= 200, "CSV header too long");
		let buf = "";
		for (const row of rows) {
			const line = row.join(" | ") + "\n";
			guard(line.length <= 600, "CSV row too long");
			if (buf.length + line.length > 600) {
				out.push(piece(header + "\n" + buf, 1, ""));
				buf = "";
			}
			buf += line;
			guard(out.length < 5000, "CSV too large");
		}
		out.push(piece(header + "\n" + buf, 1, ""));
	} else out = chunk(decode(b));
	guard(out.length, "No readable text. Scanned documents require OCR.");
	return out;
}

export function validateTarget(url: URL, addresses: string[]) {
	guard(
		["http:", "https:"].includes(url.protocol) &&
			!url.port &&
			!url.username &&
			!url.password &&
			addresses.length > 0,
		"Blocked URL",
	);
	for (const addr of addresses) {
		const a = ip.parse(addr);
		guard(
			a.range() === "unicast" &&
				(a.kind() === "ipv4" ||
					(/^[23]/i.test(a.toNormalizedString()) &&
						a.toNormalizedString().split(":")[0]!.length === 4)),
			"Blocked network address",
		);
	}
}
export function html(s: string) {
	let out = "",
		skip = 0;
	const ignore = new Set([
		"script",
		"style",
		"noscript",
		"nav",
		"footer",
		"template",
		"svg",
	]);
	new Parser({
		onopentag(n) {
			if (ignore.has(n)) skip++;
		},
		ontext(t) {
			if (!skip) out += t + " ";
		},
		onclosetag(n) {
			if (ignore.has(n)) skip--;
			if (["p", "h1", "h2", "li", "br", "div"].includes(n)) out += "\n";
		},
	}).end(s);
	return chunk(out);
}
export async function web(url: string): Promise<Chunk[]> {
	let u = new URL(url);
	const signal = AbortSignal.timeout(10000);
	for (let i = 0; i <= 3; i++) {
		guard(
			["https:", "http:"].includes(u.protocol) &&
				!!u.hostname &&
				!u.port &&
				!u.username &&
				!u.password,
			"Blocked URL",
		);
		const host = u.hostname.replace(/^\[|\]$/g, "");
		const resolved = await Promise.race([
			lookup(host, { all: true, order: "ipv4first" }),
			new Promise<never>((_, reject) =>
				signal.addEventListener("abort", () => reject(new Error("Timeout")), {
					once: true,
				}),
			),
		]);
		validateTarget(
			u,
			resolved.map((a) => a.address),
		);
		const pinned = resolved[0]!;
		const result = await new Promise<Chunk[] | URL>((resolve, reject) => {
			const get = u.protocol === "https:" ? https : http;
			get(
				u,
				{
					agent: false,
					signal,
					family: pinned.family,
					lookup: (_name, _opts, cb) => cb(null, pinned.address, pinned.family),
				},
				async (res) => {
					try {
						const status = res.statusCode ?? 0;
						if (
							[301, 302, 303, 307, 308].includes(status) &&
							res.headers.location
						) {
							resolve(new URL(res.headers.location, u));
							return;
						}
						const mime = res.headers["content-type"]
							?.split(";")[0]
							?.trim()
							.toLowerCase();
						guard(
							status === 200 &&
								(mime === "text/html" || mime === "text/plain") &&
								!res.headers["content-encoding"],
							"Unsupported web response",
						);
						const buffers: Buffer[] = [];
						let n = 0;
						for await (const data of res) {
							n += data.length;
							guard(n <= 5 * MB, "Response too large");
							buffers.push(data);
						}
						const s = decode(Buffer.concat(buffers)),
							content = mime === "text/html" ? html(s) : chunk(s);
						guard(content.length, "No readable web text");
						resolve(content);
					} catch (e) {
						reject(e);
					} finally {
						res.destroy();
					}
				},
			).on("error", reject);
		});
		if (Array.isArray(result)) return result;
		u = result;
	}
	throw new Error("Too many redirects");
}

const stop = new Set(
	"what which where when who how is was did does do the of a and are my in to about for on an it that tell me from".split(
		" ",
	),
);
function terms(text: string) {
	return (
		text
			.toLowerCase()
			.normalize("NFKC")
			.match(/[\p{L}\p{N}]+/gu) ?? []
	).filter((t) => !stop.has(t));
}
function cosine(v: Int16Array, w: Int16Array) {
	let x = 0,
		y = 0,
		z = 0;
	for (let i = 0; i < v.length; i++) {
		x += v[i]! * w[i]!;
		y += v[i]! ** 2;
		z += w[i]! ** 2;
	}
	return x / Math.sqrt(y * z || 1);
}
// PDF text can contain a line break at every visual wrap. Keep the original
// passage in the citation and select full sentences from a normalized copy.
function sentences(raw: string) {
	const text = raw
		.replace(/(\p{Ll})-\s*\n\s*(\p{Ll})/gu, "$1$2")
		.replace(/\s+/g, " ")
		.trim();
	return text
		.split(/(?<=[.!?])\s+(?=[\p{Lu}\d"'“(])/u)
		.map((x) => x.trim())
		.filter(Boolean);
}
const literal = (s: string) => s.replaceAll("[", "［").replaceAll("]", "］");
const overviewRequest =
	/^(?:(?:please|can you|could you)\s+)?(?:(?:explain|summari[sz]e|outline|describe|break down|give me (?:a |an )?(?:summary|overview)(?: of)?)(?: (?:this|my|the|that|these))?(?: (?:research |uploaded )?(?:paper|document|source|article|file|pdf|report|study|notes?|it|sources))?|(?:what(?:'s| is) (?:this|the|my) (?:paper|document|source|article|pdf|report) about)|(?:summary|overview|key (?:points|takeaways)))(?: in (?:detail|simple terms))?[.!? ]*$/i;
function brief(d: Source, limit = 5) {
	let bibliography = false;
	const choices = d.chunks
		.flatMap((c, ordinal) => {
			if (bibliography) return [];
			const section = c.text.split(
				/(?:^|\n)\s*(?:[IVX]+\.\s*)?(?:REFERENCES|BIBLIOGRAPHY)\s*(?:\n|\[1\])/i,
			);
			bibliography = section.length > 1;
			const raw = section[0]!;
			const start = ordinal === 0 ? raw.search(/\babstract\b/i) : -1;
			return sentences(start >= 0 ? raw.slice(start + 8) : raw).map(
				(text, index) => ({
					text: text
						.replace(/^[\s:—–-]+/, "")
						.replace(
							/^(?:[IVX]+\.\s+)?(?:INTRODUCTION|CONCLUSION|RESULTS AND DISCUSSION)\s+/,
							"",
						),
					ordinal,
					index,
					c,
				}),
			);
		})
		.filter(
			(s) =>
				s.text.length >= 32 &&
				s.text.length <= 600 &&
				!/(?:https?:|doi\.org|@|“.*”|\bvol\. |\bpp\. |\bFig\.\s*\d)/i.test(
					s.text,
				),
		);
	const categories: [string, RegExp][] = [
		[
			"Main idea",
			/\b(?:proposes?|presents?|aims?|examines?|investigates?|explores?|purpose|objective|introduces?|focuses|designed to)\b/i,
		],
		[
			"Approach",
			/\b(?:trained|training|algorithm|uses?|dataset|based on|methods?|model|approach|framework|architecture|technique|implemented|pipeline)\b/i,
		],
		[
			"Findings",
			/\b(?:results?|achiev\w+|accuracy|outperform\w*|demonstrat\w+|improv\w+|found|showed|findings|reduc\w+)\b/i,
		],
		[
			"Limitations & next steps",
			/\b(?:limitations?|future (?:work|research|studies|scope)|further research|remains? (?:a|an)|constraints?|drawbacks?)\b/i,
		],
		[
			"Takeaway",
			/\b(?:conclusion|conclude\w*|suggests?|potential|highlights?|implications?|provides?|offers?|demonstrates?)\b/i,
		],
	];
	const used = new Set<string>(),
		usedPassages = new Set<number>();
	const picks: {
		label: string;
		excerpt: string;
		ordinal: number;
		page: number;
		text: string;
		id: string;
		title: string;
	}[] = [];
	function pick(label: string, re: RegExp, slot: number) {
		const rated = choices
			.filter((s) => !used.has(s.text) && re.test(s.text))
			.map((s) => {
				const end = s.ordinal / Math.max(1, d.chunks.length - 1);
				const score =
					(usedPassages.has(s.ordinal) ? -3 : 0) +
					(s.text.length < 330 ? 1 : 0) +
					(/[.!?]$/.test(s.text) ? 2 : 0) +
					(/^[A-Z]/.test(s.text) ? 1 : 0) +
					(slot === 0
						? 4 * (1 - end) - s.index * 0.1
						: slot === 1
							? Number(
									/\b(?:proposed|we|our|trained|uses|pipeline)\b/i.test(s.text),
								) *
									2 +
								Number(
									/\b(?:pipeline|training|implemented|evaluated|synthetic)\b/i.test(
										s.text,
									),
								) *
									2
							: slot === 2
								? Number(/\d/.test(s.text)) * 3 +
									end * 2 +
									Number(/synthetic/i.test(s.text)) * 3
								: 3 * end +
									Number(
										/(?:this study|proposed system|the study|our results)\s+(?:demonstrates?|suggests?|shows?)/i.test(
											s.text,
										),
									) *
										5) -
					(/\[\d+\]|et al\./i.test(s.text) ? 4 : 0);
				return { s, score };
			})
			.sort((a, b) => b.score - a.score);
		const found = rated[0]?.s;
		if (!found) return;
		used.add(found.text);
		usedPassages.add(found.ordinal);
		picks.push({
			label,
			excerpt: literal(found.text),
			ordinal: found.ordinal,
			page: found.c.page,
			text: found.c.text,
			id: d.id,
			title: d.title,
		});
	}
	for (const [i, [label, pattern]] of categories.entries()) {
		if (picks.length >= limit) break;
		pick(label, pattern, i);
		if (i === 0 && !picks.length) pick("Opening", /./, 0);
	}
	while (picks.length < Math.min(limit, 3) && used.size < choices.length) {
		const previous = picks.length;
		pick("Key detail", /./, 1);
		if (picks.length === previous) break;
	}
	if (!picks.length && d.chunks.length) {
		const c = d.chunks[0]!;
		picks.push({
			label: "Opening",
			excerpt: literal(c.text.slice(0, 500)),
			ordinal: 0,
			page: c.page,
			text: c.text,
			id: d.id,
			title: d.title,
		});
	}
	return picks;
}
function overview(query: string, docs: Source[], compare: boolean) {
	const paper = /\b(?:paper|study|research)\b/i.test(query);
	const rank = (d: Source) =>
		Number(/research|paper|study/i.test(d.title)) * 2 +
		Number(/abstract/i.test(d.chunks[0]?.text ?? "")) * 4 +
		Number(d.chunks.length > 2);
	const selected = compare
		? docs.slice(0, 2)
		: [paper ? [...docs].sort((a, b) => rank(b) - rank(a))[0]! : docs[0]!];
	const passages = selected.flatMap((d) => brief(d, compare ? 3 : 5));
	const hits = passages.map((p, i) => ({
		...p,
		sim: 0,
		lexical: 0,
		coverage: 0,
		lexicalRank: 0,
		vectorRank: 0,
		score: 0,
		position: i + 1,
	}));
	return {
		kind: compare ? "comparison" : "overview",
		text: passages
			.map(
				(p, i) =>
					(compare ? p.title + " · " : "") +
					p.label +
					"\n“" +
					p.excerpt +
					"” [c" +
					(i + 1) +
					"]",
			)
			.join("\n\n"),
		hits,
	};
}

export function answer(
	query: string,
	docs: Source[],
	mode = "hybrid",
	threshold = 0.5,
) {
	if (docs.length && (mode === "compare" || overviewRequest.test(query.trim())))
		return overview(query, docs, mode === "compare");
	const queryTerms = terms(query).filter(
		(t) =>
			![
				"explain",
				"please",
				"describe",
				"summarize",
				"summarise",
				"this",
				"give",
				"detail",
				"details",
			].includes(t),
	);
	const q = [...new Set(queryTerms)],
		v = vector(query);
	const candidates = docs.flatMap((d) =>
		d.chunks.map((c, ordinal) => {
			const context = mode === "bare" ? "" : (c.section ?? "");
			const bytes =
				c.vector && mode !== "bare" ? Buffer.from(c.vector, "base64") : null;
			const sim = cosine(
				v,
				bytes
					? new Int16Array(bytes.buffer, bytes.byteOffset, 512)
					: vector(context + " " + c.text),
			);
			const words = terms(context + " " + c.text),
				set = new Set(words);
			const matched = q.filter((t) => set.has(t));
			return {
				id: d.id,
				title: d.title,
				text: c.text,
				page: c.page,
				ordinal,
				sim,
				coverage: matched.length / (q.length || 1),
				lexical: matched.length / Math.log(words.length + 2),
				lexicalRank: 0,
				vectorRank: 0,
				score: 0,
			};
		}),
	);
	for (const field of ["sim", "lexical"] as const) {
		if (
			(mode === "lexical" && field === "sim") ||
			(mode === "vector" && field === "lexical")
		)
			continue;
		candidates
			.filter((c) => c[field] > 0)
			.sort((a, b) => b[field] - a[field])
			.slice(0, 30)
			.forEach((c, i) => {
				if (field === "sim") c.vectorRank = i + 1;
				else c.lexicalRank = i + 1;
				c.score += 1 / (61 + i);
			});
	}
	const seen = new Set<string>();
	const hits = candidates
		.filter(
			(c) =>
				c.score > 0 &&
				(mode === "vector" ? c.sim >= threshold : c.coverage >= threshold),
		)
		.sort((a, b) =>
			mode === "rerank"
				? b.coverage - a.coverage || b.score - a.score
				: b.score - a.score,
		)
		.filter((c) => !seen.has(c.text) && seen.add(c.text))
		.slice(0, 10);
	const lines = hits.slice(0, 3).map((h, i) => {
		const lines = sentences(h.text);
		const count = (s: string) => terms(s).filter((t) => q.includes(t)).length;
		const best = lines.reduce((a, b) => (count(a) >= count(b) ? a : b), "");
		return (
			"“" +
			best.slice(0, 800).replaceAll("[", "［").replaceAll("]", "］") +
			(best.length > 800 ? "…" : "") +
			"” [c" +
			(i + 1) +
			"]"
		);
	});
	return {
		text:
			lines.join("\n") || "I could not find enough evidence in these sources.",
		hits,
	};
}
