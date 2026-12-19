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
	planner.reset();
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
	recentQueries.clear();
	positions.clear();
	studio.reset();
	document.body.classList.remove("focus");
	modal.replaceChildren();
	$(".notice").textContent = "";
	history.replaceState(null, "", "/");
	render();
}
let pendingSync = false,
	checking = false;
const recentQueries = new Set();
async function syncTab() {
	if (!state.email || !navigator.onLine) return;
	if (checking) {
		pendingSync = true;
		return;
	}
	checking = true;
	const before = state;
	try {
		const meta = await api("revision");
		if (state !== before) return;
		if (meta.spaceId !== before.spaceId) {
			clearViews();
			return;
		}
		if (meta.revision === before.revision) return;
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
	} finally {
		checking = false;
		if (pendingSync && !modal.open && !busy && !$("form[data-dirty]")) {
			pendingSync = false;
			syncTab();
		}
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
let dateZone, dayFormat, titleFormat;
function refreshDateFormats() {
	const zone = state.zone || "UTC";
	if (dateZone === zone) return;
	dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
	titleFormat = new Intl.DateTimeFormat(undefined, {
		timeZone: zone,
		day: "numeric",
		month: "short",
		year: "numeric",
	});
	dateZone = zone;
}
function localDate(timestamp) {
	refreshDateFormats();
	return dayFormat.format(new Date(timestamp));
}
function date(timestamp) {
	refreshDateFormats();
	return titleFormat.format(new Date(timestamp));
}
function day(offset = 0) {
	return new Date(Date.parse(localDate(Date.now())) + offset * 86400000)
		.toISOString()
		.slice(0, 10);
}
const positions = new Map();
function snapshot() {
	if (!state.email) return;
	const key = history.state?.key || crypto.randomUUID();
	positions.set(key, {
		y: scrollY,
		expanded: !!$(".filters.expanded"),
		limit,
		taskFilter,
		fields: [...document.querySelectorAll(".filters [id]")].map((n) => [
			n.id,
			n.value,
			n.checked,
		]),
	});
	history.replaceState({ ...history.state, key, space: state.spaceId }, "");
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
	const saved = positions.get(h.key) || {};
	for (const [id, val, on] of saved.fields || []) {
		const n = document.getElementById(id);
		if (n) {
			n.value = val;
			n.checked = on;
			n.dispatchEvent(new Event("input", { bubbles: true }));
		}
	}
	if (
		saved.expanded &&
		$(".filterToggle")?.getAttribute("aria-expanded") === "false"
	)
		$(".filterToggle").click();
	window.scrollTo(0, saved.y || 0);
}
window.addEventListener("popstate", () => {
	if (!state.email) return;
	popping = true;
	const h = history.state;
	page = menu.includes(location.hash.slice(1))
		? location.hash.slice(1)
		: "Today";
	const saved = positions.get(h?.key);
	taskFilter = saved?.taskFilter || "all";
	limit = saved?.limit || 35;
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
	if (f?.dataset?.revision) return "revision:" + f.dataset.revision;
	return f?.elements.text
		? "note"
		: f?.elements.query && f.elements.query.type !== "hidden"
			? "ask"
			: "";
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
	const f = modal.open ? $("dialog[open] form") : $("form[data-action=ask]"),
		name = draftName(f);
	if (!name || !state.draftKey || f.querySelector(".savedState")) return;
	const id = draftID(name);
	f.insertAdjacentHTML(
		"beforeend",
		'<small role="status" class="savedState"></small>' +
			button("discard", "Discard draft", "flat") +
			button("copyDraft", "Copy draft", "flat"),
	);
	const value = sessionStorage.getItem(id);
	if (!value) return;
	try {
		const data = await unseal(value, state.draftKey);
		if (!f.isConnected || f.dataset.dirty) return;
		for (const [key, v] of Object.entries(data))
			if (f.elements[key] && (!f.elements[key].value || f.dataset.revision))
				f.elements[key].value = v;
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
	return `<section><h2>Security</h2>${button("security", "Account security")}<p>Save a one-time recovery key before you need it.</p></section><section><h2>Appearance and review dates</h2><label>Palette<select id="paletteChoice">${["ember", "glacier", "light", "system"].map((x) => `<option ${localStorage.theme === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><label>Reading width<select id="widthChoice"><option>Standard</option><option ${localStorage.width === "Narrow" ? "selected" : ""}>Narrow</option></select></label>${form(
		"zone",
		`<label>Time zone<input name="zone" list="zones" value="${e(state.zone)}"></label><datalist id="zones">${Intl.supportedValuesOf(
			"timeZone",
		)
			.map((z) => `<option>${z}</option>`)
			.join("")}</datalist>`,
		"Save time zone",
	)}${button("remind", "Toggle daily review reminder")}${button("offlineClear", "Clear offline documents")}</section><section><h2>Trash</h2><p>Shared links stay revoked. Restore sources before linked items. Unavailable links stay in Trash.</p>${(state.trash || []).map((x) => `<p>${e(x.title)} ${button("recover", "Restore", "", x.id, "Restore " + x.title)} ${button("erase", "Delete permanently", "danger", x.id, "Delete permanently " + x.title)}</p>`).join("") || empty("Trash is empty.")}</section>`;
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
				`<p>${result.verified ? "Email verified" : result.mailReady ? button("verify", "Request verification link") : "Email verification is unavailable on this server."}</p><h3>Password recovery key</h3><p>${result.ticketExpiry ? "Key expires " + e(new Date(result.ticketExpiry).toLocaleDateString()) + ". Creating another immediately replaces it." : "Create a one-time key to reset a forgotten password without email."} Password and authenticator changes invalidate it.</p>${form("recoveryKey", credentialsFields(), result.ticketExpiry ? "Replace recovery key" : "Create recovery key")}<h3>Sessions</h3>${result.sessions.map((x) => `<p>${x.current ? "This session" : "Other session"} · expires ${e(new Date(x.expires).toLocaleString())}</p>`).join("")}${button("signOthers", "Sign out other sessions")}<h3>Change password</h3>${form("password", credentialsFields() + field("next", "New password · 12–128 characters", "password", 128), "Change password")}<h3>Authenticator</h3>${form("factor", credentialsFields(), result.enabled ? "Disable two-factor authentication" : "Set up two-factor authentication")}`,
			);
		else if (result.ticket)
			show(
				"Save your password recovery key",
				'<p>This key is shown once. Store it in a password manager. Anyone with this key and your email can reset your password unless two-factor authentication is enabled.</p><code class="recoveryKey">' +
					e(result.ticket) +
					"</code><p>Use once before " +
					e(new Date(result.ticketExpiry).toLocaleDateString()) +
					". If enabled, your authenticator or its separate recovery code is still required.</p>" +
					button("close", "I saved my key", "primary"),
			);
		else if (result.secret)
			show(
				"Authenticator setup",
				`<p>Enter this key in your authenticator and confirm the code. Keep it private.</p><code>${e(result.secret)}</code>${form("factor", credentialsFields() + `<input type="hidden" name="secret" value="${e(result.secret)}">`, "Enable and sign out")}`,
			);
		else if (["password", "reset", "factor", "redeemKey"].includes(action)) {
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
		case "useTicket":
			show(
				"Reset with a saved key",
				form(
					"redeemKey",
					field("email", "Account email", "email", 254) +
						'<label>48-character password recovery key<input type="password" name="ticket" required minlength="48" maxlength="48" autocomplete="off" spellcheck="false"></label><label>New password<input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label><label>Authenticator or second-factor recovery code if enabled<input name="code" autocomplete="one-time-code"></label>',
					"Reset password",
				),
			);
			break;
		case "forgot":
			show(
				"Recover access",
				button("useTicket", "Use a saved recovery key") +
					"<h3>By email</h3>" +
					empty(
						"Email reset requires a verified account and a configured sender.",
					) +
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
			if (list("doc").length >= 100) {
				source();
				break;
			}
			source("note", id);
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
			if (!Object.keys(localStorage).some((k) => k.startsWith("snapshot:"))) {
				show(
					"Offline copies",
					empty(
						"No saved copies. In Library, choose Edit source and save an encrypted copy.",
					),
				);
				break;
			}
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
		case "snooze":
			localStorage.lastReminder = day();
			$(".notice").textContent = "";
			break;
		case "remind":
			localStorage.remind = localStorage.remind === "yes" ? "no" : "yes";
			target.textContent = "Daily in-app reminder · " + localStorage.remind;
			break;
		case "members":
			if (!list("doc").length) {
				problem("Restore or add a source first.");
				break;
			}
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
			if (id === "yes" || confirm("Move these suggestions to Trash?"))
				run("batch", { ids, accept: id === "yes" });
			break;
		}
		case "sample":
			run("ingest", {
				title: "Alpine expedition",
				text: "Our team chose a northern route through the valley. The expedition leaves Alpine Station on Tuesday at nine. Night photography requires a tripod. The field crew will measure the glacier in late summer.",
			});
			break;
		case "insertTemplate": {
			const text = target.form.elements.text;
			const template = {
				Research:
					"Research question\n\nEvidence\n\nLimitations\n\nNext experiment",
				Meeting: "Attendees\n\nAgenda\n\nDecisions\n\nNext steps",
				Reading: "Source\n\nKey idea\n\nQuote\n\nQuestions",
			}[id];
			if (text.value.length + template.length + 2 > text.maxLength) {
				problem("Leave more room to insert a template.");
				break;
			}
			text.value += (text.value ? "\n\n" : "") + template;
			text.dispatchEvent(new Event("input", { bubbles: true }));
			text.focus();
			break;
		}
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
		case "section":
			navigate("Settings");
			document
				.querySelectorAll(".settings section")
				[Number(id)]?.scrollIntoView({ block: "center" });
			break;
		case "dueQueue":
			navigate("Flashcards");
			$("#reviewOnly")?.click();
			break;
		case "historyStudy":
			navigate("Studio");
			$(".scoreSummary")?.scrollIntoView({ block: "center" });
			break;
		case "recent":
			navigate("Library");
			$("#filter").value = id;
			$("#filter").dispatchEvent(new Event("input", { bubbles: true }));
			break;
		case "copyDraft": {
			const f = target.closest("form");
			navigator.clipboard
				?.writeText(f.elements.text?.value || f.elements.query?.value || "")
				.then(() => (target.textContent = "Copied"))
				.catch(() => problem("Select the text and press Ctrl or Cmd + C."));
			break;
		}
		case "profile":
			show(
				"Profile",
				`<div class="palette">${go("Settings")}${button("section", "Workspace management", "", "2")}${go("Memory")}${button("section", "Connected services", "", "0")}${button("section", "Appearance", "", "4")}${button("section", "Export and import", "", "6")}${button("security", "Account security")}${button("help", "Keyboard shortcuts")}${button("logout", "Sign out")}</div>`,
			);
			break;
		case "switchTo":
			run("switch", { workspace: id });
			break;
		case "toggleFilters": {
			const on = target.closest(".filters").classList.toggle("expanded");
			target.setAttribute("aria-expanded", String(on));
			target.textContent = on ? "Hide filters" : "Filters and sort";
			break;
		}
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
				const y = scrollY,
					checked = [...document.querySelectorAll("[name=review]:checked")].map(
						(b) => b.value,
					);
				snapshot();
				render();
				restorePosition();
				for (const n of document.querySelectorAll("[name=review]"))
					n.checked = checked.includes(n.value);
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
		const generation = epoch;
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
			if (generation !== epoch || !modal.open) return;
			show(
				x.title,
				"<p>Offline snapshot · read only</p>" +
					x.body.chunks.map((c) => "<p>" + e(c.text) + "</p>").join(""),
			);
		} else {
			const x = find(data.id);
			const snapshot = await seal(
				{ title: x.title, body: { chunks: x.body.chunks } },
				secret,
			);
			if (generation !== epoch || !modal.open) return;
			localStorage.setItem(id, snapshot);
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
const measureNav = new ResizeObserver(([entry]) => {
	if (entry.target.isConnected)
		document.documentElement.style.setProperty(
			"--nav-height",
			entry.target.getBoundingClientRect().height + "px",
		);
});
function setupWork() {
	planner.updateTime();
	measureNav.disconnect();
	if ($(".mobile")) measureNav.observe($(".mobile"));
	if ($("#taskQuery"))
		$("#taskQuery").oninput = (event) => {
			const selected = new Set(
				[...document.querySelectorAll("[name=review]:checked")].map(
					(n) => n.value,
				),
			);
			$("#taskRows").innerHTML = taskRows(event.target.value);
			for (const n of document.querySelectorAll("[name=review]"))
				n.checked = selected.has(n.value);
		};
	if ($("#reviewOnly"))
		$("#reviewOnly").onchange = () => {
			const due = $("#reviewOnly").checked;
			$("#managedCards").innerHTML = rows(
				list("card").filter((x) => !due || dueCard(x)),
				due ? "No cards due." : "Create a card to begin reviewing.",
			);
		};
	if ($(".workspace")) $(".workspace").title = state.workspace;
	if (page === "Library" && $("#filter"))
		$("#filter").onchange = () => {
			const q = $("#filter").value.trim();
			if (q) {
				recentQueries.delete(q);
				recentQueries.add(q);
				if (recentQueries.size > 5)
					recentQueries.delete(recentQueries.values().next().value);
			}
		};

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
				b.hidden = !near(b.dataset.id, evt.target.value);
		};
	if (
		localStorage.remind === "yes" &&
		localStorage.lastReminder !== day() &&
		list("card").some(dueCard)
	) {
		$(".notice").innerHTML =
			"Cards ready for review " +
			button("dueQueue", "Review") +
			button("snooze", "Tomorrow");
		localStorage.lastReminder = day();
	}
}
function moreRows(n) {
	return n > limit
		? button("moreRows", "Show more · " + (n - limit) + " remaining")
		: "";
}
function taskRows(input) {
	const q = input.trim().toLowerCase();
	return rows(
		list("task")
			.filter(taskMatches)
			.filter((t) => t.title.toLowerCase().includes(q))
			.sort(byDate),
		q ? "No matching tasks. Try a different search." : "No tasks here.",
	);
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
function near(name, q) {
	const a = name.toLowerCase(),
		b = q.toLowerCase().trim();
	if (a.includes(b)) return true;
	if (Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
	return (
		a.slice(i + Number(a.length >= b.length)) ===
		b.slice(i + Number(b.length >= a.length))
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
		go("Planner") +
		go("Flashcards") +
		'<div class="navlabel">Personal</div>' +
		go("Memory") +
		go("Settings")
	);
}
function bootExtras() {
	if ("serviceWorker" in navigator && window.isSecureContext)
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
function childNav() {
	const library = [
			"Library",
			"Notebook",
			"Collections",
			"Timeline",
			"Constellation",
		],
		study = ["Studio", "Flashcards", "Planner"];
	const family = library.includes(page)
		? library
		: study.includes(page)
			? study
			: [];
	if (!family.length) return "";
	return (
		'<nav class="subnav flex" aria-label="Section">' +
		family
			.map((k) =>
				jump(
					k,
					{
						Library: "All sources",
						Constellation: "Connections",
						Studio: "Study Studio",
					}[k] || k,
					page === k ? "selected" : "flat",
				),
			)
			.join("") +
		(family === study
			? button("dueQueue", "Review queue", "flat") +
				button("historyStudy", "Practice history", "flat")
			: "") +
		"</nav>"
	);
}
async function requestBody(data) {
	const text = JSON.stringify(data);
	if (data.action !== "restore" || new Blob([text]).size <= 4299000)
		return { body: text };
	if (!window.CompressionStream)
		throw Error("Large imports require browser compression support.");
	const body = await new Response(
		new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
	).blob();
	if (body.size > 4299000)
		throw Error(
			"Backup exceeds 4.29 MB even after compression. No changes made.",
		);
	return { body, compressed: true };
}
