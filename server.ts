import { parseFile } from "./parser.ts";
import { due, shared } from "./extras.ts";
import {
	startGoogle,
	finishGoogle,
	googleRead,
	disconnectGoogle,
} from "./google-store.ts";
import { randomBytes } from "node:crypto";
import { piece } from "./core.ts";
import { createServer, type ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { auth, Fault, hash, open, scope, session, workspace } from "./db.ts";
import { answer, chunk, web, type Chunk } from "./core.ts";
import type { Transaction } from "@electric-sql/pglite";

const field = (max: number) =>
	z
		.string()
		.trim()
		.min(1)
		.max(max)
		.refine((s) => !s.includes("\0"));
const email = z.email().max(254).toLowerCase();
const title = field(250);
const credentials = { email, password: z.string().min(12).max(128) };
const noteTag = z.enum(["Insight", "Question", "Decision", "Follow-up"]);
const passageNote = z.strictObject({
	id: z.uuid(),
	ordinal: z.number().int().min(0).max(4999),
	quote: field(1200),
	comment: z
		.string()
		.max(2000)
		.refine((x) => !x.includes("\0")),
	tag: noteTag,
});
const savedNote = passageNote.extend({ saved: z.iso.datetime() });
const roundScore = z.strictObject({
	id: z.uuid(),
	total: z.number().int().min(1).max(10),
	correct: z.number().int().min(0).max(10),
});
const savedScore = roundScore.extend({ saved: z.iso.datetime() });
const request = z.union([
	z.strictObject({
		action: z.literal("annotate"),
		id: z.uuid(),
		note: passageNote,
	}),
	z.strictObject({
		action: z.literal("unclip"),
		id: z.uuid(),
		noteId: z.uuid(),
	}),
	z.strictObject({
		action: z.literal("score"),
		id: z.uuid(),
		round: roundScore,
	}),
	z.strictObject({
		action: z.literal("pin"),
		id: z.uuid(),
		pinned: z.boolean(),
	}),
	z.strictObject({
		action: z.literal("edit_task"),
		id: z.uuid(),
		title,
		body: z.union([z.literal(""), z.iso.date()]),
	}),
	z.strictObject({
		action: z.enum(["google_connect", "google_list", "google_disconnect"]),
		service: z.enum(["drive", "calendar"]),
	}),
	z.strictObject({
		action: z.literal("google_import"),
		id: z.string().regex(/^[\w-]{1,200}$/),
	}),
	z.strictObject({ action: z.enum(["share", "revoke"]), id: z.uuid() }),
	z.strictObject({
		action: z.literal("restore"),
		items: z
			.array(
				z.object({ kind: z.string(), title: field(1000), body: z.unknown() }),
			)
			.max(2000),
	}),
	z.strictObject({ action: z.enum(["login", "signup"]), ...credentials }),
	z.strictObject({ action: z.enum(["state", "logout"]) }),
	z.strictObject({ action: z.literal("purge"), email }),
	z.strictObject({ action: z.literal("switch"), workspace: field(60) }),
	z.strictObject({ action: z.literal("ingest"), title, text: field(200000) }),
	z.strictObject({
		action: z.literal("ingest"),
		title,
		base64: z.base64().max(4194304),
	}),
	z.strictObject({ action: z.literal("ingest"), url: field(2048) }),
	z.strictObject({
		action: z.literal("ask"),
		query: field(1000),
		source: z.uuid().optional(),
		compare: z.uuid().optional(),
	}),
	z.strictObject({
		action: z.literal("ingest"),
		title,
		pages: z
			.array(
				z
					.string()
					.max(200000)
					.refine((x) => !x.includes("\0")),
			)
			.min(1)
			.max(500),
		ocr: z.boolean(),
		workspace: field(60).optional(),
	}),
	z.strictObject({ action: z.literal("remove"), id: z.uuid() }),
	z.strictObject({
		action: z.literal("update"),
		id: z.uuid(),
		status: field(12),
	}),
	z.strictObject({
		action: z.literal("add"),
		kind: z.enum(["memory", "task", "edge", "card", "collection"]),
		title,
		body: z.string().max(5000).default(""),
	}),
]);
type Input = z.infer<typeof request>;
type Item = {
	id: string;
	kind: string;
	title: string;
	body: any;
	status: string;
	created: Date;
	fingerprint: string;
	valid_until: Date;
};
function ensure(ok: unknown, msg = "Invalid request"): asserts ok {
	if (!ok) throw new Fault(400, msg);
}
async function run(
	t: Transaction,
	p: Input,
	key: string,
	cookie: (k: string) => void,
	chunks?: Chunk[],
	expected?: string,
) {
	if (p.action === "signup" || p.action === "login") {
		key = await auth(t, p.email, p.password, p.action === "signup");
		cookie(key);
	}
	const s = await session(t, key);
	if (!s) {
		if (p.action === "state") return { email: "" };
		throw new Fault(401, "Sign in again.");
	}
	if (expected && expected !== s.space)
		throw new Fault(
			409,
			"Workspace changed in another tab. Reload before continuing.",
		);
	if (p.action === "logout" || p.action === "purge") {
		if (p.action === "purge") {
			ensure(p.email === s.email, "Email did not match.");
			await t.query("delete from users where id=$1", [s.uid]);
		} else await t.query("delete from sessions where token=$1", [hash(key)]);
		cookie("");
		return { email: "" };
	}
	if (p.action === "switch") {
		s.space = await workspace(t, s.uid, p.workspace);
		s.name = p.workspace;
		await t.query("update sessions set space=$1 where token=$2", [
			s.space,
			hash(key),
		]);
	}

	const connectedGoogle = (
		await t.query<{ service: string }>(
			"select service from google_connections where space=$1",
			[s.space],
		)
	).rows.map((x) => x.service);
	await scope(t, s.space);
	if (
		p.action === "annotate" ||
		p.action === "unclip" ||
		p.action === "score"
	) {
		const result = await t.query<{
			body: {
				chunks: Chunk[];
				notes?: z.infer<typeof savedNote>[];
				rounds?: z.infer<typeof savedScore>[];
			};
		}>("select body from items where id=$1 and kind='doc' for update", [p.id]);
		const doc = result.rows[0]?.body;
		if (!doc) throw new Fault(404, "This source is no longer available.");
		const saved = new Date().toISOString();
		if (p.action === "score") {
			const { round } = p;
			ensure(round.correct <= round.total, "Invalid score.");
			const rounds = doc.rounds ?? [];
			if (!rounds.some((r) => r.id === round.id))
				doc.rounds = [{ ...round, saved }, ...rounds].slice(0, 50);
		} else {
			const notes = doc.notes ?? [];
			if (p.action === "annotate") {
				const note = p.note;
				ensure(
					doc.chunks[note.ordinal]?.text.includes(note.quote),
					"Choose an exact passage from this source.",
				);
				doc.notes = [
					{ ...note, saved },
					...notes.filter((n) => n.id !== note.id),
				];
				ensure(
					doc.notes.length <= 100,
					"This source has 100 notes. Export or remove a note first.",
				);
			} else doc.notes = notes.filter((n) => n.id !== p.noteId);
		}
		await t.query("update items set body=$1 where id=$2", [
			JSON.stringify(doc),
			p.id,
		]);
	}
	const read = async () =>
		(await t.query<Item>("select * from items order by created desc")).rows;
	const rows = await read();
	const docs = rows.filter((i) => i.kind === "doc");
	async function put(
		kind: string,
		title: string,
		body: unknown,
		status: string,
		fingerprint: string | null = null,
	) {
		return (
			await t.query<{ id: string }>(
				"insert into items(space,kind,title,body,status,fingerprint) values($1,$2,$3,$4,$5,$6) returning id",
				[s.space, kind, title, JSON.stringify(body), status, fingerprint],
			)
		).rows[0].id;
	}
	if (p.action === "ingest") {
		if ("workspace" in p && p.workspace !== s.name)
			throw new Fault(409, "Workspace changed. Reload before importing.");
		ensure(chunks?.length, "No readable text. Scanned documents need OCR.");
		const name = "url" in p ? p.url.slice(0, 250) : p.title;
		const fingerprint = hash(JSON.stringify(chunks.map((c) => c.text)));
		ensure(
			!docs.some((d) => d.fingerprint === fingerprint),
			"Already indexed in this workspace.",
		);
		ensure(
			docs.length < 100 && JSON.stringify(chunks).length < 5000000,
			"Local indexing limit exceeded.",
		);
		const version =
			1 +
			Math.max(
				0,
				...docs.filter((d) => d.title === name).map((d) => d.body.version),
			);
		const id = await put(
			"doc",
			name,
			{ chunks, version, ocr: "ocr" in p && p.ocr },
			"indexed",
			fingerprint,
		);
		const text = chunks.map((c) => c.text).join("\n");
		const terms = (s: string) =>
			new Set(s.toLowerCase().match(/\p{L}{6,}/gu) ?? []);
		const words = terms(text);
		const suggestions: {
			kind: string;
			title: string;
			body: string;
			fingerprint?: string;
		}[] = [];
		for (const d of docs.slice(0, 30)) {
			const shared = [...terms(d.body.chunks[0].text)].filter((w) =>
				words.has(w),
			);
			if (shared.length >= 2)
				suggestions.push({
					kind: "edge",
					title:
						"Shared terms • " + shared.slice(0, 3).join(", ").slice(0, 200),
					body: JSON.stringify([id, d.id]),
				});
		}
		const tasks = text
			.split(/\n|(?<=[.!?])\s+/)
			.filter((x) =>
				/\b(todo|deadline|must|i will|i'll|due|by (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i.test(
					x,
				),
			);
		for (const line of new Set(tasks.slice(0, 12)))
			suggestions.push({
				kind: "task",
				title: line.trim().slice(0, 250),
				body: due(line, text),
				fingerprint: "task:" + id + hash(line),
			});
		if (suggestions.length)
			await t.query(
				"insert into items(space,kind,title,body,status,fingerprint) select $1,kind,title,to_jsonb(body),'pending',fingerprint from jsonb_to_recordset($2::jsonb) as suggestion(kind text,title text,body text,fingerprint text)",
				[s.space, JSON.stringify(suggestions)],
			);
	}
	if (p.action === "restore") {
		ensure(!rows.length, "Import into an empty workspace.");
		let count = 0;
		for (const item of p.items) {
			if (item.kind === "memory") {
				await put("memory", title.parse(item.title), "", "pending");
			} else if (item.kind === "doc") {
				const d = z
					.object({
						version: z.number().int().positive(),
						pinned: z.boolean().optional(),
						ocr: z.boolean().optional(),
						notes: z.array(savedNote).max(100).default([]),
						rounds: z.array(savedScore).max(50).default([]),
						chunks: z
							.array(
								z.object({
									text: field(100000),
									page: z.number().int().positive(),
									section: z.string().max(5000).default(""),
								}),
							)
							.min(1)
							.max(5000),
					})
					.parse(item.body);
				ensure(++count <= 100);
				ensure(
					d.notes.every((n) => d.chunks[n.ordinal]?.text.includes(n.quote)) &&
						d.rounds.every((r) => r.correct <= r.total),
					"Invalid notes or quiz scores.",
				);
				ensure(
					new Set(d.notes.map((n) => n.id)).size === d.notes.length &&
						new Set(d.rounds.map((r) => r.id)).size === d.rounds.length,
					"Duplicate study entries.",
				);
				const rebuilt = d.chunks.map((c) => piece(c.text, c.page, c.section));
				ensure(JSON.stringify(rebuilt).length < 5000000);
				await put(
					"doc",
					title.parse(item.title),
					{
						chunks: rebuilt,
						version: d.version,
						pinned: d.pinned === true,
						ocr: d.ocr === true,
						notes: d.notes,
						rounds: d.rounds,
					},
					"indexed",
					hash(JSON.stringify(rebuilt.map((c) => c.text))),
				);
			}
		}
	}
	if (p.action === "share" || p.action === "revoke") {
		ensure(rows.some((r) => r.kind === "collection" && r.id === p.id));
		const token = randomBytes(32).toString("hex");
		const active = p.action === "share";
		await t.query("update items set share_hash=$1,valid_until=$2 where id=$3", [
			active ? hash(token) : null,
			active ? new Date(Date.now() + 604800000).toISOString() : null,
			p.id,
		]);
		if (active) return { path: "/share/" + token };
	}
	if (p.action === "pin") {
		if (!docs.some((i) => i.id === p.id))
			throw new Fault(404, "Source unavailable.");
		await t.query(
			"update items set body=jsonb_set(body,'{pinned}',to_jsonb($1::boolean)) where id=$2 and kind='doc'",
			[p.pinned, p.id],
		);
	}
	if (p.action === "edit_task") {
		if (!rows.some((i) => i.kind === "task" && i.id === p.id))
			throw new Fault(404, "Task unavailable.");
		await t.query(
			"update items set title=$1,body=to_jsonb($2::text) where id=$3 and kind='task'",
			[p.title, p.body, p.id],
		);
	}
	if (p.action === "add") {
		if (p.kind === "edge" || p.kind === "collection") {
			let ids: string[] = [];
			try {
				ids = z.array(z.uuid()).min(1).parse(JSON.parse(p.body));
			} catch {
				throw new Fault(400, "Select sources.");
			}
			ensure(
				new Set(ids).size === ids.length &&
					ids.every((id) => docs.some((d) => d.id === id)) &&
					(p.kind !== "edge" || ids.length === 2),
			);
		}
		await put(
			p.kind,
			p.title,
			p.body,
			p.kind === "memory" ? "pending" : p.kind === "task" ? "open" : "active",
		);
	}
	if (p.action === "update" || p.action === "remove") {
		const i = rows.find((i) => i.id === p.id);
		if (!i) throw new Fault(404, "Item unavailable.");
		if (p.action === "remove") {
			const ids = rows
				.filter(
					(r) =>
						r.id === i.id ||
						(i.kind === "doc" &&
							(r.fingerprint?.startsWith("task:" + i.id) ||
								(r.kind === "chat" &&
									(r.body.source === i.id ||
										r.body.compare === i.id ||
										r.body.hits.some((h: Item) => h.id === i.id))) ||
								(["edge", "collection"].includes(r.kind) &&
									r.body.includes(i.id)))),
				)
				.map((r) => r.id);
			await t.query("delete from items where id=any($1::uuid[])", [
				"{" + ids.join(",") + "}",
			]);
		} else {
			ensure(
				(
					{
						task: ["open", "done"],
						memory: ["active", "pending"],
						edge: ["active"],
						card: ["easy", "again"],
					} as Record<string, string[]>
				)[i.kind]?.includes(p.status),
			);
			const status =
				i.kind === "card"
					? new Date(Date.now() + (p.status === "easy" ? 4 : 1) * 86400000)
							.toISOString()
							.slice(0, 10)
					: p.status;
			await t.query("update items set status=$1 where id=$2", [status, i.id]);
		}
	}
	if (p.action === "ask") {
		const selected = docs.filter(
			(d) => !p.source || d.id === p.source || d.id === p.compare,
		);
		if (p.source && !docs.some((d) => d.id === p.source))
			throw new Fault(404, "Choose an available source.");
		if (
			p.compare &&
			(!p.source ||
				p.source === p.compare ||
				!docs.some((d) => d.id === p.compare))
		)
			throw new Fault(400, "Choose two different sources.");
		const sources = selected.map((d) => ({
			id: d.id,
			title: d.title,
			chunks: d.body.chunks,
		}));
		if (p.compare)
			sources.sort(
				(a, b) => Number(b.id === p.source) - Number(a.id === p.source),
			);
		const result = {
			...answer(p.query, sources, p.compare ? "compare" : "hybrid"),
			source: p.source,
			compare: p.compare,
		};
		await put("chat", p.query, result, "saved");
		return {
			...result,
			preferences: rows
				.filter((i) => i.kind === "memory" && i.status === "active")
				.map((i) => i.title),
		};
	}
	return {
		email: s.email,
		workspace: s.name,
		spaceId: s.space,
		google: connectedGoogle,
		items: (p.action === "state" ||
		p.action === "switch" ||
		p.action === "login" ||
		p.action === "signup" ||
		p.action === "annotate" ||
		p.action === "unclip" ||
		p.action === "score"
			? rows
			: await read()
		).map(({ id, kind, title, status, body, created, valid_until }) => ({
			shared: !!valid_until && +valid_until > Date.now(),
			id,
			kind,
			title,
			status,
			created,
			body:
				kind === "doc"
					? {
							version: body.version,
							pinned: body.pinned === true,
							ocr: body.ocr === true,
							notes: body.notes || [],
							rounds: body.rounds || [],
							chunks: body.chunks.map(({ text, page, section }: Chunk) => ({
								text,
								page,
								section,
							})),
						}
					: body,
		})),
	};
}
// Large workspaces can exceed the host's buffered response limit.
// Slice bytes rather than UTF-16 code units so chunk boundaries preserve Unicode.
async function sendText(res: ServerResponse, text: string) {
	if (Buffer.byteLength(text) < 4000000) {
		res.end(text);
		return;
	}
	const data = Buffer.from(text);
	function* parts() {
		for (let i = 0; i < data.length; i += 65536)
			yield data.subarray(i, i + 65536);
	}
	await pipeline(parts(), res);
}
export async function handlerFor(
	db: Awaited<ReturnType<typeof open>>,
	port = 4317,
	hosted = false,
) {
	const files = new Map([
		["/", "index.html"],
		["/style.css", "style.css"],
		["/app.js", "app.js"],
		["/scene.js", "scene.js"],
		["/import.js", "import.js"],
		["/studio.js", "studio.js"],
		["/studio.css", "studio.css"],
		...[
			"pdf.mjs",
			"pdf.worker.mjs",
			"tesseract.min.js",
			"worker.min.js",
			"tesseract-core-lstm.wasm.js",
			"tesseract-core-simd-lstm.wasm.js",
			"tesseract-core-relaxedsimd-lstm.wasm.js",
			"eng.traineddata.gz",
		].map((f) => ["/read/" + f, "read/" + f] as [string, string]),
		["/space-grotesk.woff2", "space-grotesk.woff2"],
		["/dm-sans.woff2", "dm-sans.woff2"],
		["/mark.svg", "mark.svg"],
	]);
	let reset = 0,
		total = 0,
		auths = 0;
	return async (
		req: import("node:http").IncomingMessage,
		res: import("node:http").ServerResponse,
	) => {
		res.setHeader(
			"Content-Security-Policy",
			"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
		);
		res.setHeader("Cache-Control", "no-store");
		res.setHeader("X-Content-Type-Options", "nosniff");
		res.setHeader("Referrer-Policy", "no-referrer");
		res.setHeader("Content-Type", "application/json");
		try {
			const host = hosted
				? req.headers.host
				: "127.0.0.1:" + (port || req.socket.localPort);
			if (
				!host ||
				(hosted
					? ![
							process.env.VERCEL_URL,
							process.env.VERCEL_PROJECT_PRODUCTION_URL,
						].includes(host)
					: req.headers.host !== host)
			)
				throw new Fault(403, "Invalid host.");
			const throttle = async (key: string, limit: number) => {
				if (Math.random() < 0.01) {
					await db.transaction(async (t) => {
						await t.query(
							"delete from rate_limits where bucket < now() - interval '1 day'",
						);
					});
				}
				const n = await db.transaction(
					async (t) =>
						(
							await t.query<{ n: number }>(
								"insert into rate_limits (key,bucket,n) values ($1,date_trunc('minute',now()),1) on conflict (key,bucket) do update set n=rate_limits.n+1 returning n",
								[hash(key)],
							)
						).rows[0].n,
				);
				if (n > limit) throw new Fault(429, "Try again in a minute.");
			};
			if (hosted)
				await throttle(
					"ip:" +
						String(
							req.headers["x-vercel-forwarded-for"] ||
								req.socket.remoteAddress ||
								"",
						).split(",")[0],
					60,
				);
			const gConfig = () => {
				const {
					GOOGLE_CLIENT_ID,
					GOOGLE_CLIENT_SECRET,
					GOOGLE_TOKEN_ENCRYPTION_KEY,
				} = process.env;
				if (
					!hosted ||
					!GOOGLE_CLIENT_ID ||
					!GOOGLE_CLIENT_SECRET ||
					!GOOGLE_TOKEN_ENCRYPTION_KEY
				)
					throw new Fault(503, "Google integration is not configured.");
				return {
					clientId: GOOGLE_CLIENT_ID,
					clientSecret: GOOGLE_CLIENT_SECRET,
					encryptionKey: GOOGLE_TOKEN_ENCRYPTION_KEY,
					redirect:
						"https://recallos-ecru.vercel.app/api/oauth/google/callback",
				};
			};
			const incoming = new URL(req.url ?? "/", "https://localhost");
			if (
				req.method === "GET" &&
				incoming.searchParams.get("google_callback") === "1"
			) {
				const state = incoming.searchParams.get("state") || "",
					code = incoming.searchParams.get("code") || "";
				let result = "failed";
				try {
					result = await finishGoogle(db, state, code, gConfig());
				} catch {
					/* do not expose provider errors or authorization data */
				}
				res.statusCode = 303;
				res.setHeader("Location", "/?google=" + result);
				res.end();
				return;
			}
			async function sendShared(data: string) {
				res.setHeader("Vary", "Accept");
				if (!req.headers.accept?.includes("text/html")) {
					res.setHeader("Content-Type", "text/plain; charset=utf-8");
					await sendText(res, data);
					return;
				}
				res.setHeader("Content-Type", "text/html; charset=utf-8");
				const safe = data
					.replaceAll("&", "&amp;")
					.replaceAll("<", "&lt;")
					.replaceAll(">", "&gt;");
				await sendText(
					res,
					`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="robots" content="noindex"><title>Shared collection · RecallOS</title><link rel="stylesheet" href="/style.css"><main class="shared"><div class="brand"><img src="/mark.svg" width="32" alt="">RecallOS</div><h1>Shared collection</h1><small>Read only</small><article>${safe}</article></main></html>`,
				);
			}
			const token = hosted
				? new URL(req.url ?? "/", "https://localhost").searchParams.get("share")
				: null;
			if (req.method === "GET" && token && /^[a-f0-9]{64}$/.test(token)) {
				const data = await db.transaction((t) => shared(t, token));
				await sendShared(data);
				return;
			}
			if (
				req.method === "GET" &&
				/^\/share\/[a-f0-9]{64}$/.test(req.url ?? "")
			) {
				const data = await db.transaction((t) => shared(t, req.url!.slice(7)));
				await sendShared(data);
				return;
			}
			const file = files.get(req.url ?? "");
			if (req.method === "GET" && file) {
				res.setHeader(
					"Content-Type",
					file.endsWith(".gz")
						? "application/gzip"
						: file.endsWith("woff2")
							? "font/woff2"
							: file.endsWith("svg")
								? "image/svg+xml"
								: file.endsWith("html")
									? "text/html; charset=utf-8"
									: file.endsWith("css")
										? "text/css"
										: "text/javascript",
				);
				res.end(readFileSync("public/" + file));
				return;
			}
			if (req.method !== "POST" || req.url !== "/api")
				throw new Fault(404, "Unknown route.");
			if (
				req.headers.origin !== (hosted ? "https://" : "http://") + host ||
				req.headers["content-type"]?.split(";")[0] !== "application/json"
			)
				throw new Fault(403, "Invalid origin or content type.");
			if (Date.now() > reset) {
				reset = Date.now() + 60000;
				total = auths = 0;
			}
			if (!hosted && ++total > 180)
				throw new Fault(429, "Try again in a minute.");
			const parts: Buffer[] = [];
			let size = 0;
			for await (const part of req) {
				size += part.length;
				if (size > 4300000) throw new Fault(413, "File too large.");
				parts.push(part);
			}
			const parsed = request.safeParse(
				JSON.parse(Buffer.concat(parts).toString()),
			);
			ensure(parsed.success, "Check input lengths and format.");
			const p = parsed.data;
			if (hosted && (p.action === "login" || p.action === "signup"))
				await throttle("account:" + p.email, 8);
			if (["login", "signup"].includes(p.action) && ++auths > 12)
				throw new Fault(429, "Try again in a minute.");
			const key =
				req.headers.cookie?.match(
					/(?:^|; *)recall=([a-f0-9]{64})(?:;|$)/,
				)?.[1] ?? "";
			if (p.action.startsWith("google_") && req.headers["x-recall-space"]) {
				const space = await db.transaction(
					async (t) => (await session(t, key))?.space,
				);
				if (!space) throw new Fault(401, "Sign in again.");
				if (req.headers["x-recall-space"] !== space)
					throw new Fault(409, "Workspace changed. Reload to continue.");
			}
			if (p.action === "google_connect") {
				res.end(
					JSON.stringify({
						url: await startGoogle(db, key, p.service, gConfig()),
					}),
				);
				return;
			}
			if (p.action === "google_list") {
				const result = await googleRead(db, key, p.service, gConfig());
				res.end(JSON.stringify(result.data));
				return;
			}
			if (p.action === "google_disconnect") {
				await disconnectGoogle(db, key, p.service, gConfig());
				res.end(JSON.stringify({ ok: true }));
				return;
			}
			if (p.action === "google_import") {
				const result = await googleRead(db, key, "drive", gConfig(), p.id);
				if (!result.bytes || !result.name)
					throw new Fault(400, "Unable to read file.");
				let extracted: Chunk[];
				try {
					extracted = await parseFile(result.name, result.bytes);
				} catch {
					throw new Fault(400, "Unsupported or unreadable Drive document.");
				}
				const resultState = await db.transaction((t) =>
					run(
						t,
						{ action: "ingest", title: result.name!, text: "import" },
						key,
						() => {},
						extracted,
						result.space,
					),
				);
				await sendText(res, JSON.stringify(resultState));
				return;
			}
			const active = req.headers["x-recall-space"];
			let chunks: Chunk[] | undefined,
				expected = typeof active === "string" ? active : undefined;
			if (p.action === "ingest") {
				expected = await db.transaction(
					async (t) => (await session(t, key))?.space,
				);
				if (!expected) throw new Fault(401, "Sign in again.");
				if (active && active !== expected)
					throw new Fault(409, "Workspace changed. Reload before importing.");
				try {
					if ("pages" in p) {
						ensure(
							p.pages.join("").length <= 800000,
							"Split this file into parts under 800,000 characters.",
						);
						chunks = p.pages.flatMap((page, i) => chunk(page, i + 1));
						ensure(
							chunks.length,
							"No readable text was found. Try a clearer scan.",
						);
					} else
						chunks =
							"url" in p
								? await web(p.url)
								: "base64" in p
									? await parseFile(p.title, Buffer.from(p.base64, "base64"))
									: chunk(p.text);
				} catch (err) {
					if (err instanceof Fault) throw err;
					throw new Fault(
						400,
						"url" in p
							? "URL blocked or unreachable. Use a public web page."
							: err instanceof Error && err.message === "Busy"
								? "Two files are being processed. Try again shortly."
								: /\.pdf$/i.test(p.title)
									? "No readable PDF text. Try scanning the file from Add source."
									: /\.csv$/i.test(p.title)
										? "Check CSV headers, quoting, row lengths and UTF-8 encoding."
										: /\.docx$/i.test(p.title)
											? "This Word file could not be read. Save a fresh DOCX without embedded files."
											: "Use a non-empty UTF-8 text file.",
					);
				}
			}
			let cookie = "";
			const result = await db.transaction((t) =>
				run(
					t,
					p,
					key,
					(k) => {
						cookie =
							"recall=" +
							k +
							"; HttpOnly; SameSite=Strict; Path=/; " +
							(hosted ? "Secure; " : "") +
							"Max-Age=" +
							(k ? 28800 : 0);
					},
					chunks,
					expected,
				),
			);
			if (cookie) res.setHeader("Set-Cookie", cookie);
			await sendText(res, JSON.stringify(result));
		} catch (e) {
			if (res.destroyed || res.headersSent) return;
			res.statusCode =
				e instanceof Fault
					? e.code
					: e instanceof SyntaxError || e instanceof z.ZodError
						? 400
						: 500;
			res.end(
				JSON.stringify({
					error: e instanceof Fault ? e.message : "Request failed.",
				}),
			);
		}
	};
}
export async function serve(port = 4317, path = "./data") {
	const db = await open(path);
	const server = createServer(await handlerFor(db, port));
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, "127.0.0.1", () => {
			port = (server.address() as { port: number }).port;
			resolve();
		});
	});
	return {
		url: "http://127.0.0.1:" + port,
		db,
		close: async () => {
			server.close();
			await db.close();
		},
	};
}
if (import.meta.main) console.log((await serve()).url);
