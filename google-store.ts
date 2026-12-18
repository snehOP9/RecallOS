import type { Transaction } from "@electric-sql/pglite";
import { hash, session, Fault } from "./db.ts";
import {
	newOAuthState,
	googleAuthorizationUrl,
	seal,
	unseal,
	exchangeGoogleCode,
	type GoogleService,
} from "./google-oauth.ts";

type DB = { transaction<T>(fn: (t: Transaction) => Promise<T>): Promise<T> };
type Config = {
	clientId: string;
	clientSecret: string;
	encryptionKey: string;
	redirect: string;
};

export async function startGoogle(
	db: DB,
	key: string,
	service: GoogleService,
	config: Config,
) {
	const { state, verifier, challenge } = newOAuthState();
	await db.transaction(async (t) => {
		const s = await session(t, key);
		if (!s) throw new Fault(401, "Sign in again.");
		await t.query("delete from google_states where expires < now()");
		await t.query(
			"insert into google_states (state_hash,session_hash,space,service,verifier,expires) values ($1,$2,$3,$4,$5,now()+interval '10 minutes')",
			[
				hash(state),
				hash(key),
				s.space,
				service,
				seal(verifier, config.encryptionKey),
			],
		);
	});
	return googleAuthorizationUrl(
		config.clientId,
		config.redirect,
		service,
		state,
		challenge,
	);
}

export async function finishGoogle(
	db: DB,
	state: string,
	code: string,
	config: Config,
	fetcher = fetch,
) {
	if (!/^[A-Za-z0-9_-]{43}$/.test(state) || code.length > 4096 || !code)
		throw new Fault(400, "Invalid authorization response.");
	const pending = await db.transaction(
		async (t) =>
			(
				await t.query<{
					session_hash: string;
					space: string;
					service: GoogleService;
					verifier: string;
				}>(
					"delete from google_states where state_hash=$1 and expires>now() returning session_hash,space,service,verifier",
					[hash(state)],
				)
			).rows[0],
	);
	if (!pending) throw new Fault(400, "Authorization expired or already used.");
	const tokens = await exchangeGoogleCode(
		{
			clientId: config.clientId,
			clientSecret: config.clientSecret,
			redirect: config.redirect,
			code,
			verifier: unseal(pending.verifier, config.encryptionKey),
			service: pending.service,
		},
		fetcher,
	);
	await db.transaction(async (t) => {
		const active = (
			await t.query<{ uid: string }>(
				"select uid from sessions where token=$1 and space=$2 and expires>now()",
				[pending.session_hash, pending.space],
			)
		).rows[0];
		if (!active) throw new Fault(401, "Session expired.");
		await t.query(
			"insert into google_connections (space,service,refresh_token) values ($1,$2,$3) on conflict (space,service) do update set refresh_token=excluded.refresh_token",
			[
				pending.space,
				pending.service,
				seal(tokens.refreshToken, config.encryptionKey),
			],
		);
	});
	return pending.service;
}
