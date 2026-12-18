"use strict";
let epoch = 0,
	popping = false,
	limit = 35,
	lastFilter = "",
	saveSerial = 0;
const bus =
	"BroadcastChannel" in window ? new BroadcastChannel("recall") : null;
const send = (type) => {
	if (bus) bus.postMessage(type);
	else localStorage.setItem("recall-event", type + "|" + Date.now());
};
function clearViews(explicit = false) {
	epoch++;
	saveSerial++;
	if (explicit)
		for (const k of Object.keys(sessionStorage))
			if (k.startsWith("draft:")) sessionStorage.removeItem(k);
	state = {};
	signup = false;
	current = null;
	page = "Today";
	taskFilter = "all";
	lastFilter = "";
	studio.reset();
	document.body.classList.remove("focus");
	modal.replaceChildren();
	$(".notice").textContent = "";
	history.replaceState(null, "", "/");
	render();
}
let pendingSync = false;
async function syncTab() {
	if (!state.email || !navigator.onLine) return;
	const before = state;
	try {
		const next = await api("state");
		if (state !== before) return;
		if (!next.email || next.spaceId !== state.spaceId) {
			clearViews();
			return;
		}
		if (busy || modal.open || $("form[data-dirty]")) {
			pendingSync = true;
			return;
		}
		if (
			state.revision !== next.revision ||
			JSON.stringify(state.items) !== JSON.stringify(next.items) ||
			state.zone !== next.zone
		) {
			snapshot();
			state = next;
			current = null;
			render();
			restorePosition();
		}
	} catch (err) {
		if (state.email) problem(err.message);
	}
}
function receive(type) {
	if (type === "logout") clearViews(true);
	else if (type === "lock") clearViews();
	else syncTab();
}
if (bus) bus.onmessage = (e) => receive(e.data);
else
	window.addEventListener("storage", (e) => {
		if (e.key === "recall-event") receive(e.newValue.split("|")[0]);
	});
window.addEventListener("focus", syncTab);
document.addEventListener("visibilitychange", () => {
	if (!document.hidden) syncTab();
});
window.addEventListener("pageshow", (evt) => {
	if (evt.persisted) location.reload();
});
window.addEventListener("pagehide", (evt) => {
	if (evt.persisted) document.querySelector("#root").replaceChildren();
});
for (const type of ["online", "offline"])
	window.addEventListener(type, () => {
		$(".notice").textContent = navigator.onLine
			? "Back online. Retry any failed saves."
			: "Offline. Keep editing and reconnect to save.";
	});
