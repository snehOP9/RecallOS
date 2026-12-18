import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import {
	newOAuthState,
	googleAuthorizationUrl,
	googleScopes,
	seal,
	unseal,
	exchangeGoogleCode,
} from "./google-oauth.ts";

test("Google OAuth uses random state, PKCE, and only the selected read-only scope", () => {
	const a = newOAuthState(),
		b = newOAuthState();
	assert.notEqual(a.state, b.state);
	assert.equal(
		a.challenge,
		createHash("sha256").update(a.verifier).digest("base64url"),
	);
	const u = new URL(
		googleAuthorizationUrl(
			"client",
			"https://example.com/callback",
			"drive",
			a.state,
			a.challenge,
		),
	);
	assert.equal(u.searchParams.get("scope"), googleScopes.drive);
	assert.equal(u.searchParams.get("state"), a.state);
	assert.equal(u.searchParams.get("code_challenge_method"), "S256");
	assert.equal(
		u.searchParams.get("redirect_uri"),
		"https://example.com/callback",
	);
});

test("Google token exchange checks granted scope and does not accept a denied permission", async () => {
	const args = {
		clientId: "test",
		clientSecret: "synthetic",
		redirect: "https://example.com/callback",
		code: "code",
		verifier: "verifier",
		service: "drive" as const,
	};
	const ok = async () =>
		new Response(
			JSON.stringify({
				access_token: "fake",
				refresh_token: "fake-refresh",
				scope: googleScopes.drive,
				expires_in: 3600,
			}),
			{ status: 200 },
		);
	assert.equal(
		(await exchangeGoogleCode(args, ok)).refreshToken,
		"fake-refresh",
	);
	const denied = async () =>
		new Response(
			JSON.stringify({
				access_token: "fake",
				refresh_token: "fake-refresh",
				scope: googleScopes.calendar,
				expires_in: 3600,
			}),
			{ status: 200 },
		);
	await assert.rejects(exchangeGoogleCode(args, denied));
	await assert.rejects(
		exchangeGoogleCode(args, async () => new Response("", { status: 400 })),
	);
});
test("OAuth tokens are encrypted with random nonces and authenticated", () => {
	const key = randomBytes(32).toString("base64");
	const a = seal("synthetic token", key),
		b = seal("synthetic token", key);
	assert.notEqual(a, b);
	assert.equal(unseal(a, key), "synthetic token");
	const altered = Buffer.from(a, "base64");
	altered[altered.length - 1] ^= 1;
	assert.throws(() => unseal(altered.toString("base64"), key));
	assert.throws(() => unseal(a, randomBytes(32).toString("base64")));
});
