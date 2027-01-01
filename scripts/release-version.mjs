// Compute the next production release version: YY.MM.DD.x in Asia/Singapore,
// where x is one past the highest existing git tag vYY.MM.DD.* for today.
// Only successful production deploys take a number (the deploy workflow tags
// vYY.MM.DD.x after the deploy succeeds), so preview and branch builds never
// consume one and numbers are never reused.
//
// Usage: node scripts/release-version.mjs   -> prints e.g. 27.01.02.1
// RELEASE_DATE=YY.MM.DD overrides the date (tests only).
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function singaporeDateParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Singapore",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
  return { yy: get("year"), mm: get("month"), dd: get("day") };
}

export function computeNextVersion(dateParts, tagNames) {
  const { yy, mm, dd } = dateParts;
  const prefix = `v${yy}.${mm}.${dd}.`;
  let max = 0;
  for (const tag of tagNames) {
    if (!tag.startsWith(prefix)) continue;
    const rest = tag.slice(prefix.length);
    if (!/^[1-9][0-9]*$/.test(rest)) continue;
    const x = Number(rest);
    if (x > max) max = x;
  }
  return `${yy}.${mm}.${dd}.${max + 1}`;
}

function main() {
  let dateParts;
  const override = process.env.RELEASE_DATE?.trim();
  if (override) {
    const m = /^(\d{2})\.(\d{2})\.(\d{2})$/.exec(override);
    if (!m) {
      console.error(`RELEASE_DATE '${override}' is not YY.MM.DD`);
      process.exit(1);
    }
    dateParts = { yy: m[1], mm: m[2], dd: m[3] };
  } else {
    dateParts = singaporeDateParts();
  }
  const pattern = `v${dateParts.yy}.${dateParts.mm}.${dateParts.dd}.*`;
  const out = execFileSync("git", ["tag", "-l", pattern], { encoding: "utf8" });
  const tags = out.split("\n").map((s) => s.trim()).filter(Boolean);
  console.log(computeNextVersion(dateParts, tags));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
