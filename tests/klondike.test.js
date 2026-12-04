const test = require("node:test");
const assert = require("node:assert/strict");
const { Cards, Lessons, Klondike: K, position, seeded, names } = require("./helpers.js");

const src = (location, index) => ({ location, index });
const top = (state, col) => src("tableau" + col, state.tableau[col].length - 1);

test("a deal lays out seven columns and a 24-card stock", () => {
  const state = K.deal(seeded(1));
  assert.deepEqual(state.tableau.map((pile) => pile.length), [1, 2, 3, 4, 5, 6, 7]);
  state.tableau.forEach((pile) => pile.forEach((card, i) => assert.equal(card.faceUp, i === pile.length - 1)));
  assert.equal(state.stock.length, 24);
  assert.ok(state.stock.every((card) => !card.faceUp));
  assert.equal(state.waste.length, 0);
  assert.ok(K.read(K.encode(state)), "a fresh deal is a valid position");
});

test("the same seed deals the same cards, and a different seed does not", () => {
  assert.equal(K.encode(K.deal(seeded(42))), K.encode(K.deal(seeded(42))));
  assert.notEqual(K.encode(K.deal(seeded(42))), K.encode(K.deal(seeded(43))));
});

test("cards build down in alternating colours, and only a king fills an empty column", () => {
  const state = position({ waste: "9♥ 8♠", tableau: ["9♦", "9♣", "", "K♥", "Q♠"] });
  const waste = src("waste", 1); // 8♠
  assert.ok(K.canMoveToColumn(state, waste, 0), "black 8 on red 9");
  assert.ok(!K.canMoveToColumn(state, waste, 1), "not black on black");
  assert.ok(!K.canMoveToColumn(state, waste, 2), "only a king fills an empty column");
  assert.ok(K.canMoveToColumn(state, top(state, 3), 2), "a king may");
  assert.ok(!K.canMoveToColumn(state, src("waste", 0), 1), "only the top waste card can be played");
  assert.ok(!K.canMoveToColumn(state, top(state, 0), 0), "not onto its own column");
});

test("a built sequence moves together, but a broken one cannot be picked up", () => {
  const state = position({ tableau: [[1, "2♣ K♠ Q♥ J♣"], ""] });
  assert.ok(K.validSource(state, src("tableau0", 1)), "K♠ Q♥ J♣ is a sequence");
  assert.ok(K.canMoveToColumn(state, src("tableau0", 1), 1));
  assert.ok(!K.validSource(state, src("tableau0", 0)), "a face-down card can't be picked up");
  const broken = position({ tableau: ["K♠ Q♥ J♥"] });
  assert.ok(!K.validSource(broken, src("tableau0", 1)), "Q♥ J♥ is not alternating");
});

test("moving cards off a column turns over the card underneath", () => {
  const state = position({ tableau: [[1, "4♣ 8♥"], "9♠"] });
  const result = K.moveToColumn(state, top(state, 0), 1);
  assert.deepEqual(result.revealed, ["♣4"]);
  assert.ok(state.tableau[0][0].faceUp);
  assert.equal(names(state.tableau[1]), "9♠ 8♥");
});

test("foundations build up by suit from the ace", () => {
  const state = position({ waste: "2♥ A♥", foundations: { "♠": 3 }, tableau: ["4♠", "3♥"] });
  assert.ok(K.canMoveToFoundation(state, src("waste", 1)), "an ace starts a foundation");
  assert.ok(K.canMoveToFoundation(state, top(state, 0)), "4♠ follows 3♠");
  assert.ok(!K.canMoveToFoundation(state, top(state, 1)), "3♥ must wait for 2♥");
  const result = K.moveToFoundation(state, src("waste", 1));
  assert.equal(result.rank, 1);
  assert.equal(names(state.foundations[K.foundationIndex({ suit: "♥" })]), "A♥");
});

test("a card can come back down from a foundation", () => {
  const state = position({ foundations: { "♥": 7 }, tableau: ["8♣"] });
  const result = K.moveToColumn(state, src("foundation1", 6), 0);
  assert.ok(result.fromFoundation);
  assert.equal(names(state.tableau[0]), "8♣ 7♥");
});

