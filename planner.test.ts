import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { readFile, mkdir } from "node:fs/promises";
import { TOTP } from "otpauth";
import axe from "axe-core";
import { serve, googleRedirect } from "./server.ts";
import { hash } from "./db.ts";
import { emailReady } from "./security.ts";
type App = Awaited<ReturnType<typeof serve>>;
function client(app: App) {
	let cookie = "";
	return async (action: string, data: object = {}, expected = 200) => {
		const r = await fetch(app.url + "/api", {
			method: "POST",
			headers: { origin: app.url, cookie, "content-type": "application/json" },
			body: JSON.stringify({ action, ...data }),
		});
		const v = await r.json();
		assert.equal(r.status, expected, action + " " + (v.error || ""));
		cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		return v;
	};
}
test("Provider configuration stays bound to the deployment origin", () => {
	const prev = process.env.GOOGLE_REDIRECT_URI;
	try {
		delete process.env.GOOGLE_REDIRECT_URI;
		const host = "demo.example.org",
			redirect = googleRedirect(host);
		assert.equal(
			redirect,
			"https://demo.example.org/api/oauth/google/callback",
		);
		process.env.GOOGLE_REDIRECT_URI = redirect;
		assert.throws(() => googleRedirect("other.example.org"), /unavailable/);
		assert.equal(emailReady(true, "https://other.example.org"), false);
	} finally {
		if (prev) process.env.GOOGLE_REDIRECT_URI = prev;
		else delete process.env.GOOGLE_REDIRECT_URI;
	}
});
test("Recovery key rotation, hashed storage, expiration, second factor and single use", async (t) => {
	process.env.RECALL_FACTOR_KEY = randomBytes(32).toString("base64");
	const app = await serve(0, "memory://");
	t.after(app.close);
	const call = client(app),
		email = randomUUID() + "@example.org",
		password = randomUUID();
	await call("signup", { email, password });
	await call("recoveryKey", { password: randomUUID() }, 400);
	const issue = async () => (await call("recoveryKey", { password })).ticket;
	const old = await issue(),
		second = await issue(),
		reset = (ticket: string, expected = 400, code = "") =>
			call(
				"redeemKey",
				{ ticket, email, password: randomUUID(), code },
				expected,
			);
	await reset(old);
	const rows = await app.db.query<{ digest: string }>(
		"select digest from mail_codes",
	);
	assert.ok(rows.rows.length === 1 && rows.rows[0].digest === hash(second));
	await app.db.exec("update mail_codes set expires=now()-interval '1 second'");
	await reset(second);
	const ticket = await issue();
	const secret = new TOTP().secret.base32;
	const { seal } = await import("./google-oauth.ts");
	const { factorKey } = await import("./db.ts");
	const uid = (await app.db.query<{ id: string }>("select id from users"))
		.rows[0].id;
	await app.db.query("update users set factor=$1", [
		seal(secret, factorKey(uid)),
	]);
	await reset(ticket, 401);
	await reset(ticket, 200, new TOTP({ secret }).generate());
	await reset(ticket);
	assert.equal((await call("state")).email, "");
});
test("Reader bookmarks stay private, scoped and recoverable through backups", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const call = client(app);
	await call("signup", {
		email: randomUUID() + "@example.org",
		password: randomUUID(),
	});
	const { items } = await call("ingest", {
		title: "Memo",
		text: "Cobalt is on page one.",
	});
	const id = items[0].id;
	await call("bookmark", { id, ordinal: 44 }, 400);
	const saved = await call("bookmark", { id, ordinal: 0 });
	assert.equal(saved.items[0].body.bookmark, 0);
	const col = await call("add", {
		kind: "collection",
		title: "Article",
		body: JSON.stringify([id]),
	});
	const share = await call("share", { id: col.items[0].id });
	assert.doesNotMatch(
		await (await fetch(app.url + share.path)).text(),
		/bookmark/i,
	);
	await call("switch", { workspace: "Elsewhere" });
	await call("bookmark", { id, ordinal: 0 }, 400);
	const bad = structuredClone(saved.items);
	bad[0].body.bookmark = 2;
	await call("restore", { version: 2, items: bad }, 400);
	const restored = await call("restore", { version: 2, items: saved.items });
	assert.equal(restored.items[0].body.bookmark, 0);
	const cleared = await call("bookmark", {
		id: restored.items[0].id,
		ordinal: null,
	});
	assert.equal(cleared.items[0].body.bookmark, null);
});
test("Plan a week, export calendar, focus, resume reading and recover without email", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const b = await chromium.launch({ channel: "chrome" });
	t.after(() => b.close());
	const p = await b.newPage({
		viewport: { width: 1440, height: 900 },
		reducedMotion: "reduce",
	});
	p.setDefaultTimeout(8000);
	const errors: string[] = [];
	p.on("pageerror", (err) => errors.push(err.message));
	const act = (k: string) =>
			p
				.locator("[data-do=" + k + "]:visible")
				.first()
				.click(),
		nav = (k: string) => p.click(".rail [data-go=" + k + "]");
	const shot = async (name: string) => {
		if (process.env.AUDIT_SHOTS) {
			await mkdir("Screenshots/Audit", { recursive: true });
			await p.screenshot({
				path: "Screenshots/Audit/" + name + ".png",
				fullPage: true,
			});
		}
	};
	const email = "maya." + randomUUID() + "@example.org",
		password = randomUUID();
	await p.goto(app.url);
	await p.fill("[name=email]", email);
	await p.fill("[name=password]", password);
	await p.click(".auth .primary");
	await act("sample");
	await p.fill("#filter", "northern route");
	await act("saveSearch");
	await p.fill("dialog [name=title]", "Field research");
	await p.click("[data-action=storeSearch] .primary");
	await p.waitForSelector("[data-do=loadSearch]");
	assert.ok(
		!(await p.evaluate(() =>
			/Field research|northern route/.test(JSON.stringify(localStorage)),
		)),
	);
	await p.reload();
	await act("loadSearch");
	await p.waitForSelector("#results mark");
	assert.equal(await p.inputValue("#filter"), "northern route");
	p.once("dialog", (d) => d.accept());
	await act("removeSearch");
	await p.waitForSelector("[data-do=loadSearch]", { state: "detached" });
	await act("clearFilters");
	await nav("Collections");
	await p.click("main [data-do=create]");
	await p.fill("dialog [name=title]", "Hidden field notes");
	await p.locator("dialog [name=ids]").first().check();
	await p.click("dialog .primary");
	p.once("dialog", (d) => d.accept());
	await act("share");
	await act("previewShare");
	await p.waitForSelector("#sharePreview .previewCard img");
	assert.doesNotMatch(
		await p.innerText("#sharePreview"),
		/Hidden field notes|Alpine|route/,
	);
	p.once("dialog", (d) => d.accept());
	await p.click("dialog [data-do=revoke]");
	await p.waitForSelector("dialog", { state: "hidden" });
	await nav("Library");
	await p.click(".doc .link");
	await act("bookmark");
	await p.waitForSelector('[data-do=bookmark]:has-text("Bookmarked")');
	await act("close");
	await nav("Today");
	await p.reload();
	await act("resumeRead");
	await p.waitForSelector("#passage-0.passage");
	await act("close");
	await nav("Planner");
	const date = await p
		.locator(".weekDays button")
		.nth(2)
		.getAttribute("data-id");
	await p.locator(".weekDays button").nth(2).click();
	await act("scheduleTask");
	assert.equal(await p.inputValue("dialog input[name=body]"), date);
	await p.fill(
		"dialog [name=title]",
		"Review alpine field notes, revise charts; " + "測試".repeat(9),
	);
	await p.click("dialog .primary");
	await p.waitForSelector(".agenda .task");
	const dl = p.waitForEvent("download");
	p.once("dialog", (d) => d.accept());
	await act("calendarFile");
	const data = await readFile(await (await dl).path(), "utf8");
	assert.ok(data.includes("DTSTART;VALUE=DATE:" + date!.replaceAll("-", "")));
	assert.ok(data.split("\r\n").every((x) => Buffer.byteLength(x) <= 75));
	assert.ok(data.replaceAll("\r\n ", "").includes("notes\\, revise charts\\;"));
	await p.click("[data-do=week][data-id='1']");
	assert.equal(await p.locator(".agenda .task").count(), 0);
	await p.click("[data-do=week][data-id='-1']");
	await p.locator(".weekDays button").nth(2).click();
	await p.click("[data-do=duration][data-id='15']");
	await act("startTime");
	await p.waitForFunction(() =>
		document.querySelector("#timeLeft")?.textContent?.startsWith("14:"),
	);
	await act("startTime");
	assert.equal(await p.innerText("[data-do=startTime]"), "Resume");
	await act("resetTime");
	assert.equal(await p.innerText("#timeLeft"), "15:00");
	await p.evaluate(axe.source);
	const violations = await p.evaluate(async () =>
		(
			await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })
		).violations.map((v) => v.id),
	);
	assert.deepEqual(violations, []);
	assert.ok(
		await p
			.locator("[data-do=scheduleTask]")
			.evaluate(
				(n) =>
					getComputedStyle(n).color !== getComputedStyle(n).backgroundColor,
			),
	);
	await shot("Planner");
	for (const width of [320, 360, 390, 768, 1024, 1440]) {
		await p.setViewportSize({ width, height: 844 });
		assert.ok(
			await p.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		if (width === 390) {
			const height = await p.evaluate(
				() => document.documentElement.scrollHeight,
			);
			await p.setViewportSize({ width, height });
			await shot("Planner-mobile");
		}
	}
	await nav("Settings");
	await act("security");
	await p.waitForSelector("[data-action=recoveryKey]");
	await p.fill("[data-action=recoveryKey] [name=password]", password);
	await p.click("[data-action=recoveryKey] .primary");
	const ticket = await p.innerText("code.recoveryKey");
	await act("close");
	await act("logout");
	await act("forgot");
	await act("useTicket");
	const next = randomUUID();
	await p.fill("dialog [name=email]", email);
	await p.fill("dialog [name=ticket]", ticket);
	await p.fill("dialog [name=password]", next);
	await p.click("dialog .primary");
	await p.waitForSelector("#modalTitle:has-text('Security updated')");
	await act("close");
	await p.fill(".auth [name=email]", email);
	await p.fill(".auth [name=password]", next);
	await p.click(".auth .primary");
	await p.waitForSelector(".banner");
	assert.equal(await p.locator("[data-do=resumeRead]").count(), 1);
	await nav("Library");
	await p.fill("#filter", "northern");
	await act("saveSearch");
	await p.fill("dialog [name=title]", "Fieldwork");
	await p.click("[data-action=storeSearch] .primary");
	await p.waitForSelector("[data-do=loadSearch]");
	await p.evaluate(() => localStorage.setItem("searches:unrelated", "other"));
	await nav("Settings");
	await p.fill("[data-action=purge] [name=email]", email);
	p.once("dialog", (d) => d.accept());
	await p.click("[data-action=purge] button");
	await p.waitForSelector(".auth");
	assert.deepEqual(
		await p.evaluate(() =>
			Object.keys(localStorage).filter((k) => k.startsWith("searches:")),
		),
		["searches:unrelated"],
	);
	assert.deepEqual(errors, []);
});
