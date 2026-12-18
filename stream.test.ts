import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { serve } from "./server.ts";
test("Large workspaces stream complete Unicode text across response boundaries", async (t) => {
	const live = process.env.RECALL_STREAM_LIVE === "yes";
	const app = live ? null : await serve(0, "memory://");
	const url = app?.url ?? "https://recallos-ecru.vercel.app";
	let cookie = "";
	const email = randomUUID() + "@example.org";
	async function call(action: string, fields: object = {}) {
		const response = await fetch(url + "/api", {
			method: "POST",
			headers: { origin: url, "content-type": "application/json", cookie },
			body: JSON.stringify({ action, ...fields }),
			signal: AbortSignal.timeout(60000),
		});
		cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		assert.equal(response.status, 200, action + " HTTP " + response.status);
		const raw = await response.text();
		if (action === "state") {
			assert.ok(Buffer.byteLength(raw) > 4600000);
			if (!live)
				assert.equal(response.headers.get("transfer-encoding"), "chunked");
		}
		return JSON.parse(raw);
	}
	t.after(async () => {
		try {
			if (cookie) await call("purge", { email });
		} finally {
			await app?.close();
		}
	});
	await call("signup", { email, password: randomUUID() });
	for (const word of ["雪山", "海岸"]) {
		await call("ingest", {
			title: word,
			pages: Array(4).fill(word.repeat(97500)),
			ocr: false,
		});
	}
	const { items } = await call("state");
	for (const word of ["雪山", "海岸"]) {
		const chunks = items.find((item: { title: string }) => item.title === word)
			.body.chunks;
		for (let page = 1; page <= 4; page++) {
			const parts = chunks.filter((c: { page: number }) => c.page === page);
			assert.ok(parts.length);
			for (const c of parts)
				assert.ok(word.repeat(97500).includes(c.text) && c.text.length > 0);
			assert.equal(parts.at(-1).text.slice(-2), word);
		}
	}
});