test("Draw One and Draw Three deal from the stock, and recycling keeps the order", () => {
  const one = position({ stock: "A♠ 2♠ 3♠ 4♠" });
  assert.deepEqual(K.draw(one, 1).drawn, ["♠4"]);
  const three = position({ stock: "A♠ 2♠ 3♠ 4♠" });
  assert.deepEqual(K.draw(three, 3).drawn, ["♠4", "♠3", "♠2"]);
  assert.deepEqual(K.draw(three, 3).drawn, ["♠1"]);
  assert.equal(K.draw(three, 3).type, "recycle");
  assert.ok(three.stock.every((card) => !card.faceUp) && !three.waste.length);
  assert.deepEqual(K.draw(three, 3).drawn, ["♠4", "♠3", "♠2"], "the same cards come up again in the same order");
  assert.ok(!K.canDraw(position()), "nothing to draw or recycle");
});

test("one tap sends a card to the best spot", () => {
  const state = position({ waste: "A♦", foundations: {}, tableau: ["8♥", "10♠", "10♣", "", "9♥", "K♣", "7♣"] });
  assert.deepEqual(K.tapDestination(state, src("waste", 0)), { type: "foundation" });
  assert.deepEqual(K.tapDestination(state, top(state, 4)), { type: "choose", columns: [1, 2] }, "9♥ fits on either black 10");
  assert.deepEqual(K.tapDestination(state, top(state, 6)), { type: "tableau", col: 0 }, "7♣ has one home");
  assert.deepEqual(K.tapDestination(state, top(state, 5)), { type: "none" }, "a king heading its column stays put");
  assert.deepEqual(K.tapDestination(state, top(state, 0)), { type: "none" });
  assert.equal(K.tapDestination(state, src("tableau3", 0)), null, "an empty spot has nothing to move");
});

test("an all-face-up table with an empty stock finishes itself, left to right", () => {
  const state = position({
    foundations: { "♠": 11, "♥": 11, "♦": 12, "♣": 12 },
    tableau: ["K♠ Q♥", "K♥ Q♠", "K♦", "K♣"],
  });
  assert.ok(K.canAutoFinish(state));
  const order = [];
  for (const source of K.autoFinishSources(state)) order.push(names(K.moveToFoundation(state, source).cards));
  assert.deepEqual(order, ["Q♥", "Q♠", "K♦", "K♣", "K♠", "K♥"]);
  assert.ok(K.isWon(state));
  assert.ok(!K.canAutoFinish(position({ stock: "A♠", tableau: ["K♠"] })), "not while cards wait in the stock");
});

test("hints put turning over hidden cards first and never suggest a sideways shuffle", () => {
  const state = position({ tableau: [[1, "2♣ 8♥"], "9♠", "9♣ 8♦", "", "K♥"] });
  const moves = K.candidateMoves(state);
  assert.deepEqual(moves[0], {
    source: top(state, 0),
    target: { type: "tableau", col: 1 },
    priority: 81,
    reason: { idea: "reveal", hidden: 1, most: false, viaHome: false },
  });
  assert.ok(!moves.some((move) => move.source.location === "tableau2"), "8♦ onto 9♠ just swaps two equal spots");
  assert.ok(!moves.some((move) => move.source.location === "tableau4"), "a king heading a column gains nothing from an empty one");
});

test("of the cards that turn over a hidden one, the column hiding the most comes first", () => {
  const state = position({ tableau: [[1, "2♣ 8♥"], "9♠", [3, "3♣ 4♣ 5♣ 8♦"], "9♣"] });
  const [best] = K.candidateMoves(state);
  assert.equal(best.source.location, "tableau2");
  assert.deepEqual(best.reason, { idea: "reveal", hidden: 3, most: true, viaHome: false });
  const lastHidden = K.candidateMoves(position({ tableau: [[1, "2♣ 8♥"], "9♠"] }))[0];
  assert.deepEqual(lastHidden.reason, { idea: "reveal", hidden: 1, most: false, viaHome: false });
});

test("a card goes home first only when no card could still need it", () => {
  const ace = position({ tableau: ["A♠", [1, "2♣ 9♦"], "10♠"] });
  const [first] = K.candidateMoves(ace);
  assert.deepEqual([first.target.type, first.priority], ["foundation", 100]);
  assert.equal(first.reason.idea, "safe-home");

  // The 5♥ could go home, but both black 4s are still in play: turning over a card comes first.
  const early = position({ foundations: { "♥": 4 }, tableau: ["5♥", [2, "A♣ 2♣ 9♦"], "10♠"] });
  const moves = K.candidateMoves(early);
  assert.equal(moves[0].reason.idea, "reveal");
  const home = moves.find((m) => m.target.type === "foundation");
  assert.ok(home.priority < moves[0].priority);
  assert.equal(home.reason.idea, "unsafe-home");

  // Unless sending it home turns over a hidden card.
  const uncovering = position({ foundations: { "♥": 4 }, tableau: [[2, "A♣ 2♣ 5♥"]] });
  const [goes] = K.candidateMoves(uncovering);
  assert.deepEqual([goes.target.type, goes.reason.idea, goes.reason.viaHome], ["foundation", "reveal", true]);

  const safe = position({ foundations: { "♥": 4, "♠": 4, "♣": 4 }, tableau: ["5♥", [1, "2♦ 9♦"], "10♠"] });
  assert.equal(K.candidateMoves(safe)[0].reason.idea, "safe-home", "both black 4s are home, so nothing needs the 5♥");
});

