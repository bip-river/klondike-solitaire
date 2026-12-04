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


test("a complete search brings back down a card the usual search keeps home, when a chain needs it", () => {
  // The 3♦ hides the 2♦, and both black 4s are home: the usual search won't bring a card down that nothing on
  // the table could build on. A complete search does, through the 5♥ onto the 6♠, then the 4♠ for the 3♦,
  // or through the clubs into the empty columns.
  const table = () =>
    position({
      stock: "4♦ 6♦ 7♦ 8♦ 9♦ 10♦ J♦ Q♦ K♦",
      foundations: { "♠": 4, "♥": 5, "♦": 1, "♣": 13 },
      tableau: [[2, "5♦ 2♦ 3♦"], "K♥ Q♠ J♥ 10♠ 9♥ 8♠ 7♥ 6♠", "K♠ Q♥ J♠ 10♥ 9♠ 8♥ 7♠ 6♥ 5♠"],
    });
  for (const drawCount of [1, 3]) {
    assert.equal(S.solve(table(), { drawCount }).result, "notFound", `the usual search leaves it out (Draw ${drawCount})`);
    const result = S.solve(table(), { drawCount, complete: true });
    assert.equal(result.result, "win");
    assert.ok(S.replay(K, table(), result.plan, drawCount), "and the real rules agree");
  }
});

test("a complete search that finds nothing has shown the deal can't be won", () => {
  // As above, but the 6♠ is hidden under the 2♦ and no column can be emptied: nothing can take the 3♦.
  const table = position({
    foundations: { "♠": 4, "♥": 5, "♦": 1, "♣": 13 },
    tableau: [[3, "6♠ 5♦ 2♦ 3♦"], "K♥ Q♠ J♥ 10♠", "K♠ Q♥ J♠ 10♥ 9♠ 8♥ 7♠ 6♥ 5♠", [2, "4♦ 6♦ K♦"], [2, "7♦ 8♦ Q♦"], [1, "9♦ J♦"], [1, "10♦ 9♥ 8♠ 7♥"]],
  });
  for (const drawCount of [1, 3]) {
    const quick = S.solve(table, { drawCount });
    const complete = S.solve(table, { drawCount, complete: true });
    assert.equal(complete.result, "notFound");
    assert.ok(complete.nodes > quick.nodes, "having tried more than the usual search");
  }
});

test("a search run a little at a time gives the same answer as all at once", () => {
  for (const complete of [false, true]) {
    const whole = S.solve(fresh(5), { drawCount: 1, maxNodes: 5000, complete });
    const search = S.search(fresh(5), { drawCount: 1, maxNodes: 5000, complete });
    let answer = null;
    let steps = 0;
    while (!answer) {
      answer = search.step(37);
      steps++;
    }
    assert.deepEqual(answer, whole);
    assert.ok(steps > 1 || whole.nodes <= 37);
  }
});
