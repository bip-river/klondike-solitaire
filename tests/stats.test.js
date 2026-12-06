const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/core/stats.js");

const S = globalThis.Solitaire.stats;

test("each game and draw mode has its own record", () => {
  assert.equal(S.bucket("klondike", 1), "klondike-draw1");
  assert.equal(S.bucket("klondike", 3), "klondike-draw3");
  assert.equal(S.bucket("freecell"), "freecell");
  assert.ok(S.isBucket("klondike-draw3") && S.isBucket("freecell"));
  assert.ok(!S.isBucket("klondike-draw2") && !S.isBucket("__proto__") && !S.isBucket(7));
});

test("a mode of another kind (Spider's suits) names its records by what it counts", () => {
  assert.equal(S.bucket("spider", 2, "suits"), "spider-suits2");
  assert.equal(S.bucket("spider", 3, "suits"), "spider", "not a number of suits there is");
  assert.equal(S.bucket("spider", 2, "__proto__"), "spider");
  assert.ok(S.isBucket("spider-suits1") && S.isBucket("spider-suits4") && !S.isBucket("spider-suits3") && !S.isBucket("spider-suits12"));
  assert.deepEqual(S.parts("spider-suits4"), { gameId: "spider", key: "suits", mode: 4 });
  assert.deepEqual(S.parts("klondike-draw3"), { gameId: "klondike", key: "draw", mode: 3 });
  assert.deepEqual(S.parts("freecell"), { gameId: "freecell", key: null, mode: null });
  assert.deepEqual(S.parts("klondike-draw2"), { gameId: "", key: null, mode: null }, "not a record's name");
});

test("wins and games not won add up, and a game not won ends the streak", () => {
  let all = S.empty();
  all = S.won(all, "klondike-draw1", { seconds: 300, moves: 120 }).stats;
  all = S.won(all, "klondike-draw1", { seconds: 240, moves: 130 }).stats;
  all = S.notWon(all, "klondike-draw1");
  all = S.won(all, "klondike-draw1", { seconds: 400, moves: 110 }).stats;
  const r = S.recordFor(all, "klondike-draw1");
  assert.deepEqual(r, { played: 4, won: 3, streak: 1, bestStreak: 2, fastest: 240, fewestMoves: 110 });
  assert.equal(S.winRate(r), 75);
  assert.equal(S.recordFor(all, "klondike-draw3").played, 0, "Draw Three is untouched");
  assert.equal(S.winRate(S.recordFor(all, "freecell")), null, "no rate before any game");
});

test("a win names the personal bests it set, and a first win sets none", () => {
  let result = S.won(S.empty(), "freecell", { seconds: 200, moves: 90 });
  assert.deepEqual(result.bests, [], "nothing to beat yet");
  result = S.won(result.stats, "freecell", { seconds: 150, moves: 95 });
  assert.deepEqual(result.bests, ["fastest", "bestStreak"]);
  result = S.won(result.stats, "freecell", { seconds: 160, moves: 80 });
  assert.deepEqual(result.bests, ["fewestMoves", "bestStreak"]);
  const all = S.notWon(result.stats, "freecell");
  result = S.won(all, "freecell", { seconds: 170, moves: 85 });
  assert.deepEqual(result.bests, [], "a streak of one beats nothing");
});

test("the statistics on file are handed back, not changed in place", () => {
  const all = S.empty();
  S.won(all, "freecell", { seconds: 10, moves: 10 });
  S.notWon(all, "freecell");
  assert.deepEqual(all.records, {});
});

test("damaged or tampered statistics read as figures that agree with each other", () => {
  assert.deepEqual(S.read("junk"), S.empty());
  assert.deepEqual(S.read({ version: 99, records: { freecell: { played: 3 } } }), S.empty(), "a version this code doesn't know");
  const read = S.read({
    version: 1,
    records: {
      freecell: { played: 2, won: 5, streak: 9, bestStreak: 1, fastest: -4, fewestMoves: 70.5, bestScore: 900 },
      "klondike-draw1": { played: 3, won: 0, fastest: 100 },
      "not a game": { played: 1 },
    },
  });
  assert.deepEqual(read.records.freecell, { played: 2, won: 2, streak: 2, bestStreak: 2, fastest: null, fewestMoves: null }, "a best score from before scoring was dropped is let go");
  assert.equal(read.records["klondike-draw1"].fastest, null, "no bests without a win");
  assert.ok(!("not a game" in read.records));
});
