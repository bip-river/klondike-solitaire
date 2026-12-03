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
  let order = null;
  for (let i = 0; i < 20; i++) {
    const chosen = D.choose("picked", 1, true, order, random);
    assert.ok([100, 107].includes(chosen.number));
    order = chosen.order;
  }
  const any = D.choose("picked", 1, false, order, random);
  assert.ok(D.isDealNumber(any.number) && any.number <= 1000000);
  assert.equal(any.order, order, "an unchecked deal leaves the list's order where it was");
  const unlisted = D.choose("freecell", 1, true, null, random);
  assert.ok(D.isDealNumber(unlisted.number), "a game without a list still gets a number");
  assert.equal(unlisted.order, null);
  assert.equal(D.format(12345), "#12,345");
});

test("no listed deal comes round twice until every one has been dealt", () => {
  // Deals 1 to 40, all listed.
  deals.round = { draw1: { first: 1, winnable: Buffer.from([255, 255, 255, 255, 255]).toString("base64") } };
  const random = Cards.seededRandom(3);
  let order = null;
  const dealt = [];
  for (let i = 0; i < 40; i++) {
    const chosen = D.choose("round", 1, true, order, random);
    dealt.push(chosen.number);
    order = JSON.parse(JSON.stringify(chosen.order)); // kept in storage between deals
  }
  assert.equal(new Set(dealt).size, 40, "the first 40 deals are all different");
  assert.notDeepEqual(dealt.slice(0, 10), Array.from({ length: 10 }, (_, i) => i + 1), "and not simply in order");
  // The 41st starts a fresh shuffled round.
  const next = D.choose("round", 1, true, order, random);
  assert.equal(next.order.next, 1);
  assert.notEqual(next.order.seed, order.seed);
});

test("a stored order that is damaged, or made for another list, starts a new one", () => {
  deals.relist = { draw1: { first: 1, winnable: Buffer.from([0b00001111]).toString("base64") } };
  const random = Cards.seededRandom(5);
  const first = D.choose("relist", 1, true, null, random);
  for (const bad of [{ ...first.order, list: "something else" }, { ...first.order, seed: -1 }, { ...first.order, next: "2" }, "junk", 7]) {
    const chosen = D.choose("relist", 1, true, bad, random);
    assert.equal(chosen.order.next, 1, JSON.stringify(bad));
    assert.ok([1, 2, 3, 4].includes(chosen.number));
  }
  // The same order carries on.
  assert.equal(D.choose("relist", 1, true, first.order, random).order.next, 2);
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
