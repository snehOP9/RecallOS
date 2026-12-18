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

async function connected(db: DB, key: string, service: GoogleService) {
	return db.transaction(async (t) => {
		const s = await session(t, key);
		if (!s) throw new Fault(401, "Sign in again.");
		const row = (
			await t.query<{ refresh_token: string }>(
				"select refresh_token from google_connections where space=$1 and service=$2",
				[s.space, service],
			)
		).rows[0];
		if (!row) throw new Fault(400, "Connect Google first.");
		return { space: s.space, encrypted: row.refresh_token };
	});
}

export async function googleRead(
	db: DB,
	key: string,
	service: GoogleService,
	config: Config,
	fileId?: string,
) {
	const conn = await connected(db, key, service);
	const refreshToken = unseal(conn.encrypted, config.encryptionKey);
	const refresh = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		body: new URLSearchParams({
			client_id: config.clientId,
			client_secret: config.clientSecret,
			refresh_token: refreshToken,
			grant_type: "refresh_token",
		}),
		signal: AbortSignal.timeout(10000),
	});
	if (!refresh.ok)
		throw new Fault(400, "Google connection expired. Reconnect to continue.");
	const token = ((await refresh.json()) as { access_token?: string })
		.access_token;
	if (!token) throw new Fault(502, "Google did not return an access token.");
	let endpoint: URL;
	if (service === "calendar") {
		endpoint = new URL(
			"https://www.googleapis.com/calendar/v3/calendars/primary/events",
		);
		endpoint.search = new URLSearchParams({
			singleEvents: "true",
			orderBy: "startTime",
			timeMin: new Date().toISOString(),
			maxResults: "30",
			fields: "items(id,summary,start,end,htmlLink)",
		}).toString();
	} else {
		endpoint = new URL("https://www.googleapis.com/drive/v3/files");
		endpoint.search = new URLSearchParams({
			pageSize: "50",
			q: "trashed = false",
			fields: "files(id,name,mimeType,size,modifiedTime)",
		}).toString();
		if (fileId) {
			if (!/^[\w-]{1,200}$/.test(fileId))
				throw new Fault(400, "Invalid file ID.");
			endpoint = new URL("https://www.googleapis.com/drive/v3/files/" + fileId);
			endpoint.searchParams.set("fields", "id,name,mimeType,size");
		}
	}
	const read = async (url: URL) => {
		const r = await fetch(url, {
			headers: { Authorization: "Bearer " + token },
			signal: AbortSignal.timeout(15000),
		});
		if (!r.ok) throw new Fault(502, "Unable to read Google data.");
		const length = Number(r.headers.get("content-length") || 0);
		if (length > 3145728) throw new Fault(400, "File exceeds 3 MiB.");
		const reader = r.body?.getReader();
		if (!reader) throw new Fault(502, "Empty Google response.");
		const parts: Uint8Array[] = [];
		let size = 0;
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > 3145728) {
				await reader.cancel();
				throw new Fault(400, "File exceeds 3 MiB.");
			}
			parts.push(value);
		}
		return Buffer.concat(parts);
	};
	const data = JSON.parse((await read(endpoint)).toString("utf8"));
	if (!fileId) return { data, space: conn.space };
	let name = String(data.name || "").slice(0, 240);
	let fileUrl: URL;
	if (data.mimeType === "application/vnd.google-apps.document") {
		name += ".txt";
		fileUrl = new URL(
			"https://www.googleapis.com/drive/v3/files/" + fileId + "/export",
		);
		fileUrl.searchParams.set("mimeType", "text/plain");
	} else {
		if (!/\.(txt|md|csv|pdf|docx)$/i.test(name))
			throw new Fault(400, "Unsupported Drive file type.");
		fileUrl = new URL("https://www.googleapis.com/drive/v3/files/" + fileId);
		fileUrl.searchParams.set("alt", "media");
	}
	return { name, bytes: await read(fileUrl), space: conn.space };
}

export async function disconnectGoogle(
	db: DB,
	key: string,
	service: GoogleService,
	config: Config,
) {
	const conn = await connected(db, key, service);
	const token = unseal(conn.encrypted, config.encryptionKey);
	const r = await fetch("https://oauth2.googleapis.com/revoke", {
		method: "POST",
		body: new URLSearchParams({ token }),
		signal: AbortSignal.timeout(10000),
	});
	if (!r.ok && r.status !== 400)
		throw new Fault(502, "Google revocation failed. Try again.");
	await db.transaction(async (t) => {
		const s = await session(t, key);
		if (!s || s.space !== conn.space) throw new Fault(401, "Session changed.");
		await t.query(
			"delete from google_connections where space=$1 and service=$2",
			[conn.space, service],
		);
	});
}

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
