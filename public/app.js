"use strict";
const $ = (s) => document.querySelector(s),
	root = $("#root"),
	modal = $("dialog");
const icons = {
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
		"glacier",
		localStorage.theme === "glacier",
	);
	document.documentElement.classList.toggle(
		"still",
		localStorage.motion === "off",
	);
	for (const el of document.querySelectorAll(".themeName"))
		el.textContent = glacier() ? "Glacier" : "Ember";
	for (const el of document.querySelectorAll("[data-do=theme]"))
		el.title = "Switch to " + (glacier() ? "Ember" : "Glacier");
	window.drawLandscape();
};
const e = (x) =>
	String(x ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
const button = (action, label, cls = "", id = "", title = "") =>
	`<button type="button" class="${cls}" data-do="${action}" data-id="${e(id)}" ${title ? `title="${title}" aria-label="${title}"` : ""}>${label}</button>`;
const theme = button(
	"theme",
	icon("theme") + '<span class="themeName"></span>',
	"flat tone",
	"",
	"Toggle theme",
);
let state = {},
	page = "Today",
	signup = true,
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
	"Timeline",
	"Constellation",
	"Tasks",
	"Flashcards",
	"Collections",
	"Memory",
	"Settings",
];
const go = (k) =>
	`<button type="button" title="${k}" aria-label="${k}" data-go="${k}" ${page === k ? 'aria-current="page"' : ""}>${icon(k)}<span>${k}</span></button>`;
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
const date = (x) =>
	new Date(x).toLocaleDateString(undefined, {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
const empty = (t) => `<p class="muted">${t}</p>`;
function auth() {
	const action = signup ? "Create account" : "Sign in";
	return `<main id="main" class="entry"><aside>${art}${brand}<h2>Your knowledge.<br><em>Connected.</em></h2><div class="signature"><span>01</span> &nbsp; / &nbsp; Alpine dusk</div></aside>
 <div class="corner">${theme}</div><div class="auth"><div class="eyebrow">Personal archive</div><h1>${signup ? "Start your archive" : "Welcome back"}</h1><p class="muted">${signup ? "Keep your notes and documents together. Ask questions and follow answers back to the page." : "Sign in to open your workspace."}</p>
 ${form(signup ? "signup" : "login", field("email", "Email", "email", 254) + `<label>Password${signup ? " · 12+ characters" : ""}<input type="password" autocomplete="${signup ? "new" : "current"}-password" name="password" required minlength="12" maxlength="128"></label>`, action)}
 <div class="flex"><small>${signup ? "Already have an account?" : "New to RecallOS?"}</small>${button("auth", signup ? "Sign in" : "Create account", "flat")}</div><div class="alert" role="alert"></div></div></main>`;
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
	return `<div class="row ${kind} ${status === "done" ? "complete" : ""}"><span class="glyph">${icon(symbol)}</span><div class="grow">${["doc", "chat"].includes(kind) ? button("open", e(title), "link", id) : `<strong>${e(title)}</strong>`}<small>${date(x.created)} · ${kind === "card" ? (dueCard(x) ? "Ready for review" : "Next review " + e(status)) : e(status)}${kind === "doc" ? " · v" + e(body.version) : ""}</small>${content ? `<div class="flex muted">${content}</div>` : ""}</div>
 ${kind === "doc" ? button("pin", icon("pin"), "flat " + (body.pinned ? "pinned" : ""), id, body.pinned ? "Unpin" : "Pin") : ""}
${kind === "task" ? button("edit", icon("edit"), "flat", id, "Edit task") : ""}
${kind === "card" ? `<details><summary>Reveal</summary><p>${e(body)}</p><div class="flex">${update("again", "Again")}${update("easy", "Easy")}</div></details>` : ""}
 ${status === "pending" ? update(kind === "task" ? "open" : "active", kind === "task" ? "Confirm" : "Approve") : kind === "task" && status === "open" ? update("done", "Mark done") : kind === "task" ? update("open", "Reopen") : kind === "memory" ? update("pending", "Pause") : ""}
 ${kind === "collection" ? (x.shared ? button("revoke", "Revoke link", "", id) : button("share", "Share", "", id)) : ""}
 ${button("remove", icon("bin"), "flat danger", id, "Delete")}</div>`;
}
const rows = (xs, t) => (xs.length ? xs.map(row).join("") : empty(t));
function response(result) {
	return `<div class="panel"><h3 dir="auto">${e(result.question)}</h3><p dir="auto">${e(result.text)}</p><div class="flex">${result.hits
		.slice(0, 3)
		.map((h, i) =>
			button("hit", `[c${i + 1}] ${e(h.title)} · Page ${e(h.page)}`, "chip", i),
		)
		.join("")}</div></div>
 ${result.preferences?.length ? `<details open><summary>Active preferences</summary>${result.preferences.map((t) => `<p>${e(t)}</p>`).join("")}</details>` : ""}
 ${result.hits.length ? `<details><summary>Retrieval inspector</summary>${result.hits.map((h) => `<p><strong>${e(h.title)}</strong> · ${e(h.score)}</p><p>${e(h.text)}</p>`).join("")}</details>` : ""}`;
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
	const type = $("#format")?.value;
	const since = $("#since")?.valueAsNumber;
	const matches = list("doc")
		.filter((x) => !$("#pinned")?.checked || x.body.pinned)
		.filter(
			(x) =>
				(!type || x.title.toLowerCase().endsWith("." + type)) &&
				(!since || new Date(x.created).getTime() >= since) &&
				(x.title.toLowerCase().includes(query) ||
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
	return matches
		.sort(pinsFirst)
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
		.join("");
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
const dueCard = (x) =>
	x.status === "active" || x.status <= new Date().toISOString().slice(0, 10);
const byDate = (a, b) => (a.body || "9999").localeCompare(b.body || "9999");
const jump = (k, label, cls = "flat") =>
	`<button class="${cls}" data-go="${k}">${label}${icon("arrow")}</button>`;
function today(docs) {
	const hour = new Date().getHours(),
		who = state.email
			.split("@")[0]
			.split(/[._+-]/)[0]
			.slice(0, 18);
	const tasks = list("task")
			.filter((x) => x.status === "open")
			.sort(byDate),
		pending = state.items.filter((x) => x.status === "pending"),
		cards = list("card").filter(dueCard);
	const stats = [
		["Library", docs.length, "Sources"],
		["Tasks", tasks.length, "Open tasks"],
		["Flashcards", cards.length, "Due cards"],
		["Collections", list("collection").length, "Collections"],
	];
	const section = (k, title, html) =>
		`<section class="box"><div class="flex spread"><h2>${title}</h2>${jump(k, "View all")}</div>${html}</section>`;
	return `<section class="banner">${art}<div class="eyebrow">${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div><h1>Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, ${e(who.charAt(0).toUpperCase() + who.slice(1))}<em>.</em></h1><div class="flex">${add}${jump("Ask", icon("spark") + "Ask archive", "glass")}</div></section>
 <div class="stats">${stats.map(([k, v, t]) => `<button data-go="${k}"><span class="glyph">${icon(k)}</span><span><b>${v}</b>${t}</span>${icon("arrow")}</button>`).join("")}</div>
 <div class="columns"><div>${section("Library", docs.some((d) => d.body.pinned) ? "Pinned & recent" : "Latest sources", docs.length ? rows(docs.sort(pinsFirst).slice(0, 5)) : empty("Add your first document, link or note to start your library.") + button("ingest", "Choose a source"))}
 ${pending.length ? `<section class="box"><h2>For review</h2>${rows(pending)}</section>` : ""}</div>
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
		case "Library":
		case "Search":
		case "Timeline":
			return (
				heading(add) +
				`<section class="flex filters"><label class="grow">Filter by title or text<input type="search" id="filter"></label>${page === "Timeline" ? '<label>Added since (UTC)<input type="date" id="since"></label>' : '<label>Extension<select id="format"><option value="">All sources</option><option>pdf</option><option>docx</option><option>csv</option><option>txt</option><option>md</option></select></label>'}<label class="check"><input type="checkbox" id="pinned"> Pinned only</label></section><div id="results"></div>`
			);
		case "Ask":
			return (
				heading() +
				empty(
					"Ask a question and follow each citation back to your original sources.",
				) +
				form("ask", area("query", "Question", 1000), "Ask archive") +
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
				["all", "open", "pending", "done"]
					.map((t) =>
						button("filterTasks", t, taskFilter === t ? "selected" : "", t),
					)
					.join("") +
				"</div>" +
				rows(
					list("task")
						.filter((t) => taskFilter === "all" || taskFilter === t.status)
						.sort(byDate),
					"No tasks here.",
				)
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
					? `<section class="box study deck"><div class="eyebrow">Review queue · ${due.length} left</div><h2>${e(card.title)}</h2><details><summary>Show answer</summary><p>${e(card.body)}</p><div class="flex">${button("update", "Again · 1 day", "", card.id + "|again")}${button("update", "Easy · 4 days", "primary", card.id + "|easy")}</div></details></section>`
					: empty("No cards due for review.")) +
				"<h2>All cards</h2>" +
				rows(list("card"), "Create a card to begin reviewing.")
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
				`<section><h2>${e(state.email)}</h2><div class="flex">${button("logout", "Sign out")}${button("theme", "Toggle theme")}${button("motion", localStorage.motion === "off" ? "Enable motion" : "Reduce motion")}${button("help", "Keyboard shortcuts")}</div></section><section><h2>Workspace</h2>${form("switch", field("workspace", "Open or create by name", "text", 60), "Switch workspace")}</section><section><h2>Privacy</h2>${empty("Exported JSON includes your current workspace content in plain text. Keep it private.")}${button("export", "Export JSON")}</section>
				<section><h2>Import</h2>${state.items.length ? empty("Open an empty workspace to import documents and preferences.") : empty("Only documents and preferences will be restored. Preferences need your approval again.") + form("restore", '<label>RecallOS export<input type="file" name="file" required accept=".json"></label>', "Import JSON")}</section>
				<section><h2>Delete account</h2>${form("purge", field("email", "Type your email to delete all workspaces permanently", "email", 254), "Delete account")}</section></div>`
			);
	}
}
function render() {
	modal.close();
	root.innerHTML = !state.email
		? auth()
		: `<div class="shell"><nav class="rail" aria-label="Archive">${brand}${menu.map((k, i) => ([0, 4, 9].includes(i) ? `<div class="navlabel">${i === 0 ? "Workspace" : i === 4 ? "Organize" : "Personal"}</div>` : "") + go(k)).join("")}<footer>${button("help", icon("More") + "Shortcuts", "flat")}</footer></nav><div><header><div class="grow">${button("settings", icon("Collections") + e(state.workspace), "flat workspace")}</div><div class="flex">${button("palette", icon("Search") + '<span class="desktop">Quick find</span><kbd>Ctrl K</kbd>', "quick", "", "Commands")}${button("focus", icon("focus"), "flat desktop", "", "Toggle focus mode")}${theme}${button("settings", e(state.email.charAt(0).toUpperCase()), "avatar", "", "Account settings")}</div></header><main id="main" tabindex="-1" class="content"><div class="alert" role="alert"></div>${view()}</main></div><nav class="mobile" aria-label="Mobile">${["Today", "Ask", "Library", "More"].map(go).join("")}</nav></div>`;
	document.title = (state.email ? page : "Personal archive") + " · RecallOS";
	if ($("#results")) $("#results").innerHTML = sources();
	setTheme();
	window.scrollTo(0, 0);
}
modal.addEventListener("close", () => {
	if (!modal.open) modal.replaceChildren();
});
function show(title, html) {
	modal.innerHTML = `<div class="flex spread heading"><h2 id="modalTitle" class="grow">${e(title)}</h2>${button("close", icon("close"), "flat", "", "Close")}</div><div role="alert" class="alert"></div>${html}<div role="status"></div>`;
	modal.showModal();
	modal.scrollTop = 0;
	modal.querySelector("input:not([type=hidden]),textarea")?.focus();
}
function problem(msg) {
	const target = $(modal.open ? "dialog .alert" : ".alert") || $(".notice");
	target.textContent = msg;
	target.scrollIntoView({ block: "nearest" });
}
function source(tab = "file") {
	const tabs = { file: "File", note: "Note", url: "Web page" };
	const forms = {
		file: form(
			"file",
			'<label>PDF, DOCX, TXT, Markdown or CSV · up to 3 MiB<input type="file" name="file" required accept=".pdf,.docx,.txt,.md,.csv"></label>',
			"Index file",
		),
		note: form(
			"ingest",
			field("title", "Title") + area("text", "Note", 200000),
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
			forms[tab],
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
	if (k === "More") return palette();
	page = k;
	taskFilter = "all";
	render();
	$("#main").focus({ preventScroll: true });
}
function palette() {
	show(
		"Commands",
		'<label>Find a command or document<input id="commands" type="search"></label><div class="palette">' +
			menu.map(go).join("") +
			button("ingest", "Add source") +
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
	const res = await fetch("/api", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ...data, action }),
	});
	if (res.status === 401 && state.email) {
		state = {};
		current = null;
		signup = false;
		render();
		throw Error("Please sign in again.");
	}
	const result = await res.json();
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
		action === "ingest" ? "Reading and indexing source…" : "Working…";
	document.querySelectorAll("button").forEach((b) => {
		b.disabled = true;
	});
	try {
		const filters = Array.from(
			document.querySelectorAll(".filters input,.filters select"),
			(el) => [el.id, el.value, el.checked],
		);
		const scroll = scrollY;
		const result = await api(action, data);
		if (action === "share") {
			find(data.id).shared = true;
			render();
			show(
				"Read-only link",
				empty(
					"Anyone with this link can read all selected documents for seven days. Save the link now or revoke it in Collections.",
				) +
					`<label>Share link<input readonly value="${e(location.origin + result.path)}"></label>`,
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
				signup = false;
				document.body.classList.remove("focus");
			}
			if (action === "ingest" || action === "restore") page = "Library";
		}
		if (action === "add") taskFilter = "all";
		render();
		if (["remove", "pin", "update", "edit_task"].includes(action)) {
			for (const [key, value, checked] of filters) {
				const el = $("#" + key);
				if (el) {
					el.value = value;
					el.checked = checked;
				}
			}
			if ($("#results")) $("#results").innerHTML = sources();
			window.scrollTo(0, scroll);
		}
		if (action === "ask")
			$(".content [aria-live]").scrollIntoView({ block: "nearest" });
	} catch (err) {
		notice.textContent = "";
		problem(err.message);
	} finally {
		busy = false;
		if (notice.textContent.endsWith("…")) notice.textContent = "";
		document.querySelectorAll("button").forEach((b) => {
			b.disabled = false;
		});
	}
}
document.addEventListener("submit", async (ev) => {
	ev.preventDefault();
	const form = ev.target;
	const values = new FormData(form);
	const data = Object.fromEntries(values);
	const action = form.dataset.action;
	if (action === "restore") {
		if (data.file.size > 4200000)
			return problem("Choose a smaller export, up to 4.2 MB.");
		try {
			const parsed = JSON.parse(await data.file.text());
			if (!Array.isArray(parsed.items))
				return problem("Choose an export with workspace items.");
			return run("restore", { items: parsed.items });
		} catch {
			return problem(
				"Unable to read this export. Choose a RecallOS JSON file.",
			);
		}
	}
	if (action === "file") {
		const file = data.file;
		if (file.size > 3145728) return problem("Choose a file up to 3 MiB.");
		const reader = new FileReader();
		reader.onerror = () => problem("Unable to read file. Try again.");
		reader.onload = () =>
			run("ingest", { title: file.name, base64: reader.result.split(",")[1] });
		reader.readAsDataURL(file);
		return;
	}
	if (action === "add") {
		if (["edge", "collection"].includes(data.kind)) {
			const chosen = values.getAll("ids");
			if (!chosen.length || (data.kind === "edge" && chosen.length !== 2))
				return problem("Check the number of selected sources.");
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
	if (!target || busy) return;
	const { do: action, id, go } = target.dataset;
	if (go) return navigate(go);
	switch (action) {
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
			taskFilter = id;
			render();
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
			signup = !signup;
			render();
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
						? "Permanently delete this document and all related tasks, conversations, connections and collections? Other documents will remain."
						: "Permanently delete this item?",
				)
			)
				run("remove", { id });
			break;
		case "update": {
			const [item, status] = id.split("|");
			run("update", { id: item, status });
			break;
		}
		case "hit": {
			const hit = current.hits[Number(id)];
			show(
				hit.title,
				`<h3>Page ${e(hit.page)}</h3><p class="passage" dir="auto">${e(hit.text)}</p>` +
					(find(hit.id) ? button("open", "Read document", "", hit.id) : ""),
			);
			break;
		}
		case "open": {
			const x = find(id);
			if (x.kind === "chat") {
				current = { ...x.body, question: x.title };
				page = "Ask";
				render();
				break;
			}
			const query = $("#filter")?.value.toLowerCase().trim();
			const match = query
				? x.body.chunks.findIndex((h) => h.text.toLowerCase().includes(query))
				: -1;
			show(
				x.title,
				x.body.chunks
					.map(
						(h, i) =>
							`<section class="${i === match ? "passage" : ""}"><h3>Page ${e(h.page)} · Passage ${i + 1}</h3><p dir="auto">${e(h.text)}</p></section>`,
					)
					.join(""),
			);
			modal.querySelector(".passage")?.scrollIntoView();
			break;
		}
		case "export": {
			const a = document.createElement("a");
			a.href = URL.createObjectURL(
				new Blob([JSON.stringify(state, null, 2)], {
					type: "application/json",
				}),
			);
			a.download = "RecallOS.json";
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 5000);
		}
	}
});
document.addEventListener("input", (ev) => {
	const q = ev.target.value?.toLowerCase().trim();
	if (["filter", "format", "since", "pinned"].includes(ev.target.id))
		$("#results").innerHTML = sources();
	if (ev.target.id === "commands")
		document.querySelectorAll(".palette button").forEach((b) => {
			b.hidden = !b.textContent.toLowerCase().includes(q);
		});
});
document.addEventListener("keydown", (event) => {
	const k = event.key.toLowerCase();
	if (!state.email || busy) return;
	if (event.ctrlKey || event.metaKey) {
		if (k === "k") {
			event.preventDefault();
			palette();
		}
		if (k === "enter") event.target.closest("form")?.requestSubmit();
		return;
	}
	if (modal.open) {
		if (k === "escape") {
			event.preventDefault();
			modal.close();
		}
		if (k === "enter" && event.target.id === "commands") {
			event.preventDefault();
			$(".palette button:not([hidden])")?.click();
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
