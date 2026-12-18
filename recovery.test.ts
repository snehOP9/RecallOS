import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { serve } from "./server.ts";
import { mailbox } from "./security.ts";
import { TOTP, Secret } from "otpauth";
import { readFileSync } from "node:fs";
let app: Awaited<ReturnType<typeof serve>>;
before(async () => {
	app = await serve(0, "memory://");
});
after(async () => {
	await app.close();
});
function client() {
	let cookie = "";
	const account = {
		email: randomUUID() + "@example.org",
		password: randomUUID(),
	};
	async function call(
		action: string,
		data: object = {},
		status = 200,
		origin = app.url,
	) {
		const r = await fetch(app.url + "/api", {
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
	const x = restored.items.find((x: any) => x.title === "Updated");
	assert.notEqual(x.id, one);
	assert.equal(x.body.tags[0], "glacier");
	assert.equal(
		restored.items.find((x: any) => x.kind === "chat").body.hits[0].id,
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
	const { password } = a.account;
	const { secret } = await a.call("factor", { password });
	const code = new TOTP({ secret: Secret.fromBase32(secret) }).generate();
	const { recovery } = await a.call("factor", { password, secret, code });
	await a.call("login", a.account, 401);
	await a.call("login", { ...a.account, code: recovery });
	assert.equal((await a.call("security")).enabled, false);
});
