"use strict";
const $ = (s) => document.querySelector(s),
	root = $("#root"),
	modal = $("dialog");
const icons = {
	Planner: "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2",
	Studio: "M2 8l10-5 10 5-10 5z M6 11v6q6 6 12 0v-6 M22 8v7",
	Notebook: "M6 3h14v18H6zM3 7h5M3 12h5M3 17h5M12 7h4M12 11h4",
	pin: "M9 3h10l-1 2-3 1-1 5 3 3v1H5v-1l4-4 1-5z M11 15v7",
	bin: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
	edit: "M4 16l13-13 4 4-13 13-5 1zM14 6l4 4",
	arrow: "M4 12h15m-6-6 6 6-6 6",
	doc: "M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h4",
	spark: "M10 4Q10 13 2 13Q10 13 10 22Q10 13 18 13Q10 13 10 4 M19 2v6m-3-3h6",
	focus: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",

	Today: "M4 21h16 M2 16h20 M6 16a6 6 0 0 1 12 0 M12 2v4 M2 6l3 3 M22 6l-3 3",
	Ask: "M4 4h16v13H9l-5 4z M8 9h8 M8 13h5",
	Library: "M3 3v18h4V3z M10 3v18 M14 5l5 16 3-1-5-16z",
	Search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
	Constellation:
		"M8 7l8 3 M6 9l3 8 M12 18l6-5 M8 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M22 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M12 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
	Tasks: "M3 6l2 2 4-5 M12 6h9 M3 16l2 2 4-5 M12 16h9",
	Memory:
		"M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0 M6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0 M11 12h2",
	Flashcards: "M3 8h16v13H3z M6 4h16v14",
	Timeline: "M12 5v7l4 3 M12 2a10 10 0 1 0 .1 0",
	Collections: "M2 5h7l3 3h10v12H2z",
	Settings: "M2 7h6m5 0h9M8 5h5v4H8z M2 17h11m5 0h4 M13 15h5v4h-5z",
	More: "M3 6h18M3 12h18M3 18h18",
	theme: "M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z",
	add: "M4 12h16M12 4v16",
	close: "M5 5l14 14M19 5L5 19",
	logo: "M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
};
const icon = (k) =>
	`<svg aria-hidden="true" width="${k === "logo" ? 30 : 20}" height="${k === "logo" ? 30 : 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`;
const brand = `<div class="brand"><img src="/mark.svg" width="36" height="36" alt=""><span>RecallOS</span></div>`;
const art =
	'<div class="scene" aria-hidden="true"><canvas></canvas><i></i><i></i><i></i></div>';
