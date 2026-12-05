// Baker's Game: what differs from FreeCell (columns build by suit, so every card its foundation is ready for
// may go), and that the rest of the family's rules hold for it too. FreeCell's own tests cover those in full.
const test = require("node:test");
const assert = require("node:assert/strict");
const { FreeCell: F, Bakers: B, freecellPosition: position, seeded, names } = require("./helpers.js");
require("../js/core/lost-move.js");
require("../js/solvers/cell-solver.js");

const { hints: Hints, lostMove, solvers } = globalThis.Solitaire;
const S = solvers.bakers;

const src = (location, index) => ({ location, index });
const top = (state, col) => src("tableau" + col, state.tableau[col].length - 1);
const copy = (state) => B.decode(B.encode(state));
// Fillers that keep columns occupied without fitting anything in these tests.
const FULL = ["2♦", "4♦", "6♦", "8♦", "10♦", "Q♦", "2♣", "4♣"];

test("Baker's Game is played on FreeCell's table, with FreeCell's numbered deals", () => {
  assert.deepEqual(B.table, F.table);
  assert.equal(B.numbering, "microsoft");
  for (const n of [1, 617, 32000, 1000000]) assert.equal(B.encode(B.numbered(n)), F.encode(F.numbered(n)), `deal ${n} is the same cards in both`);
  assert.equal(B.encode(B.deal(seeded(4))), F.encode(F.deal(seeded(4))));
  assert.equal(B.levels, null, "no difficulty levels: its deals are checked winnable or not");
  assert.equal(B.drawModes, null);
  assert.ok(B.groupAutoMoves && B.hintFollowsSolver);
});

test("cards build down by suit, and any card fills an empty column", () => {
  const state = position({ tableau: ["9♥", "9♦", "", "8♥", "Q♥", "8♠"] });
  assert.ok(B.canMoveToColumn(state, top(state, 3), 0), "the 8♥ on the 9♥");
  assert.ok(!B.canMoveToColumn(state, top(state, 3), 1), "not on the 9♦, though it's red too");
  assert.ok(!B.canMoveToColumn(state, top(state, 5), 0), "nor a black 8 on a red 9, as FreeCell would have it");
  assert.ok(F.canMoveToColumn(state, top(state, 5), 0), "(FreeCell does)");
  assert.ok(B.canMoveToColumn(state, top(state, 4), 2), "a queen may start an empty column");
  assert.equal(B.describe.columnRejection(state, top(state, 3), 1), "The 8 of hearts goes on the 9 of hearts.");
  assert.equal(B.describe.columnRejection(state, top(state, 5), 0), "The 8 of spades goes on the 9 of spades.");
  const king = position({ tableau: ["K♥", "Q♥"] });
  assert.equal(B.describe.columnRejection(king, top(king, 0), 1), "Nothing builds on a king: it can go to an empty column or a free cell.");
});

test("only a sequence of one suit can be picked up, and how many move together is FreeCell's count", () => {
  const state = position({ tableau: ["K♠ 7♥ Q♥ J♥ 10♥", "K♥", ...FULL.slice(0, 6)] });
  assert.ok(B.validSource(state, src("tableau0", 2)), "Q♥ J♥ 10♥ is a sequence");
  assert.ok(!B.validSource(state, src("tableau0", 1)), "7♥ has the Q♥ on it, out of order");
  assert.ok(B.canMoveToColumn(state, src("tableau0", 2), 1), "three hearts onto the K♥");
  const mixed = position({ tableau: ["Q♥ J♠ 10♥", "K♥", ...FULL.slice(0, 6)] });
  assert.ok(!B.validSource(mixed, src("tableau0", 0)), "alternating colours make no sequence here");
  assert.ok(F.validSource(mixed, src("tableau0", 0)), "(in FreeCell they do)");
  const tight = position({ cells: ["A♣", "3♣", "5♣"], tableau: ["K♠ 7♥ Q♥ J♥ 10♥", "K♥", ...FULL.slice(0, 6)] });
  assert.equal(B.maxRun(tight, false), 2);
  assert.ok(!B.canMoveToColumn(tight, src("tableau0", 2), 1), "three cards need room for three");
  assert.match(B.describe.columnRejection(tight, src("tableau0", 2), 1), /Only 2 cards can move together/);
  assert.equal(B.describe.tableNote(tight), "Can move 2");
});

