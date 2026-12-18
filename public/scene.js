"use strict";
// Draw the scenery at the actual panel size. Motion lives on composited layers.
(() => {
	let host;
	const resize = new ResizeObserver(() => paint());
	window.drawLandscape = () => {
		const next = document.querySelector(".scene canvas");
		if (host !== next) {
			resize.disconnect();
			host = next;
			if (host) resize.observe(host);
		}
		paint();
	};
	function paint() {
		if (!host) return;
		const ice = document.documentElement.classList.contains("glacier");
		const w = host.clientWidth,
			h = host.clientHeight,
			d = Math.min(devicePixelRatio, 2);
		if (!w || !h) return;
		const key = [w, h, d, ice].join();
		if (host.dataset.key === key) return;
		host.dataset.key = key;
		host.width = w * d;
		host.height = h * d;
		const c = host.getContext("2d");
		c.scale(d, d);
		let seed = 821;
		const rand = () => {
			seed = (1664525 * seed + 1013904223) >>> 0;
			return seed / 4294967296;
		};
		const tall = h > w * 0.72,
			sx = w * (tall ? 0.65 : 0.758),
			sy = h * (tall ? 0.575 : 0.43),
			r = Math.min(w * 0.139, h * (tall ? 0.11 : 0.255)),
			base = h * (tall ? 0.817 : 0.8);
		const gradient = (grad, stops) => {
			for (const [k, color] of stops) grad.addColorStop(k, color);
			c.fillStyle = grad;
			c.fillRect(0, 0, w, h);
		};
		const path = (color, points) => {
			c.fillStyle = color;
			c.beginPath();
			for (const p of points) c.lineTo(...p);
			c.closePath();
			c.fill();
		};
		gradient(c.createLinearGradient(0, 0, 0, base), [
			[0, ice ? "#101a35" : "#13162f"],
			[0.42, ice ? "#315b8d" : "#594071"],
			[0.77, ice ? "#64cbd4" : "#f68171"],
			[1, ice ? "#c1fff8" : "#ffd285"],
		]);
		gradient(c.createRadialGradient(sx, sy, 0, sx, sy, r * 3.75), [
			[0, ice ? "#65f8f7" : "#ff9652"],
			[0.34, ice ? "#80ddff8a" : "#ff75669c"],
			[1, "transparent"],
		]);
		for (let i = 0; i < (w * h) / 1000; i++) {
			const x = w * rand(),
				y = sy * rand(),
				a = rand();
			c.fillStyle = "rgba(249,244,225," + a * 0.87 + ")";
			c.fillRect(x, y, a * 1.7, a * 1.7);
			if (a > 0.975) {
				c.fillRect(x - 3, y, 7, 0.6);
				c.fillRect(x, y - 3, 0.6, 7);
			}
		}
		c.strokeStyle = "#fff6e42b";
		c.lineWidth = 0.75;
		for (const size of [1.26, 1.37, 2.1]) {
			c.beginPath();
			c.arc(sx, sy, size * r, 0, Math.PI * 2);
			c.stroke();
		}
		const sun = c.createLinearGradient(0, sy - r, 0, sy + r);
		sun.addColorStop(0, ice ? "#f5ffff" : "#fff6bf");
		sun.addColorStop(1, ice ? "#8dfaff" : "#ff9a5e");
		c.save();
		c.beginPath();
		c.arc(sx, sy, r, 0, Math.PI * 2);
		c.clip();
		c.fillStyle = sun;
		c.fillRect(sx - r, sy - r, r * 2, r);
		for (let i = 0; i < 12; i++)
			c.fillRect(sx - r, sy + (r * i) / 12, 2 * r, (r / 12) * (1 - i * 0.05));
		c.restore();
		for (let i = 0; i < 58; i++) {
			const x = w * rand(),
				y = sy + (rand() - 0.45) * r * 2,
				l = rand() * w * 0.19;
			path("#ffe8d125", [
				[x, y],
				[x + l * 0.78, y - rand() * r * 0.046],
				[x + l, y],
			]);
		}
		const mountain = (points, color, shade, rough = 1, trees = 0) => {
			const ridge = [];
			function divide(x, y, X, Y) {
				if (X - x < 3) {
					ridge.push([x, y]);
					return;
				}
				const mx = (x + X) / 2,
					my =
						(y + Y) / 2 +
						(rand() - 0.5) * Math.min((X - x) * 0.27, h * 0.084) * rough;
				divide(x, y, mx, my);
				divide(mx, my, X, Y);
			}
			for (let i = 0; i < points.length - 1; i++) {
				const [x, y] = points[i],
					[X, Y] = points[i + 1];
				divide(x * w, y * h, X * w, Y * h);
			}
			const [X, Y] = points.at(-1);
			ridge.push([X * w, Y * h]);
			const bottom = trees > h * 0.08 ? h : base;
			path(color, [...ridge, [X * w, bottom], [points[0][0] * w, bottom]]);
			if (shade) {
				c.save();
				c.clip();
				for (const [i, [x, y]] of ridge.entries()) {
					const next = ridge[i + 1];
					if (next && x < sx === next[1] > y)
						path(shade, [
							[x, y],
							next,
							[
								x + (x < sx ? 1 : -1) * rand() * r * 0.85,
								Math.min(base, y + r * 0.85),
							],
						]);
				}
				c.restore();
			}
			if (trees)
				for (const [x, y] of ridge) {
					const size = (0.2 + rand() ** 3) * Math.min(trees, w * 0.07);
					for (let i = 1; i <= 4; i++) {
						const a = (i * size) / 23,
							b = y - size + (i * size) / 4;
						path(color, [
							[x - a, b],
							[x, b - size * 0.4],
							[x + a, b],
						]);
					}
				}
		};
		const t = tall ? 0.12 : 0;
		mountain(
			[
				[0, 0.51 + t],
				[0.26, 0.36 + t],
				[0.39, 0.53 + t],
				[0.53, 0.32 + t],
				[0.58, 0.48 + t],
				[0.63, 0.41 + t],
				[0.73, 0.65],
				[0.85, 0.49 + t],
				[0.94, 0.29 + t],
				[1, 0.42 + t],
			],
			ice ? "#357395" : "#a65670",
			ice ? "#98efff54" : "#ffbc8d6b",
		);
		mountain(
			[
				[0, 0.64],
				[0.33, 0.57],
				[0.45, 0.37 + t],
				[0.52, 0.56 + t],
				[0.57, 0.48 + t],
				[0.7, 0.72],
				[0.83, 0.6 + t * 0.5],
				[0.87, 0.4 + t],
				[0.9, 0.49 + t],
				[0.96, 0.34 + t],
				[1, 0.52 + t],
			],
			ice ? "#234672" : "#553d68",
			"#ffe4e42c",
		);
		mountain(
			[
				[0, 0.64],
				[0.24, 0.48],
				[0.48, 0.56 + t],
				[0.68, 0.762],
				[0.77, 0.746],
				[0.86, 0.624 + t * 0.6],
				[1, 0.45 + t],
			],
			ice ? "#152e4e" : "#302945",
			null,
			0.6,
			h * 0.019,
		);
		const water = c.createLinearGradient(0, base, 0, h);
		water.addColorStop(0, ice ? "#68b5ca" : "#e58481");
		water.addColorStop(1, ice ? "#102846" : "#221e39");
		c.fillStyle = water;
		c.fillRect(0, base, w, h - base);
		for (let i = 0; i < 680; i++) {
			const x = rand() * w,
				y = base + (h - base) * rand();
			c.fillStyle =
				Math.abs(x - sx) < rand() * r * 0.76 ? "#fff0b997" : "#29294863";
			c.fillRect(x, y, rand() * r * 0.35, rand() * 1.6);
		}
		const pine = ice ? "#09172b" : "#15172b";
		mountain(
			[
				[0, 0.54 + t],
				[0.29, 0.55 + t],
				[0.48, 0.686 + t],
				[0.715, 0.805],
			],
			pine,
			null,
			0.48,
			h * 0.048,
		);
		mountain(
			[
				[0.811, 0.805],
				[0.913, 0.672],
				[1, 0.56],
			],
			pine,
			null,
			0.45,
			h * 0.06,
		);
		path(pine, [
			[0, base - 2],
			[w * 0.715, base],
			[w * 0.47, 0.88 * h],
			[0, h],
		]);
		path(pine, [
			[w * 0.811, base],
			[w, base - 2],
			[w, h],
			[w * 0.936, 0.85 * h],
		]);
		const shore = "#0b101d";
		mountain(
			[
				[0, 0.66],
				[0.37, 0.8],
				[0.674, 0.987],
				[0.716, 1],
			],
			shore,
			null,
			0.5,
			h * 0.114,
		);
		mountain(
			[
				[0.832, 1],
				[0.948, 0.813],
				[1, 0.79],
			],
			shore,
			null,
			0.5,
			h * 0.137,
		);
		// foreground silhouettes and a curved shoreline
		path(shore, [
			[0, 0.69 * h],
			[0.4 * w, 0.94 * h],
			[0.73 * w, h],
			[0, h],
		]);
		path(shore, [
			[0.821 * w, h],
			[w, 0.792 * h],
			[w, h],
		]);
	}
})();