let taskFilter = "all";
const glacier = () => document.documentElement.classList.contains("glacier");
const setTheme = () => {
	document.documentElement.classList.toggle(
		"light",
		localStorage.theme === "light" ||
			(localStorage.theme === "system" &&
				matchMedia("(prefers-color-scheme:light)").matches),
	);
	document.documentElement.classList.toggle(
		"narrow",
		localStorage.width === "Narrow",
	);
	document.documentElement.classList.toggle(
		"glacier",
		localStorage.theme === "glacier",
	);
	document.documentElement.classList.toggle(
		"still",
		localStorage.motion === "off",
	);
	for (const el of document.querySelectorAll(".themeName"))
		el.textContent =
			{ light: "Light", system: "System", glacier: "Glacier" }[
				localStorage.theme
			] || "Ember";
	if ($("#paletteChoice"))
		$("#paletteChoice").value = localStorage.theme || "ember";
	for (const el of document.querySelectorAll("[data-do=theme]")) {
		el.title = "Switch to " + (glacier() ? "Ember" : "Glacier");
		if (el.querySelector(".themeName"))
			el.setAttribute(
				"aria-label",
				el.querySelector(".themeName").textContent + " · Toggle theme",
			);
	}
	window.drawLandscape();
};
const e = (x) =>
	String(x ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
const button = (action, label, cls = "", id = "", title = "") =>
	`<button type="button" class="${cls}" data-do="${action}" data-id="${e(id)}" ${title ? `title="${e(title)}" aria-label="${e(title)}"` : ""}>${label}</button>`;
const theme = button(
	"theme",
	icon("theme") + '<span class="themeName"></span>',
	"flat tone",
	"",
	"Toggle theme",
);
let state = {},
	page = "Today",
	signup = location.hash !== "#login",
	current,
	busy = false,
	prefix = 0;
const list = (k) => state.items.filter((x) => x.kind === k),
	find = (id) => state.items.find((x) => x.id === id);
const menu = [
	"Today",
	"Ask",
	"Search",
	"Library",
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
];
const go = (k) =>
	`<button type="button" title="${k}" aria-label="${k === "Studio" ? "Study Studio" : k}" data-go="${k}" ${page === k || (k === "More" && !["Today", "Ask", "Library", "Studio"].includes(page)) ? 'aria-current="page"' : ""}>${icon(k)}<span>${k === "Studio" ? "Study" : k}</span></button>`;
const field = (name, label, type = "text", limit = 250) =>
	`<label>${label}<input required name="${name}" type="${type}" maxlength="${limit}"></label>`;
const area = (name, label, max = 5000) =>
	`<label>${label}<textarea required name="${name}" rows="4" maxlength="${max}"></textarea></label>`;
const form = (action, fields, submit) =>
	`<form data-action="${action}">${fields}<button class="primary">${submit}</button></form>`;
const add = button("ingest", icon("add") + "Add source", "primary");
const create = (k, title) =>
	button("create", icon("add") + title, "primary", k);
const ids = (x) => {
	try {
		return JSON.parse(x.body).filter((id) => find(id)?.kind === "doc");
	} catch {
		return [];
	}
};
const empty = (t) => `<p class="muted">${t}</p>`;
function auth() {
	const action = signup ? "Create account" : "Sign in";
	return `<main id="main" class="entry"><aside>${art}${brand}<h2>Your knowledge.<br><em>Connected.</em></h2><div class="signature"><span>01</span> &nbsp; / &nbsp; Alpine dusk</div></aside>
 <div class="corner">${theme}</div><div class="auth"><div class="eyebrow">Personal archive</div><h1>${signup ? "Start your archive" : "Welcome back"}</h1><p class="muted">${signup ? "Keep your notes and documents together. Ask questions and follow answers back to the page." : "Sign in to open your workspace."}</p>
 ${form(signup ? "signup" : "login", field("email", "Email", "email", 254).replace("required", "required autocomplete=username") + `<label>Password${signup ? " · 12+ characters" : ""}<input type="password" autocomplete="${signup ? "new" : "current"}-password" name="password" required minlength="12" maxlength="128"></label><small class="requirements" role="status">12–128 characters</small>${signup ? "" : `<label>Authenticator or recovery code if enabled<input name="code" autocomplete="one-time-code"></label>`}<label class="check"><input type="checkbox" name="remember"> Remember me for 30 days</label>`, action)}${button("passwordEye", "Show password", "flat")}
 <div class="flex"><small>${signup ? "Already have an account?" : "New to RecallOS?"}</small>${button("auth", signup ? "Sign in" : "Create account", "flat")}${button("forgot", "Forgot password?", "flat")}${button("offlineOpen", "Offline copies", "flat")}</div><div class="alert" role="alert"></div><small>Save a password recovery key in Account security. Email recovery requires a verified address and a configured sender.</small></div></main>`;
}
function row(x) {
	const { id, title, status, kind, body } = x;
	const update = (s, t) =>
		button("update", t, s === "active" ? "primary" : "", id + "|" + s);
	const content = ["edge", "collection"].includes(kind)
		? ids(x)
				.map((i) => button("open", e(find(i).title), "chip", i))
				.join(" ")
		: kind === "task"
			? e(
					/^\d{4}-\d\d-\d\d$/.test(body)
						? `Due ${body}`
						: body || "No due date",
				)
			: kind === "memory"
				? e(body)
				: "";
	const symbol = {
		doc: "doc",
		chat: "Ask",
		edge: "Constellation",
		collection: "Collections",
		task: "Tasks",
		card: "Flashcards",
		memory: "Memory",
	}[kind];
	return `<div class="row ${kind} ${status === "done" ? "complete" : ""}"><span class="glyph">${icon(symbol)}</span><div class="grow">${["doc", "chat"].includes(kind) ? button("open", e(title.length > 75 ? title.slice(0, 45) + "…" + title.slice(-18) : title), "link", id, title) : `<strong>${e(title)}</strong>`}<small>${date(x.created)} · ${kind === "card" ? (dueCard(x) ? "Ready for review" : "Next review " + e(status)) : e(status)}${kind === "doc" ? " · v" + e(body.version) + (body.ocr ? " · OCR" : "") : ""}</small>${content ? `<div class="flex muted">${content}</div>` : ""}</div>
 ${kind === "doc" ? button("pin", icon("pin"), "flat " + (body.pinned ? "pinned" : ""), id, (body.pinned ? "Unpin " : "Pin ") + title) : ""}
${kind === "doc" ? button("organize", icon("edit"), "flat", id, "Edit source " + title) : kind === "collection" ? button("members", "Edit members", "", id) : kind === "task" && status === "pending" ? `<label><input type="checkbox" name="review" value="${id}"> Select</label>${x.origin && find(x.origin) ? button("open", "Source", "", x.origin) : ""}` : ""}${kind === "task" ? button("edit", icon("edit"), "flat", id, "Edit task " + title) : ""}
${kind === "card" ? `<details><summary>Preview</summary><p>${e(body)}</p></details>` : ""}
 ${status === "pending" ? update(kind === "task" ? "open" : "active", kind === "task" ? "Confirm" : "Approve") : kind === "task" && status === "open" ? update("done", "Mark done") : kind === "task" ? update("open", "Reopen") : kind === "memory" ? update("pending", "Pause") : ""}
 ${kind === "collection" ? (x.shared ? button("revoke", "Revoke link", "", id, "Revoke link for " + title) : button("share", "Share", "", id)) : ""}
 ${button("remove", icon("bin"), "flat danger", id, (kind === "task" && status === "pending" ? "Dismiss " : "Delete ") + title)}</div>`;
}
const rows = (xs, t) =>
	xs.length
		? `<small role="status">${xs.length} ${xs.length === 1 ? "item" : "items"}</small>` +
			xs.slice(0, limit).map(row).join("") +
			moreRows(xs.length)
		: empty(t);
function response(result) {
	const citation = (h, i) =>
		button("hit", `[c${i + 1}] ${e(h.title)} · Page ${e(h.page)}`, "chip", i);
	const overview = result.kind === "overview" || result.kind === "comparison";
	const entries = result.hits.map(
		(h, i) =>
			`<section class="extract"><div class="flex spread"><h3>${e(h.label)}</h3>${button("studyHit", icon("Flashcards") + "Make card", "flat", i)}</div><p dir="auto">${e(h.excerpt)}</p>${citation(h, i)}</section>`,
	);
	const split = result.kind === "comparison";
	const body = split
		? `<div class="compare">${[result.source, result.compare].map((id) => `<div><h3>${e(find(id)?.title)}</h3>${entries.filter((_, i) => result.hits[i].id === id).join("")}</div>`).join("")}</div>`
		: entries.join("");
	return `<div class="panel"><div class="flex spread"><div class="eyebrow">${icon("spark")} ${split ? "Source comparison" : overview ? "Document overview" : "Archive answer"}</div>${button("copyAnswer", "Copy answer", "flat")}</div><h2 dir="auto">${e(result.question)}</h2>
 ${overview ? `<small>Selected excerpts from ${split ? "both sources" : e(result.hits[0]?.title)}. Open a citation to check its context.</small>${body}` : `<p dir="auto">${e(result.text)}</p><div class="flex">${result.hits.slice(0, 3).map(citation).join("")}</div>`}</div>
 ${result.preferences?.length ? `<details open><summary>Active preferences</summary>${result.preferences.map((t) => `<p>${e(t)}</p>`).join("")}</details>` : ""}
 ${result.hits.length ? `<details><summary>Retrieval inspector</summary>${result.hits.map((h, i) => `<p><strong>[c${i + 1}] ${e(h.title)}</strong> · Page ${e(h.page)} · ${overview ? e(h.label) : "Rank score " + Number(h.score).toFixed(4)}</p><p>${e(h.text)}</p>`).join("")}</details>` : ""}`;
}
function askView(docs) {
	const options = docs
		.map(
			(d) =>
				`<option value="${e(d.id)}" ${current?.source === d.id ? "selected" : ""}>${e(d.title)} · v${e(d.body.version)}</option>`,
		)
		.join("");
	return form(
		"ask",
		`<div class="flex"><label class="grow">Search within<select name="source"><option value="">All sources</option>${options}</select></label>${button("overview", icon("spark") + "Explain document", "", "")}${docs.length >= 2 ? button("compare", icon("Constellation") + "Compare two") : ""}</div>${area("query", "Question", 1000)}`,
		"Ask archive",
	);
}
function startAsk(id) {
	navigate("Ask");
	$("[name=source]").value = id;
	$("[name=query]").focus();
}
function explain(docId) {
	if (!list("doc").length) return source();
	run("ask", {
		query: "Explain this document",
		...(docId ? { source: docId } : {}),
	});
}
function chooseSources(compare) {
	const docs = list("doc");
	const sourceId = $("[name=source]").value;
	const options = docs
		.map(
			(d) =>
				`<option value="${e(d.id)}">${e(d.title)} · v${d.body.version}</option>`,
		)
		.join("");
	show(
		compare ? "Compare sources" : "Explain a document",
		form(
			"ask",
			`<input name="query" type="hidden" value="${compare ? "Compare these sources" : "Explain this document"}"><label>${compare ? "First source" : "Source"}<select name="source">${options}</select></label>${compare ? `<label>Second source<select name="compare">${options}</select></label>` : ""}`,
			compare ? "Compare sources" : "Explain document",
		),
	);
	const first = $("dialog [name=source]");
	if (sourceId) first.value = sourceId;
	if (compare) {
		const second = $("dialog [name=compare]");
		const sync = () => {
			for (const option of second.options)
				option.disabled = option.value === first.value;
			if (second.value === first.value)
				second.value = docs.find((x) => x.id !== first.value).id;
		};
		first.onchange = sync;
		sync();
	}
}
function graph() {
	const links = list("edge").filter(
		(x) => x.status === "active" && ids(x).length === 2,
	);
	if (!links.length) return empty("Approve a connection to draw it here.");
	const nodes = [...new Set(links.flatMap(ids))];
	const pos = (id) => {
		const a = (nodes.indexOf(id) * 6.283185) / nodes.length;
		return [180 + 140 * Math.cos(a), 180 + 140 * Math.sin(a)];
	};
	return `<svg class="graph" viewBox="0 0 360 360" aria-hidden="true">${links.map((l) => `<path stroke="currentColor" d="M${ids(l).map(pos).join(" L")}"/>`).join("")}${nodes.map((id, i) => `<g data-node="${e(id)}" transform="translate(${pos(id)})"><title>${e(find(id).title)}</title><circle r="15" fill="currentColor"/><text y="5" fill="var(--paper)" text-anchor="middle">${i + 1}</text></g>`).join("")}</svg><div class="flex">${nodes.map((id, i) => button("open", i + 1 + ". " + e(find(id).title), "chip", id)).join("")}</div>`;
}
function sources() {
	const query = $("#filter")?.value.toLowerCase().trim() || "";
	const type = $("#format")?.value,
		tag = $("#tagFilter")?.value,
		pinned = $("#pinned")?.checked;
	const since = $("#since")?.value;
	const matches = list("doc")
		.filter(
			(x) => (!tag || x.body.tags?.includes(tag)) && (!pinned || x.body.pinned),
		)
		.filter(
			(x) =>
				(!type || x.title.toLowerCase().endsWith("." + type)) &&
				(!since || localDate(x.created) >= since) &&
				([
					x.title,
					...(x.body.tags || []),
					...(x.body.notes || []).flatMap((n) => [n.tag, n.quote, n.comment]),
				].some((v) => v.toLowerCase().includes(query)) ||
					x.body.chunks.some((h) => h.text.toLowerCase().includes(query))),
		);
	if (!matches.length)
		return empty(
			list("doc").length
				? "No matching sources."
				: "Add a source to browse your archive.",
		);
	if (page === "Timeline") {
		const grouped = new Map();
		for (const x of matches) {
			const key = date(x.created);
			if (!grouped.has(key)) grouped.set(key, []);
			grouped.get(key).push(x);
		}
		return Array.from(
			grouped,
			([key, items]) =>
				`<section><h2>${key}</h2>${items.map(row).join("")}</section>`,
		).join("");
	}
	return (
		matches
			.sort(
				$("#sort")?.value === "Title"
					? (a, b) => a.title.localeCompare(b.title)
					: $("#sort")?.value === "Oldest"
						? (a, b) => a.created.localeCompare(b.created)
						: pinsFirst,
			)
			.slice(0, limit)
			.map((x) => {
				const match =
					query &&
					x.body.chunks.find((h) => h.text.toLowerCase().includes(query));
				if (!match) return row(x);
				const start = Math.max(0, match.text.toLowerCase().indexOf(query) - 50);
				return (
					row(x) +
					`<p class="muted">Page ${e(match.page)} · ${highlight(match.text.slice(start, start + 200), query)}</p>`
				);
			})
			.join("") + moreRows(matches.length)
	);
}
function highlight(text, query) {
	const i = text.toLowerCase().indexOf(query);
	return i < 0
		? e(text)
		: e(text.slice(0, i)) +
				"<mark>" +
				e(text.slice(i, i + query.length)) +
				"</mark>" +
				e(text.slice(i + query.length));
}
const pinsFirst = (a, b) => Number(!!b.body.pinned) - Number(!!a.body.pinned);
const dueCard = (x) => x.status === "active" || x.status <= day();
const byDate = (a, b) => (a.body || "9999").localeCompare(b.body || "9999");
const jump = (k, label, cls = "flat") =>
	`<button class="${cls}" data-go="${k}">${label}${icon("arrow")}</button>`;
function today(docs) {
	const hour = Number(
			new Intl.DateTimeFormat("en-GB", {
				timeZone: state.zone,
				hour: "2-digit",
				hourCycle: "h23",
			}).format(new Date()),
		),
		who = state.email
			.split("@")[0]
			.split(/[._+-]/)[0]
			.slice(0, 18);
	const tasks = list("task")
			.filter((x) => x.status === "open")
			.sort(byDate),
		pending = state.items.filter((x) => x.status === "pending"),
		cards = list("card").filter(dueCard);
	const day = new Intl.DateTimeFormat("sv-SE", { timeZone: state.zone }).format(
		new Date(),
	);
	const overdue = tasks.filter((t) => t.body && t.body < day).length,
		due = tasks.filter((t) => t.body === day).length;
	const stats = [
		["Library", docs.length, "Sources"],
		["Tasks", tasks.length, "Open tasks"],
		["Flashcards", cards.length, "Due cards"],
		["Collections", list("collection").length, "Collections"],
	];
	const section = (k, title, html) =>
		`<section class="box"><div class="flex spread"><h2>${title}</h2>${jump(k, "View all")}</div>${html}</section>`;
	return `<section class="banner">${art}<div class="eyebrow">${new Date().toLocaleDateString(undefined, { timeZone: state.zone, weekday: "long", month: "long", day: "numeric" })}</div><h1>Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, ${e(who.charAt(0).toUpperCase() + who.slice(1))}<em>.</em></h1><div class="flex">${add}${docs.length ? jump("Ask", icon("spark") + "Ask archive", "glass") : button("sample", "Try a sample", "glass")}</div></section>
 <div class="stats">${stats.map(([k, v, t]) => `<button data-go="${k}" data-stat="yes"><span class="glyph">${icon(k)}</span><span><b>${v}</b>${t}</span>${icon("arrow")}</button>`).join("")}</div>
 <section class="brief flex spread"><div><div class="eyebrow">${icon("Today")} Daily briefing</div><div class="flex">${button("dueTasks", overdue + " overdue", "flat", "overdue") + button("dueTasks", due + " due today", "flat", "today")}${button("dueQueue", cards.length + (cards.length === 1 ? " card due" : " cards due"), "flat")}${pending.length ? button("inbox", pending.length + " to review", "flat") : ""}</div></div><div class="flex">${jump("Planner", icon("Planner") + "Plan my week")}${jump("Studio", icon("Studio") + "Study Studio", "primary")}</div></section>${planner.bookmarks()}
 <div class="columns"><div>${section("Library", docs.some((d) => d.body.pinned) ? "Pinned & recent" : "Latest sources", docs.length ? rows(docs.sort(pinsFirst).slice(0, 5)) : empty("Add your first document, link or note to start your library.") + button("ingest", "Choose a source"))}
 ${pending.length ? `<section class="box" id="inbox"><h2>For review</h2>${rows(pending)}</section>` : ""}</div>
 <div>${section("Tasks", "Open tasks", rows(tasks.slice(0, 4), "No open tasks.") + create("task", "New task"))}
 <section class="box study"><div class="eyebrow">${icon("Flashcards")} Study session</div><h2>${cards.length ? cards.length + " ready for review" : "No cards due"}</h2>${jump("Flashcards", cards.length ? "Start review" : "Open flashcards")}</section></div></div>`;
}
function view() {
	const docs = list("doc");
	const heading = (action = "") =>
		`<div class="heading flex spread"><h1>${icon(page)}${page}</h1>${action}</div>`;
	switch (page) {
		case "Today":
			return today(docs);
		case "Planner":
			return planner.view();
		case "Studio":
			return studio.stage();
		case "Notebook":
			return studio.notebook();
		case "Library":
		case "Search":
		case "Timeline":
			if (page === "Timeline" && studio.isTrace())
				return heading(add) + studio.timelineTabs() + studio.archive(docs);
			return (
				heading(add) +
				(page === "Timeline" ? studio.timelineTabs() : "") +
				`<p>${docs.length} of 100 sources · ${docs.length === 100 ? "Switch workspace to add more." : "Search titles, passages, labels and tags."}</p>${page === "Library" && docs.length && !localStorage.hideGuide ? `<div class="flex guide"><strong>Latest · ${e(docs[0].title.slice(0, 38))}</strong>${button("quickAsk", "Ask this source", "", docs[0].id)}${button("quickQuiz", "Start quiz", "", docs[0].id)}${button("guideRead", "Read", "", docs[0].id)}${create("card", "New card")}${button("hideGuide", "Dismiss", "flat")}</div>` : ""}<section class="flex filters"><label class="grow">Search library<input type="search" id="filter"></label><button type="button" class="flat filterToggle" aria-expanded="false" data-do="toggleFilters">Filters and sort</button>${page === "Timeline" ? '<label>Added since<input type="date" id="since"></label>' : '<label>Extension<select id="format"><option value="">All sources</option><option>pdf</option><option>docx</option><option>csv</option><option>txt</option><option>md</option><option>png</option><option>jpg</option><option>jpeg</option></select></label>'}<label class="check"><input type="checkbox" id="pinned"> Pinned only</label><label>Tag<select id="tagFilter"><option value="">Any tag</option>${Array.from(
					new Set(docs.flatMap((x) => x.body.tags || [])),
				)
					.map((t) => `<option>${e(t)}</option>`)
					.join(
						"",
					)}</select></label><label>Sort<select id="sort"><option>Pinned first</option><option>Title</option><option>Oldest</option></select></label>${button("clearFilters", "Clear filters")}</section>${page === "Library" ? libraryTools.controls() : ""}<div id="results" aria-live="polite"></div>`
			);
		case "Ask":
			if (!docs.length)
				return (
					heading() +
					empty(
						"Add a source to get a cited answer. You can draft a question now.",
					) +
					add +
					button("sample", "Try a sample") +
					askView([])
				);
			return (
				heading() +
				empty(
					"Ask across your library or choose a source for a cited overview.",
				) +
				askView(docs) +
				`<div aria-live="polite">${current ? response(current) : ""}</div><h2>History</h2>` +
				rows(list("chat"), "Your questions will appear here.")
			);
		case "Constellation":
			return (
				heading(create("edge", "Connect")) +
				graph() +
				"<h2>Connections</h2>" +
				rows(list("edge"), "Add two documents to connect them.")
			);
		case "Tasks":
			return (
				heading(create("task", "New task")) +
				'<div class="flex tabs">' +
				["all", "open", "pending", "done", "overdue", "today"]
					.map((t) =>
						button("filterTasks", t, taskFilter === t ? "selected" : "", t),
					)
					.join("") +
				"</div>" +
				(list("task").some((x) => x.status === "pending")
					? button("bulk", "Confirm selected", "", "yes") +
						button("bulk", "Dismiss selected", "", "no")
					: "") +
				`<div class="filters"><label>Search tasks<input type="search" id="taskQuery"></label></div><div id="taskRows">${taskRows("")}</div>`
			);
		case "Collections":
			return (
				heading(create("collection", "New collection")) +
				rows(list("collection"), "Group documents from your library.")
			);
		case "Memory":
			return (
				heading(create("memory", "New preference")) +
				empty(
					"Only approved preferences are shown alongside answers. Delete a preference to stop using it.",
				) +
				rows(list("memory"), "No preferences saved.")
			);
		case "Flashcards": {
			const due = list("card").filter(dueCard),
				card = due[0];
			return (
				heading(create("card", "New card")) +
				(card
					? `<section class="box study deck"><div class="eyebrow">Review queue · ${due.length} left</div><h2>${e(card.title)}</h2><details><summary>Reveal answer</summary><p>${e(card.body)}</p><div class="flex">${button("update", "Again · " + day(1), "", card.id + "|again")}${button("update", "Easy · " + day(Math.min(180, (card.interval || 2) * 2)), "primary", card.id + "|easy")}</div></details></section>`
					: empty("No cards due for review.")) +
				'<h2>Manage cards</h2><label class="check"><input type="checkbox" id="reviewOnly"> Due only</label><div id="managedCards">' +
				rows(list("card"), "Create a card to begin reviewing.") +
				"</div>"
			);
		}
		case "Settings":
			return (
				heading() +
				`<div class="settings"><section><h2>Google connections</h2><p>Drive imports only files you select. Calendar shows upcoming events. Both use read-only access.</p>${[
					"drive",
					"calendar",
				]
					.map((service) => {
						const name = service === "drive" ? "Drive" : "Calendar",
							connected = (state.google || []).includes(service);
						return `<div class="service flex spread ${connected ? "connected" : ""}"><p><strong>Google ${name}</strong> · ${connected ? "Connected" : "Not connected"}</p><div class="flex">${connected ? button("google-list", service === "drive" ? "Browse Drive" : "View Calendar", "", service) + button("google-disconnect", "Disconnect", "", service) : button("google-connect", "Connect " + name, "", service)}</div></div>`;
					})
					.join("")}</section>` +
				`<section><h2>${e(state.email)}</h2><div class="flex">${button("logout", "Sign out")}${button("theme", "Toggle theme")}${button("motion", localStorage.motion === "off" ? "Enable motion" : "Reduce motion")}${button("help", "Keyboard shortcuts")}</div></section><section><h2>Workspace</h2>${spaces()}${form("switch", field("workspace", "New workspace name", "text", 60), "Create workspace")}</section>${settings()}<section><h2>Privacy</h2>${empty("Plain text backup · " + e(summary(state.items)) + ". Excludes original files, Trash, public links and account credentials. Restore supports 2,000 items, up to 32 MiB expanded and 4.3 MB in transit. Keep private.")}${button("export", "Export JSON")}</section>
				<section><h2>Import</h2>${state.items.length ? empty("Open an empty workspace to restore your backup.") : empty("Preview a backup before import. Preferences require approval.") + form("restore", '<label>RecallOS export<input type="file" name="file" required accept=".json"></label>', "Import JSON")}</section>
				<section><h2>Delete account</h2><p>Removes saved searches from this browser. Downloaded files, offline copies and data on other devices must be removed separately.</p>${form("purge", field("email", "Type your email to delete all workspaces permanently", "email", 254), "Delete account")}</section></div>`
			);
	}
}
function render() {
	modal.close();
	root.innerHTML = !state.email
		? auth()
		: `<div class="shell"><nav class="rail" aria-label="Archive">${brand}${navRail()}<footer>${button("help", icon("More") + "Shortcuts", "flat")}</footer></nav><div><header><div class="grow">${button("settings", icon("Collections") + e(state.workspace), "flat workspace")}</div>${headerTools()}<div class="flex">${button("palette", icon("Search") + '<span class="desktop">Quick find</span><kbd>Ctrl K</kbd>', "quick", "", "Quick find Ctrl K")}${button("focus", icon("focus"), "flat desktop", "", "Toggle focus mode")}${theme}${button("profile", e(state.email.charAt(0).toUpperCase()), "avatar", "", "Account settings")}</div></header><main id="main" tabindex="-1" class="content"><div class="alert" role="alert"></div>${childNav()}${view()}</main></div><nav class="mobile" aria-label="Mobile">${["Today", "Library", "Ask", "Studio", "More"].map(go).join("")}</nav></div>`;
	document.title = (state.email ? page : "Personal archive") + " · RecallOS";
	if ($("#results")) $("#results").innerHTML = sources();
	setTheme();
	studio.setup();
	setupWork();
	libraryTools.setup();
	window.scrollTo(0, 0);
}
modal.addEventListener("close", () => {
	if (!modal.open) {
		modal.replaceChildren();
		if (
			state.email &&
			["Today", "Planner"].includes(page) &&
			history.state?.doc
		) {
			const y = scrollY;
			render();
			window.scrollTo(0, y);
		}
		if (history.state?.doc && !popping)
			history.replaceState({ ...history.state, doc: null }, "");
		if (pendingSync && !busy) {
			pendingSync = false;
			syncTab();
		}
	}
});
function show(title, html) {
	modal.innerHTML = `<div class="flex spread heading"><h2 id="modalTitle" class="grow">${e(title)}</h2>${button("close", icon("close"), "flat", "", "Close")}</div><div role="alert" class="alert"></div>${html}<div role="status"></div>`;
	modal.showModal();
	modal.scrollTop = 0;
	recoverDraft();
	const group = modal.querySelector("[name=ids]")?.form;
	if (group) {
		group
			.querySelector("[name=ids]")
			.closest("label")
			.insertAdjacentHTML(
				"beforebegin",
				'<label>Filter sources<input id="optionsFilter" type="search"></label><p class="count" role="status"></p>',
			);
		selection(group);
	}

	modal.querySelector("input:not([type=hidden]),textarea")?.focus();
}
function problem(msg) {
	const target = $(modal.open ? "dialog .alert" : ".alert") || $(".notice");
	target.textContent = msg;
	target.scrollIntoView({ block: "nearest" });
}

async function indexFiles(files, force) {
	if (busy || !files.length) return;
	if (files.length > 10) return problem("Choose up to 10 files at once.");
	const ctrl = new AbortController(),
		signal = ctrl.signal;
	busy = true;
	const results = [];
	let timedOut = false;
	let saved = 0;
	const stop = () => ctrl.abort();
	modal.addEventListener("cancel", stop);
	const draw = (i, file) => {
		modal.innerHTML =
			'<div class="flex spread heading"><h2 id="modalTitle">Import sources</h2><button type="button" id="stopImport">Cancel</button></div><div class="eyebrow">File ' +
			(i + 1) +
			" of " +
			files.length +
			'</div><h3 class="filename">' +
			e(file.name) +
			'</h3><progress aria-label="Import progress" max="' +
			files.length +
			'" value="' +
			i +
			'"></progress><p role="status">Preparing file…</p><div id="preview"></div>';
		modal.querySelector("#stopImport").onclick = stop;
	};
	try {
		for (const [i, file] of files.entries()) {
			if (signal.aborted) break;
			draw(i, file);
			const status = modal.querySelector("[role=status]");
			const progress = (txt) => {
				status.textContent = txt;
			};
			let timer;
			try {
				const data = await Promise.race([
					window.prepareSource(file, force, progress, signal),
					new Promise((_, reject) => {
						signal.addEventListener("abort", () => reject(Error("Cancelled")), {
							once: true,
						});
						timer = setTimeout(() => {
							timedOut = true;
							reject(Error("Reading took too long. Split this file or retry."));
							stop();
						}, 300000);
					}),
				]);
				clearTimeout(timer);
				if (data.pages) data.workspace = state.workspace;
				const confidence = data.confidence;
				delete data.confidence;
				if (data.ocr) {
					progress(
						"Review the recognized text before saving. Correct any errors below. Only text will be indexed.",
					);
					const box = modal.querySelector("#preview");
					box.innerHTML =
						data.pages
							.map(
								(t, j) =>
									"<label>Page " +
									(j + 1) +
									(confidence.some((v) => v.page === j + 1)
										? " · OCR confidence " +
											confidence.find((v) => v.page === j + 1).score +
											"%"
										: "") +
									'<textarea rows="6" maxlength="200000">' +
									e(t) +
									"</textarea></label>",
							)
							.join("") +
						'<div class="flex"><button id="confirmScan" class="primary">Save recognized text</button><button id="skipScan">Skip file</button></div>';
					const ok = await new Promise((resolve) => {
						$("#confirmScan").onclick = () => resolve(true);
						$("#skipScan").onclick = () => resolve(false);
						signal.addEventListener("abort", () => resolve(false), {
							once: true,
						});
					});
					if (!ok) {
						results.push([file.name, "Skipped"]);
						continue;
					}
					data.pages = Array.from(
						box.querySelectorAll("textarea"),
						(t) => t.value,
					);
					box.replaceChildren();
				}
				if (signal.aborted) break;
				progress("Indexing…");
				$("#stopImport").textContent = "Stop after file";
				state = await api("ingest", data);
				current = null;
				saved++;
				results.push([file.name, "Indexed"]);
			} catch (error) {
				if (!state.email) return;
				results.push([
					file.name,
					signal.aborted && !timedOut
						? "Stopped"
						: error.message ||
							"Could not read this file. Try a different format.",
				]);
			} finally {
				clearTimeout(timer);
			}
		}
	} finally {
		modal.removeEventListener("cancel", stop);
		busy = false;
		if (state.email) {
			if (saved) {
				page = "Library";
				send("change");
				route();
				render();
			} else if (signal.aborted && !timedOut) modal.close();
			else source();
			if (
				results.length &&
				saved < files.length &&
				(!signal.aborted || timedOut)
			) {
				const report = results
					.map(([name, msg]) => name + " — " + msg)
					.join("\n");
				if (saved)
					show(
						"Indexed " + saved + " of " + files.length,
						"<p>" + e(report) + "</p>" + add,
					);
				else problem(report);
			}
		}
	}
}
function source(tab = "file", revision = "") {
	if (list("doc").length >= 100)
		return show(
			"100 of 100 sources",
			empty("Choose another workspace or create one in Settings.") +
				go("Settings"),
		);
	const tabs = { file: "File", note: "Note", url: "Web page" };
	const forms = {
		file: form(
			"file",
			'<label class="dropzone">Choose files or drop them here<input type="file" name="file" required multiple accept=".pdf,.docx,.txt,.md,.csv,.jpg,.jpeg,.png"><small>Up to 10 files · PDF 25 MiB · PNG or JPEG 10 MiB · DOCX, TXT, Markdown or CSV 3 MiB each</small></label><label><input type="checkbox" name="scan"> Scan every PDF page</label><small>English text recognition runs on this device for images and PDF pages without text. Review up to 25 scanned pages per file.</small>',
			"Index file",
		),
		note: form(
			"ingest",
			field("title", "Title") +
				(revision
					? ""
					: '<details><summary>Insert a note template</summary><div class="flex">' +
						["Research", "Meeting", "Reading"]
							.map((k) => button("insertTemplate", k, "", k))
							.join("") +
						"</div></details>") +
				area("text", "Note", 200000),
			"Save note",
		),
		url: form(
			"ingest",
			field("url", "Public web address", "url", 2048),
			"Index page",
		),
	};
	show(
		"Add source",
		'<div class="flex">' +
			Object.entries(tabs)
				.map(([k, label]) =>
					button("source", label, k === tab ? "selected" : "", k),
				)
				.join("") +
			"</div>" +
			(revision
				? forms[tab].replace("<form ", `<form data-revision="${e(revision)}" `)
				: forms[tab]),
	);
}
function createDialog(kind) {
	const names = {
		task: "Task",
		memory: "Preference",
		card: "Question",
		edge: "Relationship",
		collection: "Collection",
	};
	const docs = list("doc");
	if (
		["edge", "collection"].includes(kind) &&
		docs.length < (kind === "edge" ? 2 : 1)
	)
		return show(names[kind], empty("Add sources to your library first.") + add);
	const extra = {
		task: field("body", "Due date (optional)", "date").replace("required", ""),
		memory: empty("This will stay pending until you approve it."),
		card: area("body", "Answer"),
		edge: "<strong>Choose two sources</strong>",
		collection: "<strong>Choose sources</strong>",
	};
	show(
		names[kind],
		form(
			"add",
			'<input type="hidden" name="kind" value="' +
				kind +
				'">' +
				field("title", names[kind]) +
				extra[kind] +
				(["edge", "collection"].includes(kind)
					? docs
							.map(
								(d) =>
									`<label><input type="checkbox" name="ids" value="${e(d.id)}"> ${e(d.title)}</label>`,
							)
							.join("")
					: ""),
			"Save",
		),
	);
}
function navigate(k) {
	if (k === "More")
		return show(
			"More",
			`<div class="palette">${["Tasks", "Settings", "Planner", "Notebook", "Collections", "Timeline", "Constellation", "Flashcards", "Memory"].map(go).join("")}</div>`,
		);
	snapshot();
	limit = 35;
	if (k === "Search") k = "Library";
	page = k;
	route();
	taskFilter = "all";
	render();
	$("#main").focus({ preventScroll: true });
}
function palette() {
	show(
		"Commands",
		'<button data-do="fullSearch" type="button">Search all text</button><small id="noTitles" role="status"></small><label>Find a command or document<input id="commands" type="search"></label><div class="palette">' +
			menu
				.filter((x) => x !== "Search")
				.map(go)
				.join("") +
			button("ingest", "Add source") +
			[...recentQueries]
				.reverse()
				.map((q) => button("recent", "Recent · " + e(q), "", q))
				.join("") +
			button("theme", "Toggle theme") +
			button("focus", "Toggle focus mode") +
			button("help", "Keyboard shortcuts") +
			"<hr>" +
			list("doc")
				.map((x) => button("open", e(x.title), "", x.id))
				.join("") +
			"</div>",
	);
}
async function api(action, data = {}) {
	const generation = epoch;
	const payload = await requestBody({ ...data, action });
	if (generation !== epoch) throw Error("Session changed.");
	const res = await fetch("/api", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...(payload.compressed ? { "X-Recall-Compression": "gzip" } : {}),
			...(state.spaceId
				? {
						"X-Recall-Space": state.spaceId,
						...(action !== "state" && state.revision
							? { "X-Recall-Revision": state.revision }
							: {}),
					}
				: {}),
		},
		body: payload.body,
		signal: AbortSignal.timeout(60000),
	}).catch(() => {
		throw Error(
			"Not saved. Reconnect and retry. Check your archive before resubmitting.",
		);
	});
	if (epoch !== generation) throw Error("Session changed.");
	if (
		res.status === 401 &&
		state.email &&
		!["factor", "password", "reset", "recoveryKey", "redeemKey"].includes(
			action,
		)
	) {
		clearViews();
		send("lock");
		throw Error("Please sign in again.");
	}
	const result = await res.json().catch(() => {
		throw Error(
			res.status === 413
				? "This request exceeds the upload limit. Split the file and retry."
				: "The server did not respond correctly. Reload before trying again.",
		);
	});
	if (generation !== epoch) throw Error("Session changed.");
	if (!res.ok || result.error)
		throw Error(result.error || "Request failed. Try again.");
	return result;
}
async function googleAction(action, id) {
	if (busy) return;
	if (
		action === "google-disconnect" &&
		!confirm(
			"Disconnect Google and revoke its access? This may also disconnect the other Google service.",
		)
	)
		return;
	busy = true;
	try {
		$(".notice").textContent = "Contacting Google…";
		const data = await api(
			action.replaceAll("-", "_"),
			action === "google-import" ? { id } : { service: id },
		);
		if (action === "google-connect") {
			const url = new URL(data.url);
			if (url.origin !== "https://accounts.google.com")
				throw Error("Invalid authorization URL.");
			location.assign(url.href);
			return;
		}
		if (action === "google-import") {
			state = data;
			page = "Library";
			route();
			send("change");
			render();
			return;
		}
		if (action === "google-disconnect") {
			state = await api("state");
			render();
			show("Google disconnected", "<p>Access was revoked.</p>");
			return;
		}
		const items = data.files || data.items || [];
		show(
			id === "drive" ? "Google Drive" : "Upcoming calendar events",
			items.length
				? items
						.map((x) =>
							id === "drive"
								? `<div class="row"><span class="grow">${e(x.name)}<small>${e(x.mimeType)}</small></span>${button("google-import", "Import", "", x.id)}</div>`
								: `<div class="row"><span>${e(x.summary || "Untitled event")}<small>${e(x.start?.dateTime || x.start?.date || "")}</small></span></div>`,
						)
						.join("")
				: "<p>No items found.</p>",
		);
	} catch (err) {
		problem(err.message);
	} finally {
		busy = false;
		$(".notice").textContent = "";
	}
}
async function run(action, data = {}) {
	if (busy) return;
	busy = true;
	const notice = $(modal.open ? "dialog [role=status]" : ".notice");
	notice.textContent =
		action === "ingest"
			? "Reading and indexing source…"
			: action === "restore"
				? "Validating and restoring workspace…"
				: "Saving…";
	const active = modal.open
		? modal
		: document.querySelector("form[data-action='" + action + "']");
	const locked = Array.from(
		active?.querySelectorAll(
			"input:enabled,textarea:enabled,select:enabled,button:enabled",
		) || [],
	);
	for (const n of locked) n.disabled = true;
	active?.setAttribute("aria-busy", "true");
	try {
		const filters = Array.from(
			document.querySelectorAll(".filters input,.filters select"),
			(el) => [el.id, el.value, el.checked],
		);
		const previous = current;
		const requestedPage = page;
		const scroll = scrollY;
		const result = await api(action, data);
		if (action === "logout" || action === "purge") {
			send("logout");
			clearViews(true);
			if (action === "purge") {
				try {
					for (const id of result.removedSpaces || [])
						localStorage.removeItem("searches:" + id);
				} catch {
					$(".notice").textContent =
						"Account deleted. Clear site storage to remove local search data.";
				}
			}
			return;
		}
		if (
			(action === "ask" && active?.matches("form[data-action=ask]")) ||
			(action === "ingest" && data.text && active?.querySelector("[name=text]"))
		) {
			saveSerial++;
			sessionStorage.removeItem(
				draftID(
					draftName(
						active?.matches("form") ? active : active?.querySelector("form"),
					) || (action === "ask" ? "ask" : "note"),
				),
			);
		}
		if (action !== "state") send("change");
		if (action === "bookmark" && modal.open && $("#inside")) {
			state = result;
			const reader = modal.scrollTop;
			for (const b of modal.querySelectorAll("[data-do=bookmark]"))
				b.textContent =
					b.dataset.id === data.id + "|" + data.ordinal
						? "Bookmarked"
						: "Bookmark";
			$("dialog [role=status]").textContent =
				"Reading position saved to Today and Planner.";
			modal.scrollTop = reader;
			return;
		}
		if (action === "share") {
			find(data.id).shared = true;
			state.revision = result.revision;
			render();
			show(
				"Read-only link",
				empty(
					"Anyone with this link can read all selected documents for seven days. Save the link now or revoke it in Collections.",
				) +
					`<label>Share link<input readonly value="${e(location.origin + result.path)}"></label><div class="flex">${button("copyShare", "Copy link")}${button("previewShare", "Check link preview")}${button("revoke", "Revoke link", "danger", data.id)}</div><div id="sharePreview" role="status"></div>`,
			);
			modal.querySelector("input").select();
			return;
		}
		if (action === "ask") {
			current = { ...result, question: data.query };
			state = await api("state");
		} else {
			state = result;
			current = null;
			if (["logout", "purge", "switch", "login", "signup"].includes(action)) {
				page = "Today";
				studio.reset();
				signup = false;
				document.body.classList.remove("focus");
			}
			if (
				(action === "ingest" || action === "restore") &&
				page === requestedPage
			)
				page = "Library";
		}
		if (action === "add" && data.kind === "card" && page === "Ask") {
			current = previous;
			$(".notice").textContent = "Card saved to Flashcards";
			setTimeout(() => {
				if ($(".notice").textContent === "Card saved to Flashcards")
					$(".notice").textContent = "";
			}, 2500);
		}
		if (action === "annotate" && page !== "Timeline") {
			page = "Notebook";
			studio.resetNotes();
		}
		if (action === "add") taskFilter = "all";
		if (action === "switch") {
			planner.reset();
			positions.clear();
			recentQueries.clear();
			taskFilter = "all";
			limit = 35;
		}
		if (
			action === "state" &&
			state.email &&
			menu.includes(location.hash.slice(1))
		)
			page = location.hash.slice(1);
		if (
			state.email &&
			location.hash !== "#" + page &&
			!location.hash.includes("=")
		)
			route(
				action === "state" || ["signup", "login", "switch"].includes(action),
			);
		render();
		if (action === "state") {
			if (state.email && history.state?.space === state.spaceId) {
				restorePosition();
				if (history.state.doc && find(history.state.doc)) {
					popping = true;
					studio.read(find(history.state.doc), history.state.ordinal);
					popping = false;
				}
			}
			tokenFlow();
			if (
				!state.email &&
				localStorage.length &&
				Object.keys(localStorage).some((k) => k.startsWith("snapshot:"))
			)
				$(".auth")?.insertAdjacentHTML(
					"beforeend",
					button("offlineClear", "Clear offline copies"),
				);
		}
		if (
			(action === "remove" || (action === "batch" && !data.accept)) &&
			state.trash.length
		)
			$(".notice").innerHTML =
				"Moved to Trash " + button("recover", "Undo", "", state.trash[0].id);
		else if (state.email && $(".notice").textContent.endsWith("…"))
			$(".notice").textContent = "";

		if (["remove", "pin", "update", "edit_task", "bookmark"].includes(action)) {
			for (const [key, value, checked] of filters) {
				const el = $("#" + key);
				if (el) {
					el.value = value;
					el.checked = checked;
				}
			}
			if ($("#results")) $("#results").innerHTML = sources();
			if ($("#taskQuery"))
				$("#taskRows").innerHTML = taskRows($("#taskQuery").value);
			window.scrollTo(0, scroll);
		}
		if (action === "ask" && $(".content [aria-live]"))
			$(".content [aria-live]").scrollIntoView({ block: "start" });
	} catch (err) {
		notice.textContent = "";
		if (
			action === "state" &&
			!state.email &&
			(!navigator.onLine ||
				Object.keys(localStorage).some((k) => k.startsWith("snapshot:")))
		) {
			root.innerHTML = auth();
			problem("Offline. Open a saved copy or reconnect and reload.");
			return;
		}
		if (action === "state" && !state.email) {
			root.innerHTML =
				'<main id="main" class="content"><div class="box"><h1>Couldn’t load RecallOS</h1><p class="alert" role="alert"></p>' +
				button("retryState", "Try again", "primary") +
				"</div></main>";
		}
		if (active?.isConnected && ["ask", "ingest"].includes(action)) {
			const save =
				active.querySelector("form .primary") ||
				active.querySelector(".primary");
			if (save)
				save.textContent = action === "ask" ? "Retry question" : "Retry save";
		}
		problem(err.message);
	} finally {
		busy = false;
		if (notice.textContent.endsWith("…")) notice.textContent = "";
		for (const n of locked) n.disabled = false;
		active?.removeAttribute("aria-busy");
		if (pendingSync) {
			pendingSync = false;
			syncTab();
		}
	}
}
document.addEventListener("submit", async (ev) => {
	ev.preventDefault();
	const form = ev.target;
	const values = new FormData(form);
	const data = Object.fromEntries(values);
	const action = form.dataset.action;
	if (busy) return;
	if (action === "storeSearch") return libraryTools.save(form, data);
	if (["lockCopy", "unlock"].includes(action)) return offlineForm(action, data);
	if (
		[
			"password",
			"factor",
			"reset",
			"forgot",
			"recoveryKey",
			"redeemKey",
		].includes(action)
	) {
		const btn = form.querySelector(".primary");
		btn.disabled = true;
		try {
			return await secure(action, data);
		} finally {
			btn.disabled = false;
		}
	}
	if (["signup", "login"].includes(action)) data.remember = !!data.remember;
	if (
		action === "switch" &&
		state.spaces.some(
			(n) => n.toLowerCase() === data.workspace.trim().toLowerCase(),
		)
	)
		return problem("Workspace already exists. Choose it from the list.");
	if (
		action === "switch" &&
		state.spaces.some(
			(n) =>
				near(n, data.workspace) &&
				n.toLowerCase() !== data.workspace.trim().toLowerCase(),
		) &&
		!confirm(
			"A similar workspace already exists. Create this separate workspace?",
		)
	)
		return;
	if (action === "organize")
		data.tags = data.tags
			.split(",")
			.map((v) => v.trim())
			.filter(Boolean);
	if (action === "members")
		return run(action, { id: form.dataset.id, ids: values.getAll("ids") });
	if (action === "ask" && !list("doc").length)
		return problem(
			"We could not find enough evidence. Add a source to answer this draft.",
		);
	if (studio.submit(action, data)) return;
	if (action === "restore") {
		if (data.file.size > 32 * 1024 * 1024)
			return problem(
				"Choose an export up to 32 MiB. Larger restores require administrator assistance.",
			);
		try {
			const parsed = JSON.parse(await data.file.text());
			if (!Array.isArray(parsed.items))
				return problem("Choose an export with workspace items.");
			if (parsed.version !== undefined && parsed.version !== 2)
				return problem("Unsupported backup version.");
			if (
				!confirm(
					"Restore " +
						parsed.items.length +
						" entries? " +
						summary(parsed.items) +
						(parsed.version === 2
							? ". Links remain private."
							: ". Legacy format only restores documents and preferences."),
				)
			)
				return;
			return run("restore", {
				items: parsed.items,
				version: parsed.version,
				zone: parsed.zone,
			});
		} catch {
			return problem(
				"Unable to read this export. Choose a RecallOS JSON file.",
			);
		}
	}
	if (action === "file")
		return indexFiles(values.getAll("file"), values.has("scan"));
	if (action === "ask") {
		if (!data.source) delete data.source;
		if (!data.compare) delete data.compare;
	}
	if (action === "add") {
		if (["edge", "collection"].includes(data.kind)) {
			const chosen = values.getAll("ids");
			if (!chosen.length || (data.kind === "edge" && chosen.length !== 2))
				return problem(
					(data.kind === "edge"
						? "Choose exactly two sources."
						: "Choose at least one source.") +
						" Selected " +
						chosen.length,
				);
			data.body = JSON.stringify(chosen);
			delete data.ids;
		}
		data.body ??= "";
	}
	if (
		action === "purge" &&
		(data.email !== state.email ||
			!confirm("Delete this account and all workspaces permanently?"))
	)
		return problem("Account deletion canceled. Check your email address.");
	run(action, data);
});
document.addEventListener("click", (ev) => {
	const node = ev.target.closest("[data-node]");
	if (node) {
		document
			.querySelector('.graph + .flex [data-id="' + node.dataset.node + '"]')
			?.click();
		return;
	}
	const target = ev.target.closest("button");
	if (!target) return;
	if (
		busy &&
		!["theme", "focus", "passwordEye", "help", "copyDraft"].includes(
			target.dataset.do,
		) &&
		!(target.dataset.go && !modal.open && state.email)
	) {
		problem("Saving… Wait for this change to finish.");
		return;
	}
	const { do: action, id, go } = target.dataset;
	if (go) {
		navigate(go);
		if (go === "Flashcards" && target.dataset.stat) $("#reviewOnly")?.click();
		if (target.dataset.stat && go === "Tasks") {
			taskFilter = "open";
			render();
		}
		return;
	}
	if (action === "dueTasks") {
		navigate("Tasks");
		taskFilter = id;
		render();
		return;
	}
	if (state.email && libraryTools.click(action, id, target)) return;
	if (state.email && planner.click(action, id)) return;
	if (workAction(action, id, target)) return;
	if (state.email && studio.click(action, id || "")) return;
	switch (action) {
		case "retryState":
			run("state");
			break;
		case "inbox":
			$("#inbox")?.scrollIntoView({ block: "start" });
			break;
		case "google-connect":
		case "google-list":
		case "google-disconnect":
		case "google-import":
			googleAction(action, id);
			break;
		case "theme":
			localStorage.theme = glacier() ? "ember" : "glacier";
			if (
				document.startViewTransition &&
				localStorage.motion !== "off" &&
				!matchMedia("(prefers-reduced-motion: reduce)").matches
			)
				document.startViewTransition(setTheme);
			else setTheme();
			if (modal.open) modal.close();
			break;
		case "motion":
			localStorage.motion = localStorage.motion === "off" ? "on" : "off";
			setTheme();
			target.textContent =
				localStorage.motion === "off" ? "Enable motion" : "Reduce motion";
			break;
		case "pin":
			run("pin", { id, pinned: !find(id).body.pinned });
			break;
		case "filterTasks":
			snapshot();
			taskFilter = id;
			limit = 35;
			render();
			restorePosition();
			document.querySelector(".tabs .selected")?.focus();
			break;
		case "edit": {
			const task = find(id);
			show(
				"Edit task",
				form(
					"edit_task",
					`<input type="hidden" name="id" value="${e(id)}"><label>Task<input name="title" maxlength="250" required value="${e(task.title)}"></label><label>Due date<input type="date" name="body" value="${e(task.body)}"></label>`,
					"Save changes",
				),
			);
			break;
		}
		case "auth":
			{
				const address = $("[name=email]").value;
				signup = !signup;
				render();
				$("[name=email]").value = address;
			}
			break;
		case "focus":
			modal.close();
			document.body.classList.toggle("focus");
			break;
		case "palette":
			palette();
			break;
		case "help":
			show(
				"Keyboard shortcuts",
				"<p>Ctrl / Cmd + K · Commands\n/ · Search\nG then L, A or T · Library, Ask or Today\nJ / K · Next or previous entry\nCtrl / Cmd + Enter · Submit\nAlt + Shift + F · Focus mode\nEsc · Exit focus mode or dialog</p>",
			);
			break;
		case "settings":
			navigate("Settings");
			if (target.classList.contains("workspace")) $("#spaces")?.focus();
			break;
		case "ingest":
			source();
			break;
		case "source":
			source(id);
			break;
		case "create":
			createDialog(id);
			break;
		case "close":
			modal.close();
			break;
		case "logout":
			run("logout");
			break;
		case "share":
			if (
				confirm(
					"Allow anyone with the link to read the full text of every document in this collection for seven days?",
				)
			)
				run("share", { id });
			break;
		case "revoke":
			if (confirm("Revoke access for anyone with this link?"))
				run("revoke", { id });
			break;
		case "remove":
			if (
				confirm(
					find(id)?.kind === "doc"
						? "Move " +
								find(id).title +
								" with notes, scores, pending task suggestions, conversations and connections to Trash? " +
								list("collection").filter((c) => ids(c).includes(id)).length +
								" collections will lose this member and shared links will be revoked."
						: "Move this item to Trash?",
				)
			)
				run("remove", { id });
			break;
		case "update": {
			const [item, status] = id.split("|");
			run("update", { id: item, status });
			break;
		}
		case "overview": {
			const chosen = $("[name=source]").value;
			if (!chosen && list("doc").length > 1) chooseSources(false);
			else explain(chosen);
			break;
		}
		case "compare":
			chooseSources(true);
			break;
		case "askSource":
			startAsk(id);
			break;
		case "explainSource":
			startAsk(id);
			explain(id);
			break;
		case "copyAnswer": {
			const text = [
				current.question,
				current.text,
				...current.hits
					.slice(0, current.kind ? 6 : 3)
					.map((h, i) => `[c${i + 1}] ${h.title} · Page ${h.page}`),
			].join("\n\n");
			if (!navigator.clipboard)
				return problem("Select the answer and copy it with Ctrl or Cmd + C.");
			navigator.clipboard
				.writeText(text)
				.then(() => {
					target.textContent = "Copied";
					setTimeout(() => {
						target.textContent = "Copy answer";
					}, 2000);
				})
				.catch(() =>
					problem("Select the answer and copy it with Ctrl or Cmd + C."),
				);
			break;
		}
		case "studyHit": {
			const h = current.hits[Number(id)];
			createDialog("card");
			$("dialog [name=title]").value = (
				"What is the " +
				h.label.toLowerCase() +
				" in " +
				h.title +
				"?"
			).slice(0, 250);
			$("dialog [name=body]").value =
				h.excerpt + "\n\n" + h.title + " · Page " + h.page;
			break;
		}
		case "hit": {
			const hit = current.hits[Number(id)];
			show(
				hit.title,
				`<h3>Page ${e(hit.page)}</h3><p class="passage" dir="auto">${e(hit.text)}</p>` +
					(find(hit.id)
						? button(
								"open",
								"Read document",
								"primary",
								hit.id + "|" + Number(id),
							)
						: ""),
			);
			break;
		}
		case "open": {
			const [sourceId, hitNumber] = id.split("|");
			const x = find(sourceId);
			if (!x) return problem("Source unavailable.");
			if (x.kind === "chat") {
				current = { ...x.body, question: x.title };
				page = "Ask";
				render();
				break;
			}
			const query = $("#filter")?.value.toLowerCase().trim();
			const match =
				hitNumber !== undefined
					? current.hits[Number(hitNumber)].ordinal
					: query
						? x.body.chunks.findIndex((h) =>
								h.text.toLowerCase().includes(query),
							)
						: -1;
			studio.read(x, match);
			break;
		}
		case "export": {
			const a = document.createElement("a");
			a.href = URL.createObjectURL(
				new Blob(
					[
						JSON.stringify({
							version: 2,
							zone: state.zone,
							items: state.items.map(({ shared, ...item }) => item),
						}),
					],
					{
						type: "application/json",
					},
				),
			);
			a.download = "RecallOS.json";
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 5000);
		}
	}
});
modal.addEventListener("dragover", (ev) => {
	if (modal.querySelector(".dropzone")) ev.preventDefault();
});
modal.addEventListener("drop", (ev) => {
	ev.preventDefault();
	const box = modal.querySelector(".dropzone input");
	if (box && ev.dataTransfer.files.length) box.files = ev.dataTransfer.files;
});
document.addEventListener("input", (ev) => {
	studio.change(ev.target);
	const q = ev.target.value?.toLowerCase().trim();
	if (
		["filter", "format", "since", "pinned", "sort", "tagFilter"].includes(
			ev.target.id,
		)
	)
		$("#results").innerHTML = sources();
	if (ev.target.id === "commands")
		document.querySelectorAll(".palette button").forEach((b) => {
			b.hidden = !b.textContent.toLowerCase().includes(q);
		});
	if ($("#noTitles"))
		$("#noTitles").textContent = $(".palette button:not([hidden])")
			? ""
			: "No commands or titles match. Search all text.";
});
document.addEventListener("keydown", (event) => {
	const k = event.key.toLowerCase();
	if (!state.email || busy) return;
	if (event.ctrlKey || event.metaKey) {
		if (k === "k") {
			event.preventDefault();
			if (!modal.open) palette();
		}
		if (k === "enter") event.target.closest("form")?.requestSubmit();
		return;
	}
	if (modal.open) {
		if (k === "escape") {
			event.preventDefault();
			if (busy) return;
			modal.close();
		}
		if (k === "enter" && event.target.id === "commands") {
			event.preventDefault();
			(
				$(".palette button:not([hidden])") || $("[data-do=fullSearch]")
			)?.click();
		}
		return;
	}
	if (k === "escape") {
		prefix = 0;
		document.body.classList.remove("focus");
		return;
	}
	if (event.altKey && event.shiftKey && k === "f") {
		document.body.classList.toggle("focus");
		return;
	}
	if (event.target.matches("input,textarea,select")) return;
	if (studio.keypress(k)) {
		event.preventDefault();
		return;
	}
	if (k === "?") {
		palette();
		$(".palette [data-do=help]").click();
	}
	if (k === "/") {
		event.preventDefault();
		navigate("Search");
		$("#filter").focus();
	}
	if (k === "g") {
		prefix = Date.now();
		return;
	}
	const dest = { l: "Library", a: "Ask", t: "Today" }[k];
	if (Date.now() - prefix < 1500 && dest) navigate(dest);
	prefix = 0;
	if (k === "j" || k === "k") {
		const options = [...document.querySelectorAll(".row .link")];
		const i = options.indexOf(document.activeElement);
		options[
			(i + (k === "j" ? 1 : -1) + options.length) % options.length
		]?.focus();
	}
});
matchMedia("(prefers-color-scheme:light)").addEventListener("change", setTheme);
bootExtras();
setTheme();
const googleResult = new URL(location.href).searchParams.get("google");
if (googleResult) {
	page = "Settings";
	history.replaceState(null, "", "/");
}
run("state");
if (googleResult) {
	const message =
		googleResult === "drive"
			? "Google Drive connected."
			: googleResult === "calendar"
				? "Google Calendar connected."
				: "Google connection was not completed. Try again.";
	const status = document.querySelector(".notice");
	status.textContent = message;
	setTimeout(() => {
		if (status.textContent === message) status.textContent = "";
	}, 6000);
}
