/* node house/sync.mjs <app file>...
   Pastes house-nav.js into each app over the block that is there now. */
import fs from "node:fs";
const block = fs.readFileSync(new URL("./house-nav.js", import.meta.url), "utf8").trim();
const OLD = /\/\* house-(?:drawer v1|nav v3) BEGIN[\s\S]*?house-(?:drawer v1|nav v3) END \*\//g;
for (const f of process.argv.slice(2)) {
  const s = fs.readFileSync(f, "utf8");
  if ((s.match(OLD) || []).length !== 1) { console.error("SKIP (not exactly one block): " + f); process.exitCode = 1; continue; }
  fs.writeFileSync(f, s.replace(OLD, () => block));
  console.log("synced " + f);
}
