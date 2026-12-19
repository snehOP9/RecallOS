import { chromium } from "playwright";
import { serve } from "./server.ts";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const app = await serve(0, "memory://");
const b = await chromium.launch({ channel: "chrome" });
try {
	const p = await b.newPage({
		viewport: { width: 1366, height: 768 },
		reducedMotion: "reduce",
	});
	p.setDefaultTimeout(8000);
	const act = (k) =>
		p
			.locator("[data-do=" + k + "]:visible")
			.first()
			.click();
	const nav = (k) => p.click(".rail [data-go=" + k + "]");
	async function call(action, data = {}, status = 200) {
		const r = await p.request.post(app.url + "/api", {
			headers: { origin: app.url },
			data: { action, ...data },
		});
		assert.equal(r.status(), status, action);
		return r.json();
	}
	const credentials = {
		email: randomUUID() + "@example.org",
		password: randomUUID(),
	};
	const unknown = await call("login", credentials, 401);
	await call("signup", credentials);
	const wrong = await call(
		"login",
		{ ...credentials, password: randomUUID() },
		401,
	);
	assert.equal(unknown.error, wrong.error);
	console.log("PASS AU03 same guidance for unused address and wrong password");
	const items = Array.from({ length: 540 }, (_, i) => ({
		id: randomUUID(),
		kind: "task",
		title: "Reading assignment " + i,
		status: "pending",
		body: "",
	}));
	await call("restore", { items, version: 2 });
	await p.goto(app.url + "/#Tasks");
	await p.waitForSelector(".task");
	console.log(
		"Desktop task list height and rows",
		await p.evaluate(() => [
			document.documentElement.scrollHeight,
			document.querySelectorAll(".task").length,
		]),
	);
	await act("moreRows");
	await p.waitForSelector(".task:nth-of-type(60)");
	await p
		.locator(".task")
		.nth(55)
		.evaluate((n) => n.scrollIntoView({ block: "center" }));
	const y = await p.evaluate(() => scrollY);
	assert.ok(y > 1000);
	await nav("Library");
	await p.goBack();
	await p.waitForSelector(".task:nth-of-type(60)");
	assert.ok(Math.abs(y - (await p.evaluate(() => scrollY))) < 5);
	await p.reload();
	await p.waitForSelector("#taskQuery");
	assert.equal(await p.locator(".task").count(), 35);
	console.log(
		"PASS PF02 NV01 540 restored tasks, paging, Back restores scroll, reload restores Tasks",
	);
	await p.locator("[name=review]").first().check();
	p.once("dialog", (d) => d.accept());
	await p.click("[data-do=bulk][data-id=no]");
	await p.waitForSelector(".notice [data-do=recover]");
	await p.click(".notice [data-do=recover]");
	await p.waitForSelector('#taskRows small:has-text("540")');
	console.log("PASS FT04 batch dismissal and undo restore all 540 tasks");
	await nav("Library");
	await act("ingest");
	await p.click("[data-id=note]");
	await p.fill("[name=title]", "Report");
	await p.fill("[name=text]", "The lighthouse is cobalt.");
	let committed = false;
	await p.route(
		"**/api",
		async (r) => {
			const res = await r.fetch();
			committed = res.ok();
			await r.abort();
		},
		{ times: 1 },
	);
	await p.click("dialog .primary");
	await p.waitForSelector('dialog .alert:has-text("Reconnect")');
	assert.ok(committed);
	assert.equal(await p.locator(".rail button:disabled").count(), 0);
	assert.equal(await p.inputValue("[name=text]"), "The lighthouse is cobalt.");
	await p.click("dialog .primary");
	await p.waitForSelector('dialog .alert:has-text("Another edit")');
	assert.equal(
		(await call("state")).items.filter((x) => x.kind === "doc").length,
		1,
	);
	console.log(
		"PASS PF03 lost response after commit, retained text, stale retry blocked, one source",
	);
	await p.reload();
	await p.waitForSelector(".doc");
	await p.setViewportSize({ width: 390, height: 844 });
	await p.evaluate(() => {
		const state = window.eval("state");
		const shared = state.items.find((x) => x.kind === "doc");
		state.items = Array.from({ length: 100 }, (_, i) => ({
			...shared,
			id: crypto.randomUUID(),
			title: "Source " + (i + 1),
		}));
		window.navigate("Collections");
	});
	await p.click("main [data-do=create]");
	await p.waitForSelector("#optionsFilter");
	const h = () =>
		p.evaluate(() => document.querySelector("dialog").scrollHeight);
	const before = await h();
	await p.locator("[name=ids]").first().check();
	await p.fill("#optionsFilter", "Source 100");
	assert.equal(await p.locator("[name=ids]:visible").count(), 1);
	assert.equal(await p.locator("[name=ids]:checked").count(), 1);
	console.log(
		"PASS PF02 searchable 100-source picker retains selection, scroll height before and after",
		before,
		await h(),
	);
	const disabled = await b.newPage({ javaScriptEnabled: false });
	await disabled.goto(app.url);
	assert.match(await disabled.innerText("body"), /Enable JavaScript/);
	assert.ok(await disabled.getByRole("link", { name: /Retry/ }).isVisible());
	console.log(
		"PASS PF01 JavaScript disabled, static instructions and independent retry",
	);
} finally {
	await b.close();
	await app.close();
}
