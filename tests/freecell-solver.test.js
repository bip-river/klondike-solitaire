const test = require("node:test");
const assert = require("node:assert/strict");
const { FreeCell: F, freecellPosition: position, seeded, code } = require("./helpers.js");
require("../js/core/lost-move.js");
require("../js/solvers/freecell-solver.js");

const { hints: Hints, lostMove } = globalThis.Solitaire;
const S = globalThis.Solitaire.solvers.freecell;

const copy = (state) => F.decode(F.encode(state));
const legal = (state, move) =>
  move.target.type === "foundation"
    ? F.canMoveToFoundation(state, move.source)
    : move.target.type === "cell"
      ? F.canMoveToCell(state, move.source, move.target.index)
      : F.canMoveToColumn(state, move.source, move.target.col);
const sendHome = (state) => {
  for (const source of F.autoFinishSources(state)) F.moveToFoundation(state, source);
};

test("a deal's way to win plays through the rules, whether or not the table sends cards home itself", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const deal = F.deal(seeded(seed));
    const found = S.solve(copy(deal));
    assert.equal(found.result, "win", `deal ${seed}`);
    assert.ok(S.replay(F, copy(deal), found.plan), "with safe cards sent home after each move, as the table does");
    const byHand = copy(deal);
    for (const move of found.plan) {
      assert.ok(legal(byHand, move), `deal ${seed}: every move of the plan is allowed when it comes`);
      Hints.apply(F, byHand, move, 1);
    }
    assert.ok(F.isWon(byHand), "every move made by hand, the cards marked auto included");
  }
});

test("a table it has shown can't be won", () => {
  // Every card in play is red, so nothing builds on anything; one free cell; every column holds two cards or
  // more, and every ace is under two. Each column can lose one card, and that's all.
  const table = position({
    cells: ["K♥", "K♦", "Q♥"],
    tableau: ["A♠ 5♥ 7♥", "A♣ 5♦ 7♦", "A♥ 9♥ J♥", "A♦ 9♦ J♦", "3♥ 4♥", "3♦ 4♦", "6♥ 8♥", "6♦ 8♦"],
  });
  const found = S.solve(table);
  assert.equal(found.result, "notFound");
  assert.ok(found.nodes > 1, "it tried the moves there are");
  assert.equal(S.solve(F.deal(seeded(1)), { maxNodes: 10 }).result, "unknown", "and gives up at its limit rather than guess");
});

test("searching a little at a time gives the same way to win as all at once", () => {
  const deal = F.deal(seeded(3));
  const whole = S.solve(copy(deal));
  const search = S.search(copy(deal));
  let found = null;
  let steps = 0;
  while (!(found = search.step(50))) steps++;
  assert.ok(steps > 1);
  assert.equal(found.result, whole.result);
  assert.deepEqual(found.plan, whole.plan);
});

test("Hint follows a way to win when it has one, passing over cards the table has already sent home", () => {
  const src = (location, index) => ({ location, index });
  // The 2♥ goes home, then the 9♣ onto the 10♦.
  const plan = [
    { source: src("tableau0", 1), target: { type: "foundation" }, auto: true, card: code("2♥") },
    { source: src("tableau0", 0), target: { type: "tableau", col: 1 }, card: code("9♣") },
  ];
  const fillers = ["K♠", "K♣", "Q♠", "Q♣", "J♠", "J♣"];
  const sent = position({ foundations: { "♥": 2 }, tableau: ["9♣", "10♦", ...fillers] });
  const hint = Hints.next(F, sent, 1, {}, { plan });
  assert.deepEqual([hint.source, hint.target], [plan[1].source, plan[1].target]);
  assert.equal(hint.reason.idea, "winning-line");

  const notSent = position({ foundations: { "♥": 1 }, tableau: ["9♣ 2♥", "10♦", ...fillers] });
  const first = Hints.next(F, notSent, 1, {}, { plan });
  assert.deepEqual([first.source, first.target], [plan[0].source, plan[0].target], "the table didn't send it, so Hint does");

  const stale = [{ source: src("tableau0", 0), target: { type: "tableau", col: 2 }, card: code("9♣") }]; // the 9♣ onto the K♠: not allowed
  assert.notEqual(Hints.next(F, sent, 1, {}, { plan: stale }).reason.idea, "winning-line", "a plan that no longer fits is set aside");

  // A step is the move of one card: the 2♥ is home, and the 3♥ now in its place could go home too, but that's
  // not the plan's step. Hint passes over the step done and suggests the 9♣.
  const moved = position({ foundations: { "♥": 2 }, tableau: ["9♣ 3♥", "10♦", ...fillers] });
  const done = [plan[0], { source: src("tableau0", 1), target: { type: "cell", index: 0 }, card: code("3♥") }, plan[1]];
  const next = Hints.next(F, moved, 1, {}, { plan: done });
  assert.equal(next.card, code("3♥"), "the 3♥ to a free cell, as the plan says, not home");
  assert.equal(next.target.type, "cell");
  const wrongCard = [{ ...plan[1], card: code("8♣") }];
  assert.notEqual(Hints.next(F, sent, 1, {}, { plan: wrongCard }).reason.idea, "winning-line", "a step for another card isn't followed");
});

test("the loss watch keeps the way to win it finds, and carries it on as Hint is followed", () => {
  let searches = 0;
  const counted = { ...S, search: (...args) => (searches++, S.search(...args)) };
  const state = F.deal(seeded(2));
  const watcher = lostMove.watch(F, counted, 1);
  const line = [F.encode(state)];
  for (let i = 0; i < 12; i++) {
    assert.equal(watcher.think(line), -1);
    assert.equal(watcher.statusOf(line), "win");
    const plan = watcher.planFor(line[line.length - 1]);
    assert.ok(S.replay(F, F.decode(line[line.length - 1]), plan), "the plan kept for the position wins it");
    const move = Hints.next(F, state, 1, {}, { plan });
    assert.equal(move.reason.idea, "winning-line");
    Hints.apply(F, state, move, 1);
    sendHome(state);
    line.push(F.encode(state));
  }
  assert.equal(searches, 1, "one search for the deal; each later position follows from the plan before");
});

test("in FreeCell, the watch names a move that loses the deal", () => {
  // Only spades are left, and a spade can't build on a spade, so the free cells and empty columns are the only
  // room. The 10♠ into the last free cell lets the A♠ home and opens a column: a win. The 9♠ there instead
  // leaves no room for anything.
  const before = position({
    cells: ["K♠", "Q♠", "J♠"],
    foundations: { "♥": 13, "♦": 13, "♣": 13 },
    tableau: ["A♠ 10♠", "2♠ 9♠", "3♠", "4♠", "5♠", "6♠", "7♠", "8♠"],
  });
  const after = copy(before);
  F.moveToCell(after, { location: "tableau1", index: 1 }, 3);
  assert.equal(S.solve(copy(before)).result, "win");
  assert.equal(S.solve(copy(after)).result, "notFound");
  const watcher = lostMove.watch(F, S, 1);
  assert.equal(watcher.think([F.encode(before), F.encode(after)]), 0);
  assert.equal(watcher.statusOf([F.encode(before), F.encode(after)]), "lost");
});
