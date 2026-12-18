import { PGlite, type Transaction } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { readFileSync } from "node:fs";
import pg from "pg";
import {
	randomBytes,
	createHash,
	scryptSync,
	timingSafeEqual,
} from "node:crypto";
export class Fault extends Error {
	code: number;
	constructor(code: number, message: string) {
		super(message);
		this.code = code;
	}
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export async function open(path: string) {
	if (path === "neon") {
		const pool = new pg.Pool({
			connectionString: process.env.DATABASE_URL,
			max: 4,
		});
		return {
			transaction: async (fn: (t: Transaction) => Promise<any>) => {
				const client = await pool.connect();
				try {
					await client.query("begin");
					const t = {
						query: (sql: string, params?: unknown[]) =>
							client.query(sql, params),
						exec: (sql: string) => client.query(sql),
					} as unknown as Transaction;
					const value = await fn(t);
					await client.query("commit");
					return value;
				} catch (error) {
					await client.query("rollback");
					throw error;
				} finally {
					client.release();
				}
			},
			close: () => pool.end(),
			exec: (sql: string) => pool.query(sql),
			query: (sql: string, params?: unknown[]) => pool.query(sql, params),
		} as unknown as PGlite;
	}
	const db = new PGlite(path, { extensions: { vector } });
	await db.exec(readFileSync("schema.sql", "utf8").replace(/^\uFEFF/, ""));
	return db;
}
export async function auth(
	t: Transaction,
	email: string,
	password: string,
	signup: boolean,
) {
	const [user] = (
		await t.query<{ id: string; digest: string }>(
			"select id,digest from users where email=$1",
			[email],
		)
	).rows;
	const salt = user?.digest.split(".")[0] ?? randomBytes(16).toString("hex");
	const digest =
		salt +
		"." +
		scryptSync(password, salt, 64, { N: 32768, maxmem: 67108864 }).toString(
			"hex",
		);
	if (
		signup
			? user
			: !user || !timingSafeEqual(Buffer.from(user.digest), Buffer.from(digest))
	)
		throw new Fault(401, "Unable to authenticate with those details.");
	const uid =
		user?.id ??
		(
			await t.query<{ id: string }>(
				"insert into users(email,digest) values($1,$2) returning id",
				[email, digest],
			)
		).rows[0].id;
	const space = await workspace(t, uid, "Personal");
	const key = randomBytes(32).toString("hex");
	await t.query("insert into sessions(token,uid,space) values($1,$2,$3)", [
		hash(key),
		uid,
		space,
	]);
	return key;
}
export async function workspace(t: Transaction, uid: string, name: string) {
	return (
		await t.query<{ id: string }>(
			"insert into spaces(owner,name) values($1,$2) on conflict(owner,name) do update set name=excluded.name returning id",
			[uid, name],
		)
	).rows[0].id;
}
export async function scope(t: Transaction, space: string) {
	await t.query("select set_config('app.space',$1,true)", [space]);
	await t.exec("set local role archive_client");
}
export async function session(t: Transaction, key: string) {
	return (
		await t.query<{ uid: string; email: string; space: string; name: string }>(
			"select uid,email,space,name from sessions join users on uid=users.id join spaces on space=spaces.id and owner=uid where token=$1 and expires>now()",
			[hash(key)],
		)
	).rows[0];
}
