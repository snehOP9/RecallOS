import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { open, auth } from "./db.ts";
import {
	startGoogle,
	finishGoogle,
	googleRead,
	disconnectGoogle,
} from "./google-store.ts";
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
		const foreign = await db.transaction((t) =>
			auth(t, randomUUID() + "@example.org", randomUUID(), true),
		);
		await assert.rejects(googleRead(db, foreign, "drive", config));
		const originalFetch = globalThis.fetch;
		globalThis.fetch = async (input) => {
			const url = String(input);
			if (url === "https://oauth2.googleapis.com/token")
				return Response.json({ access_token: "synthetic-access" });
			if (url === "https://oauth2.googleapis.com/revoke")
				return new Response("", { status: 200 });
			if (url.includes("fields=id%2Cname%2CmimeType%2Csize"))
				return Response.json({ name: "note.txt", mimeType: "text/plain" });
			if (url.includes("alt=media")) return new Response("A synthetic file.");
			return Response.json({
				files: [{ id: "abc", name: "note.txt", mimeType: "text/plain" }],
			});
		};
		try {
			const listed = await googleRead(db, key, "drive", config);
			assert.equal(listed.data.files[0].name, "note.txt");
			const imported = await googleRead(db, key, "drive", config, "abc");
			assert.equal(imported.bytes?.toString(), "A synthetic file.");
			await assert.rejects(googleRead(db, key, "drive", config, "../unsafe"));
			await disconnectGoogle(db, key, "drive", config);
			await assert.rejects(googleRead(db, key, "drive", config));
		} finally {
			globalThis.fetch = originalFetch;
		}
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
