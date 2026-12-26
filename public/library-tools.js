"use strict";
const libraryTools = (() => {
	const controls = () =>
		'<div class="flex savedSearches"><div id="savedSearches" class="flex"></div>' +
		button("saveSearch", icon("pin") + "Save search", "flat") +
		"</div>";
	const storageKey = () => "searches:" + state.spaceId;
	async function read() {
		const saved = localStorage.getItem(storageKey());
		return saved ? await unseal(saved, state.draftKey) : [];
	}
	function display(entries) {
		const container = $("#savedSearches");
		if (container)
			container.innerHTML = entries
				.map(
					(s) =>
						"<span>" +
						button("loadSearch", e(s.title), "flat", s.id) +
						button(
							"removeSearch",
							icon("close"),
							"flat",
							s.id,
							"Remove saved search " + s.title,
						) +
						"</span>",
				)
				.join("");
	}
	async function setup() {
		const slot = $("#savedSearches");
		if (!slot) return;
		try {
			const entries = await read();
			if (slot.isConnected) display(entries);
		} catch {
			if (slot.isConnected)
				problem("Cannot open saved searches in this browser.");
		}
	}
	function snapshotFields() {
		return {
			query: $("#filter").value.trim(),
			extension: $("#format").value,
			pinned: $("#pinned").checked,
			tag: $("#tagFilter").value,
			sort: $("#sort").value,
		};
	}
	async function mutate(fn) {
		const space = state.spaceId,
			key = storageKey(),
			generation = epoch,
			secret = state.draftKey;
		const update = async () => {
			if (generation !== epoch || space !== state.spaceId) return;
			const data = await read();
			const next = fn(data);
			if (!next) return;
			const encrypted = await seal(next, secret);
			if (generation !== epoch || space !== state.spaceId) return;
			if (next.length) localStorage.setItem(key, encrypted);
			else localStorage.removeItem(key);
			display(next);
			return true;
		};
		try {
			return navigator.locks
				? await navigator.locks.request(key, update)
				: await update();
		} catch {
			if (space === state.spaceId)
				problem(
					"Could not update saved searches. Check available browser storage.",
				);
		}
	}
	async function save(form, data) {
		const title = data.title.trim();
		if (!title) return problem("Enter a name.");
		const filters = snapshotFields();
		const submit = form.querySelector(".primary");
		submit.disabled = true;
		const ok = await mutate((entries) => {
			if (entries.length >= 12)
				return problem("Remove a saved search before adding another.");
			if (entries.some((s) => s.title.toLowerCase() === title.toLowerCase()))
				return problem("Choose another name.");
			return [...entries, { title, id: crypto.randomUUID(), filters }];
		});
		if (ok && form.isConnected) modal.close();
		else submit.disabled = false;
	}
	async function loadSearch(id) {
		const slot = $("#savedSearches");
		try {
			const saved = (await read()).find((s) => s.id === id);
			if (!slot?.isConnected) return;
			if (!saved) {
				setup();
				return problem("This search is no longer available.");
			}
			const { query, tag, pinned, extension, sort } = saved.filters;
			if (tag && ![...$("#tagFilter").options].some((o) => o.value === tag))
				return problem(
					"The saved tag is missing. Update the source tags or save a new search.",
				);
			$("#format").value = extension;
			$("#pinned").checked = pinned;
			$("#tagFilter").value = tag;
			$("#sort").value = sort;
			$("#filter").value = query;
			limit = 35;
			$("#results").innerHTML = sources();
			if (
				(tag || extension || pinned || sort !== "Pinned first") &&
				$(".filterToggle").getAttribute("aria-expanded") === "false"
			)
				$(".filterToggle").click();
			$("#filter").focus();
		} catch {
			if (slot?.isConnected) problem("Cannot open this saved search.");
		}
	}
	async function previewShare() {
		const el = $("#sharePreview"),
			link = $("dialog input[readonly]").value;
		el.textContent = "Checking the public link…";
		try {
			const u = new URL(link);
			if (
				u.origin !== location.origin ||
				!/^\/share\/[0-9a-f]{64}$/.test(u.pathname)
			)
				throw Error();
			const r = await fetch(u, {
				headers: { Accept: "text/html" },
				redirect: "error",
				cache: "no-store",
			});
			if (!r.ok) throw Error();
			const doc = new DOMParser().parseFromString(await r.text(), "text/html");
			const og = (k) =>
				doc.querySelector('meta[property="og:' + k + '"]')?.content;
			const img = new URL(og("image"));
			if (
				!og("title") ||
				!og("description") ||
				img.href !== location.origin + "/cover.png"
			)
				throw Error();
			const cover = new Image();
			cover.src = img.href;
			await cover.decode();
			if (!el.isConnected) return;
			el.innerHTML =
				'<div class="previewCard"><img alt="" src="/cover.png"><div><strong>' +
				e(og("title")) +
				"</strong><p>" +
				e(og("description")) +
				"</p><small>Read from the shared page. Anyone with the URL can open the selected source text.</small></div></div>";
		} catch {
			if (el.isConnected)
				el.textContent = "Preview unavailable. Check the link and connection.";
		}
	}
	function click(action, id, target) {
		switch (action) {
			case "saveSearch": {
				const fields = snapshotFields();
				if (
					!fields.query &&
					!fields.extension &&
					!fields.pinned &&
					!fields.tag &&
					fields.sort === "Pinned first"
				)
					return problem("Enter search text or change a filter first.") || true;
				show(
					"Save this search",
					empty(
						"Keep the query, filters and sort order encrypted in this browser for this workspace.",
					) +
						form(
							"storeSearch",
							field("title", "Search name", "text", 40),
							"Save search",
						),
				);
				break;
			}
			case "removeSearch":
				if (confirm("Remove this saved search from this browser?"))
					mutate((entries) => entries.filter((x) => x.id !== id));
				break;
			case "loadSearch":
				loadSearch(id);
				break;
			case "copyShare": {
				const input = $("dialog input[readonly]");
				input.select();
				if (navigator.clipboard)
					navigator.clipboard
						.writeText(input.value)
						.then(() => {
							target.textContent = "Copied";
						})
						.catch(() => {
							target.textContent = "Copy selected text manually";
						});
				else target.textContent = "Copy selected text manually";
				break;
			}
			case "previewShare":
				previewShare();
				break;
			default:
				return false;
		}
		return true;
	}
	return { click, save, controls, setup };
})();
