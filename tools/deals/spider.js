/*
  Pre-solve numbered Spider deals and write the winnable ones to js/data/spider-deals.js, one list for each
  number of suits.

  Deal number N is two packs shuffled with Solitaire.cards.seededRandom(N) and read in one, two or four suits
  (game.numbered(N, suits)). Each deal is searched by js/solvers/spider-solver.js with every card known, and a
  win only counts once its plan has been replayed to a win through the game's own rules (js/games/spider.js).
  Deals the search couldn't win are simply left out: the list makes no claim about them.

  Usage: node tools/deals/spider.js [--suits 1|2|4] [--count 5000] [--first 1] [--tries 12] [--workers 4]
                                    [--resume file]
  Each run replaces the entry for its number of suits and keeps the others. One suit takes about a tenth of a
  second a deal, two suits about half a second, four suits about six seconds (of one processor).

  Four suits is hours of work, and the list is only written at the end. With --resume, each deal's result is
  added to that file as it comes, and a later run given the same file picks up where the last one stopped
  (or goes on to a larger --count). The file is only good for the rules and the solver it was made with: it
  records a mark of both, and a run refuses a file whose mark differs.
*/
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "js/data/spider-deals.js");

function load() {
  globalThis.window = globalThis;
  require(path.join(ROOT, "js/core/cards.js"));
  require(path.join(ROOT, "js/games/registry.js"));
  require(path.join(ROOT, "js/games/spider.js"));
  require(path.join(ROOT, "js/solvers/spider-solver.js"));
  const { games, dealSolvers } = globalThis.Solitaire;
  return { game: games.spider, solver: dealSolvers.spider };
}

if (!isMainThread) {
  const { game, solver } = load();
  const { suits, tries } = workerData;
  // Deals are handed out one at a time, so a worker that draws the hard ones doesn't hold the rest up.
  parentPort.on("message", (n) => {
    if (n === null) process.exit(0);
    const result = solver.solve(game.numbered(n, suits), { tries });
    const verified = result.result === "win" && solver.replay(game, game.numbered(n, suits), result.plan);
    parentPort.postMessage({ n, result: result.result, verified, tries: result.tries, moves: result.plan ? result.plan.length : 0 });
  });
  parentPort.postMessage({ ready: true });
  return;
}

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith("--") ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), []),
);
const { game, solver } = load();
const suits = Number(args.suits || 1);
const first = Number(args.first || 1);
const count = Number(args.count || 5000);
const tries = Number(args.tries || solver.TRIES.length);
const workers = Number(args.workers || Math.max(1, os.cpus().length));
const resume = args.resume ? path.resolve(args.resume) : null;
if (!game.modes.includes(suits) || !(count > 0) || !(first > 0) || !(tries > 0 && tries <= solver.TRIES.length)) {
  console.error(`Usage: node tools/deals/spider.js [--suits ${game.modes.join("|")}] [--count N] [--first N] [--tries 1-${solver.TRIES.length}] [--workers N] [--resume file]`);
  process.exit(2);
}

// What a deal's result depends on: the shuffle, the rules and the solver.
const MADE_WITH = crypto
  .createHash("sha256")
  .update(["js/core/cards.js", "js/games/spider.js", "js/solvers/spider-solver.js"].map((file) => fs.readFileSync(path.join(ROOT, file), "utf8")).join("\n"))
  .digest("hex")
  .slice(0, 16);

// The results a resume file holds for this run's deals: one line of JSON for each, after a first line that
// says what they were made with. A last line cut short (the run was stopped as it wrote) is passed over.
function earlier() {
  const found = new Map();
  if (!resume || !fs.existsSync(resume)) return found;
  const lines = fs.readFileSync(resume, "utf8").split("\n").filter(Boolean);
  const head = JSON.parse(lines[0]);
  if (head.suits !== suits || head.tries !== tries || head.madeWith !== MADE_WITH) {
    console.error(`${resume} was made for ${head.suits} suits and ${head.tries} tries, with rules and solver ${head.madeWith}; this run is ${suits} suits and ${tries} tries, with ${MADE_WITH}. Delete it to start afresh.`);
    process.exit(2);
  }
  for (const line of lines.slice(1)) {
    try {
      const result = JSON.parse(line);
      if (result.n >= first && result.n < first + count) found.set(result.n, result);
    } catch (error) {
      // cut short
    }
  }
  return found;
}

