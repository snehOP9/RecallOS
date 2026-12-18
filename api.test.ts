import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { serve } from "./server.ts";
import { scope } from "./db.ts";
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
test("AUT invalid password, CSRF, revoked session, deletion confirmation and cascade", async () => {
	const a = client();
	await a.signup();
	await a.call("purge", { email: "wrong@example.org" }, 400);
	await a.call("logout", {}, 403, "https://example.org");
	await a.call("logout");
	await a.call("ask", { query: "a" }, 401);
	await a.call("login", { ...a.account, password: randomUUID() }, 401);
	await a.call("login", a.account);
	await a.call("purge", { email: a.account.email });
	await a.call("login", a.account, 401);
});
test("ISO document, conversation, memory and workspace isolation incl direct restricted role", async () => {
	const a = client(),
		b = client();
	await a.signup();
	await b.signup();
	const x = await a.call("ingest", { title: "test", text: "Topaz sunrise." });
	await a.call("ask", { query: "Topaz" });
	await a.call("add", { kind: "memory", title: "Topaz" });
	for (const item of (await a.call("state")).items)
		await b.call("remove", { id: item.id }, 404);
	assert.deepEqual((await b.call("state")).items, []);
	const source = x.items[0].id;
	await b.call("ask", { query: "Explain this document", source }, 404);
	await a.call(
		"ask",
		{ query: "Compare these sources", source, compare: source },
		400,
	);
	await a.call(
		"ask",
		{ query: "Compare these sources", source, compare: randomUUID() },
		400,
	);
	await a.call(
		"ingest",
		{ title: "Scan.pdf", pages: ["Text"], ocr: true, workspace: "Other" },
		409,
	);
	await a.call(
		"ingest",
		{ title: "Scan.pdf", pages: ["", ""], ocr: true },
		400,
	);
	await a.call(
		"ingest",
		{ title: "Scan.pdf", pages: Array(501).fill("a"), ocr: true },
		400,
	);

	assert.deepEqual((await b.call("ask", { query: "Topaz" })).hits, []);
	await b.call(
		"add",
		{ kind: "collection", title: "bad", body: JSON.stringify([x.items[0].id]) },
		400,
	);
	assert.deepEqual((await a.call("switch", { workspace: "New" })).items, []);
	assert.equal(
		(await a.call("switch", { workspace: "Personal" })).items.length,
		3,
	);
	await app.db.transaction(async (t) => {
		await scope(t, randomUUID());
		assert.equal((await t.query("select * from items")).rows.length, 0);
	});
});
test("ING concurrent duplicate, version, SSRF, citation and purge history", async () => {
	const a = client();
	await a.signup();
	const doc = { title: "Log", text: "Orbit moves on Sunday." };
	await Promise.all([a.call("ingest", doc), a.call("ingest", doc, 400)]);
	const x = await a.call("ingest", { ...doc, text: "Helium floats." });
	assert.equal(x.items[0].body.version, 2);
	await a.call("ingest", { url: "http://127.0.0.1" }, 400);
	const answer = await a.call("ask", { query: "Helium" });
	assert.match(answer.text, /\[c1\]/);
	assert.equal(answer.hits[0].id, x.items[0].id);
	assert.equal((await a.call("remove", { id: x.items[0].id })).items.length, 1);
	assert.deepEqual((await a.call("ask", { query: "Helium" })).hits, []);
});
test("MEM preference consent and deletion, TSK and GRF review, FLC schedule", async () => {
	const a = client();
	await a.signup();
	const {
		items: [m],
	} = await a.call("add", { kind: "memory", title: "Concise" });
	const prefs = async () =>
		(await a.call("ask", { query: "test" })).preferences;
	assert.deepEqual(await prefs(), []);
	await a.call("update", { id: m.id, status: "active" });
	assert.deepEqual(await prefs(), ["Concise"]);
	await a.call("remove", { id: m.id });
	assert.deepEqual(await prefs(), []);
	await a.call("ingest", {
		title: "first",
		text: "Finish alpine glacier report by Friday.",
	});
	const { items } = await a.call("ingest", {
		title: "second",
		text: "Alpine glacier depth varies.",
	});
	for (const [kind, status] of [
		["task", "open"],
		["edge", "active"],
	]) {
		const i = items.find((x: { kind: string }) => x.kind === kind);
		assert.equal(i.status, "pending");
		const result = await a.call("update", { id: i.id, status });
		assert.equal(
			result.items.find((x: { id: string }) => x.id === i.id).status,
			status,
		);
		if (kind === "task") await a.call("update", { id: i.id, status: "done" });
	}
	const {
		items: [card],
	} = await a.call("add", { kind: "card", title: "What?", body: "Depth" });
	assert.match(
		(await a.call("update", { id: card.id, status: "easy" })).items[0].status,
		/^\d{4}-/,
	);
});
test("AUT expired session and RATE authentication cap", async () => {
	const a = client();
	await a.signup();
	await app.db.exec("update sessions set expires=now()-interval '1 hour'");
	await a.call("ask", { query: "query" }, 401);
	for (let i = 0; i < 3; i++) await a.call("login", a.account);
	await a.call("login", a.account, 429);
});
