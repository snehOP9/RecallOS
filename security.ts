import { seal } from "./google-oauth.ts";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { TOTP, Secret } from "otpauth";
import { z } from "zod";
import {
	session,
	hash,
	passwordHash,
	Fault,
	checkFactor,
	factorKey,
	type open,
} from "./db.ts";
const pass = z.string().min(12).max(128),
	code = z.string().max(64).default(""),
	token = z.string().regex(/^[a-f0-9]{64}$/);
export function emailReady(hosted: boolean, origin: string) {
	return Boolean(
		(!hosted && process.env.RECALL_TEST_MAIL === "yes") ||
			(process.env.RESEND_API_KEY &&
				process.env.RECALL_FROM &&
				process.env.RECALL_ORIGIN === origin),
	);
}
export const security = z.discriminatedUnion("action", [
	z.strictObject({
		action: z.literal("forgot"),
		email: z.email().max(254).toLowerCase(),
	}),
	z.strictObject({ action: z.literal("verify") }),
	z.strictObject({ action: z.literal("recoveryKey"), password: pass, code }),
	z.strictObject({
		action: z.literal("redeemKey"),
		email: z.email().max(254).toLowerCase(),
		ticket: z
			.string()
			.trim()
			.regex(/^[a-f0-9]{48}$/),
		password: pass,
		code,
	}),
	z.strictObject({ action: z.literal("reset"), token, password: pass, code }),
	z.strictObject({ action: z.literal("confirmEmail"), token }),
	z.strictObject({ action: z.literal("security") }),
	z.strictObject({ action: z.literal("signOthers") }),
	z.strictObject({
		action: z.literal("password"),
		password: pass,
		next: pass,
		code,
	}),
	z.strictObject({
		action: z.literal("factor"),
		password: pass,
		secret: z
			.string()
			.regex(/^[A-Z2-7]{32}$/)
			.optional(),
		code,
	}),
]);
export const mailbox = new Map<string, string>();
export async function account(
	db: Awaited<ReturnType<typeof open>>,
	p: z.infer<typeof security>,
	key: string,
	hosted: boolean,
	origin: string,
) {
	const result = await db.transaction(async (t) => {
		const s = await session(t, key);
		if (p.action === "redeemKey") {
			const [owner] = (
				await t.query<{ uid: string }>(
					"select u.id as uid from users u join mail_codes m on m.uid=u.id where u.email=$1 and m.digest=$2 and m.purpose='offlineReset' and m.expires>now() for update of u,m",
					[p.email, hash(p.ticket)],
				)
			).rows;
			if (!owner)
				throw new Fault(
					400,
					"Check the email and recovery key. The key may be expired or used.",
				);
			await checkFactor(t, owner.uid, p.code);
			await t.query("update users set digest=$1 where id=$2", [
				passwordHash(p.password),
				owner.uid,
			]);
			await t.query("delete from sessions where uid=$1", [owner.uid]);
			await t.query("delete from mail_codes where uid=$1", [owner.uid]);
			return { ok: true };
		}
		if (p.action === "reset" || p.action === "confirmEmail") {
			const [c] = (
				await t.query<{ uid: string }>(
					"delete from mail_codes where digest=$1 and purpose=$2 and expires>now() returning uid",
					[hash(p.token), p.action],
				)
			).rows;
			if (!c)
				throw new Fault(
					400,
					"Link expired, invalid or already used. Request another link.",
				);
			if (p.action === "reset") {
				await checkFactor(t, c.uid, p.code);
				await t.query("update users set digest=$1 where id=$2", [
					passwordHash(p.password),
					c.uid,
				]);
				await t.query("delete from sessions where uid=$1", [c.uid]);
				await t.query("delete from mail_codes where uid=$1", [c.uid]);
			} else
				await t.query("update users set verified=true where id=$1", [c.uid]);
			return { ok: true };
		}
		if (p.action === "forgot" || p.action === "verify") {
			if (p.action === "verify" && !s) throw new Fault(401, "Sign in again.");
			if (!emailReady(hosted, origin))
				throw new Fault(
					503,
					"Email is unavailable. Use a previously saved password recovery key.",
				);
			const address = p.action === "forgot" ? p.email : s.email;
			const purpose = p.action === "forgot" ? "reset" : "confirmEmail";
			const raw = randomBytes(32).toString("hex");
			const r = await t.query(
				"insert into mail_codes(digest,uid,purpose) select $1,id,$2 from users where email=$3 and (verified or $2='confirmEmail') on conflict(uid,purpose) do update set digest=excluded.digest,expires=excluded.expires returning uid",
				[hash(raw), purpose, address],
			);
			return {
				address,
				link: origin + "/#" + purpose + "=" + raw,
				send: !!r.rows.length,
			};
		}
		if (!s) throw new Fault(401, "Sign in again.");
		const [u] = (
			await t.query<{ verified: boolean; factor: string; digest: string }>(
				"select verified,factor,digest from users where id=$1 for update",
				[s.uid],
			)
		).rows;
		if (p.action === "security")
			return {
				verified: u.verified,
				mailReady: emailReady(hosted, origin),
				ticketExpiry:
					(
						await t.query<{ expires: Date }>(
							"select expires from mail_codes where uid=$1 and purpose='offlineReset' and expires>now()",
							[s.uid],
						)
					).rows[0]?.expires || null,
				enabled: !!u.factor,
				sessions: (
					await t.query(
						"select expires, token=$2 as current from sessions where uid=$1 and expires>now()",
						[s.uid, hash(key)],
					)
				).rows,
			};
		if (p.action === "signOthers") {
			await t.query("delete from sessions where uid=$1 and token<>$2", [
				s.uid,
				hash(key),
			]);
			return { ok: true };
		}
		if (
			!timingSafeEqual(
				Buffer.from(passwordHash(p.password, u.digest.split(".")[0])),
				Buffer.from(u.digest),
			)
		)
			throw new Fault(400, "Check your current password.");
		if (p.action === "recoveryKey") {
			await checkFactor(t, s.uid, p.code);
			const ticket = randomBytes(24).toString("hex");
			const [stored] = (
				await t.query<{ expires: Date }>(
					"insert into mail_codes(digest,uid,purpose,expires) values($1,$2,'offlineReset',now()+interval '365 days') on conflict(uid,purpose) do update set digest=excluded.digest,expires=excluded.expires returning expires",
					[hash(ticket), s.uid],
				)
			).rows;
			return { ticket, ticketExpiry: stored.expires };
		}
		let recovery: string | undefined;
		if (p.action === "password") {
			await checkFactor(t, s.uid, p.code);
			await t.query("update users set digest=$1 where id=$2", [
				passwordHash(p.next),
				s.uid,
			]);
		} else if (u.factor) {
			await checkFactor(t, s.uid, p.code);
			await t.query(
				"update users set factor=null,recovery=null,last_step=null where id=$1",
				[s.uid],
			);
		} else {
			const encryptionKey = factorKey(s.uid);
			if (!p.secret) return { secret: new Secret({ size: 20 }).base32 };
			if (
				new TOTP({ secret: p.secret }).validate({
					token: p.code,
					window: 0,
				}) !== 0
			)
				throw new Fault(400, "Check your authenticator code.");
			recovery = randomBytes(16).toString("hex");
			await t.query(
				"update users set factor=$1,recovery=$2,last_step=null where id=$3",
				[seal(p.secret, encryptionKey), hash(recovery), s.uid],
			);
		}
		await t.query("delete from sessions where uid=$1", [s.uid]);
		await t.query("delete from mail_codes where uid=$1", [s.uid]);
		return { ok: true, recovery };
	});
	if (!result.link) return result;
	if (!hosted && process.env.RECALL_TEST_MAIL === "yes") {
		if (result.send) mailbox.set(result.address, result.link);
		return { ok: true };
	}
	const { RESEND_API_KEY, RECALL_FROM, RECALL_ORIGIN } = process.env;
	if (!RESEND_API_KEY || !RECALL_FROM || RECALL_ORIGIN !== origin)
		throw new Fault(
			503,
			"Email delivery is unavailable. Contact the site operator.",
		);
	if (result.send) {
		const r = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: "Bearer " + RESEND_API_KEY,
			},
			body: JSON.stringify({
				from: RECALL_FROM,
				to: [result.address],
				subject: "RecallOS account request",
				text:
					"Open this link within 20 minutes to " +
					(p.action === "forgot"
						? "reset your password"
						: "verify your email") +
					". Ignore it if you didn't request this.\n" +
					result.link,
			}),
			signal: AbortSignal.timeout(10000),
		});
		if (!r.ok && p.action === "verify")
			throw new Fault(503, "Delivery failed. Try again later.");
	}
	return { ok: true };
}
