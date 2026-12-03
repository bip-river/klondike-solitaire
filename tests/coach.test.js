const test = require("node:test");
const assert = require("node:assert/strict");
const { Klondike: K, FreeCell: F, seeded } = require("./helpers.js");

// The Coach shows a hint's reason on its own in the status line, which holds about 80 characters on a narrow
// phone, so every reason has to fit even with the longest card names in it.
const longest = { rank: 12, suit: "♦", faceUp: true }; // the queen of diamonds
const state = { tableau: [], foundations: [[], [], [], []], stock: [], waste: [] };
const reasons = {
  klondike: [
    { idea: "safe-home", card: { rank: 1, suit: "♦" } },
    { idea: "safe-home", card: longest },
    { idea: "unsafe-home", card: longest },
    { idea: "reveal", hidden: 6, most: true },
    { idea: "reveal", hidden: 5, most: false },
    { idea: "reveal", hidden: 1 },
    { idea: "reveal", hidden: 3, viaHome: true },
    { idea: "waste" },
    { idea: "king-to-empty" },
    { idea: "empty-column", king: { rank: 13, suit: "♦" } },
    { idea: "empty-column" },
    { idea: "free-for-home", card: longest },
    { idea: "room-for-waste", card: longest },
  ],
  freecell: [
    { idea: "safe-home", card: longest },
    { idea: "unsafe-home", card: longest },
    { idea: "free-cell" },
    { idea: "cell-to-empty" },
    { idea: "empty-column" },
    { idea: "free-for-home", card: longest, toEmpty: false },
    { idea: "free-for-home", card: longest, toEmpty: true },
    { idea: "uncover", card: longest, toEmpty: false },
    { idea: "uncover", card: longest, toEmpty: true },
    { idea: "cell-empties-column" },
    { idea: "cell-free-for-home", card: longest },
    { idea: "cell-uncover", card: longest },
    { idea: "cell-split" },
  ],
};

test("every reason the Coach gives fits the status line on a narrow phone", () => {
  for (const [name, game] of [["klondike", K], ["freecell", F]]) {
    for (const reason of reasons[name]) {
      const why = game.describe.why(state, { reason });
      assert.ok(why && why.length <= 80, `${name} ${reason.idea}: "${why}" (${why.length})`);
      assert.match(why, /^[a-z].*\.$/, "a clause that reads after a colon, or on its own once capitalized");
    }
  }
  for (const stock of [[{ rank: 1, suit: "♠" }], []]) {
    const text = K.describe.stockWhy({ ...state, stock });
    assert.ok(text.length <= 80, `"${text}" (${text.length})`);
  }
  assert.equal(F.describe.stockWhy(state), "", "FreeCell has no stock");
});

test("hints met in real play always have words", () => {
  // Plays the hinted move (drawing when there is none) through many deals and asks for the words each time.
  const play = (game, s, move) => {
    if (move.target.type === "foundation") game.moveToFoundation(s, move.source);
    else if (move.target.type === "cell") game.moveToCell(s, move.source, move.target.index);
    else game.moveToColumn(s, move.source, move.target.col);
  };
  for (const [game, draws] of [[K, true], [F, false]]) {
    const ideas = new Set();
    for (let seed = 1; seed <= 60; seed++) {
      const s = game.deal(seeded(seed));
      for (let step = 0; step < 200 && !game.isWon(s); step++) {
        const [best] = game.candidateMoves(s);
        if (best) {
          ideas.add(best.reason.idea);
          const why = game.describe.why(s, best);
          assert.ok(why && why.length <= 80, `${best.reason.idea}: "${why}"`);
          play(game, s, best);
        } else if (draws && game.canDraw(s)) game.draw(s, 1);
        else break;
      }
    }
    assert.ok(ideas.size >= 5, `${game.id}: ${[...ideas].join(", ")}`);
  }
});

// ---------------------------------------------------------------------------
// Lessons from mistakes (js/core/coach.js): when a move that passed up a clearly better one is undone
// ---------------------------------------------------------------------------

const { Coach, position, freecellPosition } = require("./helpers.js");
const codeOf = (move) => Coach.encodeMove(move.source, move.target);

test("moves are written as short codes and read back", () => {
  for (const move of [
    { source: { location: "tableau3", index: 4 }, target: { type: "tableau", col: 5 } },
    { source: { location: "waste", index: 9 }, target: { type: "foundation" } },
    { source: { location: "cell2", index: 0 }, target: { type: "cell" } },
  ]) {
    assert.deepEqual(Coach.decodeMove(Coach.encodeMove(move.source, move.target)), move);
  }
  assert.equal(Coach.encodeMove(null, "draw"), "draw");
  for (const code of ["draw", "auto", "turn", "", null, 12, "tableau1:x>t2"]) assert.equal(Coach.decodeMove(code), null);
});

