import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { serve } from "./server.ts";

test("Settings shows saved Google connection separately for each service", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	const browser = await chromium.launch({ channel: "chrome", headless: true });
	t.after(() => browser.close());
	const page = await browser.newPage();
	await page.goto(app.url);
	await page.locator("[name=email]").fill(randomUUID() + "@example.org");
	await page.locator("[name=password]").fill(randomUUID());
	await page.locator("form button").first().click();
	await page.locator("[data-do=settings]").first().waitFor();
	await app.db.exec(
		"insert into google_connections(space,service,refresh_token) select id,'drive','synthetic' from spaces",
	);
	await page.reload();
	await page.locator("[data-do=settings]").first().click();
	assert.match(
		await page
			.locator("section")
			.filter({ hasText: "Google connections" })
			.innerText(),
		/Google Drive\s*·\s*Connected/,
	);
	assert.match(
		await page
			.locator("section")
			.filter({ hasText: "Google connections" })
			.innerText(),
		/Google Calendar\s*·\s*Not connected/,
	);
	assert.equal(
		await page.getByText("Browse Drive", { exact: true }).count(),
		1,
	);
	assert.equal(
		await page.getByText("Connect Calendar", { exact: true }).count(),
		1,
	);
});
