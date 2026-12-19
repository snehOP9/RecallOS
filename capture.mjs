import { serve } from "./server.ts";
import { chromium } from "playwright";
import { mkdir, writeFile, rename, access } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const dir = "Screenshots/Features";
await mkdir(dir, { recursive: true });
const app = await serve(0, "memory://");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const video = !process.argv.includes("--quick");
const context = await browser.newContext({
	viewport: { width: 1440, height: 900 },
	locale: "en-US",
	...(video
		? { recordVideo: { dir, size: { width: 1440, height: 900 } } }
		: {}),
});
const desktop = await context.newPage(),
	errors = [],
	shots = [];
let p = desktop,
	phone;
p.setDefaultTimeout(6500);
p.on("pageerror", (e) => errors.push(e.message));
p.on("dialog", (d) => d.accept());
const api = async (action, data = {}) => {
	const res = await context.request.post(app.url + "/api", {
		headers: { origin: app.url },
		data: { action, ...data },
	});
	const payload = await res.json();
	assert(res.ok(), action + " " + payload.error);
	return payload;
};
const wait = (ms) => p.waitForTimeout(ms);
const at = (s) => p.locator(s).first();
const click = (s) => at(s).click();
const act = (k) => click('[data-do="' + k + '"]:visible');
const go = (k) => click('.rail [data-go="' + k + '"]');
const close = () => p.keyboard.press("Escape");
async function shot(name) {
	await p.mouse.move(5, 5);
	await p.evaluate(() => document.fonts.ready);
	await wait(video ? 1180 : 580);
	const file = String(shots.length + 1).padStart(2, "0") + "-" + name + ".png";
	const overflow = await p.evaluate(
		() => document.documentElement.scrollWidth - innerWidth,
	);
	if (overflow > 0) errors.push(name + " overflow " + overflow);
	const dialog = await at("dialog").isVisible();
	if (phone && !dialog) {
		const height = await p.evaluate(
			() => document.documentElement.scrollHeight,
		);
		await p.setViewportSize({ width: 390, height });
	}
	await p.screenshot({ path: dir + "/" + file, fullPage: !dialog });
	if (phone) await p.setViewportSize({ width: 390, height: 844 });
	shots.push({ file, name });
	console.log(file);
}
try {
	await p.goto(app.url);
	await at("[name=email]").waitFor();
	await shot("Create-account");
	await act("auth");
	await shot("Sign-in");
	await act("theme");
	await shot("Glacier-sign-in");
	await act("theme");
	await api("signup", { email: "maya@example.org", password: randomUUID() });
	await api("switch", { workspace: "Alpine Journal · DEMO" });
	await p.reload();
	await at(".banner").waitFor();
	await shot("First-visit");
	const docs = [];
	for (const [title, text] of [
		[
			"Film stock comparison",
			"Portra gives warm highlights. Ektar holds fine grain in bright sun. Try both in the valley.",
		],
		[
			"Packing list.md",
			"Two camera bodies, a wide angle lens, a backup battery and a dry bag. Check trail conditions by Friday.",
		],
		[
			"Scouting the north ridge",
			"The north ridge opens onto Lake Mira. A short trail climbs through pine woods to the east lookout. The ridge is in shadow until sunrise.",
		],
		[
			"Alpenglow · Field notes",
			"Alpenglow is the rosy light on alpine peaks near sunrise or sunset. Under clear skies the reflected light lasts only minutes.",
		],
		[
			"Lake Mira route",
			"The Lake Mira trail starts at Pine Creek and reaches the east lookout in 45 minutes. The best view is across the water from the north ridge.",
		],
		[
			"Blue hour photography",
			"Blue hour is the twilight just before sunrise and just after sunset. For mountain silhouettes, expose for the sky and use a tripod. At Lake Mira, start on the north ridge.",
		],
	]) {
		const state = await api("ingest", { title, text });
		docs.push(state.items.find((i) => i.title === title).id);
	}
	const add = async (kind, title, body = "") =>
		(await api("add", { kind, title, body })).items.find(
			(x) => x.title === title,
		).id;
	await api("pin", { id: docs[4], pinned: true });
	await api("pin", { id: docs[5], pinned: true });
	for (const [i, j, title] of [
		[5, 0, "Camera setup"],
		[4, 2, "Trail scouting"],
		[3, 5, "Light studies"],
		[4, 5, "Photo locations"],
		[1, 2, "Preparation"],
	])
		await add("edge", title, JSON.stringify([docs[i], docs[j]]));
	await add("collection", "Expedition kit", JSON.stringify(docs.slice(0, 2)));
	await add("collection", "Alpine light", JSON.stringify(docs.slice(-3)));
	await add(
		"card",
		"What causes alpenglow?",
		"Sunlight scattered through the atmosphere gives high peaks a warm glow near the horizon.",
	);
	await add(
		"card",
		"When is blue hour?",
		"During twilight, just before sunrise or just after sunset.",
	);
	await add(
		"card",
		"How long is the Lake Mira approach?",
		"Allow 45 minutes from Pine Creek to the east lookout.",
	);
	await api("update", {
		id: await add("memory", "Use metric units for distances"),
		status: "active",
	});
	await add("memory", "Include camera settings with field notes");
	const date = (n) =>
		new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
	await api("update", {
		id: await add("task", "Reserve the cabin", date(0)),
		status: "done",
	});
	await add("task", "Map the morning route", date(2));
	await add("task", "Charge camera batteries", date(1));
	await p.reload();
	await at(".banner").waitFor();
	await shot("Today");
	await act("theme");
	await shot("Glacier-dashboard");
	await act("theme");

	await act("ingest");
	await shot("File-upload");
	await click("[data-id=note]");
	await shot("New-note");
	await click("[data-id=url]");
	await shot("Web-import");
	await close();
	await go("Library");
	await shot("Library");
	await click("#pinned");
	await shot("Pinned-sources");
	await click(".row .link");
	await shot("Source-reader");
	await act("bookmark");
	await at('[data-do=bookmark]:has-text("Bookmarked")').waitFor();
	await shot("Saved-position");
	await close();
	await p.keyboard.press("/");
	await at("#filter").fill("ridge");
	await shot("Search");
	await act("saveSearch");
	await at("dialog [name=title]").fill("Ridge fieldwork");
	await click("dialog .primary");
	await at("[data-do=loadSearch]").waitFor();
	await shot("Saved-search");
	await go("Ask");
	await shot("Ask");
	await at("[name=query]").fill("Where does the Lake Mira trail start?");
	await click("form button.primary");
	await at("[data-do=hit]").waitFor();
	await shot("Cited-answer");
	await act("hit");
	await shot("Citation");
	await close();
	await p.getByText("Retrieval inspector", { exact: true }).click();
	await shot("Retrieval-inspector");
	await go("Planner");
	await shot("Planner");
	await go("Studio");
	await shot("Studio");
	await go("Notebook");
	await shot("Notebook");
	await go("Timeline");
	await shot("Timeline");
	await go("Constellation");
	await shot("Constellation");
	await act("create");
	await shot("Link-sources");
	await close();
	await go("Tasks");
	await shot("Tasks");
	await act("create");
	await shot("New-task");
	await close();
	await act("edit");
	await shot("Edit-task");
	await close();
	await click("[data-id=pending]");
	await shot("Task-review");
	await click("[data-id=done]");
	await shot("Completed-tasks");
	await go("Flashcards");
	await shot("Flashcards");
	await click(".deck summary");
	await shot("Reveal-answer");
	await click(".deck .primary");
	await at(".deck details:not([open])").waitFor();
	await shot("Next-card");
	await act("create");
	await shot("Create-card");
	await close();
	await go("Collections");
	await shot("Collections");
	await act("create");
	await shot("New-collection");
	await close();
	await act("share");
	const link = await at("dialog input").inputValue();
	await act("previewShare");
	await at("#sharePreview .previewCard img").waitFor();
	await at("dialog input").evaluate(
		(n) => (n.value = "Private demo link hidden"),
	);
	await shot("Share-link");
	await close();
	await p.goto(link);
	await shot("Shared-collection");
	await p.goto(app.url);
	await go("Collections");
	await act("revoke");
	await at("[data-do=share]").waitFor();
	await shot("Revoked-link");
	await go("Memory");
	await shot("Memory");
	await act("create");
	await shot("New-preference");
	await close();
	await go("Settings");
	await shot("Settings");
	await act("help");
	await shot("Shortcuts");
	await close();
	await act("palette");
	await shot("Quick-find");
	await at("#commands").fill("lake");
	await shot("Document-command");
	await close();
	await go("Today");
	await act("focus");
	await shot("Focus-mode");
	await close();
	await go("Settings");
	await at("[name=workspace]").fill("Import · DEMO");
	await click("[data-action=switch] button");
	await at(".workspace:has-text('Import')").waitFor();
	await go("Settings");
	await shot("Import-and-export");
	await click('[data-do=switchTo]:has-text("Alpine Journal")');
	await at(".workspace:has-text('Alpine')").waitFor();
	// Simulate third-party list results strictly in this demo browser.
	await p.route("**/api", async (route) => {
		const req = route.request().postDataJSON();
		if (req.action === "state") {
			const data = await api("state");
			data.google = ["drive", "calendar"];
			return route.fulfill({ json: data });
		}
		if (req.action === "google_list") {
			return route.fulfill({
				json:
					req.service === "drive"
						? {
								files: [
									{
										id: "demo",
										name: "DEMO · Trail guide.pdf",
										mimeType: "application/pdf",
									},
								],
							}
						: {
								items: [
									{
										summary: "DEMO · Photo planning",
										start: { date: date(2) },
									},
								],
							},
			});
		}
		return route.continue();
	});
	await p.reload();
	await go("Settings");
	await shot("Demo-Google-connections");
	for (const service of ["drive", "calendar"]) {
		await click("[data-do=google-list][data-id=" + service + "]");
		await shot("Simulated-" + service);
		await close();
	}
	await go("Today");
	await wait(1400);
	phone = await browser.newContext({
		viewport: { width: 390, height: 844 },
		storageState: await context.storageState(),
	});
	await context.close();
	p = await phone.newPage();
	p.setDefaultTimeout(6500);
	p.on("pageerror", (e) => errors.push(e.message));
	await p.goto(app.url);
	await at(".banner").waitFor();
	await shot("Mobile-Today");
	await act("theme");
	await shot("Mobile-Glacier");
	await click(".mobile [data-go=More]");
	await shot("Mobile-commands");
	await close();
	for (const k of [
		"Library",
		"Search",
		"Ask",
		"Studio",
		"Planner",
		"Notebook",
		"Timeline",
		"Constellation",
		"Tasks",
		"Flashcards",
		"Collections",
		"Memory",
		"Settings",
	]) {
		if (["Library", "Ask", "Studio"].includes(k))
			await click(".mobile [data-go=" + k + "]");
		else if (k === "Search") await at("#filter").fill("ridge");
		else {
			await click(".mobile [data-go=More]");
			await click(".palette [data-go=" + k + "]");
		}
		await shot("Mobile-" + k);
	}
	await act("logout");
	await at("[name=email]").waitFor();
	await shot("Mobile-Sign-in");
	assert.deepEqual(errors, []);
} finally {
	const recording = desktop.video();
	await phone?.close();
	await context.close();
	try {
		if (recording) await rename(await recording.path(), dir + "/RecallOS.webm");
	} finally {
		await browser.close();
		await app.close();
	}
}
const hasVideo = await access(dir + "/RecallOS.webm").then(
	() => true,
	() => false,
);
await writeFile(
	dir + "/index.html",
	`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RecallOS gallery</title><style>body{color-scheme:dark;background:#0c0e15;color:#f3eff5;font:16px system-ui;margin:4vw}h1{color:#ff9977}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:20px}a{color:inherit;text-decoration:none;display:grid;gap:12px;padding:12px;background:#191c28;border-radius:14px}img{width:100%;height:250px;object-fit:contain}video{width:min(100%,900px);margin:20px auto;display:block}</style><h1>RecallOS</h1><p>${shots.length} screens · Local demo workspace · Drive and Calendar lists are simulated · Select a view for the full image.</p>${hasVideo ? '<video controls preload="metadata" poster="05-Today.png" src="RecallOS.webm"></video>' : ""}<main>${shots.map((x) => '<a href="' + x.file + '"><img loading="lazy" alt="" src="' + x.file + '">' + x.name.replaceAll("-", " ") + "</a>").join("")}</main></html>`,
);