// Keep the other versions' entries when rewriting the file.
function readExisting() {
  if (!fs.existsSync(OUT)) return {};
  const holder = {};
  new Function("globalThis", fs.readFileSync(OUT, "utf8"))(holder);
  return (holder.Solitaire && holder.Solitaire.deals && holder.Solitaire.deals.spider) || {};
}

function write(entries) {
  const ordered = Object.fromEntries(game.modes.map((mode) => ["suits" + mode, entries["suits" + mode]]).filter(([, entry]) => entry));
  const body = JSON.stringify(ordered, null, 2);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    `/*
  Generated by tools/deals/spider.js; don't edit by hand.

  Spider deal numbers known to be winnable, for the "Winnable deals only" option: one list for each number of
  suits ("suits1", "suits2", "suits4"). Bit i of "winnable" (base64, least significant bit first) is deal
  number first + i. Each was solved by js/solvers/spider-solver.js with every card known and its solution
  replayed to a win through js/games/spider.js. A clear bit makes no claim: the deal may well be winnable, but
  the search didn't win it within its tries. Regenerate if Spider's rules or the numbered shuffle
  (Solitaire.cards.seededRandom) ever change.
*/
(function (Solitaire) {
  "use strict";
  Solitaire.deals = Solitaire.deals || {};
  Solitaire.deals.spider = ${body.replace(/\n/g, "\n  ")};
})((globalThis.Solitaire = globalThis.Solitaire || {}));
`,
  );
}

(async () => {
  const started = Date.now();
  const bits = new Uint8Array(Math.ceil(count / 8));
  const stats = { checked: 0, winnable: 0, unknown: 0, replayFailed: 0 };
  const byTry = Array(tries).fill(0);
  const moves = [];
  const tally = (result) => {
    stats.checked++;
    if (result.result === "win" && !result.verified) stats.replayFailed++;
    else if (result.verified) {
      stats.winnable++;
      byTry[result.tries - 1]++;
      moves.push(result.moves);
      const i = result.n - first;
      bits[i >> 3] |= 1 << (i & 7);
    } else stats.unknown++;
  };
  const done = earlier();
  let before = 0; // seconds the earlier runs spent
  for (const result of done.values()) {
    tally(result);
    before = Math.max(before, result.seconds || 0);
  }
  const seconds = () => before + Math.round((Date.now() - started) / 1000);
  if (resume && !fs.existsSync(resume)) fs.writeFileSync(resume, JSON.stringify({ suits, tries, madeWith: MADE_WITH }) + "\n");
  if (done.size) console.log(`${suits} suits: ${done.size} of ${count} already checked in ${path.basename(resume)}, ${stats.winnable} winnable`);
  let next = first;
  const another = () => {
    while (done.has(next)) next++;
    return next < first + count ? next++ : null;
  };
  await Promise.all(
    Array.from(
      { length: workers },
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(__filename, { workerData: { suits, tries } });
          worker.on("message", (message) => {
            if (!message.ready) {
              tally(message);
              if (resume) fs.appendFileSync(resume, JSON.stringify({ ...message, seconds: seconds() }) + "\n");
              if (stats.checked % 250 === 0) console.log(`${suits} suits: ${stats.checked}/${count} checked, ${stats.winnable} winnable, ${seconds()}s`);
            }
            worker.postMessage(another());
          });
          worker.on("error", reject);
          worker.on("exit", resolve);
        }),
    ),
  );
  if (stats.replayFailed) {
    // The solver and the rules disagree: that is a bug to fix, not a list to ship.
    console.error(`${stats.replayFailed} solver wins failed to replay through the rules. Nothing written.`);
    process.exit(1);
  }
  moves.sort((a, b) => a - b);
  const entries = readExisting();
  entries["suits" + suits] = {
    first,
    count,
    tries,
    winnable: Buffer.from(bits).toString("base64"),
    stats: { ...stats, byTry, medianMoves: moves[moves.length >> 1] || 0, seconds: seconds() },
  };
  write(entries);
  console.log(`${suits} suits: ${stats.winnable} of ${count} deals verified winnable (${((100 * stats.winnable) / count).toFixed(1)}%), ${stats.unknown} not won within ${tries} tries. Wrote ${path.relative(ROOT, OUT)}.`);
})();
