import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { open } from "./db.ts";
import { handlerFor } from "./server.ts";
import { googleScopes } from "./google-oauth.ts";

test("Google API flow rejects replay and imports a selected source with scoped consent", async () => {
	const db = await open("memory://");
	await db.exec(
		"create table rate_limits (key text,bucket timestamptz,n int, primary key(key,bucket))",
	);
	const server = createServer(await handlerFor(db, 0, true));
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const host = "127.0.0.1:" + (server.address() as { port: number }).port;
	const original = globalThis.fetch;
	const saved = { ...process.env };
	Object.assign(process.env, {
		VERCEL_URL: host,
		GOOGLE_CLIENT_ID: "test",
		GOOGLE_CLIENT_SECRET: "test",
		GOOGLE_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
	});
	globalThis.fetch = async (input, init) => {
		const url = String(input);
		if (url.startsWith("http://127.0.0.1:")) return original(input, init);
		if (url === "https://oauth2.googleapis.com/token") {
			const body = String(init?.body);
			return Response.json(
				body.includes("grant_type=refresh_token")
					? { access_token: "fake" }
					: {
							access_token: "fake",
							refresh_token: "fake-refresh",
							expires_in: 3600,
							scope: googleScopes.drive,
						},
			);
		}
		if (url.includes("fields=id%2Cname%2CmimeType%2Csize"))
			return Response.json({ name: "note.txt", mimeType: "text/plain" });
		if (url.includes("alt=media"))
			return new Response("Synthetic source content.");
		return Response.json({ files: [{ id: "abc", name: "note.txt" }] });
	};
	let cookie = "";
	async function api(action: string, data: object = {}) {
		const r = await original("http://" + host + "/api", {
			method: "POST",
			headers: {
				origin: "https://" + host,
				"content-type": "application/json",
				cookie,
			},
			body: JSON.stringify({ action, ...data }),
		});
		cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		const result = await r.json();
		assert.equal(r.status, 200, JSON.stringify(result));
		return result;
	}
	try {
		await api("signup", {
			email: randomUUID() + "@example.org",
			password: randomUUID(),
		});
		const { url } = await api("google_connect", { service: "drive" });
		const state = new URL(url).searchParams.get("state");
		const callback =
			"http://" +
			host +
			"/api/index?google_callback=1&state=" +
			state +
			"&code=synthetic";
		assert.equal(
			(await original(callback, { redirect: "manual" })).status,
			303,
		);
		assert.equal(
			(await original(callback, { redirect: "manual" })).headers.get(
				"location",
			),
			"/?google=failed",
		);
		assert.deepEqual((await api("state")).google, ["drive"]);
		assert.equal(
			(await api("google_list", { service: "drive" })).files[0].id,
			"abc",
		);
		assert.equal(
			(await api("google_import", { id: "abc" })).items[0].kind,
			"doc",
		);
	} finally {
		globalThis.fetch = original;
		process.env = saved;
		await new Promise<void>((r) => server.close(() => r()));
		await db.close();
	}
});
