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
  assert.deepEqual(D.listed("sample", "draw1"), [5, 8, 14]);
  assert.ok(D.isListed("sample", "draw1", 8));
  assert.ok(!D.isListed("sample", "draw1", 9));
  assert.ok(!D.isListed("sample", "draw3", 8), "a list is for one draw mode");
  assert.deepEqual(D.listed("nolist", "draw1"), [], "no list, no claims");
});

test("a game's winnable list is named by mode where it has modes, and is its one list otherwise", () => {
  assert.equal(D.winnableList({ modes: [1, 3], modeKey: "draw" }, 3), "draw3");
  assert.equal(D.winnableList({ modes: [1, 3], modeKey: "draw" }, 1), "draw1");
  assert.equal(D.winnableList({ modes: [1, 2, 4], modeKey: "suits" }, 2), "suits2");
  assert.equal(D.winnableList({ modes: null }, 1), "winnable");
});

test("a deal comes from the list when asked, and is any number otherwise", () => {
  deals.picked = { draw1: { first: 100, winnable: Buffer.from([0b10000001]).toString("base64") } };
  const random = Cards.seededRandom(9);
  let order = null;
  for (let i = 0; i < 20; i++) {
    const chosen = D.choose("picked", "draw1", order, random);
    assert.ok([100, 107].includes(chosen.number));
    order = chosen.order;
  }
  const any = D.choose("picked", null, order, random);
  assert.ok(D.isDealNumber(any.number) && any.number <= 1000000);
  assert.equal(any.order, order, "an unchecked deal leaves the list's order where it was");
  const unlisted = D.choose("nolist", "draw1", null, random);
  assert.ok(D.isDealNumber(unlisted.number), "a game without a list still gets a number");
  assert.equal(unlisted.order, null);
  assert.equal(D.format(12345), "#12,345");
});

test("lists are named, so one game can have a list per difficulty level", () => {
  deals.levels = {
    easy: { first: 1, winnable: Buffer.from([0b00000011]).toString("base64") }, // deals 1 and 2
    hard: { first: 1, winnable: Buffer.from([0b00110000]).toString("base64") }, // deals 5 and 6
    impossible: [3, "4", 0],
  };
  assert.deepEqual(D.listed("levels", "easy"), [1, 2]);
  assert.ok(D.isListed("levels", "hard", 6) && !D.isListed("levels", "easy", 6));
  assert.equal(D.listOf("levels", ["easy", "hard"], 5), "hard");
  assert.equal(D.listOf("levels", ["easy", "hard"], 3), null);
  assert.deepEqual(D.impossible("levels"), [3], "only well-formed numbers count");
  const random = Cards.seededRandom(2);
  for (let i = 0; i < 10; i++) assert.ok([5, 6].includes(D.choose("levels", "hard", null, random).number));
});

test("a deal at any level is never one known to be impossible", () => {
  deals.withImpossible = { impossible: [500001] };
  let calls = 0;
  const random = () => (calls++ === 0 ? 0.5 : 0); // the first try lands on 500,001, the next on 1
  assert.equal(D.choose("withImpossible", null, null, random).number, 1);
  assert.equal(calls, 2, "it drew again rather than deal the impossible one");
});

test("a deal number can be typed as people write them", () => {
  for (const [typed, number] of [["617", 617], ["#617", 617], [" # 617 ", 617], ["11,982", 11982], ["11.982", 11982], ["11 982", 11982], ["Deal 42", 42], ["game #7", 7], ["1,000,000", 1000000], ["no. 12", 12]]) {
    assert.equal(D.parse(typed), number, JSON.stringify(typed));
  }
  for (const typed of ["", "0", "-5", "6.5", "1000001", "12a", "1,23", "#", null, undefined, "١٢"]) {
    assert.equal(D.parse(typed), null, JSON.stringify(typed));
  }
});

test("no listed deal comes round twice until every one has been dealt", () => {
  // Deals 1 to 40, all listed.
  deals.round = { draw1: { first: 1, winnable: Buffer.from([255, 255, 255, 255, 255]).toString("base64") } };
  const random = Cards.seededRandom(3);
  let order = null;
  const dealt = [];
  for (let i = 0; i < 40; i++) {
    const chosen = D.choose("round", "draw1", order, random);
    dealt.push(chosen.number);
    order = JSON.parse(JSON.stringify(chosen.order)); // kept in storage between deals
  }
  assert.equal(new Set(dealt).size, 40, "the first 40 deals are all different");
  assert.notDeepEqual(dealt.slice(0, 10), Array.from({ length: 10 }, (_, i) => i + 1), "and not simply in order");
  // The 41st starts a fresh shuffled round.
  const next = D.choose("round", "draw1", order, random);
  assert.equal(next.order.next, 1);
  assert.notEqual(next.order.seed, order.seed);
});

test("a stored order that is damaged, or made for another list, starts a new one", () => {
  deals.relist = { draw1: { first: 1, winnable: Buffer.from([0b00001111]).toString("base64") } };
  const random = Cards.seededRandom(5);
  const first = D.choose("relist", "draw1", null, random);
  for (const bad of [{ ...first.order, list: "something else" }, { ...first.order, seed: -1 }, { ...first.order, next: "2" }, "junk", 7]) {
    const chosen = D.choose("relist", "draw1", bad, random);
    assert.equal(chosen.order.next, 1, JSON.stringify(bad));
    assert.ok([1, 2, 3, 4].includes(chosen.number));
  }
  // The same order carries on.
  assert.equal(D.choose("relist", "draw1", first.order, random).order.next, 2);
});

test("a game's impossible deals can be a list of numbers or a bitset, and either way are never dealt at random", () => {
  // Bits 1 and 10 set: deals 2 and 11.
  deals.manyLost = { impossible: { first: 1, deals: Buffer.from([0b00000010, 0b00000100]).toString("base64") } };
  assert.deepEqual(D.impossible("manyLost"), [2, 11]);
  assert.ok(D.isImpossible("manyLost", 11) && !D.isImpossible("manyLost", 3));
  deals.fewLost = { impossible: [9, 4] };
  assert.deepEqual(D.impossible("fewLost"), [4, 9], "in increasing order");
  assert.ok(D.isImpossible("fewLost", 9) && !D.isImpossible("fewLost", 5));
  assert.ok(!D.isImpossible("nolist", 1), "no list, no claims");
  let calls = 0;
  const random = () => (calls++ === 0 ? 1 / D.RANGE : 0); // the first try lands on deal 2, the next on deal 1
  assert.equal(D.choose("manyLost", null, null, random).number, 1);
  assert.equal(calls, 2);
});

test("a damaged list offers nothing rather than wrong claims", () => {
  deals.damaged = { draw1: { first: 1, winnable: "%%%not base64%%%" } };
  assert.deepEqual(D.listed("damaged", "draw1"), []);
  assert.ok(!D.isDealNumber(0) && !D.isDealNumber(1.5) && !D.isDealNumber("7"));
});

test("deals on the shipped winnable lists are solved again, and the solutions win under the rules", () => {
  for (const drawCount of [1, 3]) {
    const entry = deals.klondike["draw" + drawCount];
    const numbers = D.listed("klondike", "draw" + drawCount);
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
