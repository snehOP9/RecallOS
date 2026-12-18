import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { serve } from "./server.ts";
test("Local disk archive survives server restart and purge removes every row", async () => {
	const dir = await mkdtemp(join(tmpdir(), "recallos-test-"));
	let app = await serve(0, dir);
	const email = randomUUID() + "@example.org",
		password = randomUUID();
	let cookie = "";
	async function send(action: string, fields: object = {}) {
		const result = await fetch(app.url + "/api", {
			method: "POST",
			headers: { cookie, origin: app.url, "content-type": "application/json" },
			body: JSON.stringify({ action, ...fields }),
		});
		assert.equal(result.status, 200);
		cookie = result.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		return result.json();
	}
	try {
		await send("signup", { email, password });
		await send("ingest", { title: "Notes", text: "Lunar archive" });
		await app.close();
		app = await serve(0, dir);
		assert.equal((await send("state")).items[0].title, "Notes");
		await send("purge", { email });
		for (const table of ["items", "users", "sessions", "spaces"]) {
			const count = (await app.db.query("select * from " + table)).rows.length;
			console.log("after purge", table, count);
			assert.equal(count, 0);
		}
	} finally {
		await app.close();
		await rm(dir, { recursive: true, force: true });
	}
});