test("every card its foundation is ready for goes home: no card left in play could need it", () => {
  // In FreeCell the 3♥ would wait for the black twos. Here only the 2♥ builds on it, and that is home.
  const state = position({ foundations: { "♥": 2 }, tableau: ["3♥", "5♠ 4♥", "2♠ A♠"] });
  assert.ok(B.isSafeHome(state, state.tableau[0][0]));
  assert.ok(!F.isSafeHome(state, state.tableau[0][0]), "(FreeCell holds it back)");
  assert.ok(!B.isSafeHome(state, state.tableau[1][0]), "a card its foundation isn't ready for stays");
  const moved = [];
  for (const source of B.autoFinishSources(state)) moved.push(names(B.moveToFoundation(state, source).cards));
  assert.deepEqual(moved, ["3♥", "4♥", "A♠", "2♠"], "the sweep repeats as cards free up");
  assert.equal(B.candidateMoves(position({ foundations: { "♥": 2 }, tableau: ["3♥", "5♠"] }))[0].reason.idea, "safe-home", "so Hint never ranks a card home as a risk");
});

test("columns in suit order play out to a win", () => {
  const state = position({
    tableau: ["♠", "♥", "♦", "♣"].map((suit) => ["K", "Q", "J", 10, 9, 8, 7, 6, 5, 4, 3, 2, "A"].map((rank) => rank + suit).join(" ")),
  });
  assert.ok(B.read(B.encode(state)));
  for (const source of B.autoFinishSources(state)) B.moveToFoundation(state, source);
  assert.ok(B.isWon(state));
});

test("a tap sends a card home, then to the column that fits, then to a free cell, then to an empty column", () => {
  let state = position({ foundations: { "♠": 7 }, tableau: [...FULL.slice(0, 7), "8♠"] });
  assert.deepEqual(B.tapDestination(state, top(state, 7)), { type: "foundation" });
  state = position({ tableau: ["9♠", "9♥", ...FULL.slice(0, 5), "8♠"] });
  assert.deepEqual(B.tapDestination(state, top(state, 7)), { type: "tableau", col: 0 }, "one column can take it: the 9 of its suit");
  state = position({ cells: ["10♣"], tableau: ["", ...FULL.slice(0, 6), "3♠ J♠"] });
  assert.deepEqual(B.tapDestination(state, top(state, 7)), { type: "cell", index: 1 }, "a free cell before the empty column");
  state = position({ cells: ["10♣", "Q♣", "K♣", "K♥"], tableau: ["", ...FULL.slice(0, 6), "3♠ J♠"] });
  assert.deepEqual(B.tapDestination(state, top(state, 7)), { type: "tableau", col: 0 }, "the empty column when the cells are full");
});

test("its words are its own", () => {
  assert.equal(B.name, "Baker's Game");
  assert.equal(B.describe.foundationFixed, "In Baker's Game, cards on the foundations stay there.");
  assert.equal(F.describe.foundationFixed, "In FreeCell, cards on the foundations stay there.");
  assert.equal(B.describe.newGame(1, { label: "#5", winnable: true }), "Baker's Game deal #5: checked winnable. Every card is face up, so plan ahead.");
  assert.equal(B.describe.newGame(1, { label: "#7", impossible: true }), "Baker's Game deal #7: this one can't be won. Every card is face up, so see how far you get.");
  assert.equal(B.describe.newGame(1, { label: "#40,000" }), "New Baker's Game dealt: deal #40,000. Every card is face up, so plan ahead.");
  assert.equal(B.describe.newGame(1), "New Baker's Game dealt. Every card is face up, so plan ahead.");
  assert.match(B.describe.winnableNote, /about one in four/);
  assert.match(B.describe.rules.join(" "), /downward by suit/);
});

test("a save round-trips, and FreeCell's rules don't leak into it", () => {
  const state = B.numbered(11);
  B.moveToCell(state, top(state, 0), 2);
  const text = B.encode(state);
  assert.equal(B.encode(B.read(text)), text);
  assert.equal(B.read("|||||||||||||"), null, "a Klondike-shaped save");
});

// ---------------------------------------------------------------------------
// The solver, Hint and the lost-deal watch
// ---------------------------------------------------------------------------

test("each game of the family has its own solver, playing by its own rule", () => {
  assert.notEqual(solvers.bakers, solvers.freecell);
  assert.equal(solvers.bakers.complete, true);
  // Deal 22 can be won as FreeCell and not as Baker's Game.
  assert.equal(solvers.freecell.solve(F.numbered(22)).result, "win");
  assert.equal(solvers.bakers.solve(B.numbered(22)).result, "notFound");
});

