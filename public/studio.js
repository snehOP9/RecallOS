"use strict";
const studio = (() => {
	let quiz,
		selected = "",
		tag = "",
		filter = "",
		timeline = "sources",
		mode = "choice",
		size = 5;
	const tags = ["Insight", "Question", "Decision", "Follow-up"];
	const stop = new Set(
		"about after again against almost along although always among another around based because before being below between both could during every first following found further given here however including into later many might more most other over paper results same should since study than that their these there therefore they this those through under using very well were what when where which while will with within without would your".split(
			" ",
		),
	);
	const clean = (t) => t.replace(/\s+/g, " ").trim();
	const shuffle = (xs) => {
		const out = xs.slice();
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	};
	const key = (w) => w.toLowerCase().normalize("NFKC");
	function generate(doc, count, style) {
		const pool = new Map(),
			phrases = [],
			seen = new Set();
		for (const [ordinal, c] of doc.body.chunks.entries()) {
			for (const part of c.text.split(/(?<=[.!?])\s+|\n\s*\n/)) {
				const text = clean(part);
				if (
					text.length < 24 ||
					text.length > 400 ||
					seen.has(text) ||
					/https?:|@/.test(text)
				)
					continue;
				seen.add(text);
				const words = Array.from(text.matchAll(/[\p{L}\p{M}]+/gu)).filter(
					(m) => m[0].length >= 4 && m[0].length <= 26 && !stop.has(key(m[0])),
				);
				if (!words.length) continue;
				for (const [word] of words) pool.set(key(word), word);
				phrases.push({ text, words, ordinal });
				if (phrases.length >= 1200) break;
			}
			if (phrases.length >= 1200) break;
		}
		const used = new Set(),
			questions = [];
		const bank = shuffle([...pool.values()]);
		for (const { text, words, ordinal } of shuffle(phrases)) {
			const chosen = shuffle(words).find(
				(m) =>
					!used.has(key(m[0])) &&
					text.toLowerCase().split(m[0].toLowerCase()).length === 2,
			);
			if (!chosen) continue;
			const answer = chosen[0],
				prompt =
					text.slice(0, chosen.index) +
					"______" +
					text.slice(chosen.index + answer.length);
			const alternatives = bank
				.filter((word) => !key(text).includes(key(word)))
				.slice(0, 3);
			if (style === "choice" && alternatives.length < 1) continue;
			questions.push({
				ordinal,
				text,
				prompt,
				answer,
				options: shuffle([answer, ...alternatives]),
			});
			used.add(key(answer));
			if (questions.length === count) break;
		}
		return questions;
	}
	function reset() {
		quiz = null;
		selected = "";
		tag = "";
		filter = "";
		timeline = "sources";
	}
	function options(docs, active) {
		return docs
			.map(
				(d) =>
					`<option value="${d.id}" ${d.id === active ? "selected" : ""}>${e(d.title)} · v${d.body.version}</option>`,
			)
			.join("");
	}
	function history(docs) {
		return docs
			.flatMap((d) => (d.body.rounds || []).map((r) => ({ ...r, doc: d })))
			.sort((a, b) => b.saved.localeCompare(a.saved));
	}
	function notes(docs) {
		return docs
			.flatMap((d) => (d.body.notes || []).map((n) => ({ ...n, doc: d })))
			.sort((a, b) => b.saved.localeCompare(a.saved));
	}
	function matches() {
		return notes(list("doc")).filter(
			(n) =>
				(!tag || tag === n.tag) &&
				key(n.quote + " " + n.comment + " " + n.doc.title).includes(
					key(filter.trim()),
				),
		);
	}
	function notebookRows() {
		const entries = matches();
		if ($("[data-do=markdown]"))
			$("[data-do=markdown]").textContent =
				"Export matching (" + entries.length + ")";
		return entries.length
			? entries
					.slice(0, limit)
					.map(
						(n) =>
							`<article class="box clipping"><div class="flex spread"><span class="eyebrow">${e(n.tag)}</span><small>${date(n.saved)}</small></div><blockquote>${e(n.quote)}</blockquote>${n.comment ? `<p>${e(n.comment)}</p>` : ""}<div class="flex spread">${button("passage", icon("doc") + e(n.doc.title) + " · Page " + n.doc.body.chunks[n.ordinal].page, "chip", n.doc.id + "|" + n.ordinal)}<div class="flex">${button("editNote", icon("edit"), "flat", n.doc.id + "|" + n.id, "Edit note")}${button("noteCard", icon("Flashcards"), "flat", n.doc.id + "|" + n.id, "Make flashcard")}${button("unclip", icon("bin"), "danger flat", n.doc.id + "|" + n.id, "Delete note from " + n.doc.title)}</div></div></article>`,
					)
					.join("") + moreRows(entries.length)
			: empty(
					filter || tag
						? "No notes match your filters."
						: "Open any source and save a passage. Your notes stay private, even when you share a collection.",
				);
	}
	function notebook() {
		return `<div class="heading flex spread"><h1>${icon("Notebook")}Notebook</h1>${button("markdown", "Export matching (" + matches().length + ")", "primary") + button("markdownAll", "Export all (" + notes(list("doc")).length + ")")}</div><div class="filters flex"><label class="grow">Search notes, passages and sources<input id="noteQuery" type="search" value="${e(filter)}"></label><label>Label<select id="noteTag"><option value="">All labels</option>${tags.map((t) => `<option ${t === tag ? "selected" : ""}>${t}</option>`).join("")}</select></label>${jump("Library", "Browse sources")}</div><div id="clippings">${notebookRows()}</div>`;
	}
	function noteDialog(doc, ordinal, note) {
		const c = doc.body.chunks[ordinal];
		const range = window.getSelection()?.toString().trim();
		const excerpt =
			note?.quote ||
			(range && c.text.includes(range) ? range : c.text).slice(0, 1200);
		show(
			note ? "Edit note" : "Save passage",
			`<small>${e(doc.title)} · Page ${c.page}</small>` +
				form(
					"annotate",
					`<input type="hidden" name="doc" value="${doc.id}"><input type="hidden" name="id" value="${note?.id || crypto.randomUUID()}"><input type="hidden" name="ordinal" value="${ordinal}"><label>Exact quote<textarea required name="quote" maxlength="1200" rows="4">${e(excerpt)}</textarea></label><label>Label<select name="tag">${tags.map((t) => `<option ${t === note?.tag ? "selected" : ""}>${t}</option>`).join("")}</select></label><label>Your note<textarea name="comment" rows="3" maxlength="2000">${e(note?.comment)}</textarea></label>`,
					"Save to notebook",
				),
		);
	}
	function markdown(all = false) {
		const entries = all ? notes(list("doc")) : matches();
		if (!entries.length) return problem("No matching notes to export.");
		const escapeMD = (text) =>
			text.replace(/[\\\[\]*_<>#\x7e]/g, "\\$&").replace(/[\r\n]+/g, " ");
		const content = entries
			.map(
				(n) =>
					`## ${escapeMD(n.doc.title)} · v${n.doc.body.version} · Page ${n.doc.body.chunks[n.ordinal].page}\n\n${n.tag} · ${date(n.saved)}\n\n> ${escapeMD(n.quote)}\n\n${escapeMD(n.comment)}`,
			)
			.join("\n\n---\n\n");
		const a = document.createElement("a");
		a.download = "RecallOS-" + (all ? "all" : "matching") + "-" + day() + ".md";
		a.href = URL.createObjectURL(
			new Blob(["# Research notebook\n\n" + content], {
				type: "text/markdown",
			}),
		);
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 5000);
	}
	function read(doc, i = -1) {
		if (!doc) return problem("Source unavailable.");
		rememberReader(doc, i);
		show(
			doc.title,
			`<div class="flex readerActions">${button("organize", "Edit source", "", doc.id)}${button("askSource", icon("Ask") + "Ask this source", "", doc.id)}${button("explainSource", icon("spark") + "Explain document", "primary", doc.id)}${button("practiceSource", icon("Studio") + "Quiz me", "", doc.id)}${button("paced", "Paced reading", "", doc.id)}</div><div class="flex"><label class="grow">Find in document<input type="search" id="inside" autocomplete="off"></label><label>Jump to passage<select id="jumpPassage">${doc.body.chunks.map((c, j) => `<option value="${j}" ${i === j ? "selected" : ""}>${c.page} · ${j + 1}</option>`).join("")}</select></label></div><small id="readerCount">Select text before saving to keep a shorter quote.</small>` +
				doc.body.chunks
					.map(
						(c, j) =>
							`<section id="passage-${j}" class="readerChunk ${j === i ? "passage" : ""}"><div class="flex spread"><h3>Page ${c.page} · Passage ${j + 1}</h3>${button("bookmark", doc.body.bookmark === j ? "Bookmarked" : "Bookmark", "flat", doc.id + "|" + j, "Bookmark passage " + (j + 1))}${button("clip", icon("Notebook") + "Save passage", "flat", doc.id + "|" + j)}</div><p dir="auto">${e(c.text)}</p></section>`,
					)
					.join(""),
		);
		const parts = Array.from(modal.querySelectorAll(".readerChunk"));
		for (const b of modal.querySelectorAll("[data-do=clip]"))
			b.onmousedown = (ev) => ev.preventDefault();
		const jumpTo = (j) => {
			for (const [k, part] of parts.entries())
				part.classList.toggle("passage", k === j);
			parts[j]?.scrollIntoView({ block: "start" });
		};
		$("#inside").oninput = (ev) => {
			const term = ev.target.value.trim().toLowerCase();
			let count = 0;
			for (const [j, part] of parts.entries()) {
				const text = doc.body.chunks[j].text;
				part.hidden = !!term && !text.toLowerCase().includes(term);
				if (!part.hidden) {
					count++;
					part.querySelector("p").innerHTML = term
						? highlight(text, term)
						: e(text);
				}
			}
			$("#readerCount").textContent =
				count + " matching passage" + (count === 1 ? "" : "s");
		};
		$("#jumpPassage").onchange = (ev) => {
			$("#inside").value = "";
			$("#inside").dispatchEvent(new Event("input"));
			jumpTo(Number(ev.target.value));
		};
		if (i >= 0) jumpTo(i);
	}
	function pace(doc, start) {
		const phrases = [];
		for (const [ordinal, c] of doc.body.chunks.entries()) {
			const words = clean(c.text).split(/\s+/);
			for (let n = 0; n < words.length; ) {
				const first = n;
				while (n < words.length && n - first < 6) {
					n++;
					if (/[.!?]$/.test(words[n - 1])) break;
				}
				phrases.push({
					text: words.slice(first, n).join(" "),
					count: n - first,
					ordinal,
					page: c.page,
				});
			}
		}
		let i = Math.max(
				0,
				phrases.findIndex((x) => x.ordinal === start),
			),
			timer,
			playing = false;
		show(
			"Paced reading",
			`<div class="pace box"><div class="eyebrow" id="pacePos"></div><div id="paceText" dir="auto"></div><progress aria-label="Reading progress" id="paceTrack" max="${phrases.length}"></progress></div>
 <div class="flex spread"><div class="flex"><button id="pacePrev">Previous</button><button id="pacePlay" class="primary">Play</button><button id="paceNext">Next</button></div>
 <label>Words per minute<select id="paceSpeed"><option>120</option><option selected>200</option><option>300</option><option>450</option></select></label></div><div class="flex spread"><small class="grow">${e(doc.title)}</small><button id="paceBack">Open passage</button></div>`,
		);
		const play = $("#pacePlay"),
			speed = $("#paceSpeed"),
			line = $("#paceText");
		function draw() {
			clearTimeout(timer);
			if (!modal.open || !line.isConnected) return;
			const phrase = phrases[i];
			line.textContent = phrase.text;
			$("#pacePos").textContent =
				`Page ${phrase.page} · Phrase ${i + 1} of ${phrases.length}`;
			$("#paceTrack").value = i + 1;
			$("#pacePrev").disabled = i === 0;
			$("#paceNext").disabled = i === phrases.length - 1;
			play.textContent = playing
				? "Pause"
				: i === phrases.length - 1
					? "Replay"
					: "Play";
			if (playing)
				timer = setTimeout(
					() => {
						if (i < phrases.length - 1) i++;
						else playing = false;
						draw();
					},
					(60000 * phrase.count) / Number(speed.value),
				);
		}
		function move(by) {
			playing = false;
			i = Math.min(phrases.length - 1, Math.max(0, i + by));
			draw();
		}
		$("#pacePrev").onclick = () => move(-1);
		$("#paceNext").onclick = () => move(1);
		speed.onchange = draw;
		play.onclick = () => {
			if (!playing && i === phrases.length - 1) i = 0;
			playing = !playing;
			draw();
		};
		const stop = () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", hidden);
			modal.removeEventListener("close", stop);
		};
		function hidden() {
			if (document.hidden) move(0);
		}
		modal.addEventListener("close", stop);
		document.addEventListener("visibilitychange", hidden);
		$("#paceBack").onclick = () => {
			stop();
			read(doc, phrases[i].ordinal);
		};
		draw();
	}
	function graphMark() {
		return `<svg class="orbit" viewBox="0 0 300 200" aria-hidden="true"><g transform="translate(150 100)">${[0, 60, 120].map((a, i) => `<g transform="rotate(${a})"><ellipse rx="100" ry="38" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="${i === 1 ? -100 : 100}" r="5" fill="currentColor"/></g>`).join("")}<circle r="14" fill="var(--accent)"/></g></svg>`;
	}
	function dash(docs) {
		const due = list("card").filter(dueCard).length,
			rounds = history(docs),
			answered = rounds.reduce((n, r) => n + r.total, 0),
			correct = rounds.reduce((n, r) => n + r.correct, 0);
		const days = new Map();
		for (const r of rounds) {
			const key = localDate(r.saved);
			days.set(key, (days.get(key) || 0) + 1);
		}
		let streak = 0;
		for (let j = 0; j < days.size + 1; j++) {
			const dateLabel = day(-j);
			if (days.has(dateLabel)) streak++;
			else if (j) break;
		}
		if (!docs.some((d) => d.id === selected)) selected = docs[0]?.id || "";
		return `<div class="heading flex spread"><h1>${icon("Studio")}Study Studio</h1>${jump("Notebook", "My notebook")}</div>
 <section class="box lab"><div class="labCopy"><div class="eyebrow">${icon("spark")} Active recall</div><h2>Test what stuck.</h2><p>Fill in missing words from your own sources. Check each answer against its original page.</p></div>${graphMark()}</section>
 <div class="columns"><div><section class="box"><h2>Start a session</h2>${docs.length ? form("practice", `<label>Source<select name="doc">${options(docs, selected)}</select></label><div class="flex"><label class="grow">Mode<select name="style"><option value="choice">Multiple choice</option><option value="write" ${mode === "write" ? "selected" : ""}>Type the answer</option></select></label><label class="grow">Questions<select name="count">${[3, 5, 10].map((n) => `<option value="${n}" ${size === n ? "selected" : ""}>Up to ${n}</option>`).join("")}</select></label></div>`, "Start quiz") : empty("Add a document or paste a note to generate questions.") + add}</section>
 <section class="box"><div class="flex spread"><h2>Recent sessions</h2><small>${e(state.zone)} dates</small></div>${
		rounds
			.slice(0, 8)
			.map(
				(r) =>
					`<div class="flex roundLine"><div class="grow">${button("practiceSource", e(r.doc.title), "link", r.doc.id)}<small>${e(localDate(r.saved))}</small></div><progress value="${r.correct}" max="${r.total}" aria-label="Correct answers"></progress><b>${r.correct}/${r.total}</b></div>`,
			)
			.join("") || empty("Finish a quiz to see your results here.")
 }</section></div>
 <div><section class="box study"><div class="eyebrow">Practice history</div><div class="scoreSummary"><strong>${answered ? Math.round((correct * 100) / answered) + "%" : "—"}</strong><span>${correct} of ${answered} correct</span></div>
 <div class="activity" aria-label="Practice days in the last four weeks">${Array.from(
		{ length: 28 },
		(_, i) => {
			const d = day(i - 27);
			return `<span class="${days.has(d) ? "lit" : ""}" title="${d}">${days.has(d) ? "✓" : ""}</span>`;
		},
 ).join("")}</div>
 <details><summary>Daily session counts</summary>${Array.from(
		{ length: 28 },
		(_, i) => {
			const d = day(-i);
			return `<p>${d} ${e(state.zone)} · ${days.get(d) || 0}</p>`;
		},
 ).join(
		"",
 )}</details><p>${streak} day streak · ${rounds.length} session${rounds.length === 1 ? "" : "s"}</p><small>Last four weeks shown. Scores cover the latest 50 sessions per source.</small></section>
 <section class="box"><h2>Ready for review</h2><p>${due} flashcard${due === 1 ? "" : "s"} due</p>${jump("Flashcards", "Review cards")}</section></div></div>`;
	}
	function stage() {
		if (!quiz || !find(quiz.doc)) return dash(list("doc"));
		const { doc, questions, answers } = quiz,
			d = find(doc),
			total = questions.length;
		const i = quiz.i,
			q = questions[i];
		const head = `<div class="heading flex spread"><h1>${icon("Studio")}Study Studio</h1>${button("exitQuiz", q ? "End session" : "Back to Studio")}</div>`;
		if (!q) {
			const score = answers.filter(Boolean).length;
			return (
				head +
				`<section class="box lab"><div class="labCopy"><div class="eyebrow">Session complete</div><h2>${score} / ${total} correct</h2><p>${e(d.title)}</p><div class="flex">${score < total ? button("retryQuiz", "Practice missed words", "primary") : ""}${button("newQuiz", "New session")}</div><small id="record" role="status">${quiz.saved ? "Score saved" : quiz.failed ? "Score could not be saved. " + button("retrySave", "Retry") : "Saving score…"}</small></div>${graphMark()}</section>` +
				questions
					.map(
						(x, j) =>
							`<section class="box"><div class="flex spread"><h2>${answers[j] ? "Correct" : "Review"} · ${e(x.answer)}</h2>${button("passage", "Page " + d.body.chunks[x.ordinal].page, "chip", doc + "|" + x.ordinal)}</div><p>${e(x.text)}</p>${answers[j] ? "" : button("quizCard", "Make flashcard", "", j)}</section>`,
					)
					.join("")
			);
		}
		const done = answers.length > i;
		return (
			head +
			`<section class="box practice"><div class="flex spread"><span class="eyebrow">Question ${i + 1} of ${total}</span><small>${answers.filter(Boolean).length} correct</small></div><progress max="${total}" value="${answers.length}" aria-label="Questions answered"></progress><small>${e(d.title)}</small><h2 dir="auto">${e(q.prompt)}</h2>
 ${done ? `<div class="reveal"><h3>${answers[i] ? "Correct" : "The missing word was"} · ${e(q.answer)}</h3><p>${e(q.text)}</p><div class="flex spread">${button("passage", "Open page " + d.body.chunks[q.ordinal].page, "chip", doc + "|" + q.ordinal)}${button("nextQuestion", i + 1 === total ? "See results" : "Next question", "primary")}</div></div>` : `${mode === "choice" ? `<div class="answers">${q.options.map((w, k) => button("pick", `<kbd>${k + 1}</kbd>${e(w)}`, "", k)).join("")}</div>` : form("typeAnswer", '<label>Missing word<input required name="word" autocomplete="off" maxlength="40" spellcheck="false"></label>', "Check answer")}<div class="flex spread">${button("hint", "Show hint", "flat")}${button("skipWord", "Skip", "flat")}</div>`}</section>`
		);
	}
	function paint() {
		render();
		const next = $(
			".practice [name=word],.practice [data-do=nextQuestion],.practice .answers button",
		);
		(next || $("#main")).focus({ preventScroll: true });
	}
	function start(doc, questions) {
		quiz = {
			id: crypto.randomUUID(),
			doc,
			questions,
			answers: [],
			i: 0,
			saved: false,
		};
		paint();
	}
	function attempt(word) {
		if (!quiz || quiz.answers.length !== quiz.i) return;
		const q = quiz.questions[quiz.i];
		if (!q) return;
		quiz.answers.push(key(word.trim()) === key(q.answer));
		paint();
	}
	async function record() {
		const session = quiz;
		if (
			!session ||
			session.saving ||
			session.saved ||
			session.i !== session.questions.length
		)
			return;
		session.saving = true;
		session.failed = false;
		if ($("#record")) $("#record").textContent = "Saving score…";
		const snapshot = state;
		try {
			const result = await api("score", {
				id: session.doc,
				round: {
					id: session.id,
					total: session.questions.length,
					correct: session.answers.filter(Boolean).length,
				},
			});
			session.saved = true;
			send("change");
			if (state === snapshot) {
				state = result;
				if (page === "Studio" && !quiz && !modal.open) render();
			} else if (state.spaceId === snapshot.spaceId) {
				const active = find(session.doc),
					latest = result.items.find((x) => x.id === session.doc);
				const saved = latest?.body.rounds?.find((r) => r.id === session.id);
				if (
					active &&
					saved &&
					!active.body.rounds?.some((r) => r.id === saved.id)
				) {
					active.body.rounds = [saved, ...(active.body.rounds || [])]
						.sort((a, b) => b.saved.localeCompare(a.saved))
						.slice(0, 50);
				}
			}
			if (quiz === session && $("#record"))
				$("#record").textContent = "Score saved";
		} catch {
			session.failed = true;
			if (quiz === session && $("#record"))
				$("#record").innerHTML =
					"Score could not be saved. " + button("retrySave", "Retry");
		} finally {
			session.saving = false;
		}
	}
	function submit(action, data) {
		if (action === "practice") {
			selected = data.doc;
			size = Number(data.count);
			mode = data.style;
			const questions = generate(find(selected), size, mode);
			if (!questions.length)
				problem(
					"This source has too little continuous text. Try a longer note or another document.",
				);
			else start(selected, questions);
			return true;
		}
		if (action === "typeAnswer") {
			attempt(data.word);
			return true;
		}
		if (action === "annotate") {
			const { doc, ...note } = data;
			run("annotate", {
				id: doc,
				note: { ...note, ordinal: Number(data.ordinal) },
			});
			return true;
		}
		return false;
	}
	function timelineTabs() {
		return `<div class="flex tabs">${[
			["sources", "Sources"],
			["trace", "Time machine"],
			["decisions", "Decisions"],
			["diff", "Version changes"],
		]
			.map(([id, label]) =>
				button("timeTab", label, timeline === id ? "selected" : "", id),
			)
			.join("")}</div>`;
	}
	function archive(docs) {
		if (timeline === "diff") {
			const groups = new Map();
			for (const d of docs) {
				if (!groups.has(d.title)) groups.set(d.title, []);
				groups.get(d.title).push(d);
			}
			const versions = Array.from(groups.values()).filter(
				(group) => group.length > 1,
			);
			if (!versions.length)
				return empty(
					"Import an updated file with the same name to compare versions.",
				);
			return `<div class="box"><label>Document<select id="versions">${versions.map((group) => `<option value="${group[0].id}">${e(group[0].title)} · ${group.length} versions</option>`).join("")}</select></label><div id="versionPick" class="flex"></div></div><div id="changes"></div>`;
		}
		return `<div class="filters flex"><label class="grow">Topic or phrase<input type="search" id="traceQuery" placeholder="Find a topic across sources"></label><label>From<input type="date" id="traceStart"></label><label>Through<input type="date" id="traceEnd"></label></div><small>Grouped by import date in UTC. ${timeline === "decisions" ? "Suggestions use wording such as “we chose” or “decided”. Verify each sentence in context." : "Open a result to see the original passage."}</small><div id="events"></div>`;
	}
	function trace() {
		const query = key($("#traceQuery").value.trim()),
			start = $("#traceStart").value,
			end = $("#traceEnd").value;
		const events = $("#events");
		if (start && end && start > end) {
			events.innerHTML = empty(
				"Choose an end date on or after the start date.",
			);
			return;
		}
		const groups = new Map();
		let total = 0;
		for (const d of list("doc").reverse()) {
			const day = d.created.slice(0, 10);
			if ((start && day < start) || (end && day > end)) continue;
			const month = day.slice(0, 7);
			for (const [ordinal, c] of d.body.chunks.entries()) {
				const text = clean(c.text);
				const candidates =
					timeline === "decisions"
						? text
								.split(/(?<=[.!?])\s+/)
								.filter(
									(line) =>
										/\b(decided|chose|selected|approved|agreed|rejected|reversed|opted|decision|switched to|settled on)\b/i.test(
											line,
										) && key(line).includes(query),
								)
						: [text];
				for (const candidate of candidates) {
					if (
						timeline === "decisions" &&
						(/decision trees?/i.test(candidate) ||
							d.body.dismissed?.includes(ordinal) ||
							d.body.notes?.some(
								(n) => n.tag === "Decision" && n.ordinal === ordinal,
							))
					)
						continue;
					if (!candidate || !key(candidate).includes(query)) continue;
					if (!groups.has(month)) groups.set(month, []);
					const offset = Math.max(0, key(candidate).indexOf(query) - 85);
					const snippet = candidate.slice(
						offset,
						offset + Math.max(query.length + 85, 310),
					);
					groups.get(month).push({ d, ordinal, day, snippet });
					total++;
				}
			}
		}
		let limit = 80;
		function draw() {
			let left = limit;
			events.innerHTML =
				(timeline === "decisions"
					? "<h2>Confirmed</h2>" +
						notes(list("doc"))
							.filter(
								(x) =>
									x.tag === "Decision" &&
									key(x.quote + " " + x.comment).includes(query),
							)
							.map((x) =>
								button(
									"passage",
									e(x.quote) + " · " + e(x.doc.title),
									"",
									x.doc.id + "|" + x.ordinal,
								),
							)
							.join("") +
						"<h2>Suggestions</h2>"
					: "") +
				`<p>${total} matching ${timeline === "decisions" ? "sentence" : "passage"}${total === 1 ? "" : "s"}</p>` +
				Array.from(groups, ([month, items]) => {
					if (left <= 0) return "";
					const slice = items.slice(0, left);
					left -= slice.length;
					return `<section class="trail"><h2>${month} · ${items.length}</h2>${slice.map(({ d, ordinal, day, snippet }) => `<article class="box"><small>${day} · Page ${d.body.chunks[ordinal].page}</small><h3>${e(d.title)}</h3><p>${query ? highlight(snippet, query) : e(snippet)}</p>${button("passage", "Open evidence", "chip", d.id + "|" + ordinal)}${timeline === "decisions" ? button("approveDecision", "Confirm", "", d.id + "|" + ordinal) + button("rejectDecision", "Dismiss", "", d.id + "|" + ordinal, "Dismiss suggestion from " + d.title) : ""}</article>`).join("")}</section>`;
				}).join("") +
				(total > limit ? '<button id="moreEvents">Show more</button>' : "");
			if ($("#moreEvents"))
				$("#moreEvents").onclick = () => {
					limit += 80;
					draw();
				};
		}
		draw();
	}
	function compareVersions() {
		const title = find($("#versions").value).title;
		const set = list("doc")
			.filter((d) => d.title === title)
			.sort((a, b) => a.body.version - b.body.version);
		const choices = (d) =>
			`<label class="grow">${d === 0 ? "Earlier" : "Later"} version<select id="version${d}">${options(set, set[set.length - 2 + d].id)}</select></label>`;
		$("#versionPick").innerHTML = choices(0) + choices(1);
		showChanges();
	}
	function showChanges() {
		const old = find($("#version0").value),
			recent = find($("#version1").value);
		if (old.body.version >= recent.body.version) {
			$("#changes").innerHTML = empty("Choose an earlier version first.");
			return;
		}
		function index(d) {
			const map = new Map();
			for (const [i, c] of d.body.chunks.entries()) {
				for (const line of c.text.split(/(?<=[.!?])\s+|\n\s*\n/)) {
					const value = clean(line);
					if (value && !map.has(value)) map.set(value, i);
				}
			}
			return map;
		}
		const a = index(old),
			b = index(recent);
		function side(d, source, target, label) {
			const diff = Array.from(source).filter(([t]) => !target.has(t));
			return `<div><h2>${label} · ${diff.length}</h2>${diff
				.slice(0, 80)
				.map(
					([text, i]) =>
						`<article class="box"><p>${e(text.slice(0, 600))}${text.length > 600 ? "…" : ""}</p>${button("passage", "v" + d.body.version + " · Page " + d.body.chunks[i].page, "chip", d.id + "|" + i)}</article>`,
				)
				.join("")}</div>`;
		}
		$("#changes").innerHTML =
			'<small>Unique sentences after normalizing whitespace. Showing up to 80 changes per side.</small><div class="compare diff">' +
			side(old, a, b, "Removed") +
			side(recent, b, a, "Added") +
			"</div>";
	}
	function setup() {
		if ($("#versions")) compareVersions();
		if ($("#events")) trace();
	}
	function change(el) {
		if (el.id === "noteQuery" || el.id === "noteTag") {
			filter = $("#noteQuery").value;
			tag = $("#noteTag").value;
			$("#clippings").innerHTML = notebookRows();
		}
		if (el.id.startsWith("trace")) trace();
		if (el.id === "versions") compareVersions();
		if (["version0", "version1"].includes(el.id)) showChanges();
	}
	function draft(question, answer) {
		createDialog("card");
		$("dialog [name=title]").value = question.slice(0, 250);
		$("dialog [name=body]").value = answer.slice(0, 5000);
	}
	function click(action, value) {
		const [docId, ref] = value.split("|"),
			doc = find(docId);
		switch (action) {
			case "timeTab":
				timeline = value;
				render();
				break;
			case "passage":
				read(doc, Number(ref));
				break;
			case "paced": {
				const start = Number($("#jumpPassage").value);
				const visible = $(".readerChunk:not([hidden])");
				if (!visible)
					return problem("Clear the search to start reading.") || true;
				pace(doc, $("#inside").value ? Number(visible.id.slice(8)) : start);
				break;
			}
			case "approveDecision":
				noteDialog(doc, Number(ref));
				$("dialog [name=tag]").value = "Decision";
				break;
			case "rejectDecision":
				run("dismissDecision", { id: docId, ordinal: Number(ref) });
				break;
			case "clip":
				noteDialog(doc, Number(ref));
				break;
			case "editNote": {
				const n = doc.body.notes.find((x) => x.id === ref);
				noteDialog(doc, n.ordinal, n);
				break;
			}
			case "noteCard": {
				const n = doc.body.notes.find((x) => x.id === ref);
				draft(
					n.comment || "What do you recall from " + doc.title + "?",
					n.quote +
						"\n\n" +
						doc.title +
						" · Page " +
						doc.body.chunks[n.ordinal].page,
				);
				break;
			}
			case "unclip":
				if (confirm("Remove this private note?"))
					run("unclip", { id: docId, noteId: ref });
				break;
			case "markdownAll":
				markdown(true);
				break;
			case "markdown":
				markdown();
				break;
			case "practiceSource":
				selected = docId;
				quiz = null;
				navigate("Studio");
				break;
			case "pick":
				attempt(quiz.questions[quiz.i].options[Number(value)]);
				break;
			case "skipWord":
				attempt("");
				break;
			case "hint": {
				const a = quiz.questions[quiz.i].answer;
				const hint = $("[data-do=hint]");
				hint.textContent =
					"Starts with " + a[0] + " · " + a.length + " characters";
				break;
			}
			case "nextQuestion":
				quiz.i++;
				paint();
				if (quiz.i === quiz.questions.length) record();
				break;
			case "retryQuiz":
				start(
					quiz.doc,
					quiz.questions.filter((_, i) => !quiz.answers[i]),
				);
				break;
			case "quizCard": {
				const q = quiz.questions[Number(value)],
					d = find(quiz.doc);
				draft(
					q.prompt,
					q.answer +
						"\n\n" +
						q.text +
						"\n" +
						d.title +
						" · Page " +
						d.body.chunks[q.ordinal].page,
				);
				break;
			}
			case "retrySave":
				record();
				break;
			case "newQuiz":
			case "exitQuiz":
				quiz = null;
				paint();
				break;
			default:
				return false;
		}
		return true;
	}
	function keypress(k) {
		if (page !== "Studio" || !quiz || !$(".practice")) return false;
		const btn = /^[1-4]$/.test(k)
			? document.querySelectorAll(".answers button")[Number(k) - 1]
			: null;
		if (btn) btn.click();
		return !!btn;
	}
	return {
		resetNotes: () => {
			filter = "";
			tag = "";
		},
		stage,
		notebook,
		read,
		click,
		submit,
		change,
		setup,
		reset,
		keypress,
		timelineTabs,
		archive,
		isTrace: () => timeline !== "sources",
	};
})();
