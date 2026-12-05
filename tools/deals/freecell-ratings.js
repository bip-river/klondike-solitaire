/*
  Check the published FreeCell ratings (the fewest free cells each of Microsoft's deals 1 to 32,000 needs)
  with this game's own solver: a deal rated k should be won with k free cells, its solution replayed to a win
  through the rules, and proved impossible with k − 1 (the solver tries every move, so its "notFound" is a
  proof). Deals are sampled evenly through each rating.

  Usage: node tools/deals/freecell-ratings.js --ratings msfc32k-min-fc [--per 50] [--nodes 3000000]

  The game has four free cells, and positions are stored in its four-cell format (js/games/cell-games.js,
  encode and decode). To search a table with fewer, this tool pads each stored position with cells that stay
  empty, because they don't exist on the table being searched; nothing else changes.
*/
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
globalThis.window = globalThis;
for (const file of ["js/core/cards.js", "js/games/registry.js", "js/games/cell-games.js", "js/games/freecell.js", "js/solvers/cell-solver.js"]) require(path.join(ROOT, file));
const { games, solvers } = globalThis.Solitaire;
const F = games.freecell;
const S = solvers.freecell;

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith("--") ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), []),
);
const per = Number(args.per || 50);
const maxNodes = Number(args.nodes || 3000000);
if (!args.ratings || !(per > 0) || !(maxNodes > 0)) {
  console.error("Usage: node tools/deals/freecell-ratings.js --ratings FILE [--per N] [--nodes N]");
  process.exit(2);
}

let cells = 4;
const { encode, decode } = F;
F.encode = (state) => encode({ ...state, cells: [...state.cells, ...Array.from({ length: 4 - state.cells.length }, () => [])] });
F.decode = (code) => {
  const state = decode(code);
  if (state) state.cells = state.cells.slice(0, cells);
  return state;
};
function dealWith(number, count) {
  cells = count;
  const state = F.numbered(number);
  state.cells = state.cells.slice(0, count);
  return state;
}

const ratings = fs
  .readFileSync(args.ratings, "utf8")
  .trim()
  .split("\n")
  .map((line) => line.trim().split(/\s+/).map(Number));
const tally = {};
for (let rating = 0; rating <= 4; rating++) {
  const deals = ratings.filter(([, r]) => r === rating).map(([n]) => n);
  const sample = deals.length <= per ? deals : Array.from({ length: per }, (_, i) => deals[Math.floor((i * deals.length) / per)]);
  const t = (tally[rating] = { sampled: sample.length, wonAndReplayed: 0, provedOneFewer: 0, unsettled: [], disagree: [] });
  for (const n of sample) {
    const won = S.solve(dealWith(n, rating), { maxNodes });
    if (won.result === "win" && S.replay(F, dealWith(n, rating), won.plan)) t.wonAndReplayed++;
    else if (won.result === "notFound") t.disagree.push(n);
    else t.unsettled.push(n);
    if (rating === 0) continue; // no fewer to try
    const fewer = S.solve(dealWith(n, rating - 1), { maxNodes });
    if (fewer.result === "notFound") t.provedOneFewer++;
    else if (fewer.result === "win") t.disagree.push(n);
    else t.unsettled.push(n);
  }
  console.log(
    `rated ${rating}: ${t.sampled} sampled; won with ${rating} and replayed: ${t.wonAndReplayed}` +
      (rating ? `; proved impossible with ${rating - 1}: ${t.provedOneFewer}` : "") +
      `; unsettled: ${t.unsettled.length ? t.unsettled.join(", ") : "none"}; disagreeing: ${t.disagree.length ? t.disagree.join(", ") : "none"}`,
  );
}
