import { gunzipSync } from "node:zlib";
import { security, account } from "./security.ts";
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
const credentials = {
	code: z.string().max(64).optional(),
	remember: z.boolean().optional(),
	email,
	password: z.string().min(12).max(128),
};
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
		action: z.literal("bookmark"),
		id: z.uuid(),
		ordinal: z.number().int().nonnegative().nullable(),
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
		version: z.literal(2).optional(),
		zone: field(80).optional(),
		items: z
			.array(
				z.object({
					id: z.uuid().optional(),
					origin: z.uuid().optional(),
					interval: z.number().int().min(0).max(180).optional(),
					status: field(32).optional(),
					created: z.iso.datetime().optional(),
					kind: z.string(),
					title: field(1000),
					body: z.unknown(),
				}),
			)
			.max(2000),
	}),
	z.strictObject({ action: z.enum(["login", "signup"]), ...credentials }),
	z.strictObject({ action: z.enum(["state", "revision", "logout"]) }),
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
	z.strictObject({
		action: z.literal("dismissDecision"),
		id: z.uuid(),
		ordinal: z.number().int().min(0).max(5000),
	}),
	z.strictObject({ action: z.literal("zone"), zone: field(80) }),
	z.strictObject({
		action: z.literal("organize"),
		id: z.uuid(),
		title,
		tags: z.array(field(40)).max(20),
	}),
	z.strictObject({
		action: z.literal("members"),
		id: z.uuid(),
		ids: z.array(z.uuid()).min(1).max(100),
	}),
	z.strictObject({
		action: z.literal("batch"),
		ids: z.array(z.uuid()).min(1).max(1000),
		accept: z.boolean(),
	}),
	z.strictObject({ action: z.enum(["recover", "erase"]), id: z.uuid() }),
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
	revision?: string,
) {
	if (p.action === "signup" || p.action === "login") {
		key = await auth(
			t,
			p.email,
			p.password,
			p.action === "signup",
			p.code,
			p.remember,
		);
		cookie(key);
	}
	const s = await session(t, key);
	if (!s) {
		if (p.action === "state") return { email: "" };
		throw new Fault(401, "Sign in again.");
	}
	if (p.action === "revision") {
		const [space] = (
			await t.query<{ revision: string }>(
				"select revision::text from spaces where id=$1",
				[s.space],
			)
		).rows;
		return { spaceId: s.space, revision: space.revision };
	}
	if (expected && expected !== s.space && p.action !== "logout")
		throw new Fault(
			409,
			"Workspace changed in another tab. Reload before continuing.",
		);
	if (p.action === "logout" || p.action === "purge") {
		if (p.action === "purge") {
			ensure(p.email === s.email, "Email did not match.");
			const owned = await t.query<{ id: string }>(
				"select id from spaces where owner=$1",
				[s.uid],
			);
			await t.query("delete from users where id=$1", [s.uid]);
			cookie("");
			return { email: "", removedSpaces: owned.rows.map((row) => row.id) };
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

	const mutates = !["login", "signup", "state", "switch"].includes(p.action);
	if (mutates) {
		const [r] = (
			await t.query<{ revision: string }>(
				"select revision from spaces where id=$1 for update",
				[s.space],
			)
		).rows;
		if (revision && String(r.revision) !== revision)
			throw new Fault(
				409,
				"Another edit was saved. Reload to review the changes before saving.",
			);
		await t.query("update spaces set revision=revision+1 where id=$1", [
			s.space,
		]);
	}
	const connectedGoogle = (
		await t.query<{ service: string }>(
			"select service from google_connections where space=$1",
			[s.space],
		)
	).rows.map((x) => x.service);
	const spaces = (
		await t.query<{
			id: string;
			name: string;
			draft_key: string;
			zone: string;
			revision: string;
		}>(
			"select id,name,draft_key,zone,revision::text from spaces where owner=$1 order by name",
			[s.uid],
		)
	).rows;
	const prefs = spaces.find((x) => x.id === s.space)!;
	if (p.action === "zone" || (p.action === "restore" && p.zone)) {
		try {
			new Intl.DateTimeFormat("en", { timeZone: p.zone });
		} catch {
			throw new Fault(400, "Choose a valid time zone.");
		}
		await t.query("update spaces set zone=$1 where id=$2", [p.zone, s.space]);
		prefs.zone = p.zone!;
	}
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
		(
			await t.query<Item>(
				"select id,kind,title,status,created,fingerprint,valid_until,case when kind='trash' and id is distinct from $1::uuid then null else body end as body from items order by created desc",
				[p.action === "recover" ? p.id : null],
			)
		).rows;
	const all = await read();
	const rows = all.filter((x) => x.kind !== "trash");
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
	if (p.action === "dismissDecision") {
		const d = docs.find((x) => x.id === p.id);
		ensure(d?.body.chunks[p.ordinal]);
		await t.query(
			"update items set body=jsonb_set(body,'{dismissed}',$1::jsonb) where id=$2",
			[
				JSON.stringify([...new Set([...(d!.body.dismissed || []), p.ordinal])]),
				p.id,
			],
		);
	}
	if (p.action === "organize") {
		const d = docs.find((d) => d.id === p.id);
		ensure(d, "Source unavailable.");
		await t.query(
			"update items set title=$1,body=jsonb_set(body,'{tags}',$2::jsonb) where id=$3",
			[p.title, JSON.stringify(p.tags), p.id],
		);
	}
	if (p.action === "members") {
		ensure(
			rows.some((x) => x.kind === "collection" && x.id === p.id) &&
				new Set(p.ids).size === p.ids.length &&
				p.ids.every((id) => docs.some((d) => d.id === id)),
		);
		await t.query(
			"update items set body=$1,share_hash=null,valid_until=null where id=$2",
			[JSON.stringify(JSON.stringify(p.ids)), p.id],
		);
	}
	if (p.action === "batch") {
		const selected = rows.filter(
			(x) =>
				p.ids.includes(x.id) && x.kind === "task" && x.status === "pending",
		);
		ensure(
			selected.length === p.ids.length,
			"Refresh suggestions and try again.",
		);
		if (!p.accept)
			await put(
				"trash",
				"Dismissed tasks",
				{
					members: [],
					records: selected.map(
						({ id, title, kind, status, created, body, fingerprint }) => ({
							id,
							title,
							kind,
							status,
							created,
							body,
							fingerprint,
						}),
					),
				},
				"removed",
			);
		await t.query(
			p.accept
				? "update items set status='open' where id=any($1::uuid[])"
				: "delete from items where id=any($1::uuid[])",
			["{" + p.ids.join(",") + "}"],
		);
	}
	if (p.action === "recover" || p.action === "erase") {
		const bin = all.find((x) => x.kind === "trash" && x.id === p.id);
		ensure(bin, "Trash entry unavailable.");
		if (p.action === "recover") {
			const saved = bin!.body;
			const available = new Set(
				[...docs, ...saved.records.filter((x: Item) => x.kind === "doc")].map(
					(x) => x.id,
				),
			);
			ensure(
				available.size <= 100,
				"Restoring would exceed 100 sources. Free a slot before restoring.",
			);
			const deferred: Item[] = [];
			for (const x of saved.records) {
				if (
					x.kind === "task" &&
					x.fingerprint?.startsWith("task:") &&
					!available.has(x.fingerprint.slice(5, 41))
				)
					x.fingerprint = null;
				if (
					x.kind === "edge" &&
					!JSON.parse(x.body).every((id: string) => available.has(id))
				) {
					deferred.push(x);
					continue;
				}
				if (
					x.kind === "chat" &&
					[
						x.body.source,
						x.body.compare,
						...x.body.hits.map((h: Item) => h.id),
					].some((id) => id && !available.has(id))
				) {
					deferred.push(x);
					continue;
				}
				if (x.kind === "collection")
					ensure(
						JSON.parse(x.body).every((id: string) => available.has(id)),
						"Restore the missing sources before restoring this collection.",
					);
				ensure(
					!x.fingerprint || !rows.some((r) => r.fingerprint === x.fingerprint),
					"This source already exists. Resolve the duplicate first.",
				);
				await t.query(
					"insert into items(id,space,kind,title,body,status,created,fingerprint) values($1,$2,$3,$4,$5,$6,$7,$8)",
					[
						x.id,
						s.space,
						x.kind,
						x.title,
						JSON.stringify(x.body),
						x.status,
						x.created,
						x.fingerprint,
					],
				);
			}
			if (deferred.length) {
				ensure(
					deferred.length < saved.records.length,
					"Restore the missing sources before restoring these linked items.",
				);
				await put(
					"trash",
					"Linked items awaiting sources · " + bin!.title,
					{ records: deferred, members: [] },
					"removed",
				);
			}
			for (const id of saved.members) {
				const c = rows.find((r) => r.kind === "collection" && r.id === id);
				if (c)
					await t.query(
						"update items set body=$1,share_hash=null,valid_until=null where id=$2",
						[
							JSON.stringify(
								JSON.stringify([
									...new Set([
										...JSON.parse(c.body),
										saved.records.find((x: Item) => x.kind === "doc").id,
									]),
								]),
							),
							id,
						],
					);
			}
		}
		await t.query("delete from items where id=$1", [p.id]);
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
			docs.length < 100,
			"100 sources reached. Switch workspaces to add more.",
		);
		ensure(
			JSON.stringify(chunks).length < 5000000,
			"Too many passages. Split this document.",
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
			{
				chunks,
				version,
				typed: "text" in p && p.text !== "import",
				originalText: "text" in p && p.text !== "import" ? p.text : undefined,
				ocr: "ocr" in p && p.ocr,
			},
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
				/\b(todo|deadline|must|i will|i'll|due\s+(?!to\b)(?:on\s+)?(?:\d{4}|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)|by (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i.test(
					x,
				),
			);
		for (const line of new Set(tasks.slice(0, 12)))
			if (
				!rows.some(
					(r) => r.kind === "task" && r.title === line.trim().slice(0, 250),
				)
			)
				suggestions.push({
					kind: "task",
					title: line.trim().slice(0, 250),
					body: due(line, text, new Date(), prefs.zone),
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
		const fingerprints = new Set<string>();
		let count = 0;
		const refs = new Map(
				p.items.map((x) => [x.id, crypto.randomUUID() as string]),
			),
			sources = new Set(
				p.items.filter((x) => x.kind === "doc").map((x) => x.id),
			);
		if (!p.version)
			for (const x of p.items) if (!x.id) x.id = crypto.randomUUID();
		if (p.version)
			ensure(
				refs.size === p.items.length && !refs.has(undefined),
				"Missing or duplicate record identifier.",
			);
		function link(id: string) {
			ensure(!!id && sources.has(id), "Broken source reference.");
			return refs.get(id)!;
		}
		type BackupItem = (typeof p.items)[number];
		async function restored(
			item: BackupItem,
			body: unknown,
			status: string,
			fp: string | null = null,
		) {
			await t.query(
				"insert into items(id,space,kind,title,body,status,created,fingerprint) values($1,$2,$3,$4,$5,$6,coalesce($7::timestamptz,now()),$8)",
				[
					refs.get(item.id) || crypto.randomUUID(),
					s.space,
					item.kind,
					item.title,
					JSON.stringify(body),
					status,
					item.created || null,
					fp,
				],
			);
		}
		for (const item of p.items) {
			if (item.kind === "memory") {
				title.parse(item.title);
				await restored(item, "", "pending");
			} else if (item.kind === "doc") {
				const d = z
					.object({
						bookmark: z.number().int().nonnegative().nullable().optional(),
						tags: z.array(field(40)).max(20).default([]),
						dismissed: z.array(z.number().int()).max(5000).default([]),
						typed: z.boolean().default(false),
						originalText: field(200000).optional(),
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
					d.bookmark == null || d.bookmark < d.chunks.length,
					"Invalid bookmark position.",
				);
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
				const fingerprint = hash(JSON.stringify(rebuilt.map((c) => c.text)));
				ensure(
					!fingerprints.has(fingerprint),
					"Duplicate source in backup. No changes saved.",
				);
				fingerprints.add(fingerprint);
				title.parse(item.title);
				await restored(
					item,
					{
						chunks: rebuilt,
						bookmark: d.bookmark,
						tags: d.tags,
						dismissed: d.dismissed,
						typed: d.typed,
						originalText: d.originalText,
						version: d.version,
						pinned: d.pinned === true,
						ocr: d.ocr === true,
						notes: d.notes,
						rounds: d.rounds,
					},
					"indexed",
					fingerprint,
				);
			} else if (p.version) {
				const status = item.status || "active";
				if (item.kind === "chat") {
					const chat = z
						.object({
							source: z.uuid().optional(),
							compare: z.uuid().optional(),
							text: z.string(),
							kind: z.string().optional(),
							hits: z.array(
								z
									.object({
										id: z.uuid(),
										title: z.string(),
										page: z.number(),
										text: z.string(),
									})
									.passthrough(),
							),
						})
						.parse(item.body);
					if (chat.source) chat.source = link(chat.source);
					if (chat.compare) chat.compare = link(chat.compare);
					for (const h of chat.hits) h.id = link(h.id);
					await restored(item, chat, "saved");
				} else if (item.kind === "collection" || item.kind === "edge") {
					const ids = z
						.array(z.uuid())
						.max(100)
						.parse(JSON.parse(z.string().parse(item.body)))
						.map(link);
					ensure(
						ids.length === new Set(ids).size &&
							(item.kind === "collection" || ids.length === 2) &&
							["active", "pending"].includes(status),
					);
					await restored(item, JSON.stringify(ids), status);
				} else {
					ensure(
						item.kind === "task"
							? ["pending", "open", "done"].includes(status)
							: item.kind === "card" &&
									(status === "active" ||
										z.iso.date().safeParse(status).success),
						"Unsupported record or status.",
					);
					const body = z.string().max(5000).parse(item.body);
					await restored(
						item,
						body,
						status,
						item.kind === "card" && item.interval
							? "review:" +
									refs.get(item.id)!.replaceAll("-", "") +
									":" +
									item.interval
							: item.kind === "task" && item.origin
								? "task:" + link(item.origin) + hash(item.title)
								: null,
					);
				}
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
		if (active) return { path: "/share/" + token, revision: prefs.revision };
	}
	if (p.action === "bookmark") {
		const doc = docs.find((x) => x.id === p.id);
		ensure(
			doc && (p.ordinal === null || doc.body.chunks[p.ordinal]),
			"Choose an existing source passage.",
		);
		await t.query(
			"update items set body=jsonb_set(body,'{bookmark}',$1::jsonb) where id=$2 and kind='doc'",
			[JSON.stringify(p.ordinal), p.id],
		);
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
			if (i.kind === "doc")
				await t.query(
					"update items set fingerprint=null where kind='task' and status<>'pending' and fingerprint like $1",
					["task:" + i.id + "%"],
				);
			const ids = rows
				.filter(
					(r) =>
						r.id === i.id ||
						(i.kind === "doc" &&
							((r.status === "pending" &&
								r.fingerprint?.startsWith("task:" + i.id)) ||
								(r.kind === "chat" &&
									(r.body.source === i.id ||
										r.body.compare === i.id ||
										r.body.hits.some((h: Item) => h.id === i.id))) ||
								(r.kind === "edge" && r.body.includes(i.id)))),
				)
				.map((r) => r.id);
			const members = rows.filter(
				(r) =>
					i.kind === "doc" &&
					r.kind === "collection" &&
					JSON.parse(r.body).includes(i.id),
			);
			for (const c of members)
				await t.query(
					"update items set body=$1,share_hash=null,valid_until=null where id=$2",
					[
						JSON.stringify(
							JSON.stringify(
								JSON.parse(c.body).filter((id: string) => id !== i.id),
							),
						),
						c.id,
					],
				);
			const records = rows
				.filter((r) => ids.includes(r.id))
				.map(({ id, title, kind, status, created, body, fingerprint }) => ({
					id,
					title,
					kind,
					status,
					created,
					body,
					fingerprint,
				}));
			await put(
				"trash",
				i.title,
				{ records, members: members.map((c) => c.id) },
				"removed",
			);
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
			const interval =
				p.status === "easy"
					? Math.min(
							180,
							Number(
								i.fingerprint?.match(/^review:[a-f0-9]+:(\d+)$/)?.[1] || 2,
							) * 2,
						)
					: 1;
			const status =
				i.kind === "card"
					? new Date(
							Date.parse(
								new Intl.DateTimeFormat("sv-SE", {
									timeZone: prefs.zone,
								}).format(new Date()),
							) +
								interval * 86400000,
						)
							.toISOString()
							.slice(0, 10)
					: p.status;
			if (i.kind === "card")
				await t.query("update items set status=$1,fingerprint=$2 where id=$3", [
					status,
					"review:" + i.id.replaceAll("-", "") + ":" + interval,
					i.id,
				]);
			else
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
		if (docs.length) await put("chat", p.query, result, "saved");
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
		spaces: spaces.map((x) => x.name),
		draftKey: prefs.draft_key,
		revision: prefs.revision,
		zone: prefs.zone,
		google: connectedGoogle,
		trash: (p.action === "batch" ||
		p.action === "remove" ||
		p.action === "recover" ||
		p.action === "erase"
			? await read()
			: all
		)
			.filter((r) => r.kind === "trash")
			.map(({ id, title, created }) => ({ id, title, created })),
		items: (p.action === "state" ||
		p.action === "switch" ||
		p.action === "login" ||
		p.action === "signup" ||
		p.action === "annotate" ||
		p.action === "unclip" ||
		p.action === "score"
			? rows
			: await read()
		)
			.filter((r) => r.kind !== "trash")
			.map(
				({
					id,
					kind,
					title,
					status,
					body,
					created,
					valid_until,
					fingerprint,
				}) => ({
					interval: Number(
						fingerprint?.match(/^review:[a-f0-9]+:(\d+)$/)?.[1] || 0,
					),
					origin: fingerprint?.startsWith("task:")
						? fingerprint.slice(5, 41)
						: undefined,
					shared: !!valid_until && +valid_until > Date.now(),
					id,
					kind,
					title,
					status,
					created,
					body:
						kind === "doc"
							? {
									bookmark: body.bookmark,
									tags: body.tags || [],
									dismissed: body.dismissed || [],
									typed: !!body.typed,
									originalText: body.originalText,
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
				}),
			),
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
export function googleRedirect(host: string) {
	const redirect = "https://" + host + "/api/oauth/google/callback";
	if (
		process.env.GOOGLE_REDIRECT_URI &&
		process.env.GOOGLE_REDIRECT_URI !== redirect
	)
		throw new Fault(
			503,
			"Google sign-in is unavailable on this address. Use the registered site.",
		);
	return redirect;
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
		["/work.js", "work.js"],
		["/planner.js", "planner.js"],
		["/library-tools.js", "library-tools.js"],
		["/planner.css", "planner.css"],
		["/boot.js", "boot.js"],
		["/sw.js", "sw.js"],
		["/manifest.json", "manifest.json"],
		["/cover.png", "cover.png"],
		["/icon.png", "icon.png"],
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
					redirect: googleRedirect(host),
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
					`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="robots" content="noindex"><meta name="description" content="A read-only RecallOS collection. Open the link to view the shared sources."><meta property="og:title" content="Shared collection · RecallOS"><meta property="og:description" content="Open the link to read the selected documents."><meta property="og:image" content="${hosted ? "https" : "http"}://${host}/cover.png"><title>Shared collection · RecallOS</title><link rel="stylesheet" href="/style.css"><main class="shared"><div class="brand"><img src="/mark.svg" width="32" alt="">RecallOS</div><h1>Shared collection</h1><small>Read only</small><article>${safe}</article></main></html>`,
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
					file.endsWith(".png")
						? "image/png"
						: file.endsWith(".json")
							? "application/json"
							: file.endsWith(".gz")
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
			const payload = Buffer.concat(parts);
			let input: { action?: unknown } | null;
			if (req.headers["x-recall-compression"] === "gzip") {
				try {
					input = JSON.parse(
						gunzipSync(payload, {
							maxOutputLength: 32 * 1024 * 1024,
						}).toString(),
					);
				} catch {
					throw new Fault(
						400,
						"Invalid compressed backup or expanded size above 32 MiB.",
					);
				}
				ensure(input?.action === "restore", "Only backups can be compressed.");
			} else input = JSON.parse(payload.toString());
			const secure = security.safeParse(input);
			if (secure.success) {
				const key =
					req.headers.cookie?.match(
						/(?:^|; *)recall=([a-f0-9]{64})(?:;|$)/,
					)?.[1] ?? "";
				if (hosted)
					await throttle(
						"security:" +
							hash(
								secure.data.action === "forgot" ||
									secure.data.action === "redeemKey"
									? secure.data.email
									: key || host,
							),
						8,
					);
				else if (++auths > 12) throw new Fault(429, "Try again in a minute.");
				res.end(
					JSON.stringify(
						await account(db, secure.data, key, hosted, req.headers.origin!),
					),
				);
				return;
			}
			const parsed = request.safeParse(input);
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
							(k ? ("remember" in p && p.remember ? 2592000 : 28800) : 0);
					},
					chunks,
					expected,
					typeof req.headers["x-recall-revision"] === "string"
						? req.headers["x-recall-revision"]
						: undefined,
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
