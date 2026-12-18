import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { serve } from "./server.ts";
import { due } from "./extras.ts";
test("TSK-1 Friday relative to dated note", () =>
	assert.equal(due("Send by Friday", "2026-03-10"), "2026-03-13"));
test("SHR and IMP scoped text, revoked and expired links, restore and pending consent", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	let cookie = "";
	async function call(action: string, data: object = {}) {
		const r = await fetch(app.url + "/api", {
			method: "POST",
			headers: { cookie, origin: app.url, "content-type": "application/json" },
			body: JSON.stringify({ action, ...data }),
		});
		assert.equal(r.status, 200, action);
		cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		return r.json();
	}
	await call("signup", {
		email: randomUUID() + "@example.org",
		password: randomUUID(),
	});
	await call("ingest", { title: "Other", text: "Private" });
	const x = await call("ingest", { title: "Shared", text: "Public <script>" });
	await call("add", { kind: "memory", title: "Private" });
	const y = await call("add", {
		kind: "collection",
		title: "group",
		body: JSON.stringify([x.items[0].id]),
	});
	const id = y.items[0].id;
	const link = async () => app.url + (await call("share", { id })).path;
	const url = await link();
	const r = await fetch(url);
	assert.match(r.headers.get("content-type")!, /text\/plain/);
	const text = await r.text();
	assert.match(text, /Public/);
	assert.doesNotMatch(text, /Private/);
	await call("revoke", { id });
	assert.equal((await fetch(url)).status, 404);
	const expired = await link();
	await app.db.exec("update items set valid_until=now()-interval '1 hour'");
	assert.equal((await fetch(expired)).status, 404);
	await call("switch", { workspace: "Second" });
	const restored = await call("restore", { items: y.items });
	assert.equal(restored.items.length, 3);
	assert.equal(
		restored.items.find((i: { kind: string }) => i.kind === "memory").status,
		"pending",
	);
	const fingerprints = await app.db.query(
		"select fingerprint from items where kind='doc' group by fingerprint having count(*)=2",
	);
	assert.equal(fingerprints.rows.length, 2);
});
