import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const url = process.argv[2];
if (
	!/^https:\/\/recallos-[a-z0-9]+-snehs-projects-d7f0f403\.vercel\.app$/.test(
		url,
	) ||
	!(process.env.VERCEL_OIDC_TOKEN || process.env.PREVIEW_SHARE)
)
	throw Error("Specify a RecallOS preview and authenticate the Vercel CLI.");
const browser = await chromium.launch({ channel: "chrome" }),
	page = await browser.newPage(),
	password = randomUUID(),
	email = randomUUID() + "@example.org";
const auth = process.env.PREVIEW_SHARE
	? {}
	: { "x-vercel-trusted-oidc-idp-token": process.env.VERCEL_OIDC_TOKEN };
if (!process.env.PREVIEW_SHARE)
	await page.route("**/*", (route) =>
		new URL(route.request().url()).origin === url
			? route.continue({ headers: { ...route.request().headers(), ...auth } })
			: route.abort(),
	);
page.setDefaultTimeout(35000);
let created = false;
try {
	if (process.env.PREVIEW_SHARE) {
		assert.equal(new URL(process.env.PREVIEW_SHARE).origin, url);
		await page.goto(process.env.PREVIEW_SHARE);
	}
	const r = await page.goto(url);
	console.log("Entry", r?.status(), new URL(page.url()).origin === url);
	assert.equal(new URL(page.url()).origin, url);
	await page.waitForSelector("[name=email]");
	await page.fill("[name=email]", email);
	await page.fill("[name=password]", password);
	await page.click(".auth .primary");
	await page.waitForSelector(".banner");
	created = true;
	await page.click("[data-do=sample]");
	await page.click("[data-do=quickAsk]");
	await page.click("[data-action=ask] button.primary");
	await page.click("[data-do=hit]");
	assert.match(await page.innerText("dialog"), /Alpine|northern|expedition/i);
	console.log("PASS preview signup, sample, search and source citation");
	await page.keyboard.press("Escape");
	await page.click(".rail [data-go=Library]");
	await page.fill("#filter", "northern route");
	await page.click("[data-do=saveSearch]");
	await page.fill("dialog [name=title]", "Field research");
	await page.click("[data-action=storeSearch] .primary");
	await page.waitForSelector("[data-do=loadSearch]");
	await page.reload();
	await page.click("[data-do=loadSearch]");
	await page.waitForSelector("#results mark");
	console.log("PASS preview saved search after reload");
	await page.click(".rail [data-go=Collections]");
	await page.click("main [data-do=create]");
	await page.fill("dialog [name=title]", "Hidden field notes");
	await page.locator("dialog [name=ids]").first().check();
	await page.click("dialog .primary");
	page.once("dialog", (d) => d.accept());
	await page.click("[data-do=share]");
	await page.click("[data-do=previewShare]");
	await page.waitForSelector("#sharePreview .previewCard img");
	assert.doesNotMatch(
		await page.innerText("#sharePreview"),
		/Hidden field notes|Alpine|route/,
	);
	page.once("dialog", (d) => d.accept());
	await page.click("dialog [data-do=revoke]");
	await page.waitForSelector("dialog", { state: "hidden" });
	console.log("PASS preview generic link card and revocation");
	await page.click(".rail [data-go=Library]");
	await page.click(".doc .link");
	await page.click("dialog [data-do=bookmark]");
	await page.waitForSelector('[data-do=bookmark]:has-text("Bookmarked")');
	await page.keyboard.press("Escape");
	await page.click(".rail [data-go=Planner]");
	await page.waitForSelector(".readingList [data-do=resumeRead]");
	console.log("PASS preview planner and saved reading position");
	const call = async (action, data) => {
		const r = await page.request.post(url + "/api", {
			headers: { ...auth, origin: url },
			data: { action, ...data },
			maxRedirects: 0,
		});
		assert.equal(r.status(), 200, action);
		return r.json();
	};
	const { secret } = await call("factor", { password });
	assert.equal(secret?.length, 32);
	const { ticket } = await call("recoveryKey", { password });
	assert.equal(ticket?.length, 48);
	console.log("PASS preview authenticator setup and recovery key issuance");
} catch (err) {
	console.log(
		"Check failed",
		err.name,
		await page
			.locator(".alert")
			.first()
			.textContent({ timeout: 500 })
			.catch(() => "No app alert"),
	);
	process.exitCode = 1;
} finally {
	if (created) {
		const r = await page.request.post(url + "/api", {
			headers: { ...auth, origin: url },
			data: { action: "purge", email },
			maxRedirects: 0,
		});
		console.log("Cleanup", r.status());
		if (!r.ok()) process.exitCode = 1;
	}
	await browser.close();
}
