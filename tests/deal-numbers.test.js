const test = require("node:test");
const assert = require("node:assert/strict");
const { Cards, Klondike: K } = require("./helpers.js");
require("../js/core/deal-numbers.js");
require("../js/solvers/klondike-solver.js");
require("../js/data/klondike-deals.js");

const { dealNumbers: D, solvers, deals } = globalThis.Solitaire;

test("a winnable list decodes from its bitset, and lookups agree with it", () => {
  // Bits 0, 3 and 9 set: deals 5, 8 and 14.
  deals.sample = { draw1: { first: 5, winnable: Buffer.from([0b00001001, 0b00000010]).toString("base64") } };
  assert.deepEqual(D.winnable("sample", 1), [5, 8, 14]);
  assert.ok(D.isWinnable("sample", 1, 8));
  assert.ok(!D.isWinnable("sample", 1, 9));
  assert.ok(!D.isWinnable("sample", 3, 8), "a list is for one draw mode");
  assert.deepEqual(D.winnable("freecell", 1), [], "no list, no claims");
});

test("a deal comes from the list when asked, and is any number otherwise", () => {
  deals.picked = { draw1: { first: 100, winnable: Buffer.from([0b10000001]).toString("base64") } };
  const random = Cards.seededRandom(9);
  for (let i = 0; i < 20; i++) assert.ok([100, 107].includes(D.choose("picked", 1, true, random)));
  const any = D.choose("picked", 1, false, random);
  assert.ok(D.isDealNumber(any) && any <= 1000000);
  assert.ok(D.isDealNumber(D.choose("freecell", 1, true, random)), "a game without a list still gets a number");
  assert.equal(D.format(12345), "#12,345");
});

test("a damaged list offers nothing rather than wrong claims", () => {
  deals.damaged = { draw1: { first: 1, winnable: "%%%not base64%%%" } };
  assert.deepEqual(D.winnable("damaged", 1), []);
  assert.ok(!D.isDealNumber(0) && !D.isDealNumber(1.5) && !D.isDealNumber("7"));
});

test("deals on the shipped winnable lists are solved again, and the solutions win under the rules", () => {
  for (const drawCount of [1, 3]) {
    const entry = deals.klondike["draw" + drawCount];
    const numbers = D.winnable("klondike", drawCount);
    assert.ok(numbers.length > 0, `a Draw ${drawCount} list ships`);
    assert.equal(numbers.length, entry.stats.winnable, "the list holds what the generator counted");
    const sample = [0, 1, 2, Math.floor(numbers.length / 2), numbers.length - 1].map((i) => numbers[i]);
    for (const n of sample) {
      const result = solvers.klondike.solve(K.deal(Cards.seededRandom(n)), { drawCount, maxNodes: entry.maxNodes });
      assert.equal(result.result, "win", `deal ${n}, Draw ${drawCount}`);
      assert.ok(solvers.klondike.replay(K, K.deal(Cards.seededRandom(n)), result.plan, drawCount));
    }
  }
});
