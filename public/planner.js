"use strict";

const planner = (() => {
	let selected = "",
		week = 0,
		remaining = 1500,
		until = 0,
		total = 1500,
		timer,
		finished = false;
	const plus = (date, n) =>
		new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
	const label = (date, options) =>
		new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
			timeZone: "UTC",
			...options,
		});
	function reset() {
		clearInterval(timer);
		selected = "";
		week = 0;
		remaining = total = 1500;
		until = 0;
		finished = false;
	}
	function dates() {
		const now = day(),
			start = plus(now, week * 7);
		return Array.from({ length: 7 }, (_, i) => plus(start, i));
	}
	function view() {
		const days = dates(),
			today = day();
		if (!days.includes(selected)) selected = days[0];
		const tasks = list("task").filter((t) => t.status === "open");
		const late = tasks.filter((t) => t.body && t.body < today);
		const cards = list("card");
		const series = days.map((d) => ({
			date: d,
			tasks: tasks.filter((t) => t.body === d),
			reviews: cards.filter((t) =>
				d === today
					? t.status === "active" || t.status <= today
					: t.status === d,
			),
		}));
		const entries = series.find((d) => d.date === selected);
		const max = Math.max(
			1,
			...series.map((d) => d.tasks.length + d.reviews.length),
		);
		const rowsForDay = entries.tasks;
		const title = label(selected, {
			weekday: "long",
			month: "long",
			day: "numeric",
		});
		const span = days.map((d) => label(d, { month: "short", day: "numeric" }));
		const dateBtn = (d) => {
			const count = d.tasks.length + d.reviews.length;
			return (
				'<button data-do="pickDay" data-id="' +
				d.date +
				'" aria-pressed="' +
				(selected === d.date) +
				'" aria-label="' +
				label(d.date, { weekday: "long", month: "long", day: "numeric" }) +
				", " +
				d.tasks.length +
				" tasks, " +
				d.reviews.length +
				' reviews"><span>' +
				label(d.date, { weekday: "short" }) +
				"</span><strong>" +
				Number(d.date.slice(-2)) +
				'</strong><svg viewBox="0 0 20 46" aria-hidden="true"><rect x="4" y="1" width="12" height="44" rx="5" fill="var(--line)"/><rect x="4" y="' +
				(45 - (44 * count) / max) +
				'" width="12" height="' +
				(44 * d.reviews.length) / max +
				'" rx="3" fill="var(--mint)"/><rect x="4" y="' +
				(45 - (44 * d.tasks.length) / max) +
				'" width="12" height="' +
				(44 * d.tasks.length) / max +
				'" rx="3" fill="var(--accent)"/></svg><small>' +
				count +
				"</small></button>"
			);
		};
		return (
			'<div class="heading flex spread"><h1>' +
			icon("Planner") +
			"Planner</h1>" +
			button("calendarFile", "Export week · ICS") +
			"</div>" +
			'<div class="planGrid"><section class="box forecast"><div class="flex spread"><div><div class="eyebrow">Seven days · ' +
			e(state.zone) +
			"</div><h2>" +
			span[0] +
			" – " +
			span[6] +
			'</h2></div><div class="flex">' +
			button("week", "‹", "", "-1", "Previous week") +
			button("week", "Today", "flat", "0") +
			button("week", "›", "", "1", "Next week") +
			'</div></div><div class="weekDays">' +
			series.map(dateBtn).join("") +
			'</div><div class="weekLegend"><span>Open tasks</span><span>Card reviews</span></div></section>' +
			'<section class="box timeBox"><div class="eyebrow">Focus timer</div><div id="timeLeft" role="timer" aria-label="Time remaining"></div><progress id="elapsed" aria-label="Focus session progress" max="' +
			total +
			'"></progress><div class="flex">' +
			[15, 25, 45]
				.map((m) =>
					button(
						"duration",
						m + " min",
						total === m * 60 ? "selected" : "flat",
						m,
					),
				)
				.join("") +
			'</div><div class="flex">' +
			button("startTime", "Start", "primary") +
			button("resetTime", "Reset", "flat") +
			'</div><small id="timeStatus" role="status"></small></section></div>' +
			'<section class="box agenda"><div class="flex spread"><div><div class="eyebrow">' +
			(selected === today ? "Today" : "Agenda") +
			"</div><h2>" +
			title +
			"</h2></div>" +
			button("scheduleTask", "+ New task", "primary", selected) +
			"</div>" +
			(rowsForDay.length
				? rows(rowsForDay, "")
				: empty("No open tasks for this day.")) +
			(entries.reviews.length
				? '<div class="flex spread"><p>' +
					entries.reviews.length +
					" card reviews" +
					(today === selected ? " ready" : " scheduled") +
					"</p>" +
					(today === selected
						? button("dueQueue", "Start review")
						: jump("Flashcards", "View cards")) +
					"</div>"
				: "") +
			(late.length
				? button(
						"dueTasks",
						late.length + " overdue · View tasks",
						"flat",
						"overdue",
					)
				: "") +
			"</section>" +
			bookmarks(true)
		);
	}
	function updateTime() {
		if (until) {
			remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
			if (!remaining) {
				until = 0;
				finished = true;
				clearInterval(timer);
				if (page !== "Planner")
					$(".notice").textContent = "Focus session complete. Take a break.";
			}
		}
		const left = $("#timeLeft");
		if (!left) return;
		left.textContent =
			String(Math.floor(remaining / 60)).padStart(2, "0") +
			":" +
			String(remaining % 60).padStart(2, "0");
		$("#elapsed").value = total - remaining;
		$("[data-do=startTime]").textContent = until
			? "Pause"
			: finished
				? "Start again"
				: remaining === total
					? "Start"
					: "Resume";
		for (const n of document.querySelectorAll("[data-do=duration]"))
			n.disabled = !!until;
		const message = finished
			? "Session complete. Take a break."
			: until
				? "Keep this tab open while you work."
				: remaining < total
					? "Paused"
					: "Choose a duration to begin.";
		if ($("#timeStatus").textContent !== message)
			$("#timeStatus").textContent = message;
	}
	function calendarFile() {
		const days = dates();
		const tasks = list("task").filter(
			(t) => t.status === "open" && days.includes(t.body),
		);
		if (!tasks.length) {
			problem("Add an open task with a due date this week to export it.");
			return;
		}
		if (
			!confirm(
				"Export " +
					tasks.length +
					" open tasks? The calendar file contains their titles and dates in plain text.",
			)
		)
			return;
		const lines = [
			"BEGIN:VCALENDAR",
			"VERSION:2.0",
			"PRODID:-//RecallOS//Weekly tasks//EN",
			"CALSCALE:GREGORIAN",
		];
		const stamp =
			new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
		for (const task of tasks) {
			const title = task.title
				.replaceAll("\\", "\\\\")
				.replace(/[,;]/g, (v) => "\\" + v)
				.replace(/[\r\n]+/g, "\\n");
			lines.push(
				"BEGIN:VEVENT",
				"UID:" + task.id + "@recallos",
				"DTSTAMP:" + stamp,
				"DTSTART;VALUE=DATE:" + task.body.replaceAll("-", ""),
				"DTEND;VALUE=DATE:" + plus(task.body, 1).replaceAll("-", ""),
				"SUMMARY:" + title,
				"CLASS:PRIVATE",
				"END:VEVENT",
			);
		}
		lines.push("END:VCALENDAR", "");
		const utf = new TextEncoder();
		function fold(line) {
			let len = 0,
				value = "";
			for (const c of line) {
				const size = utf.encode(c).length;
				if (len + size > 75) {
					value += "\r\n ";
					len = 1;
				}
				value += c;
				len += size;
			}
			return value;
		}
		const a = document.createElement("a");
		a.href = URL.createObjectURL(
			new Blob([lines.map(fold).join("\r\n")], {
				type: "text/calendar;charset=utf-8",
			}),
		);
		a.download = "RecallOS-week-" + days[0] + ".ics";
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 30000);
	}
	function bookmarks(all = false) {
		const docs = list("doc").filter(
			(d) =>
				Number.isInteger(d.body.bookmark) && d.body.chunks[d.body.bookmark],
		);
		if (!docs.length) return "";
		return (
			'<section class="box readingList"><div class="flex spread"><h2>Continue reading</h2>' +
			(!all && docs.length > 3 ? jump("Planner", "All bookmarks") : "") +
			"</div>" +
			docs
				.slice(0, all ? limit : 3)
				.map((d) => {
					const pos = d.body.bookmark,
						c = d.body.chunks[pos];
					return (
						'<div class="readingRow"><div><small>Page ' +
						c.page +
						" · Passage " +
						(pos + 1) +
						" of " +
						d.body.chunks.length +
						"</small><h3>" +
						e(d.title) +
						'</h3><p dir="auto">' +
						e(c.text.slice(0, 95)) +
						(c.text.length > 95 ? "…" : "") +
						'</p><progress max="' +
						d.body.chunks.length +
						'" value="' +
						(pos + 1) +
						'" aria-label="Bookmark position"></progress></div><div class="flex">' +
						button("resumeRead", "Resume", "", d.id, "Resume " + d.title) +
						button(
							"clearBookmark",
							"Remove",
							"flat",
							d.id,
							"Remove bookmark for " + d.title,
						) +
						"</div></div>"
					);
				})
				.join("") +
			(all ? moreRows(docs.length) : "") +
			"</section>"
		);
	}
	function click(action, id) {
		switch (action) {
			case "week":
				week = id === "0" ? 0 : week + Number(id);
				selected = "";
				break;
			case "pickDay":
				selected = id;
				break;
			case "scheduleTask":
				createDialog("task");
				$("dialog [name=body]").value = id;
				return true;
			case "calendarFile":
				calendarFile();
				return true;
			case "resetTime":
			case "duration":
				clearInterval(timer);
				until = 0;
				finished = false;
				if (action === "duration") total = Number(id) * 60;
				remaining = total;
				break;
			case "startTime":
				if (until) {
					updateTime();
					clearInterval(timer);
					until = 0;
				} else {
					finished = false;
					if (!remaining) remaining = total;
					until = Date.now() + remaining * 1000;
					timer = setInterval(updateTime, 500);
				}
				updateTime();
				return true;
			case "resumeRead": {
				const doc = find(id);
				studio.read(doc, doc.body.bookmark);
				return true;
			}
			case "clearBookmark":
				run("bookmark", { id, ordinal: null });
				return true;
			case "bookmark": {
				const [doc, n] = id.split("|");
				run("bookmark", { id: doc, ordinal: Number(n) });
				return true;
			}
			default:
				return false;
		}
		const scroll = scrollY;
		render();
		window.scrollTo(0, scroll);
		const focus =
			action === "week"
				? "[data-do=pickDay][aria-pressed=true]"
				: '[data-do="' + action + '"][data-id="' + id + '"]';
		$(focus)?.focus({ preventScroll: true });
		return true;
	}
	return { reset, view, click, updateTime, bookmarks };
})();