test("Klondike: a move that opened nothing up, when a hidden card could have been turned over", () => {
  const state = position({ tableau: [[3, "2♠ 3♠ 4♠ 7♣"], "8♥", "9♠ 8♦", "9♣", "K♦", "K♣", "K♥"] });
  const lesson = Coach.lesson(K, state, "tableau2:1>t3"); // the 8♦ across to the 9♣
  assert.equal(lesson.text, "That didn't open anything up. Better: it turns over a card in the column hiding the most (3).");
  assert.equal(codeOf(lesson.better), "tableau0:3>t1", "the better move is the one the hint would light");
});

test("Klondike: sending a card home that the other colour may still need", () => {
  const state = position({ foundations: { "♥": 4 }, tableau: ["5♥", [2, "A♣ 2♣ 9♦"], "10♠"] });
  const lesson = Coach.lesson(K, state, "tableau0:0>f");
  assert.match(lesson.text, /^A black 4 may still need that card\. Better: it turns over /);
});

test("no lesson for the best move, a near-equal one, a draw, or bringing a card down from a foundation", () => {
  const state = position({ tableau: [[3, "2♠ 3♠ 4♠ 7♣"], "8♥", "9♠ 8♦", "9♣", "K♦", "K♣", "K♥"] });
  const [best] = K.candidateMoves(state);
  assert.equal(Coach.lesson(K, state, codeOf(best)), null, "the move the hint would give");
  assert.equal(Coach.lesson(K, state, "tableau0:3>t2"), null, "the 7♣ onto the 8♦ does just as well");
  for (const code of ["draw", "auto", "turn", ""]) assert.equal(Coach.lesson(K, state, code), null);
  const down = position({ foundations: { "♥": 7 }, tableau: [[2, "2♠ 3♠ 4♠"], "8♣"] });
  assert.equal(Coach.lesson(K, down, "foundation1:6>t1"), null, "a deliberate tactic");
  // An ace home that turns over a card, against turning over a card elsewhere: both good, so nothing to say.
  const both = position({ tableau: [[2, "5♠ 6♠ A♦"], [2, "5♣ 6♣ 7♣"], "8♥", "K♦", "K♣", "K♥", "K♠"] });
  assert.equal(Coach.lesson(K, both, "tableau1:2>t2"), null);
  assert.equal(Coach.lesson(K, both, "tableau0:2>f"), null);
});

test("FreeCell: parking a card when it could have moved without using a free cell", () => {
  const state = freecellPosition({ tableau: ["9♠ 5♦", "6♣", "2♥", "3♥", "4♥", "8♥", "10♥", "Q♥"] });
  const lesson = Coach.lesson(F, state, "tableau0:1>c");
  assert.equal(lesson.text, "That used a free cell. Better: it uncovers the 9 of spades without using a free cell.");
});

test("where it turned: the latest move that passed up a clearly better one", () => {
  const quiet = position({ tableau: [[3, "2♠ 3♠ 4♠ 7♣"], "8♥", "9♠ 8♦", "9♣", "K♦", "K♣", "K♥"] });
  const [best] = K.candidateMoves(quiet);
  const steps = [
    { state: quiet, move: "tableau2:1>t3" }, // a mistake
    { state: quiet, move: codeOf(best) }, // a good move
    { state: quiet, move: "tableau2:1>t3" }, // the same mistake, later
    { state: quiet, move: "draw" },
  ];
  assert.equal(Coach.turningPoint(K, steps).index, 2);
  assert.equal(Coach.turningPoint(K, steps.slice(0, 2)).index, 0);
  assert.equal(Coach.turningPoint(K, [steps[1], steps[3]]), null, "nothing clearly better was passed up");
});

test("every lesson fits three lines of the status line on a narrow phone", () => {
  // About 129 characters fit in three lines at 320 pixels; leave a little room.
  const ideas = {
    klondike: reasons.klondike.concat([{ idea: "empty-column", king: null }]),
    freecell: reasons.freecell,
  };
  for (const [name, game] of [["klondike", K], ["freecell", F]]) {
    for (const made of [...ideas[name], null]) {
      const cost = game.describe.mistake(state, made ? { reason: made } : {});
      assert.match(cost, /^[A-Z].*\.$/, `${name}: "${cost}"`);
      for (const reason of reasons[name]) {
        const text = `${cost} Better: ${game.describe.why(state, { reason })}`;
        assert.ok(text.length <= 120, `${name}: "${text}" (${text.length})`);
      }
    }
  }
});
