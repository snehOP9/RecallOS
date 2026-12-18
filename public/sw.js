const shell = [
	"/",
	"/app.js",
	"/work.js",
	"/boot.js",
	"/style.css",
	"/studio.css",
	"/studio.js",
	"/scene.js",
	"/import.js",
	"/mark.svg",
	"/manifest.json",
	"/icon.png",
	"/dm-sans.woff2",
	"/space-grotesk.woff2",
];
self.addEventListener("install", (e) =>
	e.waitUntil(caches.open("recall-shell1").then((c) => c.addAll(shell))),
);
self.addEventListener("fetch", (e) => {
	const u = new URL(e.request.url);
	if (
		e.request.method === "GET" &&
		u.origin === location.origin &&
		!u.search &&
		shell.includes(u.pathname)
	)
		e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
