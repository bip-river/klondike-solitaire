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
