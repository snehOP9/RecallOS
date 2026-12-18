import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { serve } from "./server.ts";
import axe from "axe-core";
const sample =
	"We chose the northern route because the eastern bridge was closed. The telescope tracks distant stars above the valley. The expedition starts from Alpine Station. Night photography requires a steady tripod. The research team measures glacial retreat every summer.";
test("Source notes and scores are scoped, idempotent, restorable and private when shared", async (t) => {
	const app = await serve(0, "memory://");
	t.after(app.close);
	let cookie = "",
		space = "";
	const call = async (action: string, data: object = {}, status = 200) => {
		const res = await fetch(app.url + "/api", {
			method: "POST",
			headers: {
				origin: app.url,
				cookie,
				"content-type": "application/json",
				...(space ? { "x-recall-space": space } : {}),
			},
			body: JSON.stringify({ action, ...data }),
		});
		cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
		const json = await res.json();
		assert.equal(res.status, status, action + " " + (json.error || ""));
		return json;
	};
	const user = await call("signup", {
		email: randomUUID() + "@example.org",
		password: randomUUID(),
	});
	space = user.spaceId;
	const doc = (await call("ingest", { title: "Field notes", text: sample }))
		.items[0];
	const id = doc.id;
	const note = {
		id: randomUUID(),
		ordinal: 0,
		tag: "Decision",
		quote: "northern route",
		comment: "Private memo.",
	};
	await call(
		"annotate",
		{ id, note: { ...note, quote: "Invented claim" } },
		400,
	);
	await call("annotate", { id, note });
	await call("annotate", { id, note });
	const round = { id: randomUUID(), total: 3, correct: 2 };
	await call("score", { id, round: { ...round, correct: 4 } }, 400);
	await call("score", { id, round });
	const snapshot = await call("score", { id, round });
	assert.equal(snapshot.items[0].body.rounds.length, 1);
	assert.equal(snapshot.items[0].body.notes.length, 1);
	const collection = (
		await call("add", {
			kind: "collection",
			title: "Trail",
			body: JSON.stringify([id]),
		})
	).items[0];
	const link = await call("share", { id: collection.id });
	const shared = await (await fetch(app.url + link.path)).text();
	assert.match(shared, /glacial retreat/);
	assert.doesNotMatch(shared, /Private memo|score|correct/);
	const switched = await call("switch", { workspace: "Other" });
	await call("add", { kind: "task", title: "Stale write" }, 409);
	space = switched.spaceId;
	await call("score", { id, round }, 404);
	await call("annotate", { id, note }, 404);
	await call("unclip", { id, noteId: note.id }, 404);
	const restored = (await call("restore", { items: snapshot.items })).items[0];
	assert.equal(restored.body.notes[0].quote, note.quote);
	assert.equal(restored.body.rounds[0].correct, 2);
	const cleared = await call("unclip", { id: restored.id, noteId: note.id });
	assert.equal(cleared.items[0].body.notes.length, 0);
	await call("remove", { id: restored.id });
	assert.equal((await call("state")).items.length, 0);
});
test("Study Studio, notes, passage navigation, history, decision search and version changes", async (t) => {
	const live = process.env.RECALL_STUDIO_LIVE === "yes";
	const app = live ? null : await serve(0, "memory://");
	const url = app?.url ?? "https://recallos-ecru.vercel.app";
	const browser = await chromium.launch({ channel: "chrome" });
	const p = await browser.newPage({
		viewport: { width: 1440, height: 960 },
		reducedMotion: "reduce",
	});
	const errors: string[] = [];
	p.on("pageerror", (err) => errors.push(err.message));
	p.setDefaultTimeout(live ? 60000 : 8000);
	const email = "maya." + randomUUID() + "@example.org";
	let signed = false;
	const api = async (action: string, data: object = {}) => {
		const res = await p.request.post(url + "/api", {
			headers: { origin: url },
			data: { action, ...data },
			timeout: 60000,
		});
		assert.ok(res.ok(), action + " failed " + res.status());
		return res.json();
	};
	t.after(async () => {
		try {
			if (signed) await api("purge", { email });
		} finally {
			await browser.close();
			await app?.close();
		}
	});
	const at = (s: string) => p.locator(s).first(),
		click = (s: string) => at(s).click();
	const go = (k: string) => click(".rail [data-go=" + k + "]"),
		act = (k: string) => click("[data-do=" + k + "]:visible");
	const capture = async (name: string) => {
		if (!live) {
			const violations = await p.evaluate(async () =>
				(
					await axe.run(document, {
						runOnly: ["wcag2a", "wcag2aa", "wcag21aa"],
					})
				).violations
					.filter((x) => ["critical", "serious"].includes(x.impact ?? ""))
					.map((x) => [x.id, x.nodes[0].target]),
			);
			if (violations.length)
				errors.push(name + " " + JSON.stringify(violations));
		}
		const dialog = await at("dialog").isVisible();
		if (!dialog) await p.evaluate(() => window.scrollTo(0, 0));
		for (const width of [320, 390, 768, 1024, 1440]) {
			await p.setViewportSize({ width, height: 960 });
			if (
				!(await p.evaluate(
					() =>
						document.documentElement.scrollWidth <= innerWidth &&
						[...document.querySelectorAll("dialog[open]")].every(
							(d) => d.scrollWidth <= d.clientWidth + 1,
						),
				))
			)
				errors.push("overflow " + name + " " + width);
		}
		if (!live && process.env.RECALL_STUDIO_SHOTS === "yes") {
			await mkdir("Screenshots/Studio", { recursive: true });
			await p.mouse.move(5, 5);
			await p.waitForTimeout(100);
			await p.screenshot({
				path: "Screenshots/Studio/" + name + ".png",
				fullPage: !dialog,
			});
		}
	};
	if (!live)
		await p.route(
			"**/api",
			(route) =>
				route.fulfill({
					status: 503,
					json: { error: "Temporarily unavailable" },
				}),
			{ times: 1 },
		);
	await p.goto(url);
	if (!live) {
		await act("retryState");
	}
	await at("[name=email]").waitFor();
	await api("signup", { email, password: randomUUID() });
	signed = true;
	await api("ingest", {
		title: "Alpine field notes",
		text: sample.replace("northern", "western"),
	});
	await api("ingest", { title: "Alpine field notes", text: sample });
	await p.reload();
	await at(".banner").waitFor();
	if (!live) await p.evaluate(axe.source);
	await capture("01-Briefing");
	await go("Library");
	await click(".doc .link");
	await at("#inside").fill("tripod");
	assert.equal(await at("dialog mark").innerText(), "tripod");
	await capture("02-Source-reader");
	await act("paced");
	await at("#paceNext").click();
	assert.match(await at("#pacePos").innerText(), /phrase 2/i);
	await capture("12-Paced-reading");
	await p.selectOption("#paceSpeed", "450");
	await at("#pacePlay").click();
	await at("#pacePos:has-text('Phrase 3')").waitFor();
	await at("#pacePlay").click();
	await at("#paceBack").click();
	await at("dialog .passage p").evaluate((el) => {
		const r = document.createRange();
		r.setStart(el.firstChild!, 0);
		r.setEnd(el.firstChild!, "We chose the northern route".length);
		window.getSelection()!.removeAllRanges();
		window.getSelection()!.addRange(r);
	});
	await act("clip");
	assert.equal(
		await at("dialog [name=quote]").inputValue(),
		"We chose the northern route",
	);
	await p.selectOption("dialog [name=tag]", "Decision");
	await at("[name=comment]").fill(
		"Check whether the eastern bridge has reopened.",
	);
	await capture("03-Save-passage");
	await click("dialog form button.primary");
	await at(".clipping").waitFor();
	await capture("04-Notebook");
	await at("#noteQuery").fill("missing");
	assert.equal(await p.locator(".clipping").count(), 0);
	await at("#noteQuery").fill("reopened");
	const dl = p.waitForEvent("download");
	await act("markdown");
	assert.match(
		await readFile(await (await dl).path(), "utf8"),
		/northern route/,
	);
	await act("editNote");
	await at("dialog [name=comment]").fill("New private note");
	await click("dialog form button.primary");
	await at(".clipping:has-text('New private note')").waitFor();
	await act("passage");
	await act("practiceSource");
	await at("[data-action=practice]").waitFor();
	await p.selectOption("[name=count]", "3");
	await click("[data-action=practice] .primary");
	await at(".practice").waitFor();
	await capture("05-Quiz");
	await act("hint");
	if (!live)
		await p.route(
			"**/api",
			(route) =>
				route.fulfill({
					status: 503,
					json: { error: "Temporarily unavailable" },
				}),
			{ times: 1 },
		);
	await act("skipWord");
	await capture("06-Feedback");
	await act("nextQuestion");
	for (let i = 0; i < 2; i++) {
		await p.keyboard.press("1");
		await act("nextQuestion");
	}
	if (!live) {
		await at("[data-do=retrySave]").waitFor();
		await go("Notebook");
		await go("Studio");
		await act("retrySave");
	}
	await at("#record:has-text('Score saved')").waitFor();
	await capture("07-Results");
	await act("quizCard");
	await click("dialog .primary");
	await at("dialog").waitFor({ state: "hidden" });
	await act("retryQuiz");
	await at(".practice").waitFor();
	await act("exitQuiz");
	await capture("08-Study-studio");
	await p.selectOption("[name=style]", "write");
	await click("[data-action=practice] .primary");
	const prompt = await at(".practice h2").innerText();
	const word = sample
		.split(" ")
		.map((w) => w.replace(/[.,]/g, ""))
		.find((w) => sample.includes(prompt.replace("______", w)));
	assert.ok(word);
	await at("[name=word]").fill(word);
	await p.keyboard.press("Enter");
	await at(".reveal:has-text('Correct')").waitFor();
	await act("exitQuiz");
	await go("Timeline");
	await click("[data-id=trace]");
	await at("#traceQuery").fill("route");
	assert.equal(await p.locator(".trail article").count(), 2);
	await capture("09-Time-machine");
	await click("[data-id=decisions]");
	await capture("10-Decisions");
	await act("passage");
	await at("dialog .passage").waitFor();
	await act("close");
	await click("[data-id=diff]");
	await capture("11-Versions");
	assert.match(await at(".diff").innerText(), /western/);
	assert.match(await at(".diff").innerText(), /northern/);
	await p.reload();
	await go("Studio");
	await at(".roundLine").waitFor();
	await go("Notebook");
	assert.equal(await p.locator(".clipping").count(), 1);
	assert.deepEqual(errors, []);
});
