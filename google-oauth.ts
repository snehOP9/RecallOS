import {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
} from "node:crypto";

export const googleScopes = {
	drive: "https://www.googleapis.com/auth/drive.readonly",
	calendar: "https://www.googleapis.com/auth/calendar.readonly",
} as const;
export type GoogleService = keyof typeof googleScopes;

export function newOAuthState() {
	const state = randomBytes(32).toString("base64url");
	const verifier = randomBytes(32).toString("base64url");
	return {
		state,
		verifier,
		challenge: createHash("sha256").update(verifier).digest("base64url"),
	};
}
export function googleAuthorizationUrl(
	clientId: string,
	redirect: string,
	service: GoogleService,
	state: string,
	challenge: string,
) {
	const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
	u.search = new URLSearchParams({
		client_id: clientId,
		redirect_uri: redirect,
		response_type: "code",
		scope: googleScopes[service],
		state,
		code_challenge: challenge,
		code_challenge_method: "S256",
		access_type: "offline",
		prompt: "consent",
	}).toString();
	return u.toString();
}
function keyFrom(secret: string) {
	const key = Buffer.from(secret, "base64");
	if (key.length !== 32) throw new Error("Invalid encryption key");
	return key;
}
export function seal(value: string, secret: string) {
	const iv = randomBytes(12),
		cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
	const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
	return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function unseal(value: string, secret: string) {
	const bytes = Buffer.from(value, "base64");
	if (bytes.length < 29) throw new Error("Invalid encrypted data");
	const decipher = createDecipheriv(
		"aes-256-gcm",
		keyFrom(secret),
		bytes.subarray(0, 12),
	);
	decipher.setAuthTag(bytes.subarray(12, 28));
	return Buffer.concat([
		decipher.update(bytes.subarray(28)),
		decipher.final(),
	]).toString("utf8");
}

type TokenResponse = {
	access_token?: string;
	refresh_token?: string;
	scope?: string;
	expires_in?: number;
};
export async function exchangeGoogleCode(
	input: {
		clientId: string;
		clientSecret: string;
		redirect: string;
		code: string;
		verifier: string;
		service: GoogleService;
	},
	fetcher = fetch,
) {
	const body = new URLSearchParams({
		client_id: input.clientId,
		client_secret: input.clientSecret,
		redirect_uri: input.redirect,
		code: input.code,
		code_verifier: input.verifier,
		grant_type: "authorization_code",
	});
	const response = await fetcher("https://oauth2.googleapis.com/token", {
		method: "POST",
		body,
		signal: AbortSignal.timeout(10000),
	});
	if (!response.ok) throw new Error("Google authorization failed");
	const data = (await response.json()) as TokenResponse;
	if (
		!data.access_token ||
		!data.refresh_token ||
		!data.scope?.split(" ").includes(googleScopes[input.service]) ||
		!data.expires_in ||
		data.expires_in > 86400
	)
		throw new Error("Google did not grant the requested access");
	return {
		accessToken: data.access_token,
		refreshToken: data.refresh_token,
		expiresIn: data.expires_in,
	};
}
