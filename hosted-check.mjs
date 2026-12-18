import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = process.env.RECALL_TEST_URL;
if (!base || !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(base))
	throw Error("Set RECALL_TEST_URL to a Vercel HTTPS deployment");
function client() {
	let cookie = "";
	const email = randomUUID() + "@example.org",
		password = randomUUID();
	let signed = false;
	async function call(action, data = {}, expected = 200, origin = base) {
		const r = await fetch(base + "/api", {
			method: "POST",
			headers: { origin, "content-type": "application/json", cookie },
			body: JSON.stringify({ action, ...data }),
		});
		let value = await r.json();
		assert.equal(r.status, expected, action + " " + JSON.stringify(value));
		const c = r.headers.get("set-cookie");
		if (c) {
			assert.match(c, /HttpOnly/i);
			assert.match(c, /Secure/i);
			assert.match(c, /SameSite=Strict/i);
			cookie = c.split(";")[0];
		}
		return value;
	}
	return {
		email,
		password,
		call,
		async signup() {
			await call("signup", { email, password });
			signed = true;
		},
		async cleanup() {
			if (signed) await call("purge", { email });
		},
	};
}
const a = client(),
	b = client();
try {
	await a.signup();
	await b.signup();
	let x = await a.call("ingest", {
		title: "Isolation note",
		text: "Fictional uniqueword cobaltwhale.",
	});
	let doc = x.items.find((i) => i.kind === "doc");
	await a.call("add", { kind: "memory", title: "Private preference" });
	await a.call("ask", { query: "cobaltwhale" });
	assert.equal(
		(await a.call("pin", { id: doc.id, pinned: true })).items.find(
			(i) => i.id === doc.id,
		).body.pinned,
		true,
	);
	await b.call("pin", { id: doc.id, pinned: false }, 404);
	const task = (
		await a.call("add", { kind: "task", title: "Temporary task", body: "" })
	).items.find((i) => i.kind === "task");
	await b.call(
		"edit_task",
		{ id: task.id, title: "Foreign task", body: "" },
		404,
	);
	assert.equal(
		(
			await a.call("edit_task", {
				id: task.id,
				title: "Updated task",
				body: "2030-03-12",
			})
		).items.find((i) => i.id === task.id).title,
		"Updated task",
	);
	let all = (await a.call("state")).items;
	for (const item of all) await b.call("remove", { id: item.id }, 404);
	assert.equal((await b.call("ask", { query: "cobaltwhale" })).hits.length, 0);
	await b.call(
		"add",
		{ kind: "collection", title: "Foreign", body: JSON.stringify([doc.id]) },
		400,
	);
	await b.call("logout", {}, 403, "https://attacker.example");
	let c = await a.call("add", {
		kind: "collection",
		title: "Shared",
		body: JSON.stringify([doc.id]),
	});
	let id = c.items[0].id;
	let share = await a.call("share", { id });
	let r = await fetch(base + share.path);
	assert.equal(r.status, 200);
	let text = await r.text();
	const html = await fetch(base + share.path, {
		headers: { accept: "text/html" },
	});
	assert.match(await html.text(), /color-scheme.*dark/);
	assert.match(text, /cobaltwhale/);
	assert.doesNotMatch(text, /Private preference/);
	await a.call("revoke", { id });
	assert.equal((await fetch(base + share.path)).status, 404);
	console.log(
		"PASS hosted account isolation, pin and edit permissions, source search, CSRF, cookie attributes, scoped sharing and revocation",
	);
} finally {
	await Promise.allSettled([a.cleanup(), b.cleanup()]).then((r) => {
		for (const x of r)
			if (x.status === "rejected") {
				console.error("CLEANUP FAILED", x.reason);
				process.exitCode = 1;
			}
	});
}
