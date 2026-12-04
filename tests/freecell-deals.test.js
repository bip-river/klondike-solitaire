// FreeCell's numbered deals are Microsoft's: deal N here is deal N in Windows FreeCell and the lists built on it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { FreeCell: F } = require("./helpers.js");

// Row n of a deal as layouts are published: the nth card of each column, "TD" for the 10♦.
const LETTER = { 1: "A", 10: "T", 11: "J", 12: "Q", 13: "K" };
const SUIT = { "♣": "C", "♦": "D", "♥": "H", "♠": "S" };
const letters = (state, n) =>
  state.tableau
    .filter((pile) => pile.length > n)
    .map((pile) => (LETTER[pile[n].rank] || String(pile[n].rank)) + SUIT[pile[n].suit])
    .join(" ");

test("deals 1 and 617 match the layouts Windows FreeCell deals", () => {
  // Rows as printed in Rosetta Code's "Deal cards for FreeCell" and elsewhere.
  const one = F.numbered(1);
  assert.equal(letters(one, 0), "JD 2D 9H JC 5D 7H 7C 5H");
  assert.equal(letters(one, 3), "4C 5C TS QH 4H AC 4D 7S");
  assert.equal(letters(one, 4), "3S TD 4S TH 8H 2C JH 7D");
  const six17 = F.numbered(617);
  assert.equal(letters(six17, 0), "7D AD 5C 3S 5S 8C 2D AH");
  assert.equal(letters(six17, 1), "TD 7S QD AC 6D 8H AS KH");
});

test("a numbered deal is a fresh, whole deal: 52 different cards face up, four columns of seven", () => {
  for (const n of [1, 11982, 32000, 1000000, 2147483647]) {
    const state = F.numbered(n);
    assert.deepEqual(state.tableau.map((pile) => pile.length), [7, 7, 7, 7, 6, 6, 6, 6], `deal ${n}`);
    assert.equal(new Set(state.tableau.flat().map((card) => card.id)).size, 52);
    assert.ok(state.tableau.flat().every((card) => card.faceUp));
    assert.deepEqual(state.cells, [[], [], [], []]);
    assert.ok(F.read(F.encode(state)), "and a valid position");
  }
  assert.equal(F.encode(F.numbered(617)), F.encode(F.numbered(617)), "the same number always gives the same cards");
  assert.notEqual(F.encode(F.numbered(617)), F.encode(F.numbered(618)));
});

test("the shipped levels: disjoint, as counted, and a sample of each solved again and won under the rules", () => {
  require("../js/core/deal-numbers.js");
  require("../js/solvers/freecell-solver.js");
  require("../js/data/freecell-deals.js");
  const { dealNumbers: D, solvers, deals } = globalThis.Solitaire;
  const seen = new Set();
  for (const { id } of F.levels) {
    const numbers = D.listed("freecell", id);
    assert.ok(numbers.length > 0, `the ${id} level ships`);
    assert.equal(numbers.length, deals.freecell[id].stats.winnable, "it holds what the generator counted");
    assert.ok(numbers.every((n) => n >= 1 && n <= 32000 && !seen.has(n)), "within Microsoft's first 32,000, and on one level only");
    numbers.forEach((n) => seen.add(n));
    for (const n of [numbers[0], numbers[numbers.length >> 1], numbers[numbers.length - 1]]) {
      const result = solvers.freecell.solve(F.numbered(n), { maxNodes: deals.freecell[id].maxNodes });
      assert.equal(result.result, "win", `deal ${n} (${id})`);
      assert.ok(solvers.freecell.replay(F, F.numbered(n), result.plan));
    }
  }
  assert.ok(!seen.has(11982), "the deal that can't be won is on no level");
});

test("the deals listed as impossible are the published eight, and the solver proves it again", () => {
  const { dealNumbers: D, solvers } = globalThis.Solitaire;
  assert.deepEqual(D.impossible("freecell"), [11982, 146692, 186216, 455889, 495505, 512118, 517776, 781948]);
  // Two of the quickest to prove; the generator proves all eight (tools/deals/freecell.js).
  for (const n of [146692, 781948]) assert.equal(solvers.freecell.solve(F.numbered(n), { maxNodes: 200000 }).result, "notFound", `deal ${n}`);
});
