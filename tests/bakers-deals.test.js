// Baker's Game's shipped lists (js/data/bakers-deals.js): which of its deals can be won, and which can't.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Bakers: B } = require("./helpers.js");
require("../js/core/deal-numbers.js");
require("../js/solvers/cell-solver.js");
require("../js/data/bakers-deals.js");

const { dealNumbers: D, solvers, deals } = globalThis.Solitaire;
const data = deals.bakers;

test("the shipped lists are as counted, share no deal, and account for every deal checked", () => {
  const winnable = D.listed("bakers", "winnable");
  const impossible = D.impossible("bakers");
  assert.equal(D.winnableList(B, 1), "winnable", "the game's one list, since it has no draw modes or levels");
  assert.equal(winnable.length, data.stats.winnable);
  assert.equal(winnable.length, data.winnable.stats.winnable);
  assert.equal(impossible.length, data.stats.impossible);
  const { first, count } = data.winnable;
  assert.deepEqual([data.impossible.first, data.impossible.count], [first, count], "both lists cover the same deals");
  const lost = new Set(impossible);
  assert.ok(winnable.every((n) => n >= first && n < first + count && !lost.has(n)), "no deal is on both");
  assert.equal(winnable.length + impossible.length + data.stats.unsettled.length, data.stats.checked);
  assert.ok(data.stats.unsettled.every((n) => !lost.has(n) && !D.isListed("bakers", "winnable", n)), "a deal that wasn't settled is on neither");
});

test("a sample of each list is settled again: the winnable won under the rules, the impossible proved so", () => {
  const winnable = D.listed("bakers", "winnable");
  for (const n of [winnable[0], winnable[winnable.length >> 1], winnable[winnable.length - 1]]) {
    const result = solvers.bakers.solve(B.numbered(n), { maxNodes: data.winnable.maxNodes });
    assert.equal(result.result, "win", `deal ${n}`);
    assert.ok(solvers.bakers.replay(B, B.numbered(n), result.plan), `deal ${n} replays to a win`);
  }
  const impossible = D.impossible("bakers");
  assert.ok(D.isImpossible("bakers", 22) && !D.isImpossible("bakers", 1));
  for (const n of [...impossible.slice(0, 3), 22]) {
    assert.equal(solvers.bakers.solve(B.numbered(n), { maxNodes: data.impossible.maxNodes }).result, "notFound", `deal ${n}: every move tried, no way to win`);
  }
});

test("about one deal in four can't be won, as the game's rules and its New game note say", () => {
  const share = data.stats.impossible / data.stats.checked;
  assert.ok(share > 0.2 && share < 0.3, `${(100 * share).toFixed(1)}% of the deals checked can't be won`);
  assert.match(B.describe.rules.join(" "), /About one deal in four can't be won/);
  assert.match(B.describe.winnableNote, /The deals that can't, about one in four, are left out/);
});

test("new deals come from the winnable list, and a deal at random is never one known to be impossible", () => {
  const random = globalThis.Solitaire.cards.seededRandom(5);
  let order = null;
  for (let i = 0; i < 25; i++) {
    const chosen = D.choose("bakers", "winnable", order, random);
    assert.ok(D.isListed("bakers", "winnable", chosen.number), `deal ${chosen.number} is on the list`);
    order = chosen.order;
  }
  // The first try lands on deal 22, which can't be won; the next on deal 1.
  let calls = 0;
  const landing = () => (calls++ === 0 ? 21 / D.RANGE : 0);
  assert.equal(D.choose("bakers", null, null, landing).number, 1);
  assert.equal(calls, 2, "it drew again rather than deal the impossible one");
});
