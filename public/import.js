"use strict";
// PDFs and images are decoded in this browser. Only page text is submitted.
window.prepareSource = async (file, forceScan, progress, signal) => {
	const title = file.name,
		ext = title.split(".").pop().toLowerCase(),
		pdf = ext === "pdf",
		photo = ["jpg", "jpeg", "png"].includes(ext);
	const limit = pdf ? 25 : photo ? 10 : 3;
	if (!file.size) throw Error("Empty file. Choose a file with content.");
	if (title.length > 250)
		throw Error("Shorten the filename to 250 characters.");
	if (file.size > limit * 1048576)
		throw Error("This file exceeds the " + limit + " MiB limit.");
	if (!pdf && !photo) {
		if (!["txt", "docx", "md", "csv"].includes(ext))
			throw Error(
				"Choose a PDF, Word document, image, text, Markdown or CSV file.",
			);
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onerror = () =>
				reject(Error("File could not be read. Try again."));
			reader.onload = () =>
				resolve({ title, base64: reader.result.split(",")[1] });
			reader.readAsDataURL(file);
		});
	}
	let engine,
		job,
		scans = 0,
		total = 0;
	const pages = [],
		confidence = [];
	let scanPage = 0;
	const stop = () => {
		if (engine) void engine.terminate();
		if (job) void job.destroy();
	};
	signal.addEventListener("abort", stop, { once: true });
	async function scan(canvas, n) {
		scanPage = n;
		if (++scans > 25)
			throw Error(
				"Split this scan into files with at most 25 scanned pages each.",
			);
		if (!engine) {
			progress("Loading English text recognition…");
			if (!window.Tesseract) await import("/read/tesseract.min.js");
			engine = await window.Tesseract.createWorker("eng", 1, {
				workerPath: "/read/worker.min.js",
				langPath: "/read",
				corePath: "/read",
				workerBlobURL: false,
				cacheMethod: "none",
				errorHandler: () => {},
				logger: (m) =>
					progress(
						"Page " +
							scanPage +
							" · " +
							(m.status === "recognizing text"
								? "Recognizing text"
								: "Preparing reader") +
							" " +
							Math.round(m.progress * 100) +
							"%",
					),
			});
		}
		signal.throwIfAborted();
		progress("Recognizing text on page " + n + "…");
		const res = await engine.recognize(canvas);
		confidence.push({ page: n, score: Math.round(res.data.confidence) });
		return res.data.text;
	}
	function record(text) {
		const clean = text.replaceAll("\0", "").trim();
		total += clean.length;
		if (total > 800000 || clean.length > 200000)
			throw Error("Too much text. Split the document into smaller parts.");
		pages.push(clean);
	}
	function surface(width, height, desired) {
		const canvas = document.createElement("canvas");
		const scale = Math.min(
			desired,
			3000 / Math.max(width, height),
			Math.sqrt(5000000 / (width * height)),
		);
		canvas.width = Math.max(1, Math.ceil(width * scale));
		canvas.height = Math.max(1, Math.ceil(height * scale));
		const ctx = canvas.getContext("2d", { alpha: false });
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		return { canvas, ctx, scale };
	}
	try {
		signal.throwIfAborted();
		if (photo) {
			const img = await createImageBitmap(file).catch(() => {
				throw Error("Could not open the image. Try a JPEG or PNG.");
			});
			try {
				const { canvas, ctx } = surface(img.width, img.height, 2);
				ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
				record(await scan(canvas, 1));
			} finally {
				img.close();
			}
		} else {
			const data = new Uint8Array(await file.arrayBuffer());
			if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-")
				throw Error(
					"This file is missing its PDF signature. Save it as a PDF first.",
				);
			const lib = await import("/read/pdf.mjs");
			lib.GlobalWorkerOptions.workerSrc = "/read/pdf.worker.mjs";
			job = lib.getDocument({
				data,
				verbosity: 0,
				enableXfa: false,
				maxImageSize: 32000000,
			});
			const doc = await job.promise.catch((err) => {
				throw Error(
					err.name === "PasswordException"
						? "This PDF is password protected. Choose an unlocked copy."
						: "Unable to open the PDF. Export a fresh copy and try again.",
				);
			});
			if (doc.numPages > 500)
				throw Error("Split this PDF into files of 500 pages or fewer.");
			for (let n = 1; n <= doc.numPages; n++) {
				signal.throwIfAborted();
				progress("Reading page " + n + " of " + doc.numPages + "…");
				const page = await doc.getPage(n);
				try {
					const content = await page.getTextContent();
					const text = content.items
						.map((t) => ("str" in t ? t.str + (t.hasEOL ? "\n" : "") : ""))
						.join(" ")
						.trim();
					if (forceScan || !text || /^\s*(?:page\s*)?\d{1,4}\s*$/i.test(text)) {
						const view = page.getViewport({ scale: 1 });
						const { canvas, ctx, scale } = surface(
							view.width,
							view.height,
							2.5,
						);
						await page.render({
							canvasContext: ctx,
							viewport: page.getViewport({ scale }),
						}).promise;
						record((await scan(canvas, n)).trim() || text);
					} else record(text);
				} finally {
					page.cleanup();
				}
			}
		}
		if (!total)
			throw Error(
				"No readable text detected. Try a sharper, upright English scan.",
			);
		return { title, pages, ocr: scans > 0, confidence };
	} finally {
		signal.removeEventListener("abort", stop);
		stop();
	}
};
