import fs from "node:fs";
import assert from "node:assert/strict";
import path from "node:path";
const ids = [
	"AU4",
	"NV5",
	"FT9",
	"UI3",
	"RS3",
	"AX3",
	"PF3",
	"CP3",
	"ON3",
].flatMap((x) =>
	Array.from({ length: +x[2] }, (_, i) => x.slice(0, 2) + "0" + (i + 1)),
);
const rows = fs
	.readFileSync("docs/REMEDIATION_TRACKER.md", "utf8")
	.split("\n")
	.filter((x) => /^[A-Z]{2}\d\d /.test(x))
	.map((x) => x.split(" | "));
assert.deepEqual(
	rows.map((x) => x[0]),
	ids,
);
for (const r of rows) {
	assert.equal(r.length, 11);
	assert.ok(r.every(Boolean));
	for (const file of r[4].split(", ").concat(r[9].split(" · ")[1].split(", ")))
		assert.ok(fs.existsSync(file), file);
}
for (const key of [2, 10])
	console.log(
		rows.reduce((m, x) => ((m[x[key]] = (m[x[key]] || 0) + 1), m), {}),
	);
for (const file of [
	"README.md",
	...[
		"QA_REPORT",
		"ACCESSIBILITY_REPORT",
		"REMEDIATION_TRACKER",
		"DATABASE_MIGRATIONS",
		"PERFORMANCE_REPORT",
		"KNOWN_LIMITATIONS",
		"ENVIRONMENT",
		"RELEASE_CHECKLIST",
		"DEPLOY",
		"RESPONSIVE_TEST_MATRIX",
		"API",
	].map((f) => "docs/" + f + ".md"),
]) {
	for (const [, ref] of fs
		.readFileSync(file, "utf8")
		.matchAll(/\]\(([^)]+)\)/g))
		if (!ref.startsWith("https:"))
			assert.ok(fs.existsSync(path.join(path.dirname(file), ref)), ref);
}
console.log("Report links, tracker IDs and test references verified");
