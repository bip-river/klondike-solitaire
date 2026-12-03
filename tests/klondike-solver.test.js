const test = require("node:test");
const assert = require("node:assert/strict");
const { Cards, Klondike: K, position } = require("./helpers.js");
require("../js/solvers/klondike-solver.js");

const S = globalThis.Solitaire.solvers.klondike;
const fresh = (n) => K.deal(Cards.seededRandom(n));

test("a near win is solved, and the plan wins when played by the real rules", () => {
  const near = () =>
    position({
      waste: "7♠",
      foundations: { "♠": 6, "♥": 7, "♦": 7, "♣": 7 },
      tableau: ["K♠ Q♥ J♣ 10♦ 9♠ 8♥", "K♥ Q♣ J♦ 10♠ 9♥ 8♣", "K♣ Q♦ J♠ 10♥ 9♣ 8♦", "K♦ Q♠ J♥ 10♣ 9♦ 8♠"],
    });
  const result = S.solve(near());
  assert.equal(result.result, "win");
  assert.ok(S.replay(K, near(), result.plan, 1));
});

test("a buried ace with nothing to dig it out is not reported as winnable", () => {
  const stuck = position({
    stock: "3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠",
    foundations: { "♥": 13, "♦": 13, "♣": 13 },
    tableau: [[1, "A♠ 2♠"]],
  });
  assert.equal(S.solve(stuck).result, "notFound");
});

test("Draw Three only reaches every third card", () => {
  // Drawn in the order K♠, J♠, Q♠: Draw One can reach the J♠, Draw Three only ever shows the Q♠.
  const ending = () => position({ stock: "Q♠ J♠ K♠", foundations: { "♠": 10, "♥": 13, "♦": 13, "♣": 13 } });
  const one = S.solve(ending(), { drawCount: 1 });
  assert.equal(one.result, "win");
  assert.ok(S.replay(K, ending(), one.plan, 1));
  assert.equal(S.solve(ending(), { drawCount: 3 }).result, "notFound");
});

test("plans for real deals replay to a win in both draw modes, and a broken plan does not", () => {
  for (const drawCount of [1, 3]) {
    let wins = 0;
    for (let n = 1; n <= 12; n++) {
      const result = S.solve(fresh(n), { drawCount, maxNodes: 20000 });
      if (result.result !== "win") continue;
      wins++;
      assert.ok(S.replay(K, fresh(n), result.plan, drawCount), `deal ${n}, draw ${drawCount}`);
      const broken = result.plan.filter((_, i) => i !== Math.floor(result.plan.length / 2));
      assert.ok(!S.replay(K, fresh(n), broken, drawCount), `a plan missing a move must not win (deal ${n})`);
    }
    assert.ok(wins >= 4, `several of the first 12 deals are solved in Draw ${drawCount} (got ${wins})`);
  }
});

test("an effort limit gives 'unknown', never a claim either way", () => {
  const hard = fresh(1);
  const result = S.solve(hard, { drawCount: 3, maxNodes: 1 });
  assert.ok(["unknown", "win"].includes(result.result));
  if (result.result === "unknown") assert.equal(result.plan, null);
});