test("a deal's way to win plays through the rules, whether or not the table sends cards home itself", () => {
  for (const n of [1, 2, 3, 5, 6]) {
    const found = S.solve(B.numbered(n));
    assert.equal(found.result, "win", `deal ${n}`);
    assert.ok(S.replay(B, B.numbered(n), found.plan), "with cards sent home after each move, as the table does");
    const byHand = B.numbered(n);
    for (const move of found.plan) Hints.apply(B, byHand, move, 1);
    assert.ok(B.isWon(byHand), "every move made by hand, the cards marked auto included");
  }
});

test("a deal that can't be won is shown to be so, and the search gives up at its limit rather than guess", () => {
  const found = S.solve(B.numbered(22));
  assert.equal(found.result, "notFound");
  assert.ok(found.nodes > 100, "it tried the moves there are");
  assert.equal(S.solve(B.numbered(22), { maxNodes: 50 }).result, "unknown");
});

test("Hint follows the solver's way to win", () => {
  const state = B.numbered(1);
  const plan = S.solve(copy(state)).plan;
  const hint = Hints.next(B, state, 1, {}, { plan });
  assert.equal(hint.reason.idea, "winning-line");
  assert.deepEqual([hint.source, hint.target, hint.card], [plan[0].source, plan[0].target, plan[0].card], "its first step");
});

test("on a deal from the checked list, Hint's first move follows a way to win, not its own ranking", () => {
  // Deal 1 can be won, and the move Hint's ranking likes best there, the 9♣ onto the 10♣, loses it.
  const deal = B.numbered(1);
  const ranked = Hints.next(B, deal, 1, {}, { plan: null });
  assert.deepEqual([names(B.getRun(deal, ranked.source)), names(deal.tableau[ranked.target.col].slice(-1))], ["9♣", "10♣"]);
  const after = copy(deal);
  Hints.apply(B, after, ranked, 1);
  assert.equal(S.solve(after).result, "notFound", "no way to win after it");
  // The table marks a listed deal as one that can be won, and the watch then finds the way for Hint to follow.
  const watcher = lostMove.watch(B, S, 1, { wantPlans: true });
  watcher.mark(B.encode(deal), "win");
  assert.equal(watcher.think([B.encode(deal)]), -1);
  const plan = watcher.planFor(B.encode(deal));
  assert.ok(plan && S.replay(B, copy(deal), plan), "a way to win, good under the rules");
  const hint = Hints.next(B, deal, 1, {}, { plan });
  assert.equal(hint.reason.idea, "winning-line");
  const followed = copy(deal);
  Hints.apply(B, followed, hint, 1);
  assert.equal(S.solve(followed).result, "win");
});

test("the watch names a move that loses the deal", () => {
  // Every suit is home up to its 7, one free cell is left, and the game can be won. Parking the K♥ in that
  // cell is the one move on the table that loses it: of the others, the search finds a way to win after each.
  const before = position({
    cells: ["K♦", "Q♥", "Q♦"],
    foundations: { "♠": 7, "♥": 7, "♦": 7, "♣": 7 },
    tableau: ["10♦ 10♠ 9♥", "K♣ J♣ 9♠", "10♥ 9♦ K♥", "K♠ J♠ Q♣", "8♣ 8♠ J♦", "8♥ J♥", "10♣ 9♣", "8♦ Q♠"],
  });
  assert.ok(B.read(B.encode(before)), "a whole, legal position");
  const after = copy(before);
  B.moveToCell(after, top(after, 2), 3);
  assert.equal(S.solve(copy(before)).result, "win");
  assert.equal(S.solve(copy(after)).result, "notFound");
  for (const move of B.candidateMoves(before)) {
    if (move.source.location === "tableau2" && move.target.type === "cell") continue;
    const other = copy(before);
    Hints.apply(B, other, move, 1);
    assert.equal(S.solve(other).result, "win", "every other move keeps the game winnable");
  }
  const watcher = lostMove.watch(B, S, 1);
  assert.equal(watcher.think([B.encode(before), B.encode(after)]), 0, "the move from the first position to the second lost it");
  assert.equal(watcher.statusOf([B.encode(before), B.encode(after)]), "lost");
});
