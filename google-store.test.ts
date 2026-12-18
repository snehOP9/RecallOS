import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { open, auth } from "./db.ts";
import { startGoogle, finishGoogle } from "./google-store.ts";
import { googleScopes } from "./google-oauth.ts";

test("OAuth state is single use, linked to the session and stores encrypted refresh tokens", async () => {
	const db = await open("memory://");
	try {
		const key = await db.transaction((t) =>
			auth(t, randomUUID() + "@example.org", randomUUID(), true),
		);
		const config = {
			clientId: "test",
			clientSecret: "synthetic",
			encryptionKey: randomBytes(32).toString("base64"),
			redirect: "https://example.org/callback",
		};
		const url = new URL(await startGoogle(db, key, "drive", config));
		const state = url.searchParams.get("state")!;
		const fake = async () =>
			new Response(
				JSON.stringify({
					access_token: "fake",
					refresh_token: "synthetic-refresh",
					scope: googleScopes.drive,
					expires_in: 3600,
				}),
				{ status: 200 },
			);
		assert.equal(await finishGoogle(db, state, "code", config, fake), "drive");
		const rows = await db.query<{ refresh_token: string }>(
			"select refresh_token from google_connections",
		);
		assert.equal(rows.rows.length, 1);
		assert.doesNotMatch(rows.rows[0].refresh_token, /synthetic-refresh/);
		await assert.rejects(finishGoogle(db, state, "code", config, fake));
		const second = new URL(await startGoogle(db, key, "calendar", config));
		await db.exec("delete from sessions");
		await assert.rejects(
			finishGoogle(db, second.searchParams.get("state")!, "code", config, fake),
		);
	} finally {
		await db.close();
	}
});
