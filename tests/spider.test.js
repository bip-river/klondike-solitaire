// Spider's rules (js/games/spider.js): two packs in one, two or four suits; columns built down in any suit,
// moved in one; finished runs sent home; a stock that deals a row whenever asked; Hint's ranking and the lines
// it follows; "no moves left"; and saves that tell twins apart.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Cards, Spider: S, spiderPosition, names } = require("./helpers");
require("../js/core/stats.js");

const Hints = globalThis.Solitaire.hints;
const from = (col, index) => ({ location: "tableau" + col, index });
const RUN = "K♠ Q♠ J♠ 10♠ 9♠ 8♠ 7♠ 6♠ 5♠ 4♠ 3♠ 2♠ A♠";
const counts = (cards) => {
  const seen = {};
  for (const card of cards) seen[card.suit + card.rank] = (seen[card.suit + card.rank] || 0) + 1;
  return seen;
};
const all = (state) => [...state.stock, ...state.foundations.flat(), ...state.tableau.flat()];
// The columns given and the rest filled with an ace of clubs each, which nothing goes on and which goes nowhere
// (while no 2 lies on top), so that no column is empty unless the test says so.
const full = (tableau) => [...tableau, ...Array(10 - tableau.length).fill("A♣")];

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

test("a deal: ten columns of six and five with one card face up each, and a stock of fifty", () => {
  for (const suits of [1, 2, 4]) {
    const state = S.numbered(11, suits);
    assert.deepEqual(state.tableau.map((pile) => pile.length), [6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
    for (const pile of state.tableau) assert.deepEqual(pile.map((card) => card.faceUp), [...Array(pile.length - 1).fill(false), true]);
    assert.equal(state.stock.length, 50);
    assert.ok(state.stock.every((card) => !card.faceUp));
    assert.deepEqual(state.foundations, [[], [], [], [], [], [], [], []]);
    assert.equal(new Set(all(state).map((card) => card.id)).size, 104, "104 cards, each with its own id");
    assert.equal(S.isWon(state), false);
  }
});

test("the suits: four as two packs are, two with every card a spade or a heart, one with every card a spade", () => {
  const four = counts(all(S.numbered(3, 4)));
  assert.equal(Object.keys(four).length, 52);
  assert.ok(Object.values(four).every((n) => n === 2), "two of each card");
  const two = counts(all(S.numbered(3, 2)));
  assert.deepEqual(new Set(Object.keys(two).map((key) => key[0])), new Set(["♠", "♥"]));
  assert.ok(Object.values(two).every((n) => n === 4), "four of each");
  const one = counts(all(S.numbered(3, 1)));
  assert.deepEqual(new Set(Object.keys(one).map((key) => key[0])), new Set(["♠"]));
  assert.ok(Object.values(one).every((n) => n === 8), "eight of each");
  assert.equal(S.encode(S.numbered(3)), S.encode(S.numbered(3, 1)), "one suit unless told");
  assert.equal(S.encode(S.numbered(3, 3)), S.encode(S.numbered(3, 1)), "and for a number of suits there isn't");
});

test("deal number N has the same ranks in the same places in every version, black as spades and red as hearts in two suits", () => {
  const places = (state) => [state.stock, ...state.tableau].map((pile) => pile.map((card) => card.rank + (card.faceUp ? "u" : "d")).join(","));
  const four = S.numbered(617, 4);
  const two = S.numbered(617, 2);
  assert.deepEqual(places(two), places(four));
  assert.deepEqual(places(S.numbered(617, 1)), places(four));
  const piles = (state) => [state.stock, ...state.tableau];
  piles(four).forEach((pile, p) =>
    pile.forEach((card, i) => assert.equal(piles(two)[p][i].suit, Cards.cardColor(card) === "black" ? "♠" : "♥")),
  );
  assert.notDeepEqual(places(S.numbered(618, 4)), places(four));
});

// ---------------------------------------------------------------------------
// Where cards may go
// ---------------------------------------------------------------------------

test("a column builds down on any suit, and any card starts an empty column", () => {
  const state = spiderPosition({ tableau: ["9♥", "8♠", "8♥", "10♠ 5♦", ""] });
  assert.ok(S.canMoveToColumn(state, from(1, 0), 0), "any 8 on any 9");
  assert.ok(S.canMoveToColumn(state, from(2, 0), 0));
  assert.ok(!S.canMoveToColumn(state, from(0, 0), 1), "not upward");
  assert.ok(!S.canMoveToColumn(state, from(3, 1), 0), "not a 5 on a 9");
  assert.ok(!S.canMoveToColumn(state, from(1, 0), 1), "not onto its own column");
  assert.ok(S.canMoveToColumn(state, from(3, 1), 4), "any card into an empty column");
  assert.ok(S.canMoveToColumn(state, from(0, 0), 4));
  assert.ok(!S.canMoveToColumn(state, from(0, 0), 10) && !S.canMoveToColumn(state, from(0, 0), -1));
});

test("only cards in one suit and in order move together", () => {
  const state = spiderPosition({ tableau: [[1, "4♦ 9♠ 8♠ 7♠"], "9♥ 8♠ 7♠", "9♠ 8♥ 6♥", "10♥", ""] });
  assert.ok(S.validSource(state, from(0, 1)), "9, 8, 7 of spades");
  assert.ok(S.validSource(state, from(0, 2)) && S.validSource(state, from(0, 3)), "and any part of it from the top");
  assert.ok(!S.validSource(state, from(0, 0)), "not a face-down card");
  assert.ok(!S.validSource(state, from(1, 0)), "the 9 of hearts has spades on it");
  assert.ok(S.validSource(state, from(1, 1)), "the spades on it move without it");
  assert.ok(!S.validSource(state, from(2, 1)), "the 8 of hearts has a 6 on it: not in order");
  assert.ok(S.validSource(state, from(2, 2)));
  assert.ok(S.canMoveToColumn(state, from(0, 1), 3), "the run goes onto a 10 of another suit");
  assert.ok(S.canMoveToColumn(state, from(0, 1), 4), "or into an empty column");
  assert.ok(!S.canMoveToColumn(state, from(1, 0), 3), "cards of mixed suits don't move together");
  assert.ok(!S.validSource(state, from(0, 4)) && !S.validSource(state, from(0, -1)) && !S.validSource(state, { location: "stock", index: 0 }) && !S.validSource(state, null));
});

test("a move takes the cards on top with it and turns over the hidden card it uncovers", () => {
  const state = spiderPosition({ tableau: [[1, "4♥ 9♠ 8♠"], "10♥"] });
  const result = S.moveToColumn(state, from(0, 1), 1);
  assert.equal(names(state.tableau[1]), "10♥ 9♠ 8♠");
  assert.equal(names(result.cards), "9♠ 8♠");
  assert.deepEqual(result.revealed, [state.tableau[0][0].id]);
  assert.equal(state.tableau[0][0].faceUp, true);
  assert.deepEqual(S.moveToColumn(state, from(1, 2), 0).revealed, [], "nothing to turn over under a face-up card");
});

// ---------------------------------------------------------------------------
// Finished runs
// ---------------------------------------------------------------------------

test("a run from king down to ace in one suit is finished, and goes to the next empty foundation with the king on top", () => {
  const state = spiderPosition({ foundations: ["♠"], tableau: [[1, "3♥ " + RUN], "5♥"] });
  assert.ok(S.canAutoFinish(state));
  assert.deepEqual(S.autoFinishSources(state).next().value, from(0, 1), "asked for one at a time, each sent before the next");
  assert.ok(S.canMoveToFoundation(state, from(0, 1)));
  assert.equal(S.foundationIndex(state.tableau[0][1], state), 1, "the first foundation holds a run already");
  assert.deepEqual(S.tapDestination(state, from(0, 1)), { type: "foundation" });
  const hidden = state.tableau[0][0].id;
  const result = S.moveToFoundation(state, from(0, 1));
  assert.equal(names(state.foundations[1]), "A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠");
  assert.equal(names(result.cards), names(state.foundations[1]), "the cards in the order they land, ace first");
  assert.equal(result.rank, 13);
  assert.deepEqual(result.revealed, [hidden], "the card under the run turns over");
  assert.equal(names(state.tableau[0]), "3♥");
  assert.ok(!S.canAutoFinish(state));
});

test("the table sends each finished run home, one after another", () => {
  const state = spiderPosition({ tableau: [RUN, "", RUN.replace(/♠/g, "♥")] });
  for (const source of S.autoFinishSources(state)) S.moveToFoundation(state, source);
  assert.deepEqual(state.foundations.map((pile) => (pile.length ? pile[0].suit + pile.length : "")), ["♠13", "♥13", "", "", "", "", "", ""]);
  assert.ok(state.tableau.every((pile) => !pile.length));
});

test("taking any card of a finished run sends the whole run home", () => {
  const state = spiderPosition({ tableau: [[1, "3♥ 9♥ " + RUN], "5♥"] });
  assert.ok(S.canMoveToFoundation(state, from(0, 8)), "the 7 in the middle of it");
  assert.ok(S.canMoveToFoundation(state, from(0, 14)), "its ace");
  assert.deepEqual(S.tapDestination(state, from(0, 8)), { type: "foundation" }, "a tap sends it home; it doesn't break the run");
  const result = S.moveToFoundation(state, from(0, 8));
  assert.equal(names(result.cards), "A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠");
  assert.equal(names(state.foundations[0]), names(result.cards));
  assert.equal(names(state.tableau[0]), "3♥ 9♥");
  assert.deepEqual(result.revealed, []);
});

test("nothing but a finished run goes to a foundation, and it stays there", () => {
  const short = spiderPosition({ tableau: [RUN.replace(/ A♠$/, ""), "A♠", RUN.replace("7♠", "7♥")] });
  assert.ok(!S.canAutoFinish(short));
  assert.ok(!S.canMoveToFoundation(short, from(0, 0)), "twelve cards aren't a run");
  assert.ok(!S.canMoveToFoundation(short, from(1, 0)), "nor is an ace alone");
  assert.ok(!S.canMoveToFoundation(short, from(2, 0)), "nor thirteen in two suits");
  assert.equal(S.canPlaceOnFoundation(short, short.tableau[1][0]), false);
  const built = spiderPosition({ tableau: ["9♥ " + RUN] });
  assert.ok(!S.canMoveToFoundation(built, from(0, 0)), "only the run itself, not what it lies on");
  assert.ok(S.canMoveToFoundation(built, from(0, 1)));
  const home = spiderPosition({ foundations: ["♠"], tableau: ["", "A♥"] });
  assert.ok(!S.validSource(home, { location: "foundation0", index: 12 }));
  assert.ok(!S.canMoveToColumn(home, { location: "foundation0", index: 12 }, 0));
});

test("the game is won when all eight runs are home", () => {
  assert.equal(S.isWon(spiderPosition({ foundations: ["♠", "♠", "♠", "♠", "♥", "♥", "♥"] })), false);
  assert.equal(S.isWon(spiderPosition({ foundations: ["♠", "♠", "♠", "♠", "♥", "♥", "♥", "♥"] })), true);
});

// ---------------------------------------------------------------------------
// The stock
// ---------------------------------------------------------------------------

test("the stock deals a card face up to each column, from the left", () => {
  const state = S.numbered(42, 2);
  const top = state.stock.slice(-10).reverse().map((card) => card.id);
  const result = S.draw(state, 2);
  assert.equal(result.type, "draw");
  assert.deepEqual(result.drawn, top);
  assert.deepEqual(state.tableau.map((pile) => pile[pile.length - 1].id), top);
  assert.ok(state.tableau.every((pile) => pile[pile.length - 1].faceUp));
  assert.equal(state.stock.length, 40);
  for (let i = 0; i < 4; i++) S.draw(state, 2);
  assert.equal(state.stock.length, 0);
  assert.equal(S.canDraw(state), false);
  assert.deepEqual(S.draw(state, 2).drawn, [], "nothing left to deal");
});

test("the stock deals whenever it has cards, even with an empty column", () => {
  const state = spiderPosition({ stock: "A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠", tableau: ["K♥", "", "Q♥"] });
  assert.ok(S.canDraw(state));
  S.draw(state, 1);
  assert.deepEqual(state.tableau.map((pile) => pile.length), [2, 1, 2, 1, 1, 1, 1, 1, 1, 1]);
  assert.equal(names(state.tableau[1]), "9♠", "the empty column gets its card like the rest");
});

test("a dealt card can finish a run", () => {
  const state = spiderPosition({ stock: "2♥ 3♥ 4♥ 5♥ 6♥ 7♥ 8♥ 9♥ 10♥ A♠", tableau: [RUN.replace(/ A♠$/, "")] });
  assert.ok(!S.canAutoFinish(state));
  S.draw(state, 1);
  assert.ok(S.canAutoFinish(state));
});

// ---------------------------------------------------------------------------
// One tap
// ---------------------------------------------------------------------------

test("a tap sends a card where it joins its own suit, the longest run first", () => {
  const state = spiderPosition({ tableau: ["9♠ 8♥", "9♥", "10♠ 9♠", "3♦", ""] });
  assert.deepEqual(S.tapDestination(state, from(0, 1)), { type: "tableau", col: 1 }, "the 8 of hearts to the 9 of hearts, not the 9 of spades");
  const spades = spiderPosition({ tableau: ["4♥ 8♠", "9♠", "10♠ 9♠", "9♥"] });
  assert.deepEqual(S.tapDestination(spades, from(0, 1)), { type: "tableau", col: 2 }, "the 9 that already has its 10");
});

test("a tap asks which, when two columns are as good as each other", () => {
  const twins = spiderPosition({ tableau: ["4♥ 8♠", "9♠", "9♠", "9♥"] });
  assert.deepEqual(S.tapDestination(twins, from(0, 1)), { type: "choose", columns: [1, 2] });
  const others = spiderPosition({ tableau: ["4♥ 8♠", "9♦", "9♥"] });
  assert.deepEqual(S.tapDestination(others, from(0, 1)), { type: "choose", columns: [1, 2] }, "two other suits");
});

test("a tap uses an empty column only when no card takes it, and never for a column's only cards", () => {
  const state = spiderPosition({ tableau: ["4♥ 8♠", "9♦", ""] });
  assert.deepEqual(S.tapDestination(state, from(0, 1)), { type: "tableau", col: 1 });
  const alone = spiderPosition({ tableau: ["4♥ 8♠", "K♦", ""] });
  assert.deepEqual(S.tapDestination(alone, from(0, 1)), { type: "tableau", col: 2 });
  assert.deepEqual(S.tapDestination(alone, from(1, 0)), { type: "none" }, "a king alone in its column stays");
  assert.deepEqual(S.tapDestination(spiderPosition({ tableau: full(["4♥ 8♠", "K♦"]) }), from(0, 1)), { type: "none" }, "no 9 and no empty column");
  assert.equal(S.tapDestination(alone, from(2, 0)), null, "nothing there to move");
});

// ---------------------------------------------------------------------------
// Hint
// ---------------------------------------------------------------------------

const ideas = (state) => S.candidateMoves(state).map((move) => `${move.reason.idea} ${move.source.location}>${move.target.type === "foundation" ? "home" : move.target.col}`);
const steps = (line) => line.map((move) => `${move.source.location}[${move.source.index}]>${move.target.col}`);

test("Hint ranks moves by where they lead: a finished run, then a hidden card turned over, then cards in better order", () => {
  const state = spiderPosition({
    tableau: [RUN.replace(/ A♠$/, ""), "5♥ A♠", [1, "2♦ 7♥"], "8♥", "8♦ 4♣", "4♠", "5♠", "K♦ 3♥", "9♣ 4♥"],
  });
  assert.equal(ideas(state)[0], "finish tableau1>0");
  const moves = S.candidateMoves(state);
  assert.deepEqual([...new Set(moves.map((move) => move.reason.idea))], ["finish", "reveal", "tidy"]);
  for (let i = 1; i < moves.length; i++) assert.ok(moves[i - 1].priority >= moves[i].priority);
});

test("Hint turns over a hidden card where the fewest are left, and onto its own suit before another", () => {
  const fewest = spiderPosition({ tableau: [[3, "2♦ 2♦ 2♦ 7♥"], [1, "2♦ 7♥"], "8♥", "8♥"] });
  assert.equal(ideas(fewest)[0].split(" ")[1].split(">")[0], "tableau1");
  const suited = spiderPosition({ tableau: [[1, "2♦ 7♥"], "8♠", "8♥"] });
  assert.equal(ideas(suited)[0], "reveal tableau0>2");
});

test("Hint suggests no move that only shuffles: a card to another suit, or a column's only cards to an empty column", () => {
  const state = spiderPosition({ tableau: ["9♠ 8♠", "9♥", "K♦", ""] });
  assert.deepEqual(ideas(state), [], "the 8 of spades is on its own suit already; the king is alone");
  const twins = spiderPosition({ tableau: ["9♠ 8♠", "10♠ 9♠"] });
  assert.deepEqual(ideas(twins), ["tidy tableau0>1"], "from one 9 of spades to the one with its 10: a longer run");
  assert.deepEqual(ideas(spiderPosition({ tableau: ["10♠ 9♠ 8♠", "9♠"] })), [], "but not to a shorter run");
});

test("Hint offers only the first of the empty columns, and a waiting finished run before anything else", () => {
  const state = spiderPosition({ tableau: [[1, "2♦ 7♥"], "", ""] });
  assert.deepEqual(ideas(state), ["reveal tableau0>1"]);
  assert.deepEqual(ideas(spiderPosition({ tableau: ["9♥ " + RUN] })), ["run-home tableau0>home"]);
  assert.deepEqual(ideas(spiderPosition({ tableau: ["9♥ " + RUN, [1, "2♦ 7♥"], "8♥"] })), ["run-home tableau0>home"], "the run goes first");
});

test("every move Hint ranks can be made, and so can each move of the line it starts", () => {
  for (const suits of [1, 2, 4]) {
    const state = S.numbered(8, suits);
    for (let turn = 0; turn < 3; turn++) {
      const moves = S.candidateMoves(state);
      assert.ok(moves.length > 0);
      for (const move of moves) {
        assert.ok(move.priority > 0 && move.reason.idea);
        assert.deepEqual([move.line[0].source, move.line[0].target], [move.source, move.target], "the line starts with the move");
        assert.equal(move.reason.ahead, move.line.length);
        const after = JSON.parse(JSON.stringify(state));
        for (const step of move.line) {
          assert.ok(S.validSource(after, step.source) && S.canMoveToColumn(after, step.source, step.target.col));
          S.moveToColumn(after, step.source, step.target.col);
        }
      }
      S.draw(state, suits);
    }
  }
});

test("Hint sees a few moves that together turn over a hidden card", () => {
  // The 7 of hearts can't move while the 6 of spades lies on it; the 6 has a 7 of diamonds to go to.
  const state = spiderPosition({ tableau: full([[1, "2♦ 7♥ 6♠"], "8♥", "K♣ 7♦"]) });
  const best = S.candidateMoves(state)[0];
  assert.deepEqual(steps(best.line), ["tableau0[2]>2", "tableau0[1]>1"]);
  assert.deepEqual(best.reason, { idea: "reveal", ahead: 2 });
  assert.deepEqual(best.line.map((move) => move.reason.idea), ["make-way", "reveal"]);
  for (const move of best.line) S.moveToColumn(state, move.source, move.target.col);
  assert.equal(state.tableau[0][0].faceUp, true);
});

test("Hint sees a few moves that together join cards in suit", () => {
  // The 6 of hearts moves off the 7 of spades, and the 6 of spades can then join it.
  const state = spiderPosition({ tableau: full(["7♠ 6♥", "7♦", "9♦ 6♠"]) });
  const best = S.candidateMoves(state)[0];
  assert.deepEqual(steps(best.line), ["tableau0[1]>1", "tableau2[1]>0"]);
  assert.deepEqual(best.reason, { idea: "tidy", ahead: 2 });
});

test("a line of Hint's stops at a finished run, and counts a column emptied", () => {
  // The 2 of spades goes on its 3, then the ace on the 2: the run is finished, and leaves the table.
  const state = spiderPosition({ tableau: full([RUN.replace(/ 2♠ A♠$/, ""), "5♥ 2♠", "6♦ A♠", [1, "2♦ 9♥"]]) });
  const best = S.candidateMoves(state)[0];
  assert.deepEqual(steps(best.line), ["tableau1[1]>0", "tableau2[1]>0"]);
  assert.deepEqual(best.reason, { idea: "finish", ahead: 2 });
  for (const move of best.line) S.moveToColumn(state, move.source, move.target.col);
  assert.ok(S.canAutoFinish(state));
  // The 8 of hearts joins its 9 and leaves its column empty.
  assert.deepEqual(ideas(spiderPosition({ tableau: full(["8♥", "9♥"]) })), ["empty-column tableau0>1"]);
});

test("looking for anything at all: moves that turn over a card or finish a run, however many, and never through a position to avoid", () => {
  const state = spiderPosition({ tableau: full([[1, "2♦ 7♥ 6♠"], "8♥", "K♣ 7♦"]) });
  const line = S.lookAhead(state).line;
  assert.deepEqual(steps(line), ["tableau0[2]>2", "tableau0[1]>1"]);
  assert.equal(line[1].reason.idea, "reveal");
  const after = JSON.parse(JSON.stringify(state));
  S.moveToColumn(after, line[0].source, line[0].target.col);
  assert.equal(S.lookAhead(state, { avoid: new Set([S.encode(after)]) }).line, null, "the only way there is barred");
  // Cards joined in suit aren't what it looks for.
  assert.equal(S.lookAhead(spiderPosition({ tableau: full(["7♠ 6♥", "7♦", "9♦ 6♠"]) })).line, null);
  // Hint turns to it only once the stock is empty: while there are cards to deal, the stock comes first.
  assert.deepEqual(steps(S.escapeLine(state, 2)), steps(line));
  assert.equal(S.escapeLine(after, 2, new Set([S.encode(state)])).length, 1);
  assert.equal(S.escapeLine({ ...state, stock: spiderPosition({ stock: "A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥" }).stock }, 2), null);
});

test("Hint tries a few moves together before the stock, then the stock, and follows a line through", () => {
  const state = spiderPosition({ stock: "A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥", tableau: full([[1, "2♦ 7♥ 6♠"], "8♥", "K♣ 7♦"]) });
  const memory = { seen: new Set([S.encode(state)]) };
  const first = Hints.next(S, state, 2, memory);
  assert.deepEqual([first.source, first.target.col], [from(0, 2), 2]);
  Hints.apply(S, state, first, 2);
  memory.seen.add(S.encode(state));
  const second = Hints.next(S, state, 2, memory);
  assert.deepEqual([second.source, second.target.col, second.reason.idea], [from(0, 1), 1, "reveal"]);
  // Where nothing on the table helps, the stock.
  const dull = spiderPosition({ stock: "A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥", tableau: ["K♠", "K♥"] });
  assert.deepEqual(Hints.next(S, dull, 2, { seen: new Set() }), { draw: true });
  assert.ok(S.stockCouldHelp(dull, 2) && !S.stockCouldHelp(spiderPosition({ tableau: ["K♠"] }), 2));
});

// Press Hint and make the move it shows until the game is won or Hint has nothing: every move must be one the
// rules allow. With `home` false, finished runs wait for Hint to send them.
function followHint(number, suits, { home = true } = {}) {
  const state = S.numbered(number, suits);
  const memory = { seen: new Set([S.encode(state)]) };
  const made = { moves: 0, deals: 0, sent: 0, inLine: 0 };
  for (let turn = 0; turn < 1000 && !S.isWon(state); turn++) {
    const move = Hints.next(S, state, suits, memory);
    if (!move) break;
    if (move.draw) assert.ok(S.canDraw(state, suits), `deal ${number}: a row can be dealt`);
    else if (move.target.type === "foundation") assert.ok(S.canMoveToFoundation(state, move.source), `deal ${number}: the run can go home`);
    else assert.ok(S.canMoveToColumn(state, move.source, move.target.col), `deal ${number}, turn ${turn}: ${JSON.stringify(move.source)} to column ${move.target.col}`);
    made[move.draw ? "deals" : move.target.type === "foundation" ? "sent" : "moves"]++;
    if (memory.line) made.inLine++;
    Hints.apply(S, state, move, suits);
    if (home) for (const source of S.autoFinishSources(state)) S.moveToFoundation(state, source);
    assert.ok(!memory.seen.has(S.encode(state)), `deal ${number}, turn ${turn}: never back to a position the game has had`);
    memory.seen.add(S.encode(state));
    assert.equal(all(state).length, 104);
  }
  return { won: S.isWon(state), ...made };
}

test("following Hint wins a one-suit deal, and a two-suit one", () => {
  const one = followHint(2, 1);
  assert.ok(one.won, `one suit: ${JSON.stringify(one)}`);
  assert.equal(one.deals, 5);
  assert.ok(one.inLine > 0, "some of its moves were the later moves of a line");
  assert.ok(followHint(3, 2).won);
});

test("every move Hint makes through a whole game is one the rules allow, won or not, in each number of suits", () => {
  for (const suits of [1, 2, 4]) {
    for (const number of [1, 4, 6]) followHint(number, suits);
  }
});

test("with runs left for the player to send home, Hint sends each as soon as it is finished", () => {
  const game = followHint(2, 1, { home: false });
  assert.ok(game.won);
  assert.equal(game.sent, 8);
});

// ---------------------------------------------------------------------------
// No moves left
// ---------------------------------------------------------------------------

test("the game isn't stuck while the stock has cards, or a finished run waits to be sent home", () => {
  assert.equal(S.isStuck(spiderPosition({ stock: "A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥ A♥", tableau: ["K♠", "K♥"] }), 2), false);
  assert.equal(S.isStuck(spiderPosition({ tableau: [RUN, "K♥"] }), 2), false);
  assert.equal(S.isStuck(spiderPosition({ foundations: ["♠", "♠", "♠", "♠", "♥", "♥", "♥", "♥"] }), 2), false, "nor when it is won");
});

test("the game is stuck when the stock is empty and no moves turn over a hidden card or finish a run", () => {
  assert.equal(S.isStuck(spiderPosition({ tableau: full([[1, "2♦ K♠"], [1, "3♦ K♥"]]) }), 2), true, "two kings with nowhere to go");
  // Cards can still be moved about, but it leads nowhere.
  const idle = spiderPosition({ tableau: full([[1, "2♦ K♠"], "K♥ 5♠", "Q♣ 6♥", "Q♣ 6♦"]) });
  assert.ok(S.canMoveToColumn(idle, from(1, 1), 2));
  assert.equal(S.isStuck(idle, 2), true);
  assert.equal(S.isStuck(spiderPosition({ tableau: full([[1, "2♦ 7♥ 6♠"], "8♥", "K♣ 7♦"]) }), 2), false, "two moves turn a card over");
  assert.equal(S.isStuck(spiderPosition({ tableau: full([[1, "2♦ K♠"], ""]) }), 2), false, "an empty column takes the king");
  assert.equal(S.isStuck(spiderPosition({ tableau: full([RUN.replace(/ A♠$/, ""), "5♥ A♠"]) }), 1), false, "a run can be finished");
});

test("stuck is said only when every position was looked at", () => {
  // Plenty of moves and nothing to gain: looked through to the end, it's stuck; cut short, the game goes on.
  const state = spiderPosition({ tableau: full(["K♥ 5♠", "Q♣ 6♥", "Q♣ 6♦", "K♦ 4♥", "J♣ 5♦", "J♣ 5♥", [1, "2♦ K♠"]]) });
  const whole = S.lookAhead(state);
  assert.deepEqual([whole.line, whole.complete], [null, true]);
  assert.equal(S.isStuck(state, 2), true);
  const cut = S.lookAhead(state, { most: 5 });
  assert.deepEqual([cut.line, cut.complete], [null, false]);
});

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

test("a position survives saving, twins and all", () => {
  for (const suits of [1, 2, 4]) {
    const state = S.numbered(77, suits);
    S.draw(state, suits);
    const move = S.candidateMoves(state)[0];
    if (move) S.moveToColumn(state, move.source, move.target.col);
    const saved = S.encode(state);
    assert.equal(S.encode(S.decode(saved)), saved);
    assert.deepEqual(S.read(saved), state, "each card comes back as itself: suit, rank, face and which twin");
    assert.equal(saved.split("|").length, 19, "the stock, eight foundations and ten columns");
  }
});

test("a finished run on a foundation survives saving", () => {
  const state = S.numbered(1, 1);
  const memory = { seen: new Set() };
  while (!state.foundations[0].length) {
    Hints.apply(S, state, Hints.next(S, state, 1, memory), 1);
    for (const source of S.autoFinishSources(state)) S.moveToFoundation(state, source);
    memory.seen.add(S.encode(state));
  }
  assert.deepEqual(S.read(S.encode(state)), state);
});

test("a save that isn't a whole, legal Spider position is refused", () => {
  const good = S.encode(S.numbered(5, 2));
  assert.ok(S.read(good));
  const parts = good.split("|");
  const swap = (i, text) => parts.map((part, at) => (at === i ? text : part)).join("|");
  assert.equal(S.read("not a game"), null);
  assert.equal(S.read(null), null);
  assert.equal(S.read(swap(0, parts[0].slice(2))), null, "a card missing");
  assert.equal(S.read(swap(0, parts[0].slice(0, 2) + parts[0].slice(0, 2) + parts[0].slice(4))), null, "the same card twice");
  assert.equal(S.read(swap(0, parts[0].replace(/\d/, "9"))), null, "no such twin");
  assert.equal(S.read(swap(0, parts[0].replace(/\d/, "7"))), null, "a twin two suits don't have");
  assert.equal(S.read(parts.slice(1).join("|")), null, "a pile missing");
  assert.equal(S.read(S.encode(S.numbered(5, 2)).replace(/[N-Za-z]/, "n")), null, "a third suit");
  // The stock is dealt in whole rows.
  const state = S.numbered(5, 2);
  state.tableau[0].push({ ...state.stock.pop(), faceUp: true });
  assert.equal(S.read(S.encode(state)), null, "a stock of forty-nine");
  // A foundation holds a finished run or nothing.
  const run = S.numbered(5, 1);
  run.foundations[0].push({ ...run.tableau[0].pop(), faceUp: true });
  assert.equal(S.read(S.encode(run)), null);
  // Face-down cards lie under the face-up ones.
  const turned = S.numbered(5, 1);
  turned.tableau[0][0].faceUp = true;
  assert.equal(S.read(turned), null, "a face-up card under face-down ones");
});

test("a column left with its top card face down can be turned over", () => {
  const state = S.numbered(5, 1);
  state.tableau[0].pop().faceUp = false;
  const top = state.tableau[0][state.tableau[0].length - 1];
  assert.ok(S.canTurnOver(state, 0) && !S.canTurnOver(state, 1));
  assert.deepEqual(S.turnOver(state, 0), { type: "turn", revealed: [top.id] });
  assert.equal(top.faceUp, true);
});

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

test("Spider words its stock, its suits and its refusals", () => {
  const state = S.numbered(5, 2);
  assert.equal(S.describe.stockLabel(state, 2), "Stock, 5 deals left. Deal a card to each column");
  for (let i = 0; i < 4; i++) S.draw(state, 2);
  assert.equal(S.describe.stockLabel(state, 2), "Stock, 1 deal left. Deal a card to each column");
  S.draw(state, 2);
  assert.equal(S.describe.stockLabel(state, 2), "Stock is empty");
  assert.equal(S.describe.newGame(2, { label: "#5" }), "New game dealt in two suits: deal #5. Tap the stock for a new row of cards.");
  assert.equal(S.describe.newGame(1, {}), "New game dealt in one suit. Tap the stock for a new row of cards.");
  assert.equal(S.describe.moved({ cards: [1, 2, 3] }), "3 cards moved.");
  assert.equal(S.describe.moved({ cards: [1] }), "Card moved.");
  const mixed = spiderPosition({ tableau: ["9♥ 8♠", "K♦", "10♣"] });
  assert.match(S.describe.noMove(mixed, from(0, 0)), /9 of hearts aren't in one suit and in order/);
  assert.match(S.describe.noMove(mixed, from(1, 0)), /^No move for the king of diamonds/);
  assert.equal(S.describe.columnRejection(mixed, from(0, 1), 1), "The 8 of spades goes on any 9, or in an empty column.");
  assert.equal(S.describe.columnRejection(mixed, from(1, 0), 2), "A king can only go in an empty column.");
  assert.match(S.describe.foundationRejection(mixed, from(0, 1)), /Only a finished run, king down to ace in one suit/);
  assert.match(S.describe.emptyFoundation(3), /finished run/);
});
