/*
  How far Hint gets in Spider: play numbered deals by pressing Hint and making the move it shows, nothing
  else, and count the wins. Hint sees only what a player sees (js/games/spider.js, js/core/hints.js), so this
  measures Hint, not the deals: the lists of checked-winnable deals come from a solver that sees every card
  (tools/deals/spider.js).

  Usage: node tools/deals/spider-hint.js [--suits 1|2|4] [--first 1] [--count 200]
  Finished runs go home as the table sends them. A game ends when it is won or Hint has nothing to suggest.
*/
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
globalThis.window = globalThis;
for (const file of ["js/core/cards.js", "js/core/deal-numbers.js", "js/core/hints.js", "js/games/registry.js", "js/games/spider.js", "js/data/spider-deals.js"]) require(path.join(ROOT, file));
const { games, hints, dealNumbers } = globalThis.Solitaire;
const game = games.spider;

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith("--") ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), []),
);
const suits = Number(args.suits || 1);
const first = Number(args.first || 1);
const count = Number(args.count || 200);
if (!game.modes.includes(suits) || !(first > 0) || !(count > 0)) {
  console.error(`Usage: node tools/deals/spider-hint.js [--suits ${game.modes.join("|")}] [--first N] [--count N]`);
  process.exit(2);
}

const list = dealNumbers.winnableList(game, suits);
let won = 0;
let listed = 0;
let presses = 0;
let slowest = 0;
const started = Date.now();
for (let n = first; n < first + count; n++) {
  if (dealNumbers.isListed("spider", list, n)) listed++;
  const state = game.numbered(n, suits);
  const memory = { seen: new Set([game.encode(state)]) };
  while (!game.isWon(state)) {
    const before = Date.now();
    const move = hints.next(game, state, suits, memory);
    slowest = Math.max(slowest, Date.now() - before);
    if (!move) break;
    presses++;
    hints.apply(game, state, move, suits);
    for (const source of game.autoFinishSources(state)) game.moveToFoundation(state, source);
    memory.seen.add(game.encode(state));
  }
  if (game.isWon(state)) won++;
}
const seconds = (Date.now() - started) / 1000;
console.log(
  `${suits} suit${suits === 1 ? "" : "s"}, deals ${first} to ${first + count - 1}: ${won} of ${count} won following Hint (${((100 * won) / count).toFixed(1)}%); ` +
    `${listed} of the ${count} deals are checked winnable. ${presses} presses, ${((1000 * seconds) / presses).toFixed(1)} ms each, the slowest ${slowest} ms.`,
);
