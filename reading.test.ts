import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, mkdir, unlink, rmdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";
import { serve } from "./server.ts";
import { answer, chunk } from "./core.ts";

test("Paper overviews join wrapped lines, keep citations and skip bibliography", () => {
	const chunks = [
		...chunk(
			"Abstract\nThe paper proposes a new\ntechnique for tracking ice loss in mountain lakes.",
		),
		...chunk(
			"Researchers trained a model on synthetic data. The results showed an improvement of 12 percent. Future research will test other climates.\nREFERENCES\n[1] A fake result with 99 percent accuracy.",
			2,
		),
	];
	const a = answer("explain the paper!", [{ id: "1", title: "Paper", chunks }]);
	assert.match(a.text, /new technique/);
	assert.match(a.text, /12 percent/);
	assert.doesNotMatch(a.text, /99 percent/);
	assert.equal(a.hits[0]?.page, 1);
	assert.ok(a.hits.some((h) => h.page === 2));
	assert.equal(
		answer("Explain neutron stars", [{ id: "1", title: "Paper", chunks }]).hits
			.length,
		0,
	);
});

test("Reader journey with a scanned PDF, image, multi-file upload, comparison and study card", async (t) => {
	const live = process.env.RECALL_READER_LIVE === "yes";
	const local = live ? null : await serve(0, "memory://");
	const url = local?.url ?? "https://recallos-ecru.vercel.app";
	const browser = await chromium.launch({ channel: "chrome" });
	const p = await browser.newPage({
		viewport: { width: 1366, height: 900 },
		reducedMotion: "reduce",
	});
	const email = randomUUID() + "@example.org";
	const folder = await mkdtemp(resolve("reader-fixture-"));
	const names: string[] = [],
		errors: string[] = [];
	const fixture = async (name: string, bytes: Uint8Array | string) => {
		const path = join(folder, name);
		await writeFile(path, bytes);
		names.push(path);
		return path;
	};
	let created = false;
	t.after(async () => {
		try {
			if (created) {
				const res = await p.request.post(url + "/api", {
					headers: { origin: url },
					data: { action: "purge", email },
					timeout: 45000,
				});
				assert.ok(res.ok(), "Remove the ephemeral test account");
			}
		} finally {
			await browser.close();
			await local?.close();
			for (const path of names) await unlink(path);
			await rmdir(folder);
		}
	});
	const demo = process.env.RECALL_READER_SHOTS === "yes";
	const shot = async (name: string) => {
		if (!demo) return;
		await mkdir("Screenshots/Reader", { recursive: true });
		await p.mouse.move(3, 3);
		await at(".notice:not(:empty)").waitFor({ state: "hidden" });
		if (!(await at("dialog").isVisible())) {
			await p.evaluate(() => window.scrollTo(0, 0));
			await p.waitForTimeout(100);
		}
		const view = p.viewportSize()!;
		if (view.width === 390)
			await p.setViewportSize({
				...view,
				height: await p.evaluate(() => document.documentElement.scrollHeight),
			});
		await p.screenshot({
			path: "Screenshots/Reader/" + name + ".png",
			fullPage: !(await at("dialog").isVisible()),
		});
		if (view.width === 390) await p.setViewportSize(view);
	};
	const at = (s: string) => p.locator(s).first();
	const click = (s: string) => at(s).click();
	const btn = (s: string) => click('[data-do="' + s + '"]:visible');
	p.setDefaultTimeout(live ? 60000 : 20000);
	p.on("pageerror", (e) => errors.push(e.message));
	await p.goto(url);
	await at("[name=email]").waitFor();
	const png = await p.evaluate(() => {
		const canvas = document.createElement("canvas");
		canvas.width = 960;
		canvas.height = 250;
		const c = canvas.getContext("2d")!;
		c.fillStyle = "#fff";
		c.fillRect(0, 0, 960, 250);
		c.fillStyle = "#111";
		c.font = "bold 44px Arial";
		c.fillText("Alpine research expedition", 52, 85);
		c.font = "32px Arial";
		c.fillText("Station seven opens at sunrise.", 52, 150);
		return canvas.toDataURL();
	});
	const img = Buffer.from(png.split(",")[1], "base64");
	const scan = await PDFDocument.create();
	const scanPage = scan.addPage([480, 125]);
	scanPage.drawImage(await scan.embedPng(img), {
		width: 480,
		height: 125,
		x: 0,
		y: 0,
	});
	const first = await fixture("Field scan.pdf", await scan.save());
	const doc = await PDFDocument.create();
	doc
		.addPage()
		.drawText(
			"Abstract\nThe paper proposes a method for measuring\nice loss at three high altitude lakes.",
			{ x: 30, y: 650, size: 14 },
		);
	doc
		.addPage()
		.drawText(
			"The team trained a model using synthetic data.\nThe results showed a 12 percent improvement in accuracy.\nFuture work will measure the effect of seasonal changes.",
			{ x: 30, y: 650, size: 14 },
		);
	const second = await fixture("Glacier study.pdf", await doc.save());
	const image = await fixture("Sunrise.png", img);
	const bad = await fixture("Invalid.pdf", "Not a document");
	const signup = await p.request.post(url + "/api", {
		headers: { origin: url },
		data: { action: "signup", email, password: randomUUID() },
		timeout: 45000,
	});
	assert.ok(signup.ok());
	created = true;
	await p.reload();
	await btn("ingest");
	const upload = async (paths: string[]) => {
		await at("dialog [name=file]").setInputFiles(paths);
		await click("dialog form button.primary");
	};
	await shot("01-Import");
	await upload([first, second, bad]);
	await at("#confirmScan").waitFor({ timeout: 90000 });
	const text = await at("#preview textarea").inputValue();
	assert.match(text, /station seven/i);
	await shot("02-Review");
	await at("#preview textarea").fill(
		text + "\nThe field team uses the western trail.",
	);
	await click("#confirmScan");
	await at("dialog:has-text('Indexed 2 of 3')").waitFor();
	assert.match(await at("dialog").innerText(), /signature/);
	await shot("03-Report");
	await btn("close");
	assert.equal(await p.locator(".row.doc").count(), 2);
	await btn("ingest");
	await upload([image]);
	await at("#confirmScan").waitFor({ timeout: 90000 });
	await click("#skipScan");
	await at("dialog .alert:not(:empty)").waitFor();
	await btn("close");
	assert.equal(await p.locator(".row.doc").count(), 2);
	await click(".rail [data-go=Ask]");
	await at("[name=query]").fill("explain the paper!");
	await click("form button.primary");
	await at(".extract").waitFor();
	assert.match(await at(".panel").innerText(), /measuring ice/);
	await shot("04-Document-overview");
	await btn("hit");
	await click("dialog [data-do=open]");
	await at("dialog .passage").waitFor();
	await btn("close");
	await btn("studyHit");
	await shot("05-Evidence-card");
	await click("dialog form button.primary");
	await at("dialog").waitFor({ state: "hidden" });
	await btn("compare");
	await shot("06-Choose-sources");
	await click("dialog form button.primary");
	await at(".compare").waitFor();
	assert.equal(await p.locator(".compare>div").count(), 2);
	await shot("07-Side-by-side");
	for (const width of [320, 360, 390, 768, 1024, 1366]) {
		await p.setViewportSize({ width, height: 860 });
		assert.ok(
			await p.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			"Overflow on comparison " + width,
		);
		if (width === 390) await shot("08-Mobile");
	}
	await click(".rail [data-go=Flashcards]");
	assert.match(await at(".deck").innerText(), /Glacier study/);
	await click(".rail [data-go=Library]");
	await click(".doc:has-text('Field scan.pdf') .link");
	await btn("askSource");
	await at("[name=query]").fill("western trail");
	await click("form button.primary");
	await at(".panel:has-text('western trail')").waitFor();
	assert.match(await at(".panel").innerText(), /team uses/);
	assert.equal(errors.length, 0, errors.join(", "));
});
