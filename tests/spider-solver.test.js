// The Spider solver (js/solvers/spider-solver.js): it sees every card, wins are replayed through the game's own
// rules, and it never claims a deal can't be won. The page doesn't load it; it makes the checked-winnable lists.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Spider: S, spiderPosition } = require("./helpers.js");
require("../js/solvers/spider-solver.js");

const { dealSolvers, solvers } = globalThis.Solitaire;
const solver = dealSolvers.spider;
// A four-suit deal the first try doesn't win and the second does.
const FOUR = 3;
const FOUR_TRIES = 2;

test("it is kept apart from the solvers the table watches a game with", () => {
  assert.ok(!solvers || !solvers.spider, "the table looks under Solitaire.solvers, and this one can't say a deal is lost");
  assert.equal(typeof solver.solve, "function");
  assert.equal(typeof solver.replay, "function");
});

test("a one-suit deal is won at the first try, and the plan replays to a win through the rules", () => {
  const result = solver.solve(S.numbered(1, 1), { tries: 1 });
  assert.equal(result.result, "win");
  assert.equal(result.tries, 1);
  assert.ok(result.plan.length > 100, "a whole game of moves");
  assert.ok(result.plan.filter((step) => step.deal).length === 5, "every row dealt");
  assert.ok(solver.replay(S, S.numbered(1, 1), result.plan));
});

test("the same deal gives the same plan each time", () => {
  assert.deepEqual(solver.solve(S.numbered(7, 1), { tries: 1 }).plan, solver.solve(S.numbered(7, 1), { tries: 1 }).plan);
});

test("two-suit and four-suit deals are won too, in more tries", () => {
  const two = solver.solve(S.numbered(2, 2));
  assert.equal(two.result, "win");
  assert.ok(solver.replay(S, S.numbered(2, 2), two.plan));
  const four = solver.solve(S.numbered(FOUR, 4), { tries: FOUR_TRIES });
  assert.equal(four.result, "win");
  assert.equal(four.tries, FOUR_TRIES, "one try wins fewer than half of these, so a deal is tried again, another way");
  assert.ok(solver.replay(S, S.numbered(FOUR, 4), four.plan));
});

test("a deal it doesn't win is unknown, never impossible", () => {
  const result = solver.solve(S.numbered(104, 4), { tries: 1 });
  assert.deepEqual([result.result, result.plan, result.tries], ["unknown", undefined, 1]);
  assert.ok(result.nodes > 0);
});

test("it starts from any position: a game two moves from won, and one already won", () => {
  const home = ["♠", "♠", "♠", "♥", "♥", "♥"];
  const near = () => spiderPosition({ foundations: home, tableau: ["K♠ Q♠ J♠ 10♠ 9♠ 8♠ 7♠", "6♠ 5♠ 4♠ 3♠ 2♠ A♠", "K♥ Q♥ J♥ 10♥ 9♥ 8♥ 7♥ 6♥ 5♥ 4♥ 3♥ 2♥", "A♥"] });
  const result = solver.solve(near(), { tries: 1 });
  assert.equal(result.result, "win");
  assert.deepEqual(result.plan.map((step) => [step.from, step.count, step.to]).sort(), [[1, 6, 0], [3, 1, 2]]);
  assert.ok(solver.replay(S, near(), result.plan));
  const won = spiderPosition({ foundations: [...home, "♠", "♥"] });
  assert.deepEqual(solver.solve(won).plan, []);
});

test("replay accepts only a plan the rules allow that ends in a win", () => {
  const plan = solver.solve(S.numbered(1, 1), { tries: 1 }).plan;
  assert.ok(!solver.replay(S, S.numbered(1, 1), plan.slice(0, -1)), "a plan cut short doesn't win");
  assert.ok(!solver.replay(S, S.numbered(1, 1), [{ from: 0, count: 2, to: 1 }, ...plan]), "two cards that aren't a run can't move");
  assert.ok(!solver.replay(S, S.numbered(2, 1), plan), "nor does it fit another deal");
  const dealsTooMany = [...Array(6)].map(() => ({ deal: true }));
  assert.ok(!solver.replay(S, S.numbered(1, 1), dealsTooMany), "the stock holds five rows");
});
