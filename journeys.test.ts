import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { readFile, mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { serve } from "./server.ts";
import { due } from "./extras.ts";
test("FT07 local deadlines in India, UTC and US daylight saving boundaries", () => {
	for (const [date, zone, expected] of [
		["2026-12-18T20:00:00Z", "Asia/Kolkata", "2026-12-19"],
		["2026-12-18T20:00:00Z", "UTC", "2026-12-18"],
		["2026-03-08T04:15:00Z", "America/New_York", "2026-03-07"],
		["2026-11-01T06:15:00Z", "America/New_York", "2026-11-01"],
	])
		assert.equal(
			due("Send report by today", "", new Date(date), zone),
			expected,
		);
	assert.equal(due("Send by 2026-02-31", ""), "");
});
test("AU03 FT03 CP01 CP03 migration, stale writes, broken imports, compressed backups, source cap and public metadata", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const email = randomUUID() + "@example.org",
		password = randomUUID();
	let cookie = "";
	async function call(
		action: string,
		data: object = {},
		status = 200,
		compress = false,
		revision = "",
	) {
		const raw = JSON.stringify({ action, ...data });
		const response = await fetch(app.url + "/api", {
			method: "POST",
			headers: {
				cookie,
				origin: app.url,
				"content-type": "application/json",
				...(compress ? { "x-recall-compression": "gzip" } : {}),
				...(revision ? { "x-recall-revision": revision } : {}),
			},
			body: compress ? gzipSync(raw) : raw,
		});
		const value = await response.json();
		assert.equal(response.status, status, action + " " + (value.error || ""));
		cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		return value;
	}
	const initial = await call("signup", { email, password });
	assert.match(
		(await call("signup", { email, password }, 401)).error,
		/try signing in/i,
	);
	assert.match(
		(await call("login", { email, password: randomUUID() }, 401)).error,
		/recovery/i,
	);
	const items = Array.from({ length: 100 }, (_, i) => ({
		id: randomUUID(),
		kind: "doc",
		title: "File " + i,
		body: {
			version: 1,
			chunks: [
				{ text: "Synthetic " + i + " " + "review ".repeat(6600), page: 1 },
			],
		},
	}));
	assert.ok(JSON.stringify(items).length > 4500000);
	const result = await call("restore", { version: 2, items }, 200, true);
	assert.equal(result.items.length, 100);
	assert.match(
		(
			await call(
				"ingest",
				{ title: "One too many", text: "Over capacity" },
				400,
			)
		).error,
		/100 sources/,
	);
	await call(
		"remove",
		{ id: result.items[0].id },
		409,
		false,
		initial.revision,
	);
	assert.equal((await call("state")).items.length, 100);
	const col = await call("add", {
		kind: "collection",
		title: "Private test",
		body: JSON.stringify([result.items[0].id]),
	});
	const link = await call("share", { id: col.items[0].id });
	const html = await (
		await fetch(app.url + link.path, { headers: { accept: "text/html" } })
	).text();
	assert.match(html, /og:image/);
	assert.doesNotMatch(
		html.split("<main")[0],
		/Private test|Synthetic|example.org/,
	);
	const entry = await (await fetch(app.url)).text();
	for (const key of [
		"description",
		"canonical",
		"og:title",
		"og:image",
		"twitter:card",
		"noscript",
	])
		assert.ok(entry.includes(key));
	assert.equal(
		(await fetch(app.url + "/cover.png")).headers.get("content-type"),
		"image/png",
	);
});
test("NV02–05 FT04–09 UI01–03 RS01–03 AX01–03 PF02 CP01–02 ON01–02 rendered journeys", async (t) => {
	const app = await serve(0, "memory://");
	const browser = await chromium.launch({ channel: "chrome" });
	t.after(async () => {
		await browser.close();
		await app.close();
	});
	const p = await browser.newPage({
		viewport: { width: 1440, height: 900 },
		reducedMotion: "reduce",
	});
	p.setDefaultTimeout(5500);
	const errors: string[] = [];
	p.on("pageerror", (e) => errors.push(e.message));
	p.on("console", (m) => {
		if (["warning", "error"].includes(m.type()))
			errors.push(m.text().slice(0, 100));
	});
	const at = (s: string) => p.locator(s).first(),
		click = (s: string) => at(s).click(),
		nav = (k: string) => click(".rail [data-go=" + k + "]"),
		act = (k: string) => click("[data-do=" + k + "]:visible");
	const shot = async (name: string) => {
		if (process.env.AUDIT_SHOTS) {
			await mkdir("Screenshots/Audit", { recursive: true });
			await p.mouse.move(1, 1);
			await p.screenshot({ path: "Screenshots/Audit/" + name + ".png" });
		}
	};
	const call = async (action: string, data: object = {}) => {
		const r = await p.request.post(app.url + "/api", {
			headers: { origin: app.url },
			data: { action, ...data },
		});
		assert.equal(r.status(), 200, action);
		return r.json();
	};
	await p.goto(app.url);
	await at(".auth").waitFor();
	for (const palette of ["ember", "glacier"]) {
		const ratio = await p.evaluate(() => {
			const el = document.querySelector("input")!;
			const style = getComputedStyle(el);
			const l = (c: string) =>
				c
					.match(/\d+/g)!
					.map(Number)
					.reduce((n, v, i) => {
						const s = v / 255;
						return (
							n +
							[0.2126, 0.7152, 0.0722][i] *
								(s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
						);
					}, 0);
			return (
				(l(style.borderTopColor) + 0.05) / (l(style.backgroundColor) + 0.05)
			);
		});
		console.log("Input contrast", palette, ratio);
		assert.ok(ratio >= 3);
		await act("theme");
		await p.waitForFunction(
			(name) =>
				document.documentElement.classList.contains("glacier") ===
				(name === "ember"),
			palette,
		);
	}
	await call("signup", {
		email: "maya." + randomUUID() + "@example.org",
		password: randomUUID(),
	});
	await p.reload();
	await nav("Ask");
	await at("[name=query]").fill("What is the route?");
	await click("[data-action=ask] .primary");
	assert.equal((await call("state")).items.length, 0);
	await act("sample");
	await at(".doc").waitFor();
	await shot("Library");
	assert.equal(
		await p.getByRole("button", { name: /Quick find Ctrl K/ }).count(),
		1,
	);
	assert.equal(
		await p.getByRole("button", { name: /Ember · Toggle theme/ }).count(),
		1,
	);
	await act("quickAsk");
	await click("[data-action=ask] .primary");
	await act("hit");
	await at("dialog .passage").waitFor();
	await shot("Citation");
	await act("close");
	await nav("Library");
	await p.keyboard.press("Control+k");
	await at("#commands").fill("northern route");
	assert.match(await at("#noTitles").innerText(), /No commands/);
	await p.keyboard.press("Enter");
	await at("#results mark").waitFor();
	assert.equal(await at("#filter").inputValue(), "northern route");
	await act("clearFilters");
	await click(".doc [data-do=organize]");
	await at("dialog [name=tags]").fill("geology, field");
	await click("dialog .primary");

	await p.waitForFunction(() =>
		document.querySelector("#tagFilter")?.textContent?.includes("geology"),
	);
	await p.selectOption("#tagFilter", "geology");
	assert.equal(await p.locator(".doc").count(), 1);
	await click(".doc [data-do=organize]");
	await act("revision");
	await at("[name=text]").fill("Version draft");
	await at(".savedState:has-text('protected')").waitFor();
	await act("close");
	await act("ingest");
	await click("[data-id=note]");
	assert.equal(await at("[name=text]").inputValue(), "");
	await click("dialog details summary");
	await click("[data-do=insertTemplate][data-id=Meeting]");
	assert.match(await at("[name=text]").inputValue(), /Attendees/);
	await at(".savedState:has-text('protected')").waitFor();
	await act("close");
	await click(".doc [data-do=organize]");
	await act("revision");
	await at(".savedState:has-text('Recovered')").waitFor();
	assert.equal(await at("[name=text]").inputValue(), "Version draft");
	await at("[name=text]").fill(
		"Our team chose a western route. The decision tree uses four labels. A deadline is due to weather.",
	);
	await click("dialog .primary");
	await p.waitForFunction(() => document.querySelectorAll(".doc").length === 2);
	await p.reload();
	await at(".doc").waitFor();
	await nav("Timeline");
	await click("[data-id=diff]");
	assert.match(await at(".diff").innerText(), /western/);
	await shot("Changes");
	await nav("Ask");
	await click(".chat .link");
	await act("hit");
	assert.match(await at("dialog").innerText(), /northern/i);
	await act("close");
	const doc = (await call("state")).items.find(
		(x: any) => x.kind === "doc" && x.body.version === 2,
	);
	for (const [tag, quote] of [
		["Decision", "western route"],
		["Insight", "four labels"],
	])
		await call("annotate", {
			id: doc.id,
			note: {
				id: randomUUID(),
				ordinal: 0,
				quote,
				tag,
				comment: "Check " + quote,
			},
		});
	await p.reload();
	await nav("Timeline");
	await click("[data-id=decisions]");
	assert.equal(
		await p
			.locator("#events [data-do=passage]:has-text('western route')")
			.count(),
		1,
	);
	assert.doesNotMatch(await at("#events").innerText(), /decision tree/i);
	await nav("Notebook");
	await at("#noteQuery").fill("western");
	for (const [action, n] of [
		["markdown", 1],
		["markdownAll", 2],
	] as const) {
		const dl = p.waitForEvent("download");
		await act(action);
		const file = await dl;
		assert.equal(
			(await readFile(await file.path(), "utf8")).match(/^## /gm)?.length,
			n,
		);
		assert.match(file.suggestedFilename(), /\d{4}-\d\d-\d\d/);
	}
	await at("#noteQuery").fill("empty filter");
	await act("markdown");
	await at(".alert:has-text('No matching')").waitFor();
	await call("ingest", {
		title: "X".repeat(233) + ".pdf",
		text: "The field guide covers rock samples and specimens.",
	});
	await p.reload();
	await nav("Library");
	assert.equal(
		await p
			.getByRole("button", { name: "Delete " + "X".repeat(233) + ".pdf" })
			.count(),
		1,
	);
	assert.match(await at(".doc .link").innerText(), /\.pdf$/);
	await click(".doc .link");
	assert.equal((await at("#modalTitle").innerText()).length, 237);
	await act("close");
	for (const k of ["Collections", "Constellation"]) {
		await nav(k);
		await click("main [data-do=create]");
		for (let i = 0; i <= 3; i++) {
			assert.match(
				await at("dialog .count").innerText(),
				new RegExp(i + " selected"),
			);
			if (i < 3) await p.locator("dialog [name=ids]").nth(i).check();
		}
		await act("close");
	}
	await nav("Studio");
	await click(".scoreSummary + .activity + details summary");
	assert.equal(await p.locator(".activity + details p").count(), 28);
	await call("add", { kind: "card", title: "Where?", body: "North" });
	await call("add", { kind: "task", title: "Overdue", body: "2020-02-01" });
	await p.reload();
	await nav("Today");
	await click(".brief [data-id=overdue]");
	assert.equal(await p.locator(".task").count(), 1);
	await nav("Today");
	await click(".brief [data-id=today]");
	assert.equal(await p.locator(".task").count(), 0);
	await nav("Flashcards");
	assert.equal(await p.locator("[data-do=update]").count(), 2);
	await click(".deck summary");
	await shot("Review");
	await nav("Settings");
	await at("[name=workspace]").fill("Research");
	await click("[data-action=switch] .primary");
	await at(".banner").waitFor();
	await nav("Settings");
	await at("#spaces").fill("Persnal");
	await click("[data-do=switchTo]:has-text('Personal')");
	await at(".banner").waitFor();
	await nav("Library");
	for (const width of [360, 390]) {
		await p.setViewportSize({ width, height: 800 });
		const tiny = await p.evaluate(() =>
			[...document.querySelectorAll("button,summary")]
				.filter((n) => {
					const r = n.getBoundingClientRect();
					return r.width && r.height && (r.width < 43.99 || r.height < 43.99);
				})
				.map((n) => n.outerHTML.slice(0, 75)),
		);
		assert.deepEqual(tiny, []);
		await shot("Library-" + width);
		await act("toggleFilters");
		await at("#sort").waitFor();
		await act("toggleFilters");
		assert.ok(!(await at("#sort").isVisible()));
		await click(".mobile [data-go=More]");
		await shot("More-" + width);
		await p.keyboard.press("Escape");
		assert.equal(await at(".mobile :focus").getAttribute("data-go"), "More");
		await click(".mobile [data-go=More]");
		await click("dialog [data-go=Tasks]");
		assert.equal(
			await at(".mobile [aria-current]").getAttribute("data-go"),
			"More",
		);
		await click(".mobile [data-go=Library]");
	}
	await p.evaluate(() => {
		document.documentElement.style.fontSize = "200%";
	});
	assert.ok(
		await p.evaluate(
			() =>
				document.documentElement.scrollWidth <= innerWidth &&
				Array.from(document.querySelectorAll(".mobile button span")).every(
					(n) => n.scrollWidth <= n.parentElement!.clientWidth,
				),
		),
	);
	await p.evaluate(() =>
		window.scrollTo(0, document.documentElement.scrollHeight),
	);
	await p.waitForFunction(
		() =>
			document.querySelector("main button:last-of-type") &&
			Array.from(document.querySelectorAll("main button"))
				.filter((n) => n.getBoundingClientRect().width)
				.at(-1)!
				.getBoundingClientRect().bottom <=
				document.querySelector(".mobile")!.getBoundingClientRect().top,
	);
	await p.evaluate(() => {
		document.documentElement.style.fontSize = "";
		const s = (window as any).eval("state");
		const d = s.items.find((x: any) => x.kind === "doc");
		s.items = Array.from({ length: 100 }, () => ({
			...d,
			id: crypto.randomUUID(),
		}));
		(window as any).render();
	});
	await act("ingest");
	await at("dialog:has-text('100 of 100')").waitFor();
	await shot("Capacity");
	assert.deepEqual(errors, []);
});
test("Encrypted snapshot survives offline reload, rejects a wrong passphrase and clears on demand", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const b = await chromium.launch({ channel: "chrome" });
	t.after(() => b.close());
	const p = await b.newPage();
	p.setDefaultTimeout(9000);
	const act = async (k: string) =>
		p
			.locator("[data-do=" + k + "]:visible")
			.first()
			.click();
	await p.goto(app.url);
	await p.fill("[name=email]", randomUUID() + "@example.org");
	await p.fill("[name=password]", randomUUID());
	await p.click(".auth .primary");
	await act("sample");
	await p.waitForFunction(
		async () => !!(await navigator.serviceWorker.getRegistration())?.active,
	);
	await p.click(".doc [data-do=organize]");
	await act("offline");
	const pass = randomUUID(),
		enter = async (x: string) => {
			await p.fill("dialog [name=pass]", x);
			await p.click("dialog .primary");
		};
	await enter(pass);
	await p.waitForSelector("#modalTitle:has-text('Saved')");
	assert.ok(
		await p.evaluate(
			() =>
				Object.keys(localStorage).some((k) => k.startsWith("snapshot:")) &&
				!JSON.stringify(localStorage).includes("northern route"),
		),
	);
	await p.context().setOffline(true);
	await p.reload();
	await act("offlineOpen");
	await enter(randomUUID());
	await p.waitForSelector("dialog .alert:has-text('passphrase')");
	await enter(pass);
	await p.waitForSelector("dialog:has-text('northern route')");
	await act("close");
	await p.context().setOffline(false);
	await p.reload();
	await p.click(".rail [data-go=Settings]");
	await act("offlineClear");
	assert.equal(
		await p.evaluate(() =>
			Object.keys(localStorage).some((k) => k.startsWith("snapshot:")),
		),
		false,
	);
});
