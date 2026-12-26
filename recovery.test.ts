import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { randomBytes } from "node:crypto";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { serve } from "./server.ts";
import { mailbox } from "./security.ts";
import { TOTP, Secret } from "otpauth";
import { readFileSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
let app: Awaited<ReturnType<typeof serve>>;
before(async () => {
	app = await serve(0, "memory://");
});
after(async () => {
	await app.close();
});
function client(server = app) {
	let cookie = "";
	const account = {
		email: randomUUID() + "@example.org",
		password: randomUUID(),
	};
	async function call(
		action: string,
		data: object = {},
		status = 200,
		origin = server.url,
	) {
		const r = await fetch(server.url + "/api", {
			method: "POST",
			headers: { origin, cookie, "content-type": "application/json" },
			body: JSON.stringify({ action, ...data }),
		});
		const value = await r.json();
		assert.equal(r.status, status, action + " " + (value.error ?? ""));
		cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		return value;
	}
	return { call, account, signup: () => call("signup", account) };
}

test("AU02 migration preserves old accounts, verification, reset, expiry and session invalidation", async () => {
	process.env.RECALL_TEST_MAIL = "yes";
	const a = client();
	await a.signup();
	await app.db.exec(readFileSync("migration.sql", "utf8"));
	assert.equal((await a.call("security")).verified, false);
	await a.call("verify");
	const email = a.account.email;
	const token = () => mailbox.get(email)!.split("=")[1];
	await a.call("confirmEmail", { token: token() });
	assert.ok((await a.call("security")).verified);
	await a.call("forgot", { email });
	const old = token();
	await app.db.exec("update mail_codes set expires=now()-interval '1 minute'");
	await a.call("reset", { token: old, password: randomUUID() }, 400);
	await a.call("forgot", { email });
	const password = randomUUID();
	await a.call("reset", { token: token(), password });
	await a.call("reset", { token: token(), password }, 400);
	assert.equal((await a.call("state")).email, "");
	await a.call("login", { email, password });
	await a.call("password", { password, next: randomUUID() });
	assert.equal((await a.call("state")).email, "");
});
test("FT03 FT04 FT05 FT07 FT08 restore graph, tasks, chats, private links and reversible deletion", async (t) => {
	const main = app;
	app = await serve(0, "memory://");
	t.after(async () => {
		await app.close();
		app = main;
	});
	const a = client(),
		call = a.call;
	await a.signup();
	await call("zone", { zone: "Asia/Kolkata" });
	const first = (
		await call("ingest", {
			title: "One",
			text: "The delay was due to weather. Alpine station opens Tuesday.",
		})
	).items;
	assert.equal(first.length, 1);
	const one = first[0].id;
	const two = (
		await call("ingest", { title: "Two", text: "Send invoice by Friday." })
	).items.find((x: any) => x.kind === "doc" && x.id !== one).id;
	await call("organize", { id: one, title: "Updated", tags: ["glacier"] });
	for (const kind of ["edge", "collection"])
		await call("add", { kind, title: kind, body: JSON.stringify([one, two]) });
	await call("add", { kind: "card", title: "Question", body: "Answer" });
	await call("ask", { source: one, query: "Alpine station" });
	await call("ask", { source: two, query: "Send invoice" });
	const pref = (
		await call("add", { kind: "memory", title: "Use metric", body: "" })
	).items[0];
	await call("update", { id: pref.id, status: "active" });
	const backup = await call("state");
	const collection = backup.items.find((x: any) => x.kind === "collection");
	const link = await call("share", { id: collection.id });
	const deleted = await call("remove", { id: one });
	assert.equal((await fetch(app.url + link.path)).status, 404);
	assert.deepEqual(
		JSON.parse(deleted.items.find((x: any) => x.id === collection.id).body),
		[two],
	);
	assert.equal(
		(await call("recover", { id: deleted.trash[0].id })).items.length,
		backup.items.length,
	);
	const trashA = (await call("remove", { id: one })).trash[0].id;
	const trashB = (await call("remove", { id: two })).trash[0].id;
	const partial = await call("recover", { id: trashA });
	const links = partial.trash.find((x: any) => x.id !== trashB).id;
	await call("recover", { id: links }, 400);
	await call("recover", { id: trashB });
	assert.equal(
		(await call("recover", { id: links })).items.length,
		backup.items.length,
	);
	await call("switch", { workspace: "New" });
	const broken = structuredClone(backup.items);
	broken.find((x: any) => x.kind === "collection").body = JSON.stringify([
		randomUUID(),
	]);
	await call("restore", { version: 2, items: broken }, 400);
	assert.equal((await call("state")).items.length, 0);
	const restored = await call("restore", {
		version: 2,
		items: backup.items,
		zone: backup.zone,
	});
	assert.equal(restored.items.length, backup.items.length);
	assert.equal(
		restored.items.find((x: any) => x.kind === "memory").status,
		"pending",
	);
	assert.equal(restored.items.filter((x: any) => x.kind === "chat").length, 2);
	assert.equal(
		restored.items.find((x: any) => x.kind === "collection").shared,
		false,
	);
	const x = restored.items.find((x: any) => x.title === "Updated");
	assert.notEqual(x.id, one);
	assert.equal(x.body.tags[0], "glacier");
	assert.equal(
		restored.items.find(
			(row: any) => row.kind === "chat" && row.body.source === x.id,
		).body.hits[0].id,
		x.id,
	);
	assert.equal(restored.zone, backup.zone);
	assert.equal(restored.items.filter((x: any) => x.kind === "task").length, 1);
});
test("AU02 two factor challenge, wrong code, single use emergency code", async (t) => {
	const main = app;
	app = await serve(0, "memory://");
	t.after(async () => {
		await app.close();
		app = main;
	});
	const a = client();
	await a.signup();
	process.env.RECALL_FACTOR_KEY = randomBytes(32).toString("base64");
	const { password } = a.account;
	const { secret } = await a.call("factor", { password });
	const code = new TOTP({ secret: Secret.fromBase32(secret) }).generate();
	const { recovery } = await a.call("factor", { password, secret, code });
	assert.notEqual(
		(await app.db.query<{ factor: string }>("select factor from users")).rows[0]
			.factor,
		secret,
	);
	await a.call("login", a.account, 401);
	await a.call("login", { ...a.account, code });
	await a.call("login", { ...a.account, code }, 401);
	await a.call("login", { ...a.account, code: recovery });
	assert.equal((await a.call("security")).enabled, false);
});
test("Apply migration twice to populated legacy schema without replacing records", async (t) => {
	const db = new PGlite({ extensions: { vector } });
	t.after(() => db.close());
	await db.exec(
		readFileSync("schema.sql", "utf8").split("alter table users add column")[0],
	);
	await db.exec(
		"insert into users(email,digest) values('tester@example.org','legacy'); insert into spaces(owner,name) select id,'Diary' from users; insert into items(space,kind,title,body,status) select id,'task','Preserved','{}','open' from spaces;",
	);
	const migration = readFileSync("migration.sql", "utf8");
	await assert.rejects(
		db.exec(migration.replace(/commit;\s*$/i, "select 1/0; commit;")),
		/division by zero/,
	);
	await db.exec("rollback");
	assert.deepEqual(
		(
			await db.query(
				"select column_name from information_schema.columns where table_schema='public' and ((table_name='users' and column_name='factor') or (table_name='spaces' and column_name='draft_key') or table_name='mail_codes')",
			)
		).rows,
		[],
	);
	await db.exec(migration);
	const read = async () =>
		(
			await db.query<{
				title: string;
				verified: boolean;
				zone: string;
				draft_key: string;
			}>(
				"select title,verified,zone,draft_key from items join spaces on items.space=spaces.id join users on owner=users.id",
			)
		).rows;
	const before = await read();
	assert.equal(before[0].title, "Preserved");
	assert.equal(before[0].verified, false);
	assert.equal(before[0].zone, "UTC");
	assert.ok(before[0].draft_key);
	await db.exec(migration);
	assert.deepEqual(await read(), before);
});

test("A restored snapshot preserves authenticator checks and workspace isolation", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "recallos-restore-"));
	const original = join(root, "original"),
		copy = join(root, "copy");
	const previous = process.env.RECALL_FACTOR_KEY;
	t.after(async () => {
		if (previous === undefined) delete process.env.RECALL_FACTOR_KEY;
		else process.env.RECALL_FACTOR_KEY = previous;
		await rm(root, { recursive: true, force: true });
	});
	process.env.RECALL_FACTOR_KEY = randomBytes(32).toString("base64");
	t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
	const source = await serve(0, original);
	const owner = client(source),
		other = client(source);
	const { password } = owner.account;
	let snapshot: {
		spaceId: string;
		draftKey: string;
		revision: string;
		items: unknown[];
	};
	let totp: TOTP;
	try {
		await other.signup();
		await other.call("ingest", { title: "Separate", text: "Another archive." });
		await owner.signup();
		await owner.call("ingest", {
			title: "Preserved",
			text: "A mountain archive.",
		});
		snapshot = await owner.call("state");
		const { secret } = await owner.call("factor", { password });
		totp = new TOTP({ secret });
		await owner.call("factor", { password, secret, code: totp.generate() });
		assert.equal((await owner.call("state")).email, "");
	} finally {
		await source.close();
	}
	await cp(original, copy, { recursive: true });
	const restored = await serve(0, copy);
	try {
		await restored.db.exec(readFileSync("migration.sql", "utf8"));
		const { call } = client(restored);
		await call("login", owner.account, 401);
		t.mock.timers.tick(30000);
		const credentials = { ...owner.account, code: totp.generate() };
		const after = await call("login", credentials);
		assert.equal(after.spaceId, snapshot.spaceId);
		assert.ok(snapshot.draftKey && after.draftKey === snapshot.draftKey);
		assert.equal(after.revision, snapshot.revision);
		assert.deepEqual(after.items, snapshot.items);
		assert.equal((await call("security")).enabled, true);
		await call("logout");
		await call("login", credentials, 401);
		const separate = await call("login", other.account);
		assert.deepEqual(
			separate.items.map((row: { title: string }) => row.title),
			["Separate"],
		);
	} finally {
		await restored.close();
	}
});
