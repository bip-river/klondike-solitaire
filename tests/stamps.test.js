// The stamps on the files index.html loads (tools/stamp.js): each one must match its file's contents, or a
// returning visitor's browser can pair the new page with an older copy of a file, and the game doesn't start.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { stamped, loaded, mark, markOf, PAGE, ROOT } = require("../tools/stamp.js");

const html = fs.readFileSync(PAGE, "utf8");

test("every file the page loads is stamped with its current contents (if not: node tools/stamp.js)", () => {
  const stale = loaded(html).filter((file) => !html.includes(`"${file}?v=${mark(file)}"`));
  assert.deepEqual(stale, [], "these files changed since they were stamped; run: node tools/stamp.js");
  assert.equal(stamped(html), html);
});

test("the page loads its stylesheet and every script in js/app, and nothing that isn't there", () => {
  const files = loaded(html);
  assert.ok(files.includes("style.css"));
  for (const file of files) assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is loaded by index.html but doesn't exist`);
  const table = fs.readdirSync(path.join(ROOT, "js/app")).map((name) => "js/app/" + name);
  assert.deepEqual(table.filter((file) => !files.includes(file)), [], "files in js/app that index.html doesn't load");
  assert.equal(new Set(files).size, files.length, "a file is loaded twice");
});

test("a stamp follows the file's contents, whatever the line ends", () => {
  assert.match(mark("style.css"), /^[0-9a-f]{8}$/);
  assert.notEqual(markOf("const a = 1;\n"), markOf("const a = 2;\n"));
  // The same text with Windows line ends has the same mark, so a checkout there agrees with one anywhere else.
  assert.equal(markOf("a {\r\n  b: c;\r\n}\r\n"), markOf("a {\n  b: c;\n}\n"));
});

test("the page says so if the game doesn't start, and keeps the controls out of reach", () => {
  assert.match(html, /id="load-problem"[^>]*hidden/);
  assert.match(html, /Solitaire\.app\.started/);
  assert.match(html, /\.inert = true/);
});