function day(offset = 0) {
	return new Date(
		Date.parse(
			new Intl.DateTimeFormat("sv-SE", {
				timeZone: state.zone || "UTC",
			}).format(new Date()),
		) +
			offset * 86400000,
	)
		.toISOString()
		.slice(0, 10);
}
function snapshot() {
	if (!state.email) return;
	history.replaceState(
		{
			...history.state,
			y: scrollY,
			taskFilter,
			limit,
			fields: [...document.querySelectorAll(".filters [id]")].map((n) => [
				n.id,
				n.value,
				n.checked,
			]),
		},
		"",
	);
}
function route(replace = false) {
	if (!state.email || popping) return;
	history[replace ? "replaceState" : "pushState"](
		{ page, space: state.spaceId },
		"",
		"#" + page,
	);
}
function restorePosition() {
	const h = history.state;
	if (!h || h.space !== state.spaceId) return;
	for (const [id, val, on] of h.fields || []) {
		const n = document.getElementById(id);
		if (n) {
			n.value = val;
			n.checked = on;
			n.dispatchEvent(new Event("input", { bubbles: true }));
		}
	}
	window.scrollTo(0, h.y || 0);
}
window.addEventListener("popstate", () => {
	if (!state.email) return;
	popping = true;
	const h = history.state;
	page = menu.includes(location.hash.slice(1))
		? location.hash.slice(1)
		: "Today";
	taskFilter = h?.taskFilter || "all";
	limit = h?.limit || 35;
	render();
	restorePosition();
	if (h?.doc && find(h.doc)) studio.read(find(h.doc), h.ordinal);
	popping = false;
});
function rememberReader(doc, i) {
	if (popping) return;
	snapshot();
	history.pushState(
		{ ...history.state, doc: doc.id, ordinal: i },
		"",
		"#" + page,
	);
}
function draftName(f) {
	return f?.elements.text ? "note" : f?.elements.query ? "ask" : "";
}
const draftID = (name) => "draft:" + state.spaceId + ":" + name;
async function cipher(secret) {
	const key = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(secret),
	);
	return crypto.subtle.importKey("raw", key, "AES-GCM", false, [
		"encrypt",
		"decrypt",
	]);
}
async function seal(value, secret) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const bytes = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv },
		await cipher(secret),
		new TextEncoder().encode(JSON.stringify(value)),
	);
	return JSON.stringify([[...iv], [...new Uint8Array(bytes)]]);
}
async function unseal(value, secret) {
	const [iv, bytes] = JSON.parse(value);
	return JSON.parse(
		new TextDecoder().decode(
			await crypto.subtle.decrypt(
				{ name: "AES-GCM", iv: new Uint8Array(iv) },
				await cipher(secret),
				new Uint8Array(bytes),
			),
		),
	);
}
async function recoverDraft() {
	const f = $("dialog[open] form") || $("form[data-action=ask]"),
		name = draftName(f);
	if (!name || !state.draftKey) return;
	const id = draftID(name);
	f.insertAdjacentHTML(
		"beforeend",
		'<small role="status" class="savedState"></small>' +
			button("discard", "Discard draft", "flat"),
	);
	const value = sessionStorage.getItem(id);
	if (!value) return;
	try {
		const data = await unseal(value, state.draftKey);
		if (!f.isConnected || f.dataset.dirty) return;
		for (const [key, v] of Object.entries(data))
			if (f.elements[key] && !f.elements[key].value) f.elements[key].value = v;
		f.querySelector(".savedState").textContent = "Recovered unsaved draft";
		f.dataset.dirty = "1";
	} catch {
		problem("Unable to unlock draft. Sign in to the original workspace.");
	}
}
document.addEventListener("input", async (evt) => {
	const el = evt.target,
		f = el.form;
	if (el.name === "password" && f?.querySelector(".requirements"))
		f.querySelector(".requirements").textContent =
			el.value.length >= 12 ? "Length accepted" : "Use at least 12 characters";
	if (el.name === "ids") selection(f);
	if (el.id === "optionsFilter")
		for (const n of f.querySelectorAll("[name=ids]"))
			n.closest("label").hidden = !n
				.closest("label")
				.textContent.toLowerCase()
				.includes(el.value.toLowerCase());
	const name = draftName(f);
	if (!name || !state.draftKey) return;
	const id = draftID(name),
		serial = ++saveSerial;
	f.dataset.dirty = "1";
	const indicator = f.querySelector(".savedState");
	try {
		const value = await seal(
			Object.fromEntries(new FormData(f)),
			state.draftKey,
		);
		if (serial === saveSerial) {
			sessionStorage.setItem(id, value);
			if (indicator) indicator.textContent = "Unsaved · protected in this tab";
		}
	} catch {
		problem("Draft storage unavailable. Copy your text before leaving.");
	}
});
function selection(f) {
	const count = f.querySelectorAll("[name=ids]:checked").length;
	f.querySelector(".count").textContent =
		count +
		" selected · " +
		(f.elements.kind.value === "edge"
			? "Choose exactly two"
			: "Choose at least one");
}
function headerTools() {
	const actions = {
		Library: add,
		Today: add,
		Ask: button("newAsk", "New question"),
		Tasks: create("task", "New task"),
		Collections: create("collection", "New collection"),
		Notebook: button("template", "New note"),
		Studio: jump("Flashcards", "Start review"),
		Flashcards: create("card", "New card"),
	};
	return `<div class="desktop flex">${actions[page] || ""}${button("pending", state.items.filter((x) => x.status === "pending").length + " pending", "flat")}</div>`;
}
function summary(items) {
	const counts = {};
	for (const x of items) counts[x.kind] = (counts[x.kind] || 0) + 1;
	return Object.entries(counts)
		.map(([k, n]) => k + " × " + n)
		.join(" · ");
}
function settings() {
	return `<section><h2>Security</h2>${button("security", "Account security")}<p>Verify your email before relying on password recovery.</p></section><section><h2>Appearance and review dates</h2><label>Palette<select id="paletteChoice">${["ember", "glacier", "light", "system"].map((x) => `<option ${localStorage.theme === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><label>Reading width<select id="widthChoice"><option>Standard</option><option ${localStorage.width === "Narrow" ? "selected" : ""}>Narrow</option></select></label>${form(
		"zone",
		`<label>Time zone<input name="zone" list="zones" value="${e(state.zone)}"></label><datalist id="zones">${Intl.supportedValuesOf(
			"timeZone",
		)
			.map((z) => `<option>${z}</option>`)
			.join("")}</datalist>`,
		"Save time zone",
	)}${button("remind", "Toggle daily review reminder")}${button("offlineClear", "Clear offline documents")}</section><section><h2>Trash</h2><p>Kept until permanently removed. Shared links stay revoked.</p>${(state.trash || []).map((x) => `<p>${e(x.title)} ${button("recover", "Restore", "", x.id)} ${button("erase", "Delete permanently", "danger", x.id)}</p>`).join("") || empty("Trash is empty.")}</section>`;
}
function credentialsFields() {
	return (
		field("password", "Current password", "password", 128) +
		'<label>Authenticator or recovery code (if enabled)<input name="code" autocomplete="one-time-code"></label>'
	);
}
async function secure(action, data = {}) {
	try {
		const result = await api(action, data);
		if (action === "security")
			show(
				"Account security",
				`<p>${result.verified ? "Email verified" : button("verify", "Request verification link")}</p><h3>Sessions</h3>${result.sessions.map((x) => `<p>${x.current ? "This session" : "Other session"} · expires ${e(new Date(x.expires).toLocaleString())}</p>`).join("")}${button("signOthers", "Sign out other sessions")}<h3>Change password</h3>${form("password", credentialsFields() + field("next", "New password · 12–128 characters", "password", 128), "Change password")}<h3>Authenticator</h3>${form("factor", credentialsFields(), result.enabled ? "Disable two-factor authentication" : "Set up two-factor authentication")}`,
			);
		else if (result.secret)
			show(
				"Authenticator setup",
				`<p>Enter this key in your authenticator and confirm the code. Keep it private.</p><code>${e(result.secret)}</code>${form("factor", credentialsFields() + `<input type="hidden" name="secret" value="${e(result.secret)}">`, "Enable and sign out")}`,
			);
		else if (["password", "reset", "factor"].includes(action)) {
			send("logout");
			clearViews(true);
			show(
				"Security updated",
				result.recovery
					? `<p>Store this single-use recovery code privately. Using it disables your second factor.</p><code>${e(result.recovery)}</code>`
					: "<p>Sign in again with your updated details.</p>",
			);
		} else
			show(
				"Account",
				empty(
					action === "forgot"
						? "If eligible, check your verified inbox for a link valid for 20 minutes."
						: action === "verify"
							? "Check your inbox for a verification request."
							: action === "confirmEmail"
								? "Email verified."
								: "Other sessions revoked.",
				),
			);
	} catch (err) {
		problem(err.message);
	}
}
function tokenFlow() {
	const m = location.hash.match(/^#(reset|confirmEmail)=([a-f0-9]{64})$/);
	if (!m) return;
	history.replaceState(null, "", "/");
	if (m[1] === "confirmEmail") secure(m[1], { token: m[2] });
	else
		show(
			"Reset password",
			form(
				"reset",
				`<input name="token" type="hidden" value="${m[2]}">` +
					field(
						"password",
						"New password · 12–128 characters",
						"password",
						128,
					) +
					'<label>Authenticator or recovery code if enabled<input name="code"></label>',
				"Reset password",
			),
		);
}

function workAction(action, id, target) {
	switch (action) {
		case "moreMenu":
			navigate("More");
			break;
		case "quickAsk":
			startAsk(id);
			if (!$("[name=query]").value)
				$("[name=query]").value = "Explain this document";
			break;
		case "quickQuiz":
			studio.click("practiceSource", id);
			break;
		case "guideRead":
			studio.read(find(id));
			break;
		case "hideGuide":
			localStorage.hideGuide = "yes";
			target.closest(".guide").remove();
			break;
		case "passwordEye": {
			const n = $("[name=password]");
			n.type = n.type === "password" ? "text" : "password";
			target.textContent =
				n.type === "text" ? "Hide password" : "Show password";
			break;
		}
		case "forgot":
			show(
				"Recover access",
				form(
					"forgot",
					field("email", "Verified email", "email", 254),
					"Request reset link",
				),
			);
			break;
		case "security":
		case "verify":
		case "signOthers":
			secure(action);
			break;
		case "discard": {
			const f = target.form;
			if (confirm("Discard this draft?")) {
				saveSerial++;
				sessionStorage.removeItem(draftID(draftName(f)));
				f.reset();
				delete f.dataset.dirty;
				f.querySelector(".savedState").textContent = "Draft discarded";
			}
			break;
		}
		case "erase":
			if (
				confirm("Permanently erase this Trash entry and its dependent records?")
			)
				run(action, { id });
			break;
		case "recover":
			run(action, { id });
			break;
		case "organize": {
			const x = find(id);
			show(
				"Edit source",
				form(
					"organize",
					`<input type="hidden" name="id" value="${id}"><label>Rename<input name="title" maxlength="250" required value="${e(x.title)}"></label><label>Tags, separated by commas<input name="tags" value="${e(x.body.tags.join(", "))}"></label>`,
					"Save details",
				) +
					(x.body.typed
						? button("revision", "Edit as new version", "", id)
						: "") +
					button("offline", "Save encrypted offline copy", "", id),
			);
			break;
		}
		case "revision": {
			const x = find(id);
			source("note");
			$("dialog [name=title]").value = x.title;
			$("dialog [name=text]").value =
				x.body.originalText || x.body.chunks.map((c) => c.text).join("\n");
			break;
		}
		case "offline":
			show(
				"Offline copy",
				form(
					"lockCopy",
					`<input type="hidden" name="id" value="${id}">` +
						field(
							"pass",
							"Choose an offline passphrase · 12+ characters",
							"password",
							128,
						).replace("required", "required minlength=12"),
					"Encrypt snapshot",
				),
			);
			break;
		case "offlineClear":
			for (const k of Object.keys(localStorage))
				if (k.startsWith("snapshot:")) localStorage.removeItem(k);
			target.textContent = "Copies cleared";
			break;
		case "offlineOpen":
			show(
				"Offline copies",
				form(
					"unlock",
					`<label>Snapshot<select name="id">${Object.keys(localStorage)
						.filter((k) => k.startsWith("snapshot:"))
						.map((k, i) => `<option value="${e(k)}">Copy ${i + 1}</option>`)
						.join("")}</select></label>` +
						field("pass", "Offline passphrase", "password", 128),
					"Read snapshot",
				),
			);
			break;
		case "remind":
			localStorage.remind = localStorage.remind === "yes" ? "no" : "yes";
			target.textContent = "Daily in-app reminder · " + localStorage.remind;
			break;
		case "members":
			createDialog("collection");
			{
				const f = $("dialog form");
				f.dataset.action = "members";
				f.dataset.id = id;
				f.elements.title.closest("label").remove();
				for (const b of f.querySelectorAll("[name=ids]"))
					b.checked = ids(find(id)).includes(b.value);
				selection(f);
			}
			break;
		case "bulk": {
			const ids = [
				...document.querySelectorAll(".task [name=review]:checked"),
			].map((n) => n.value);
			if (!ids.length) return problem("Select pending tasks first.") || true;
			if (id === "yes" || confirm("Dismiss these suggestions permanently?"))
				run("batch", { ids, accept: id === "yes" });
			break;
		}
		case "sample":
			run("ingest", {
				title: "Alpine expedition",
				text: "Our team chose a northern route through the valley. The expedition leaves Alpine Station on Tuesday at nine. Night photography requires a tripod. The field crew will measure the glacier in late summer.",
			});
			break;
		case "template":
			source("note");
			break;
		case "newAsk":
			navigate("Ask");
			$("[name=query]")?.focus();
			break;
		case "pending":
			navigate("Today");
			$("#inbox")?.scrollIntoView();
			break;
		case "profile":
			show(
				"Profile",
				`<div class="palette">${go("Settings")}${go("Memory")}${button("security", "Account security")}${button("help", "Keyboard shortcuts")}${button("logout", "Sign out")}</div>`,
			);
			break;
		case "switchTo":
			run("switch", { workspace: id });
			break;
		case "clearFilters":
			navigate("Library");
			break;
		case "fullSearch": {
			const q = $("#commands").value;
			navigate("Library");
			$("#filter").value = q;
			$("#filter").dispatchEvent(new Event("input", { bubbles: true }));
			break;
		}
		case "moreRows":
			limit += 35;
			{
				const y = scrollY;
				snapshot();
				render();
				restorePosition();
				window.scrollTo(0, y);
			}
			break;
		default:
			return false;
	}
	return true;
}
async function offlineForm(action, data) {
	try {
		const id = action === "unlock" ? data.id : "snapshot:" + data.id;
		const key = await crypto.subtle.importKey(
			"raw",
			new TextEncoder().encode(data.pass),
			"PBKDF2",
			false,
			["deriveBits"],
		);
		const secret = String(
			new Uint8Array(
				await crypto.subtle.deriveBits(
					{
						name: "PBKDF2",
						salt: new TextEncoder().encode(id),
						iterations: 600000,
						hash: "SHA-256",
					},
					key,
					256,
				),
			),
		);
		if (action === "unlock") {
			const x = await unseal(localStorage.getItem(id), secret);
			show(
				x.title,
				"<p>Offline snapshot · read only</p>" +
					x.body.chunks.map((c) => "<p>" + e(c.text) + "</p>").join(""),
			);
		} else {
			const x = find(data.id);
			localStorage.setItem(
				id,
				await seal({ title: x.title, body: { chunks: x.body.chunks } }, secret),
			);
			show(
				"Saved",
				empty(
					"Open this read-only copy with your passphrase from the sign-in screen. Clear copies in Settings.",
				),
			);
		}
	} catch {
		problem(
			"Cannot open or save copy. Check the passphrase and available storage.",
		);
	}
}
function setupWork() {
	recoverDraft();
	if (!state.email) return;
	if ($("#filter")) $("#filter").placeholder = "Search sources, tags and notes";
	if ($(".tabs"))
		for (const b of document.querySelectorAll("[data-do=filterTasks]"))
			b.setAttribute("aria-pressed", String(b.dataset.id === taskFilter));
	if ($("#paletteChoice"))
		$("#paletteChoice").onchange = (evt) => {
			localStorage.theme = evt.target.value;
			setTheme();
		};
	if ($("#widthChoice"))
		$("#widthChoice").onchange = (evt) => {
			localStorage.width = evt.target.value;
			setTheme();
		};
	if ($("#spaces"))
		$("#spaces").oninput = (evt) => {
			for (const b of document.querySelectorAll("[data-do=switchTo]"))
				b.hidden = !b.textContent
					.toLowerCase()
					.includes(evt.target.value.toLowerCase());
		};
	if (
		localStorage.remind === "yes" &&
		localStorage.lastReminder !== day() &&
		list("card").some(dueCard)
	) {
		$(".notice").textContent = "Your cards are ready for review.";
		localStorage.lastReminder = day();
	}
}
function moreRows(n) {
	return n > limit
		? button("moreRows", "Show more · " + (n - limit) + " remaining")
		: "";
}
function taskMatches(t) {
	return (
		taskFilter === "all" ||
		taskFilter === t.status ||
		(t.status === "open" &&
			t.body &&
			((taskFilter === "overdue" && t.body < day()) ||
				(taskFilter === "today" && t.body === day())))
	);
}
function spaces() {
	return `<label>Find workspace<input id="spaces" type="search"></label><div class="flex">${state.spaces.map((s) => button("switchTo", e(s) + (s === state.workspace ? " · Current" : ""), "", s)).join("")}</div>`;
}
function navRail() {
	return (
		["Today", "Library", "Ask", "Studio", "Tasks"].map(go).join("") +
		button("moreMenu", "More") +
		'<div class="navlabel">Library</div>' +
		["Notebook", "Collections", "Timeline", "Constellation"].map(go).join("") +
		'<div class="navlabel">Study</div>' +
		go("Flashcards") +
		'<div class="navlabel">Personal</div>' +
		go("Memory") +
		go("Settings")
	);
}
function bootExtras() {
	if ("serviceWorker" in navigator && location.protocol === "https:")
		navigator.serviceWorker.register("/sw.js").catch(() => {
			$(".notice").textContent = "Offline startup unavailable.";
		});
}
document.addEventListener("keydown", (ev) => {
	if (!["ArrowDown", "ArrowUp"].includes(ev.key)) return;
	const nodes = [
		...document.querySelectorAll(
			modal.open ? ".palette button:not([hidden])" : "#results .link",
		),
	];
	if (!nodes.length) return;
	const i = nodes.indexOf(document.activeElement);
	if (i < 0 && !["commands", "filter"].includes(document.activeElement.id))
		return;
	ev.preventDefault();
	nodes[
		(i + (ev.key === "ArrowDown" ? 1 : -1) + nodes.length) % nodes.length
	].focus();
});
document.addEventListener("click", (ev) => {
	if (ev.target === modal && !busy) {
		const box = modal.getBoundingClientRect();
		if (
			ev.clientX < box.left ||
			ev.clientX > box.right ||
			ev.clientY < box.top ||
			ev.clientY > box.bottom
		)
			modal.close();
	}
});
document.addEventListener(
	"invalid",
	(ev) => {
		if (ev.target.form) {
			ev.target.setAttribute("aria-invalid", "true");
			problem(ev.target.validationMessage);
		}
	},
	true,
);
document.addEventListener("input", (ev) =>
	ev.target.removeAttribute("aria-invalid"),
);
