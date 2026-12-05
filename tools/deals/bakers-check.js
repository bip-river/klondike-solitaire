/*
  A second opinion on js/data/bakers-deals.js, from a search that shares no code with the game.

  The lists come from the game's own solver (tools/deals/bakers.js). This tool deals each number itself (Microsoft
  FreeCell's numbering), plays by its own statement of Baker's Game's rules, moves one card at a time, and looks
  at every position that can be reached, with none of the solver's shortcuts (no sequences moved as one, no
  cards sent home on their own, no ranking of positions). It should agree with the lists:
    - every deal on "impossible": no position that can be reached is a win;
    - a sample of the deals on "winnable": some position is, or the search gives up at its limit (it isn't
      built to find wins quickly). A sampled deal it proves impossible is a disagreement.
  It exits with an error on any disagreement.

  A search keeps every position it has seen, so --limit also bounds its memory: about 1 GB per worker at
  1,000,000 positions. An impossible deal not settled within --limit is tried again, one at a time, with up
  to --retry-limit.

  Usage: node tools/deals/bakers-check.js [--limit 300000] [--retry-limit 5000000] [--winnable 2000] [--workers 4]
*/
"use strict";
const path = require("path");
const os = require("os");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

// A card is suit * 13 + rank - 1, with the suits in Microsoft's deck order: clubs, diamonds, hearts, spades.
// Deal n: from the deck A♣ A♦ A♥ A♠ 2♣ … K♠, the generator picks a card, the last card left takes its place,
// and the cards go across eight columns.
function deal(n) {
  const deck = [];
  for (let rank = 0; rank < 13; rank++) for (let suit = 0; suit < 4; suit++) deck.push(suit * 13 + rank);
  const columns = Array.from({ length: 8 }, () => []);
  let seed = n;
  for (let i = 0; i < 52; i++) {
    seed = (Math.imul(seed, 214013) + 2531011) & 0x7fffffff;
    const pick = (seed >> 16) % (52 - i);
    columns[i % 8].push(deck[pick]);
    deck[pick] = deck[51 - i];
  }
  return columns;
}

// Baker's Game: the top card of a column, or a card in a cell, may go on the next higher card of its own suit,
// into an empty column, into one of four cells, or home when its foundation holds every lower card of its suit.
// Columns and cells are interchangeable, so a position is the same however they're ordered.
function search(columns, limit) {
  const text = (cards) => String.fromCharCode(...cards.map((card) => 48 + card));
  const key = (cols, cells, home) => cols.map(text).sort().join("|") + "/" + text(cells.slice().sort((a, b) => a - b)) + "/" + home.join(",");
  const fits = (home, card) => home[Math.floor(card / 13)] === card % 13;
  const start = { cols: columns, cells: [], home: [0, 0, 0, 0] };
  const seen = new Set([key(start.cols, start.cells, start.home)]);
  const stack = [start];
  let positions = 0;
  while (stack.length) {
    const { cols, cells, home } = stack.pop();
    positions++;
    if (home[0] + home[1] + home[2] + home[3] === 52) return { result: "win", positions };
    if (positions > limit) return { result: "unknown", positions };
    // The moves, in the order tried: a search may look at positions in any order it likes, and trying the
    // moves that lead home soonest first finds a win sooner where there is one. (Last on the stack, first off.)
    const found = [[], [], [], []]; // to a cell, into an empty column, onto a card, home
    const next = (kind, change) => {
      const to = { cols: cols.map((col) => col.slice()), cells: cells.slice(), home: home.slice() };
      change(to);
      const k = key(to.cols, to.cells, to.home);
      if (seen.has(k)) return;
      seen.add(k);
      found[kind].push(to);
    };
    const empty = cols.findIndex((col) => !col.length);
    const takes = (col, card) => col.length > 0 && card % 13 !== 12 && col[col.length - 1] === card + 1;
    cols.forEach((col, a) => {
      if (!col.length) return;
      const card = col[col.length - 1];
      if (fits(home, card)) next(3, (to) => (to.cols[a].pop(), to.home[Math.floor(card / 13)]++));
      if (cells.length < 4) next(0, (to) => (to.cols[a].pop(), to.cells.push(card)));
      if (empty >= 0 && col.length > 1) next(1, (to) => (to.cols[a].pop(), to.cols[empty].push(card))); // a lone card to another empty column changes nothing
      cols.forEach((other, b) => b !== a && takes(other, card) && next(2, (to) => (to.cols[a].pop(), to.cols[b].push(card))));
    });
    cells.forEach((card, i) => {
      if (fits(home, card)) next(3, (to) => (to.cells.splice(i, 1), to.home[Math.floor(card / 13)]++));
      if (empty >= 0) next(1, (to) => (to.cells.splice(i, 1), to.cols[empty].push(card)));
      cols.forEach((other, b) => takes(other, card) && next(2, (to) => (to.cells.splice(i, 1), to.cols[b].push(card))));
    });
    for (const group of found) for (const to of group) stack.push(to);
  }
  return { result: "notFound", positions };
}

