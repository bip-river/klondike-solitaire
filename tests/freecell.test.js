const test = require("node:test");
const assert = require("node:assert/strict");
const { Cards, FreeCell: F, freecellPosition: position, seeded, names } = require("./helpers.js");

const src = (location, index) => ({ location, index });
const top = (state, col) => src("tableau" + col, state.tableau[col].length - 1);
// Fillers that keep columns occupied without fitting anything in these tests.
const FULL = ["2♦", "3♦", "4♦", "5♦", "6♦", "7♦", "8♦", "9♦"];

test("a deal lays out all 52 cards face up in eight columns, with the free cells empty", () => {
  const state = F.deal(seeded(1));
  assert.deepEqual(state.tableau.map((pile) => pile.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  assert.ok(state.tableau.flat().every((card) => card.faceUp));
  assert.deepEqual(state.cells, [[], [], [], []]);
  assert.ok(F.read(F.encode(state)), "a fresh deal is a valid position");
  assert.equal(F.encode(F.deal(seeded(7))), F.encode(F.deal(seeded(7))));
  assert.notEqual(F.encode(F.deal(seeded(7))), F.encode(F.deal(seeded(8))));
});

test("cards build down in alternating colours, and any card fills an empty column", () => {
  const state = position({ tableau: ["9♦", "9♣", "", "8♠", "Q♥"] });
  assert.ok(F.canMoveToColumn(state, top(state, 3), 0), "black 8 on red 9");
  assert.ok(!F.canMoveToColumn(state, top(state, 3), 1), "not black on black");
  assert.ok(F.canMoveToColumn(state, top(state, 4), 2), "a queen may start an empty column");
  assert.ok(!F.canMoveToColumn(state, top(state, 3), 3), "not onto its own column");
});

test("only a built sequence can be picked up, and foundation cards stay put", () => {
  const state = position({ foundations: { "♠": 1 }, tableau: ["K♠ 7♥ Q♥ J♣", "K♣"], cells: ["5♦"] });
  assert.ok(F.validSource(state, src("tableau0", 2)), "Q♥ J♣ is a sequence");
  assert.ok(!F.validSource(state, src("tableau0", 1)), "7♥ has Q♥ on it, out of order");
  assert.ok(F.validSource(state, src("cell0", 0)), "a free cell's card can move");
  assert.ok(!F.validSource(state, src("foundation0", 0)), "foundation cards stay");
  assert.ok(!F.canMoveToColumn(state, src("foundation0", 0), 1));
});

test("how many cards move together depends on free cells and empty columns", () => {
  const filled = (cells, tableau) => position({ cells, tableau });
  const tableau = ["K♠ Q♥ J♠ 10♥ 9♠ 8♥", "K♣", ...FULL.slice(0, 6)];
  const run = src("tableau0", 1); // five cards, Q♥ to 8♥
  assert.equal(F.maxRun(filled([], tableau), false), 5, "four free cells: 5");
  assert.ok(F.canMoveToColumn(filled([], tableau), run, 1));
  const oneCellUsed = filled(["A♣"], tableau);
  assert.equal(F.maxRun(oneCellUsed, false), 4);
  assert.ok(!F.canMoveToColumn(oneCellUsed, run, 1), "five cards need room for five");
  assert.match(F.describe.columnRejection(oneCellUsed, run, 1), /Only 4 cards can move together/);
  assert.equal(F.describe.columnRejection(oneCellUsed, src("tableau1", 0), 2), "Nothing builds on a king: it can go to an empty column or a free cell.");
  assert.equal(F.describe.columnRejection(oneCellUsed, src("tableau2", 0), 1), "The 2 of diamonds goes on a black 3.");
  const withEmpty = filled(["A♣"], tableau.slice(0, 7));
  assert.equal(F.maxRun(withEmpty, false), 8, "an empty column doubles it");
  assert.equal(F.maxRun(withEmpty, true), 4, "but not when it is the destination");
  assert.ok(F.canMoveToColumn(withEmpty, run, 1));
  assert.ok(F.canMoveToColumn(withEmpty, src("tableau0", 2), 7), "four cards into the empty column");
  assert.ok(!F.canMoveToColumn(withEmpty, run, 7), "five cards are too many for it");
});

test("each free cell holds one single card", () => {
  const state = position({ cells: ["", "7♣"], tableau: ["9♦ 8♠", "Q♥"] });
  assert.ok(F.canMoveToCell(state, top(state, 0), 0));
  assert.ok(!F.canMoveToCell(state, top(state, 0), 1), "cell 2 is taken");
  assert.ok(!F.canMoveToCell(state, src("tableau0", 0), 0), "not a sequence");
  assert.equal(F.describe.cellRejection(state, top(state, 0), 1), "Each free cell holds one card.");
  const result = F.moveToCell(state, top(state, 0), 0);
  assert.equal(result.type, "cell");
  assert.equal(names(state.cells[0]), "8♠");
  assert.equal(names(state.tableau[0]), "9♦");
  F.moveToColumn(state, src("cell0", 0), 0);
  assert.equal(names(state.tableau[0]), "9♦ 8♠");
  assert.deepEqual(state.cells[0], []);
});

test("a tap sends a card home, then to the one column that fits, then to a free cell, then to an empty column", () => {
  const occupied = ["9♦", "9♥", "5♣", ...FULL.slice(3)];
  let state = position({ foundations: { "♠": 7 }, tableau: [...occupied.slice(0, 7), "8♠"] });
  assert.deepEqual(F.tapDestination(state, top(state, 7)), { type: "foundation" });
  state = position({ tableau: [...occupied.slice(0, 7), "8♠"] });
  assert.deepEqual(F.tapDestination(state, top(state, 7)), { type: "choose", columns: [0, 1] });
  state = position({ tableau: ["9♦", "9♣", ...occupied.slice(2, 7), "8♠"] });
  assert.deepEqual(F.tapDestination(state, top(state, 7)), { type: "tableau", col: 0 });
  state = position({ cells: ["10♣"], tableau: ["", ...occupied.slice(1, 7), "3♠ J♠"] });
  assert.deepEqual(F.tapDestination(state, top(state, 7)), { type: "cell", index: 1 }, "a free cell before the empty column");
  state = position({ cells: ["10♣", "Q♣", "K♣", "K♥"], tableau: ["", ...occupied.slice(1, 7), "3♠ J♠"] });
  assert.deepEqual(F.tapDestination(state, top(state, 7)), { type: "tableau", col: 0 }, "the empty column when the cells are full");
  assert.deepEqual(F.tapDestination(state, src("cell0", 0)), { type: "tableau", col: 0 }, "a free cell's card goes to the column, not another cell");
});

test("cards go home automatically only when no card in play could need them", () => {
  const sources = (state) => [...F.autoFinishSources(state)]; // only for positions where nothing goes
  let state = position({ tableau: ["5♠ A♥", "2♥"] });
  const moved = [];
  for (const source of F.autoFinishSources(state)) moved.push(names(F.moveToFoundation(state, source).cards));
  assert.deepEqual(moved, ["A♥", "2♥"], "aces and twos always go, the sweep repeats as cards free up");
  state = position({ foundations: { "♠": 2, "♣": 1, "♥": 2 }, tableau: ["3♥"] });
  assert.deepEqual(sources(state), [], "the 3♥ waits: the 2♣ could still want to sit on it");
  state = position({ foundations: { "♠": 2, "♣": 2, "♥": 2 }, tableau: ["3♥"], cells: ["3♠"] });
  assert.ok(F.isSafeHome(state, state.tableau[0][0]), "now both black twos are home");
  assert.ok(!F.isSafeHome(state, state.cells[0][0]), "but the 3♠ waits for the 2♦");
  assert.deepEqual(F.autoFinishSources(state).next().value, src("tableau0", 0));
});

test("columns all in order play out to a win", () => {
  const state = position({
    tableau: [
      "K♠ Q♥ J♠ 10♥ 9♠ 8♥ 7♠ 6♥ 5♠ 4♥ 3♠ 2♥ A♠",
      "K♥ Q♠ J♥ 10♠ 9♥ 8♠ 7♥ 6♠ 5♥ 4♠ 3♥ 2♠ A♥",
      "K♣ Q♦ J♣ 10♦ 9♣ 8♦ 7♣ 6♦ 5♣ 4♦ 3♣ 2♦ A♣",
      "K♦ Q♣ J♦ 10♣ 9♦ 8♣ 7♦ 6♣ 5♦ 4♣ 3♦ 2♣ A♦",
    ],
  });
  assert.ok(F.read(F.encode(state)));
  for (const source of F.autoFinishSources(state)) F.moveToFoundation(state, source);
  assert.ok(F.isWon(state));
});

test("hints prefer progress and never suggest a move that changes nothing", () => {
  const state = position({ foundations: { "♥": 2 }, cells: ["9♣"], tableau: ["10♦", "K♠", "5♠ 3♥", "Q♥ J♣", ""] });
  const moves = F.candidateMoves(state);
  assert.deepEqual([moves[0].source, moves[0].target, moves[0].reason.idea], [top(state, 2), { type: "foundation" }, "unsafe-home"]);
  assert.deepEqual(moves[1].source, src("cell0", 0), "freeing a cell comes next");
  const pointless = moves.filter((m) => m.target.type === "tableau" && m.target.col === 4 && m.source.index === 0 && m.source.location.startsWith("tableau"));
  assert.deepEqual(pointless, [], "a whole column into an empty one changes nothing");
  assert.ok(!moves.some((m) => m.source.location.startsWith("cell") && m.target.type === "cell"));
});

test("hints are ranked for what they do, and a card someone may need waits behind freeing a card for home", () => {
  const idea = (state) => F.candidateMoves(state)[0].reason.idea;
  const mixed = position({ foundations: { "♥": 2 }, cells: ["9♣"], tableau: ["10♦", "K♠", "5♠ 3♥", "Q♥ J♣", ""] });
  const [home, cell] = F.candidateMoves(mixed);
  assert.deepEqual([home.reason.idea, cell.reason.idea], ["unsafe-home", "free-cell"]);
  assert.equal(idea(position({ tableau: ["A♠", "5♣ 9♦"] })), "safe-home");
  assert.equal(idea(position({ tableau: ["4♥", "5♠", "6♦", "7♣", "8♥", "9♠", "10♦", "J♣"] })), "empty-column");
  assert.equal(idea(position({ foundations: { "♦": 1 }, tableau: ["2♦ 9♠", "10♥", "J♣", "Q♦", "K♣", "3♠", "4♠", "5♠"] })), "free-for-home");
  assert.equal(idea(position({ tableau: ["7♦ 9♠", "10♥", "10♦", "Q♦", "Q♥", "3♠", "4♠", "5♠"] })), "uncover");

  // A card that may still be needed goes home only after freeing a card that surely can.
  const choice = position({ foundations: { "♥": 2, "♦": 1 }, tableau: ["3♥", "2♦ 9♠", "10♥", "J♣", "Q♦", "K♣", "4♠", "5♠"] });
  assert.equal(idea(choice), "free-for-home");
});

test("hints keep an empty column empty: a lone card uncovers into a free cell first, as the lesson says", () => {
  const tableau = ["7♦ 9♠", "", "J♦", "Q♦", "Q♥", "3♠", "4♠", "5♠"];
  const ranked = (state) => F.candidateMoves(state).filter((m) => m.source.location === "tableau0").map((m) => m.target.type);
  assert.deepEqual(ranked(position({ tableau })), ["cell", "tableau"], "the 9♠ goes to a free cell before the empty column");
  const full = F.candidateMoves(position({ cells: ["K♠", "K♥", "K♦", "K♣"], tableau }));
  assert.equal(full[0].reason.idea, "uncover", "with no free cell, the empty column is the way to uncover the 7♦");
  // A run can't go to a free cell, so it still uncovers into the empty column ahead of parking cards.
  const run = F.candidateMoves(position({ tableau: ["7♦ 10♥ 9♠", ...tableau.slice(1)] }));
  assert.deepEqual([run[0].source.index, run[0].target], [1, { type: "tableau", col: 1 }]);
});

test("the game is stuck only when the cells are full and nothing fits", () => {
  const tableau = ["A♥ 5♠", "5♣", "7♠", "7♣", "9♠", "9♣", "J♠", "J♣"];
  const full = position({ cells: ["K♠", "K♥", "K♦", "K♣"], tableau });
  assert.ok(F.isStuck(full));
  const oneFree = position({ cells: ["K♠", "K♥", "K♦"], tableau });
  assert.ok(!F.isStuck(oneFree));
  const best = F.candidateMoves(oneFree)[0];
  assert.deepEqual([best.source, best.target], [top(oneFree, 0), { type: "cell", index: 3 }], "parking the 5♠ frees the A♥");
  assert.equal(best.reason.idea, "cell-free-for-home");
});

test("a save round-trips, and damaged ones are refused", () => {
  const state = F.deal(seeded(3));
  F.moveToCell(state, top(state, 0), 2);
  const text = F.encode(state);
  assert.equal(F.encode(F.read(text)), text);
  assert.equal(F.read(text.replace(/^([^|]*)\|([^|]*)\|([^|]*)\|/, "$1|$2|$3$3|")), null, "two cards in one cell");
  const parts = text.split("|");
  parts[8] = parts[9][0] + parts[8].slice(1);
  assert.equal(F.read(parts.join("|")), null, "a card twice and another missing");
  const withAce = (foundation) => {
    const deal = F.deal(seeded(3));
    const pile = deal.tableau.find((cards) => cards.some((card) => card.id === "♥1"));
    deal.foundations[foundation].push(...pile.splice(pile.findIndex((card) => card.id === "♥1"), 1));
    return deal;
  };
  assert.ok(F.read(withAce(Cards.SUITS.indexOf("♥"))), "the ace of hearts starts the hearts foundation");
  assert.equal(F.read(withAce(Cards.SUITS.indexOf("♠"))), null, "but not the spades one");
  assert.equal(F.read("|||||||||||||"), null, "a Klondike-shaped save");
});
