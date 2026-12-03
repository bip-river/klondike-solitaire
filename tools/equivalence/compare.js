// Compare two traces from run.js and report the first difference in each scenario.
// Usage: node tools/equivalence/compare.js <before.json> <after.json>   (exit code 1 if any scenario differs)
const fs = require("fs");
const [aFile, bFile] = process.argv.slice(2);
if (!aFile || !bFile) {
  console.error("Usage: node compare.js <before.json> <after.json>");
  process.exit(2);
}
const a = JSON.parse(fs.readFileSync(aFile, "utf8"));
const b = JSON.parse(fs.readFileSync(bFile, "utf8"));
let failures = 0;
let steps = 0;
let wins = 0;
let stuck = 0;
for (const name of Object.keys(b).filter((n) => !a[n]).sort()) console.log(`${name}: only in the second trace (new scenario, nothing to compare)`);
for (const name of Object.keys(a).sort()) {
  const ta = a[name];
  const tb = b[name];
  if (!tb) {
    console.log(`${name}: only in the first trace (skipped by the second version)`);
    continue;
  }
  let diff = null;
  for (let i = 0; i < Math.max(ta.length, tb.length) && !diff; i++) {
    const sa = ta[i] || {};
    const sb = tb[i] || {};
    for (const key of new Set([...Object.keys(sa), ...Object.keys(sb)])) {
      const va = JSON.stringify(sa[key]);
      const vb = JSON.stringify(sb[key]);
      if (va !== vb) {
        let at = 0;
        while (va && vb && va[at] === vb[at]) at++;
        const from = Math.max(0, at - 120);
        diff = { i, label: sa.label || sb.label, key, va: va && "…" + va.slice(from, at + 200), vb: vb && "…" + vb.slice(from, at + 200) };
        break;
      }
    }
  }
  steps += ta.length;
  wins += ta.filter((s) => s.dialogs && s.dialogs.includes("win-dialog")).length;
  stuck += ta.filter((s) => s.dialogs && s.dialogs.includes("stuck-dialog")).length;
  const errors = ta.flatMap((s) => s.errors || []).concat(tb.flatMap((s) => s.errors || []));
  if (diff) {
    failures++;
    console.log(`${name}: DIFFERS at step ${diff.i} (${diff.label}) in "${diff.key}"\n  A: ${diff.va}\n  B: ${diff.vb}`);
  } else {
    console.log(`${name}: identical (${ta.length} steps)${errors.length ? `, page errors: ${[...new Set(errors)].join(" | ")}` : ""}`);
  }
}
console.log(`\n${steps} steps compared, ${wins} steps with the win dialog open, ${stuck} with the stuck dialog open. ${failures ? failures + " scenario(s) differ" : "All scenarios identical."}`);
process.exit(failures ? 1 : 0);