test("emptying a column ranks high only when a king is waiting to fill it", () => {
  const withKing = position({ tableau: ["9♦", "10♠", [1, "2♣ K♥"]] });
  const empties = K.candidateMoves(withKing).find((m) => m.reason.idea === "empty-column");
  assert.equal(empties.priority, 45);
  assert.equal(empties.reason.king.id, "♥13");
  const noKing = position({ tableau: ["9♦", "10♠"] });
  const [lonely] = K.candidateMoves(noKing);
  assert.equal(lonely.priority, 20, "still offered, since it isn't a move that changes nothing");
  assert.deepEqual(lonely.reason, { idea: "empty-column", king: null });
});

test("every other kind of hint is ranked for what it does", () => {
  const cases = [
    [{ waste: "8♥", tableau: ["9♠"] }, "waste"],
    [{ waste: "K♦", tableau: ["", "5♠"] }, "king-to-empty"],
    [{ foundations: { "♣": 2 }, tableau: ["3♣ 8♦", "9♠"] }, "free-for-home"],
    [{ waste: "7♣", tableau: ["8♦ 6♠", "7♥"] }, "room-for-waste"],
  ];
  for (const [setup, idea] of cases) assert.equal(K.candidateMoves(position(setup))[0].reason.idea, idea);
});

test("Draw Three only brings every third card to the top of the waste", () => {
  // The last card listed is the top of the stock: the first draw shows 9♦ 9♠ 9♥ (9♥ on top),
  // the second 5♣ A♦ 6♣ (6♣ on top); turning the waste over repeats exactly the same cycle.
  const state = position({ stock: "6♣ A♦ 5♣ 9♥ 9♠ 9♦" });
  assert.deepEqual(names(K.reachableWasteCards(state, 3)).split(" ").sort(), ["6♣", "9♥"]);
  assert.equal(K.reachableWasteCards(state, 1).length, 6, "in Draw One every card comes up");
});

test("the game knows when no moves are left, counting what the stock can bring", () => {
  const blocked = { tableau: [[1, "A♥ 2♠"], [1, "A♠ 2♥"], "5♣", "5♠", "7♣", "7♠", "9♣"] };
  assert.ok(K.isStuck(position(blocked), 1));
  assert.ok(!K.isStuck(position({ ...blocked, stock: "A♦" }), 1), "the A♦ in the stock can still be played");
  // In Draw Three the A♦ sits where it never reaches the top of the waste.
  // Draws show 10♥ A♦ Q♦ (Q♦ on top), then J♦ 10♦ 3♦ (3♦ on top): neither fits anywhere.
  const buried = { ...blocked, stock: "3♦ 10♦ J♦ Q♦ A♦ 10♥" };
  assert.ok(K.isStuck(position(buried), 3));
  assert.ok(!K.isStuck(position(buried), 1));
  assert.ok(!K.isStuck(position({ foundations: { "♠": 13, "♥": 13, "♦": 13, "♣": 13 } }), 1), "a won game is not stuck");
});

test("a card borrowed back from a foundation is a way on, when it frees a hidden card", () => {
  // Nothing on the table moves and there's no stock, but the 6♥ can come down onto the 7♠ and take the 5♣,
  // which turns over the card beneath it.
  const table = { foundations: { "♥": 6, "♠": 3, "♦": 3, "♣": 3 }, tableau: [[2, "9♦ 8♣ 5♣"], [1, "K♣ 7♠"], "Q♦", "Q♥", "10♦", "10♥", "J♥"] };
  const state = position(table);
  assert.equal(K.candidateMoves(state).length, 0, "no move on the table helps");
  const borrows = K.borrowMoves(state);
  assert.equal(borrows.length, 1);
  assert.equal(borrows[0].source.location, "foundation" + K.foundationIndex({ suit: "♥", rank: 6 }));
  assert.equal(borrows[0].target.col, 1);
  assert.equal(borrows[0].reason.idea, "borrow");
  assert.ok(!K.isStuck(state, 1), "not stuck: the borrow frees a hidden card");
  // With nothing hidden under the 5♣, bringing the 6♥ down frees nothing, so that table is stuck.
  const nothingHidden = position({ ...table, tableau: ["5♣", ...table.tableau.slice(1)] });
  assert.deepEqual(K.borrowMoves(nothingHidden), []);
  assert.ok(K.isStuck(nothingHidden, 1));
});

