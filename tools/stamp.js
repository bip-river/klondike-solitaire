/*
  Stamp the files index.html loads with a mark of their contents: style.css?v=1a2b3c4d, js/app/main.js?v=…

  Why: a browser keeps copies of files for a while (GitHub Pages asks for ten minutes), by address. Without the
  stamps, a visitor who comes back just after an update can get the new page with older copies of some of its
  files, and the game doesn't start. A stamp changes whenever its file's contents do, so the new page asks for
  addresses the browser has never kept, and gets the new files; files that didn't change keep their stamp and
  their copy.

  Usage: node tools/stamp.js     rewrites the stamps in index.html (run it after changing style.css or any script)

  tests/stamps.test.js fails while a stamp is out of date, so a forgotten run is caught by `node --test`.
*/
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const PAGE = path.join(ROOT, "index.html");

// The page's own stylesheet and scripts: href="style.css", src="js/…" (not the fonts, which live elsewhere).
const LOADED = /\b(href|src)="((?!https?:|\/\/)[^"?#]+\.(?:css|js))(?:\?v=[0-9a-f]*)?"/g;

// A mark for some contents: the start of a hash of them, taken with Unix line ends so every checkout agrees.
const markOf = (text) => crypto.createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex").slice(0, 8);
const mark = (file) => markOf(fs.readFileSync(path.join(ROOT, file), "utf8"));

// The page with every stamp brought up to date.
const stamped = (html) => html.replace(LOADED, (whole, attribute, file) => `${attribute}="${file}?v=${mark(file)}"`);

// The files the page loads, in order.
const loaded = (html) => [...html.matchAll(LOADED)].map((match) => match[2]);

if (require.main === module) {
  const before = fs.readFileSync(PAGE, "utf8");
  const after = stamped(before);
  if (after === before) console.log("Every stamp in index.html is up to date.");
  else {
    fs.writeFileSync(PAGE, after);
    const was = new Map([...before.matchAll(LOADED)].map((match) => [match[2], match[0]]));
    const changed = [...after.matchAll(LOADED)].filter((match) => was.get(match[2]) !== match[0]).map((match) => match[2]);
    console.log(`Stamped ${changed.length} file${changed.length === 1 ? "" : "s"} in index.html: ${changed.join(", ")}`);
  }
}

module.exports = { stamped, loaded, mark, markOf, PAGE, ROOT };