if (!isMainThread) {
  for (const { n, listed } of workerData.jobs) parentPort.postMessage({ n, listed, ...search(deal(n), workerData.limit) });
  return;
}

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith("--") ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), []));
const limit = Number(args.limit || 300000);
const retryLimit = Number(args["retry-limit"] || 5000000);
const sample = Number(args.winnable || 2000);
const workers = Number(args.workers || Math.max(1, os.cpus().length));

require(path.resolve(__dirname, "../../js/data/bakers-deals.js"));
const data = globalThis.Solitaire.deals.bakers;
const numbers = ({ first, count }, bits) => {
  const bytes = Buffer.from(bits, "base64");
  return Array.from({ length: count }, (_, i) => first + i).filter((n) => bytes[(n - first) >> 3] & (1 << ((n - first) & 7)));
};
const impossible = numbers(data.impossible, data.impossible.deals);
const winnable = numbers(data.winnable, data.winnable.winnable);
const every = Math.max(1, Math.floor(winnable.length / Math.max(1, sample)));
const jobs = [...impossible.map((n) => ({ n, listed: "impossible" })), ...winnable.filter((_, i) => sample > 0 && i % every === 0).map((n) => ({ n, listed: "winnable" }))];

const started = Date.now();
const seconds = () => Math.round((Date.now() - started) / 1000);
const tally = { impossible: { notFound: 0, win: 0, unknown: 0 }, winnable: { notFound: 0, win: 0, unknown: 0 } };
const disagreements = [];
let gaveUp = [];
let most = 0;

// The jobs shared out among `threads` workers, each searching up to `positions` per deal.
function run(list, threads, positions) {
  let done = 0;
  const chunks = Array.from({ length: threads }, (_, w) => list.filter((_, i) => i % threads === w)).filter((chunk) => chunk.length);
  return Promise.all(
    chunks.map(
      (chunk) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(__filename, { workerData: { jobs: chunk, limit: positions } });
          worker.on("message", ({ n, listed, result, positions: looked }) => {
            tally[listed][result]++;
            if (listed === "impossible" && result === "notFound") most = Math.max(most, looked);
            if (result === (listed === "impossible" ? "win" : "notFound")) disagreements.push(`deal ${n} is listed ${listed}, but this search says ${result === "win" ? "it can be won" : "it can't"}`);
            if (listed === "impossible" && result === "unknown") gaveUp.push(n);
            if (++done % 1000 === 0 || done === list.length) console.log(`${done}/${list.length} checked within ${positions.toLocaleString("en-US")} positions each, ${seconds()}s`);
          });
          worker.on("error", reject);
          worker.on("exit", resolve);
        }),
    ),
  );
}

(async () => {
  await run(jobs, workers, limit);
  if (gaveUp.length && retryLimit > limit) {
    const again = gaveUp.sort((a, b) => a - b);
    console.log(`Trying again, one at a time: ${again.join(", ")}`);
    tally.impossible.unknown = 0;
    gaveUp = [];
    await run(again.map((n) => ({ n, listed: "impossible" })), 1, retryLimit);
  }
  const i = tally.impossible;
  const w = tally.winnable;
  console.log(`Listed impossible, ${impossible.length}: ${i.notFound} have no win in any position that can be reached (the most positions: ${most.toLocaleString("en-US")}); ${i.unknown} not settled${gaveUp.length ? " (" + gaveUp.sort((a, b) => a - b).join(", ") + ")" : ""}; ${i.win} can be won.`);
  console.log(`Listed winnable, a sample of ${w.win + w.unknown + w.notFound}: ${w.win} won; ${w.unknown} not settled within ${limit.toLocaleString("en-US")} positions; ${w.notFound} have no win.`);
  if (disagreements.length) {
    console.error(disagreements.join("\n"));
    process.exit(1);
  }
  console.log(`No disagreement. ${seconds()}s.`);
})();
