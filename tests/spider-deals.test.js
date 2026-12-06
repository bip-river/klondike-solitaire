// Spider's shipped lists (js/data/spider-deals.js): the deals checked winnable in one, two and four suits.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Spider: S } = require("./helpers.js");
require("../js/core/deal-numbers.js");
require("../js/solvers/spider-solver.js");
require("../js/data/spider-deals.js");

const { dealNumbers: D, dealSolvers, deals } = globalThis.Solitaire;
const data = deals.spider;
const solver = dealSolvers.spider;
const entry = (suits) => data[D.winnableList(S, suits)];
const listed = (suits) => D.listed("spider", D.winnableList(S, suits));

test("there is a list for each number of suits, as counted, over the same deals", () => {
  assert.deepEqual(S.modes.map((suits) => D.winnableList(S, suits)), ["suits1", "suits2", "suits4"]);
  for (const suits of S.modes) {
    const { first, count, tries, stats } = entry(suits);
    assert.deepEqual([first, count, tries], [1, 5000, solver.TRIES.length], `${suits} suits`);
    const numbers = listed(suits);
    assert.equal(numbers.length, stats.winnable);
    assert.ok(numbers.every((n) => n >= first && n < first + count));
    assert.equal(stats.checked, count);
    assert.equal(stats.winnable + stats.unknown, stats.checked, "a deal is listed or the solver gave up on it");
    assert.equal(stats.replayFailed, 0, "every win was replayed through the rules");
    assert.equal(stats.byTry.length, tries);
    assert.equal(stats.byTry.reduce((sum, n) => sum + n, 0), stats.winnable, "each listed deal was first won at one of the tries");
  }
});

test("the more suits, the fewer deals the solver wins, as the New game note says", () => {
  const share = (suits) => entry(suits).stats.winnable / entry(suits).stats.checked;
  assert.equal(share(1), 1, "every one-suit deal checked");
  assert.ok(share(2) > 0.99 && share(2) < 1, `${(100 * share(2)).toFixed(1)}% in two suits`);
  assert.ok(share(4) > 0.81 && share(4) < 0.86, `${(100 * share(4)).toFixed(1)}% in four suits`);
  assert.match(S.describe.winnableNote, /In four suits about one deal in six is left out/);
  // Fewer are won at the first try, too: the tries matter more as the suits go up.
  const atFirst = S.modes.map((suits) => entry(suits).stats.byTry[0]);
  assert.ok(atFirst[0] > atFirst[1] && atFirst[1] > atFirst[2]);
});

test("a sample of each list is won again, and replayed through the rules", () => {
  const one = listed(1);
  for (const n of [one[0], one[one.length >> 1], one[one.length - 1]]) {
    const result = solver.solve(S.numbered(n, 1), { tries: entry(1).tries });
    assert.equal(result.result, "win", `one suit, deal ${n}`);
    assert.ok(solver.replay(S, S.numbered(n, 1), result.plan), `one suit, deal ${n} replays to a win`);
  }
  // Deals the solver wins in a try or two: the hardest on the lists take a minute.
  for (const [suits, numbers] of [[2, [3, 5, 7]], [4, [1, 3, 5]]]) {
    for (const n of numbers) {
      assert.ok(D.isListed("spider", D.winnableList(S, suits), n), `${suits} suits, deal ${n} is listed`);
      const result = solver.solve(S.numbered(n, suits), { tries: 2 });
      assert.equal(result.result, "win", `${suits} suits, deal ${n}`);
      assert.ok(solver.replay(S, S.numbered(n, suits), result.plan), `${suits} suits, deal ${n} replays to a win`);
    }
  }
});

test("a deal is judged in each number of suits apart", () => {
  const off = (suits) => {
    const on = new Set(listed(suits));
    return Array.from({ length: entry(suits).count }, (_, i) => i + 1).filter((n) => !on.has(n));
  };
  assert.equal(off(1).length, 0);
  const n = off(4)[0];
  assert.ok(D.isListed("spider", "suits1", n) && !D.isListed("spider", "suits4", n), `deal ${n} is on the one-suit list and off the four-suit one`);
  assert.equal(off(2).length, entry(2).stats.unknown);
  assert.ok(off(2).length < off(4).length);
});

test("new deals come from the list for the suits chosen", () => {
  const random = globalThis.Solitaire.cards.seededRandom(9);
  for (const suits of S.modes) {
    const name = D.winnableList(S, suits);
    let order = null;
    for (let i = 0; i < 20; i++) {
      const chosen = D.choose("spider", name, order, random);
      assert.ok(D.isListed("spider", name, chosen.number), `${suits} suits: deal ${chosen.number} is on its list`);
      order = chosen.order;
    }
  }
  assert.match(S.describe.newGame(4, { label: "#5", winnable: true }), /Deal #5 in four suits: checked winnable/);
  assert.match(S.describe.newGame(4, { label: "#6" }), /New game dealt in four suits: deal #6/);
});