// Hint's suggestions from a position, following them, until it suggests nothing (or `most` moves).
function followHint(state, drawCount, most = 10) {
  const { hints } = globalThis.Solitaire;
  const memory = { seen: new Set() };
  const said = [];
  for (let i = 0; i < most; i++) {
    memory.seen.add(K.encode(state));
    const move = hints.next(K, state, drawCount, memory);
    if (!move) break;
    said.push(move.draw ? "draw" : Lessons.nameMove(K, state, move));
    hints.apply(K, state, move, drawCount);
  }
  return said;
}

test("a borrow is a way on when a stock card can then come into play, and Hint follows it through", () => {
  // Nothing on the table moves and no stock card fits anywhere, but the 7♣ can come down onto the 8♥, and
  // then the 6♥ from the stock can go on it.
  const table = { stock: "5♦ 6♥", foundations: { "♣": 7, "♥": 3, "♠": 3, "♦": 3 }, tableau: ["8♥", "Q♦", "Q♥", "10♦", "10♥", "J♥", "9♦"] };
  const state = position(table);
  assert.equal(K.candidateMoves(state).length, 0);
  assert.ok(!K.stockCouldHelp(state, 1));
  assert.deepEqual(K.borrowMoves(state), [], "the borrow frees no hidden card");
  assert.ok(!K.isStuck(state, 1), "not stuck: the 6♥ can come out of the stock onto the 7♣");
  // Hint suggests the borrow, then a draw, then the 6♥: it doesn't send the 7♣ straight back home.
  assert.deepEqual(followHint(state, 1, 3), ["7♣ > 8♥", "draw", "6♥ > 7♣"]);
  // Without the 6♥, bringing the 7♣ down gets nothing into play.
  assert.ok(K.isStuck(position({ ...table, stock: "5♦" }), 1));
});

test("a way on can bring several cards down before one comes into play", () => {
  // The 3♠ is under the 4♠ in its foundation: the 4♠ comes down onto the 5♥, the 3♠ onto the 4♦, and then
  // the 2♥ can move onto it and turn over the card beneath.
  const state = position({ foundations: { "♠": 4, "♣": 2 }, tableau: ["5♥", "4♦", [1, "9♣ 2♥"]] });
  assert.equal(K.candidateMoves(state).length, 0);
  assert.ok(!K.isStuck(state, 1));
  assert.deepEqual(followHint(state, 1, 3), ["4♠ > 5♥", "3♠ > 4♦", "2♥ > 3♠"]);
  // A king waiting on hidden cards counts too: the 3♣ moves onto the borrowed 4♦, and the K♥ takes its column.
  const king = position({ foundations: { "♦": 4, "♣": 1 }, tableau: ["5♠", "3♣", [1, "9♣ K♥"], "Q♦", "Q♥", "10♦", "10♥"] });
  assert.equal(K.candidateMoves(king).length, 0);
  assert.deepEqual(followHint(king, 1, 3), ["4♦ > 5♠", "3♣ > 4♦", "K♥ > empty"]);
});

test("a card that isn't safe home is held back while a card that fits on it is out of sight", () => {
  // The 4♥ could go home. The 3♣ is home already; the 3♠ isn't on the table, so it may still come.
  const outOfSight = position({ stock: "3♠ A♦", foundations: { "♥": 3, "♣": 3, "♠": 2 }, tableau: ["5♠ 4♥", "9♦"] });
  const [home] = K.candidateMoves(outOfSight);
  assert.equal(home.reason.idea, "unsafe-home");
  assert.ok(home.reason.heldBack);
  assert.equal(home.priority, 5);
  assert.deepEqual(followHint(outOfSight, 1, 1), ["draw"], "Hint draws before sending the 4♥ home");
  assert.ok(!K.candidateMoves(outOfSight, { holdBack: false })[0].reason.heldBack, "the odds measure it with the rule off");
  // With the 3♠ face up on the table, nothing needs the 4♥ to come into play.
  const inSight = position({ stock: "A♦", foundations: { "♥": 3, "♣": 3, "♠": 1 }, tableau: ["5♠ 4♥", "9♦ 3♠"] });
  assert.equal(K.candidateMoves(inSight)[0].reason.heldBack, undefined);
  assert.deepEqual(followHint(inSight, 1, 1), ["4♥ > home"]);
});

