import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { serve } from "./server.ts";
import assert from "node:assert/strict";
const app = await serve(0, "memory://");
const b = await chromium.launch({ channel: "chrome" });
try {
	for (let n = 1; n <= 3; n++) {
		const page = await b.newPage({
			viewport: { width: 1366, height: 768 },
			reducedMotion: "reduce",
		});
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.addInitScript(() => {
			const v = (window.metrics = {
				cls: 0,
				lcp: null,
				interactions: {},
				slowest: null,
			});
			new PerformanceObserver((l) => {
				for (const x of l.getEntries()) if (!x.hadRecentInput) v.cls += x.value;
			}).observe({ type: "layout-shift", buffered: true });
			new PerformanceObserver((l) => {
				for (const x of l.getEntries()) v.lcp = x.startTime;
			}).observe({ type: "largest-contentful-paint", buffered: true });
			new PerformanceObserver((l) => {
				for (const x of l.getEntries()) {
					if (!x.interactionId) continue;
					if (!v.slowest || x.duration > v.slowest.duration) {
						v.slowest = {
							name: x.name,
							element:
								x.target?.dataset?.do ||
								x.target?.name ||
								x.target?.tagName ||
								"detached",
							duration: x.duration,
							queueMs: x.processingStart - x.startTime,
							handlerMs: x.processingEnd - x.processingStart,
							presentationMs: Math.max(
								0,
								x.duration - (x.processingEnd - x.startTime),
							),
						};
					}
					v.interactions[x.interactionId] = Math.max(
						v.interactions[x.interactionId] || 0,
						x.duration,
					);
				}
			}).observe({ type: "event", durationThreshold: 16, buffered: true });
		});
		await page.goto(app.url);
		await page.waitForSelector("[name=email]");
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(450);
		const result = await page.evaluate(() => {
			const nav = performance.getEntriesByType("navigation")[0];
			return {
				ttfb: nav.responseStart,
				initialBytes: performance
					.getEntriesByType("resource")
					.reduce((a, x) => a + x.transferSize, nav.transferSize),
			};
		});
		const metrics = async () =>
			Object.fromEntries(
				(await cdp.send("Performance.getMetrics")).metrics.map((x) => [
					x.name,
					x.value,
				]),
			);
		const initial = await metrics();
		await page.fill("[name=email]", randomUUID() + "@example.org");
		await page.fill("[name=password]", randomUUID());
		await page.click(".auth .primary");
		await page.waitForSelector(".banner");
		const start = performance.now();
		await page.click("[data-do=sample]");
		await page.waitForSelector(".doc");
		result.sampleClickToRow = performance.now() - start;
		await page.evaluate(() => {
			const s = window.eval("state"),
				doc = s.items.find((x) => x.kind === "doc");
			s.items = Array.from({ length: 100 }, (_, i) => ({
				...doc,
				id: crypto.randomUUID(),
				title: "Library sample " + i,
				body: {
					...doc.body,
					chunks: [
						{ page: 1, text: doc.body.chunks[0].text + " Expedition " + i },
					],
				},
			}));
			window.render();
		});
		await page.waitForSelector("#filter");
		await page.fill("#filter", "Expedition 99");
		await page.waitForSelector("#results mark");
		assert.equal(await page.locator("#results .doc").count(), 1);
		result.searchMs = await page.evaluate(async () => {
			const start = performance.now(),
				el = document.querySelector("#filter");
			el.value = "Expedition 22";
			el.dispatchEvent(new Event("input", { bubbles: true }));
			await new Promise((r) =>
				requestAnimationFrame(() => requestAnimationFrame(r)),
			);
			return performance.now() - start;
		});
		await page.waitForTimeout(300);
		assert.equal(await page.innerText("#results mark"), "Expedition 22");
		const end = await metrics();
		const { cls, lcp, interactions, slowest } = await page.evaluate(
			() => window.metrics,
		);
		console.log(
			"Local Chromium run",
			n,
			JSON.stringify(
				{
					...result,
					lcp,
					cls,
					longestEventMs: Math.max(0, ...Object.values(interactions)),
					slowest,
					initialScriptMs: initial.ScriptDuration * 1000,
					heapBytes: end.JSHeapUsedSize,
				},
				(k, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v),
			),
		);
		await page.context().close();
	}
} finally {
	await b.close();
	await app.close();
}
