import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { serve } from "./server.ts";
const sizes = [
	[320, 640],
	[360, 640],
	[360, 800],
	[375, 812],
	[390, 844],
	[412, 915],
	[430, 932],
	[768, 1024],
	[844, 390],
	[1024, 768],
	[1280, 720],
	[1366, 768],
	[1440, 900],
	[1920, 1080],
	[720, 450],
];
test("AU01 AU03 AU04 FT01 FT02 NV01 NV02 AX01 PF01 PF03 session, delayed save, offline, protected drafts, back and logout", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const b = await chromium.launch({ channel: "chrome" });
	t.after(() => b.close());
	const c = await b.newContext({
		viewport: { width: 1440, height: 900 },
		reducedMotion: "reduce",
	});
	const p = await c.newPage();
	p.setDefaultTimeout(6000);
	const errors: string[] = [];
	p.on("pageerror", (err) => errors.push(err.message));
	const at = (s: string) => p.locator(s).first(),
		act = (s: string) => at("[data-do=" + s + "]:visible").click(),
		nav = (s: string) => at(".rail [data-go=" + s + "]").click();
	const email = randomUUID() + "@example.org",
		password = randomUUID();
	await p.route("**/app.js", (r) => r.abort(), { times: 1 });
	await p.goto(app.url);
	await at("#boot:has-text('retry')").waitFor();
	await p.reload();
	await at("[name=email]").fill(email);
	await at("[name=password]").fill(password);
	await act("passwordEye");
	assert.equal(await at("[name=password]").getAttribute("type"), "text");
	await act("auth");
	assert.equal(await at("[name=email]").inputValue(), email);
	assert.equal(await at("[name=password]").inputValue(), "");
	await act("auth");
	await at("[name=password]").fill(password);
	await at(".auth .primary").click();
	await at(".banner").waitFor();
	const tab = await c.newPage();
	tab.setDefaultTimeout(8000);
	await tab.goto(app.url);
	await tab.waitForSelector(".banner");
	const note = async () => {
		await act("ingest");
		await at("[data-id=note]").click();
	};
	await note();
	await at("[name=title]").fill("Daybook");
	await at("[name=text]").fill("Pine trees grow near the blue river.");
	await at(".savedState:has-text('protected')").waitFor();
	assert.ok(
		!(await p.evaluate(() =>
			JSON.stringify(sessionStorage).includes("Pine trees"),
		)),
	);
	await at("[data-id=url]").click();
	await at("[data-id=note]").click();
	await at(".savedState:has-text('Recovered')").waitFor();
	await p.reload();
	await note();
	await at(".savedState:has-text('Recovered')").waitFor();
	assert.equal(await at("[name=title]").inputValue(), "Daybook");
	await p.route("**/api", (r) => r.abort(), { times: 1 });
	await at("dialog button.primary").click();
	await at("dialog .alert:has-text('Reconnect')").waitFor();
	assert.ok(await at("[name=text]").isEditable());
	await p.route(
		"**/api",
		async (r) => {
			await new Promise((done) => setTimeout(done, 800));
			await r.continue();
		},
		{ times: 1 },
	);
	await at("dialog button.primary").click();
	assert.ok(await at("[name=text]").isDisabled());
	await at(".doc").waitFor();
	await tab.waitForSelector(".doc");
	await nav("Today");
	await nav("Library");
	await at("#filter").fill("blue river");
	await at("#results .link").click();
	await at("#inside").waitFor();
	await p.goBack();
	await at("dialog").waitFor({ state: "hidden" });
	assert.equal(await at("#filter").inputValue(), "blue river");
	await p.goBack();
	await at(".banner").waitFor();
	await nav("Tasks");
	for (const k of ["pending", "open", "done"]) {
		await at(".tabs [data-id=" + k + "]").focus();
		await p.keyboard.press("Enter");
		assert.equal(await p.locator(".tabs [aria-pressed=true]").count(), 1);
	}
	assert.equal(await at(".tabs :focus").getAttribute("aria-pressed"), "true");
	await nav("Ask");
	await at("[name=query]").fill("Where are the trees?");
	await at(".savedState:has-text('protected')").waitFor();
	await app.db.exec("update sessions set expires=now()-interval '1 day'");
	await at("[data-action=ask] .primary").click();
	await at("[name=email]").fill(email);
	await at("[name=password]").fill(password);
	await at(".auth .primary").click();
	await nav("Ask");
	await at(".savedState:has-text('Recovered')").waitFor();
	assert.equal(await at("[name=query]").inputValue(), "Where are the trees?");
	await tab.reload();
	await tab.waitForSelector(".doc");
	await tab.locator(".doc .link").first().click();
	await nav("Settings");
	await act("logout");
	await tab.waitForSelector("[name=email]");
	assert.ok(!(await tab.locator("body").innerText()).includes("Daybook"));
	assert.equal(await tab.locator("dialog[open]").count(), 0);
	assert.deepEqual(errors, []);
});
test("RS01 RS02 RS03 UI03 ON03 PF02 synthetic layout and scale", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const b = await chromium.launch({ channel: "chrome" });
	t.after(() => b.close());
	const p = await b.newPage({
		viewport: { width: 360, height: 640 },
		reducedMotion: "reduce",
	});
	p.setDefaultTimeout(6000);
	const errors: string[] = [];
	p.on("pageerror", (err) => errors.push(err.message));
	const shot = async (name: string) => {
		if (process.env.AUDIT_SHOTS) {
			await mkdir("Screenshots/Audit", { recursive: true });
			await p.screenshot({ path: "Screenshots/Audit/" + name + ".png" });
		}
	};
	await p.addInitScript(() => {
		const w = window as any;
		w.vitals = { cls: 0, lcp: 0 };
		new PerformanceObserver((list) => {
			for (const x of list.getEntries() as any[])
				if (!x.hadRecentInput) w.vitals.cls += x.value;
		}).observe({ type: "layout-shift", buffered: true });
		new PerformanceObserver((list) => {
			for (const x of list.getEntries()) w.vitals.lcp = x.startTime;
		}).observe({ type: "largest-contentful-paint", buffered: true });
	});
	await p.goto(app.url);
	await p.waitForSelector("[name=email]");
	await shot("after");
	for (const s of [".auth .primary", "[data-do=auth]"])
		assert.ok(
			await p
				.locator(s)
				.evaluate((n) => n.getBoundingClientRect().bottom <= 640),
			s,
		);
	await p.fill("[name=email]", randomUUID() + "@example.org");
	await p.fill("[name=password]", randomUUID());
	await p.click(".auth .primary");
	await p.waitForSelector(".banner");
	await p.click("[data-do=sample]");
	await p.waitForSelector("#filter");
	console.log(
		"Navigation metrics",
		await p.evaluate(() => {
			const n = performance.getEntriesByType(
				"navigation",
			)[0] as PerformanceNavigationTiming;
			return {
				...(window as any).vitals,
				ttfb: n.responseStart,
				transfer: performance
					.getEntriesByType("resource")
					.reduce(
						(a, r) => a + (r as PerformanceResourceTiming).transferSize,
						0,
					),
				duration: n.duration,
			};
		}),
	);
	for (const [width, height] of sizes) {
		await p.setViewportSize({ width, height });
		const failures = await p.evaluate(() => {
			const w = window as any;
			const bad: string[] = [];
			w.eval("state").workspace = "W".repeat(60);
			w.eval("list")("doc")[0].title = "X".repeat(238) + ".pdf";
			for (const k of w.eval("menu")) {
				w.navigate(k);
				if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(k);
			}
			for (const name of ["W", "W".repeat(30), "W".repeat(60)]) {
				w.eval("state").workspace = name;
				w.navigate("Today");
				if (
					document.querySelector("header")!.scrollWidth >
					document.querySelector("header")!.clientWidth + 1
				)
					bad.push("header" + name.length);
			}
			w.source("note");
			const d = document.querySelector("dialog")!;
			if (d.scrollWidth > d.clientWidth + 1) bad.push("note");
			d.close();
			return bad;
		});
		if (failures.length) errors.push(width + " " + failures);
		console.log("Width", width, failures);
		if ([360, 390, 768, 1440].includes(width))
			await shot("today-" + width + "-" + height);
	}
	await p.setViewportSize({ width: 390, height: 844 });
	const scale = await p.evaluate(() => {
		const w = window as any,
			s = w.eval("state"),
			doc = s.items.find((x: any) => x.kind === "doc");
		const results = [];
		for (const count of [0, 1, 10, 100, 500, 1000]) {
			s.items = Array.from({ length: count }, (_, i) => ({
				kind: "task",
				title: "Read chapter " + i,
				id: crypto.randomUUID(),
				body: "",
				status: "pending",
				created: new Date().toISOString(),
			}));
			const start = performance.now();
			w.navigate("Tasks");
			results.push([
				count,
				document.querySelectorAll(".task").length,
				document.documentElement.scrollHeight,
				performance.now() - start,
			]);
		}
		const input = document.querySelector<HTMLInputElement>("#taskQuery")!;
		input.value = "chapter 9";
		input.dispatchEvent(new Event("input"));
		const first = document.querySelector<HTMLInputElement>("[name=review]")!;
		first.checked = true;
		document.querySelector<HTMLButtonElement>("[data-do=moreRows]")!.click();
		s.moreChecked = first.value;
		return { results, doc };
	});
	const { results: metrics, doc } = scale;
	await p.waitForFunction(
		() => document.querySelectorAll(".task").length === 70,
	);
	assert.equal(await p.inputValue("#taskQuery"), "chapter 9");
	assert.equal(await p.locator("[name=review]:checked").count(), 1);
	metrics.push(
		await p.evaluate((doc) => {
			const w = window as any,
				s = w.eval("state");
			s.items = Array.from({ length: 6 }, (_, i) => ({
				...doc,
				id: crypto.randomUUID(),
				title: "Lecture " + i,
				body: {
					...doc.body,
					notes: Array.from({ length: 85 }, () => ({
						ordinal: 0,
						id: crypto.randomUUID(),
						tag: "Decision",
						quote: "Read the northern route",
						comment: "Look again",
						saved: new Date().toISOString(),
					})),
				},
			}));
			w.navigate("Notebook");
			return [
				510,
				document.querySelectorAll(".clipping").length,
				document.documentElement.scrollHeight,
			];
		}, doc),
	);
	console.log("Layout scale", JSON.stringify(metrics));
	assert.ok(metrics.every((r) => r[1] === Math.min(r[0], 35)));
	await shot("notebook");
	assert.deepEqual(errors, []);
});