test("Hint never goes back to a position the game has had", () => {
  // Moving the 3♦ onto the 4♣ frees the 4♠ for home, and moving it back frees the 4♣: without a memory of
  // positions, Hint would swap it between them for ever.
  const state = position({ foundations: { "♠": 3, "♣": 3, "♥": 1, "♦": 1 }, tableau: ["4♠ 3♦", "4♣"] });
  assert.deepEqual(followHint(state, 1, 2), ["3♦ > 4♣", "4♠ > home"]);
});

test("saves round-trip, and damaged saves are refused", () => {
  const state = K.deal(seeded(7));
  K.draw(state, 3);
  const text = K.encode(state);
  assert.equal(K.encode(K.read(text)), text);
  const parts = text.split("|");
  assert.equal(K.read(parts.slice(1).join("|")), null, "wrong number of piles");
  assert.equal(K.read(text.replace(text[0], "?")), null, "unknown card code");
  assert.equal(K.read(parts[0].slice(1) + "|" + parts.slice(1).join("|")), null, "a card missing");
  assert.equal(K.read(parts[0] + parts[0][0] + "|" + parts.slice(1).join("|")), null, "a card twice");
  assert.equal(K.read({ stock: [] }), null);
  assert.equal(K.read("not a save"), null);
});

test("saves from earlier versions load, with foundations put back in suit order", () => {
  // Earlier versions saved card objects, and could file any suit's ace in any foundation slot.
  const rest = Cards.shuffledDeck(seeded(3)).filter((card) => !(card.rank === 1 && (card.suit === "♣" || card.suit === "♥")));
  const legacy = {
    stock: rest,
    waste: [],
    foundations: [[Cards.makeCard("♣", 1, true)], [], [Cards.makeCard("♥", 1, true)], []],
    tableau: [[], [], [], [], [], [], []],
  };
  const restored = K.read(legacy);
  assert.ok(restored, "the object format of earlier versions is accepted");
  assert.equal(restored.foundations[K.foundationIndex({ suit: "♣" })][0].id, "♣1");
  assert.equal(restored.foundations[K.foundationIndex({ suit: "♥" })][0].id, "♥1");
  assert.equal(restored.foundations[K.foundationIndex({ suit: "♠" })].length, 0);
});

test("a face-up card can't sit under a face-down one in a saved column", () => {
  const state = K.deal(seeded(5));
  state.tableau[3][1].faceUp = true; // face up in the middle of hidden cards
  assert.equal(K.read(JSON.parse(JSON.stringify(state))), null);
});

test("refusals explain what the card needs", () => {
  const state = position({ waste: "8♠", tableau: ["9♠", "", "K♣"], foundations: { "♥": 2 } });
  assert.equal(K.describe.columnRejection(state, src("waste", 0), 0), "The 8 of spades goes on a red 9.");
  assert.equal(K.describe.columnRejection(state, src("waste", 0), 1), "Only a king can go in an empty column.");
  assert.equal(K.describe.columnRejection(state, top(state, 2), 0), "A king can only go in an empty column.");
  assert.equal(K.describe.foundationRejection(state, src("waste", 0)), "The spades foundation starts with the ace.");
  const hearts = position({ waste: "5♥", foundations: { "♥": 2 } });
  assert.equal(K.describe.foundationRejection(hearts, src("waste", 0)), "The hearts foundation needs the 3 next.");
});

test("every card has its own one-letter code", () => {
  const deck = Cards.shuffledDeck(seeded(9));
  const codesSeen = new Set(deck.map(Cards.encodeCard));
  assert.equal(codesSeen.size, 52);
  for (const card of deck) assert.deepEqual(Cards.decodeCard(Cards.encodeCard(card), true), { ...card, faceUp: true });
});

test("a numbered deal is the same on every run, and pinned so saved deal numbers keep meaning the same cards", () => {
  const deal = (n) => K.encode(K.deal(Cards.seededRandom(n)));
  assert.equal(deal(1), deal(1));
  assert.notEqual(deal(1), deal(2));
  // If this changes, every deal number players have seen or shared now means different cards.
  assert.equal(names(K.deal(Cards.seededRandom(1)).tableau.map((pile) => pile[pile.length - 1])), "7♦ A♦ A♥ 4♣ 10♠ Q♦ 5♦");
});
