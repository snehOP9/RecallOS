import { zipSync, strToU8 } from "fflate";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import axe from "axe-core";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { serve } from "./server.ts";
test("E2E-01 Chromium PDF to cited answer and erasure, shell widths, themes and axe", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const browser = await chromium.launch({ channel: "chrome", headless: true });
	t.after(() => browser.close());
	const page = await browser.newPage({
		reducedMotion: "reduce",
		viewport: { width: 1440, height: 900 },
	});
	page.setDefaultTimeout(6000);
	page.on("dialog", (d) => d.accept());
	page.on("pageerror", (e) => console.log(e.message));
	const at = (s: string) => page.locator(s).first();
	const click = (s: string) => at(s).click();
	const nav = (s: string) => click("[data-go=" + s + "]:visible");
	const violations = new Set<string>();
	async function audit(name: string) {
		const issues = await page.evaluate(async () => {
			const result = await axe.run(document, {
				runOnly: ["wcag2a", "wcag2aa", "wcag21aa"],
			});
			return result.violations.map((x) =>
				[x.impact, x.id, x.nodes[0].target.join(" ")].join(" "),
			);
		});
		console.log(name, issues);
		issues
			.filter((s) => /serious|critical/.test(s))
			.forEach((s) => {
				violations.add(s);
			});
	}
	await page.goto(app.url);
	await at("[name=email]").waitFor();
	await page.evaluate(axe.source);
	await audit("Signup");
	console.log(
		"Navigation ms",
		await page.evaluate(
			() => performance.getEntriesByType("navigation")[0].duration,
		),
	);
	await at("[name=email]").fill(randomUUID() + "@example.org");
	await page.keyboard.press("Tab");
	assert.equal(
		await page.evaluate(() => document.activeElement?.getAttribute("name")),
		"password",
	);
	await page.keyboard.type(randomUUID());
	await page.keyboard.press("Enter");
	await at("[data-do=ingest]").waitFor();
	await click("[data-do=theme]");
	await audit("Today dark");
	await click("[data-do=theme]");
	for (const width of [360, 768, 1024, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			"Overflow " + width,
		);
	}
	await click("[data-do=ingest]");
	const pdf = await PDFDocument.create();
	pdf.addPage().drawText("Overview");
	pdf.addPage().drawText("Cobalt delivery is Tuesday.");
	await at("input[type=file]").setInputFiles({
		name: "log.pdf",
		mimeType: "application/pdf",
		buffer: Buffer.from(await pdf.save()),
	});
	await page.getByText("Index file", { exact: true }).click();
	await at('.row:has-text("indexed")').waitFor();
	await nav("Ask");
	async function ask() {
		await at("[name=query]").fill("Cobalt delivery");
		await page.getByText("Ask archive", { exact: true }).click();
	}
	await ask();
	await click("[data-do=hit]");
	assert.match(await at("dialog").innerText(), /Page 2[\s\S]*Tuesday/);
	await click("[data-do=close]");
	for (const name of await page
		.locator(".rail [data-go]")
		.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-go")!))) {
		await nav(name);
		await audit(name);
	}
	await nav("Library");
	await click(".row [data-do=remove]");
	await at(".row").waitFor({ state: "detached" });
	await nav("Ask");
	await ask();
	await page
		.getByText(/could not find enough evidence/)
		.first()
		.waitFor();
	assert.equal(await page.locator("[data-do=hit]").count(), 0);
	assert.equal(violations.size, 0);
	await t.test("E2E-10 reduced motion", async () => {
		assert.ok(
			await page.evaluate(
				() =>
					matchMedia("(prefers-reduced-motion: reduce)").matches &&
					document
						.getAnimations()
						.every(
							(a) =>
								!(a.effect instanceof KeyframeEffect) ||
								a.effect.getKeyframes().every((k) => !k.transform),
						),
			),
		);
	});
	await t.test("E2E-02 DOCX CSV filter to passage, XSS", async () => {
		for (const file of [
			{
				name: "memo.docx",
				buffer: Buffer.from(
					zipSync({
						"word/document.xml": strToU8(
							"<w:document><w:p><w:t>Send invoice by Friday.</w:t></w:p></w:document>",
						),
					}),
				),
			},
			{
				name: "cost.csv",
				buffer: Buffer.from("team,price\nAurora,21\n<img src=x>,5"),
			},
		]) {
			await nav("Today");
			await click("[data-do=ingest]");
			await at("input[type=file]").setInputFiles({
				...file,
				mimeType: "application/octet-stream",
			});
			await click("dialog form button.primary");
			await at('.row:has-text("' + file.name + '")').waitFor();
		}
		await page.keyboard.press("/");
		assert.equal(await page.locator("#filter:focus").count(), 1);
		await at("#format").selectOption({ label: "csv" });
		await at("#filter").fill("Aurora");
		await click("#results [data-do=open]");
		assert.match(await at("dialog .passage").innerText(), /Aurora/);
		assert.equal(await page.locator("dialog img").count(), 0);
		await click("[data-do=close]");
	});
	await t.test(
		"Pinned sources persist, filter and open from Quick Find",
		async () => {
			await nav("Library");
			await click('.row:has-text("cost.csv") [data-do=pin]');
			await at(".pinned").waitFor();
			await page.reload();
			await nav("Library");
			await click("#pinned");
			assert.equal(await page.locator("#results .row").count(), 1);
			assert.match(await at("#results").innerText(), /cost.csv/);
			await page.keyboard.press("Control+k");
			await at("#commands").fill("memo");
			await page.keyboard.press("Escape");
			assert.equal(await at("dialog").isVisible(), false);
			await page.keyboard.press("Control+k");
			await at("#commands").fill("cost.csv");
			await page.keyboard.press("Enter");
			assert.match(await at("dialog").innerText(), /Aurora/);
			await click("[data-do=close]");
			await click(".pinned");
			await at(".pinned").waitFor({ state: "detached" });
			assert.match(await at("#results").innerText(), /No matching/);
		},
	);
	await t.test("E2E-04 task confirmation and completion", async () => {
		await nav("Tasks");
		await page.getByText("Confirm", { exact: true }).click();
		await nav("Today");
		await page.getByText("Mark done", { exact: true }).click();
		await page.getByText("No open tasks.").waitFor();
		await nav("Tasks");
		await at('.row:has-text("done")').waitFor();
	});
	await t.test("Edit, reopen and filter a completed task", async () => {
		await click("[data-do=edit]");
		await at("dialog [name=title]").fill("Review invoice");
		await at("dialog [name=body]").fill("2030-02-01");
		await click("dialog .primary");
		await at('.row:has-text("2030-02-01")').waitFor();
		await page.getByText("Reopen", { exact: true }).click();
		await at('.row:has-text("Mark done")').waitFor();
		await click(".tabs [data-id=done]");
		assert.equal(await page.locator(".row").count(), 0);
		await click(".tabs [data-id=open]");
		assert.match(await at(".row").innerText(), /Review invoice/);
	});
	await t.test("Due queue advances after rating a card", async () => {
		await nav("Flashcards");
		await click("[data-do=create]");
		await at("dialog [name=title]").fill("Capital of Iceland?");
		await at("dialog [name=body]").fill("Reykjavík");
		await click("dialog .primary");
		await click(".deck summary");
		assert.match(await at(".deck").innerText(), /Reykjavík/);
		await click(".deck button.primary");
		await at(".deck").waitFor({ state: "detached" });
		assert.match(await at(".card").innerText(), /Next review/);
	});
	await t.test(
		"Dark themes and motion preference survive a reload",
		async () => {
			await nav("Settings");
			await click("[data-do=motion]");
			await click("header .tone");
			await page.reload();
			await at(".settings").waitFor();
			assert.equal(new URL(page.url()).hash, "#Settings");
			assert.equal(
				await page.evaluate(
					() =>
						document.documentElement.matches(".glacier.still") &&
						getComputedStyle(document.documentElement).colorScheme === "dark",
				),
				true,
			);
			await click("header .tone");
			assert.equal(
				await page.evaluate(
					() => getComputedStyle(document.documentElement).colorScheme,
				),
				"dark",
			);
		},
	);
	await t.test("E2E-06 collection private window and revocation", async () => {
		await nav("Collections");
		await click("[data-do=create]");
		await at("dialog [name=title]").fill("Reading");
		await at("dialog [name=ids]").check();
		await click("dialog form button.primary");
		await click("[data-do=share]");
		const url = await at("dialog input[readonly]").inputValue();
		const guest = await browser.newPage();
		assert.equal((await guest.goto(url))?.status(), 200);
		assert.match(await guest.locator("body").innerText(), /Aurora/);
		assert.doesNotMatch(await guest.locator("body").innerText(), /invoice/);
		await click("[data-do=close]");
		await click("[data-do=revoke]");
		await at("[data-do=share]").waitFor();
		assert.equal((await guest.reload())?.status(), 404);
		await guest.close();
	});
	await t.test("Export and import documents", async () => {
		await nav("Settings");
		const download = page.waitForEvent("download");
		await click("[data-do=export]");
		const path = await (await download).path();
		await at("[name=workspace]").fill("Restored");
		await click("[data-action=switch] button");
		await at('[data-do=settings]:has-text("Restored")').waitFor();
		await nav("Settings");
		await at("[data-action=restore] input").setInputFiles(path);
		await click("[data-action=restore] button");
		await at('.row:has-text("memo.docx")').waitFor();
		assert.equal(await page.locator('.row:has-text("indexed")').count(), 2);
	});
});
