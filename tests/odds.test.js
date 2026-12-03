const test = require("node:test");
const assert = require("node:assert/strict");
const { Lessons, Klondike: K, FreeCell: F } = require("./helpers.js");
require("../js/solvers/sight-player.js");
require("../js/data/odds.js");

const { players, odds } = globalThis.Solitaire;
const player = players.bySight;
const games = { klondike: K, freecell: F };
const lesson = (id) => Lessons.list.find((l) => l.id === id);

// The move the player would make first on a lesson's table, by name ("" for none).
function firstMove(id, rules) {
  const def = lesson(id);
  const { state } = Lessons.build(games[def.game], def.steps[0].table);
  const move = player.choose(games[def.game], state, rules, { random: () => 0.5 });
  return move ? Lessons.nameMove(games[def.game], state, move) : "";
}

test("each rule switch changes what the player does, as its lesson says", () => {
  assert.equal(firstMove("klondike-hold-back", { holdBack: true }), "4♠ > 5♥");
  assert.equal(firstMove("klondike-hold-back", { holdBack: false }), "5♥ > home");
  assert.equal(firstMove("klondike-deepest", { deepest: true }), "9♠ > 10♥");
  // Without the rule, either 9 may go, at random.
  const either = new Set([[0.1, 0.9], [0.9, 0.1]].map((draws) => {
    const def = lesson("klondike-deepest");
    const { state } = Lessons.build(K, def.steps[0].table);
    const random = () => draws.shift();
    return Lessons.nameMove(K, state, player.choose(K, state, { deepest: false }, { random }));
  }));
  assert.deepEqual([...either].sort(), ["9♠ > 10♥", "9♣ > 10♥"]);
  assert.equal(firstMove("klondike-borrow", { borrow: true }), "6♥ > 7♠");
  assert.equal(firstMove("klondike-borrow", { borrow: false }), "", "without borrowing, the player is stuck");
  // FreeCell's table has moves among its faded columns too, so compare where the two 3♦ moves rank.
  const order = (rules) => {
    const def = lesson("freecell-empty-column");
    const { state } = Lessons.build(F, def.steps[0].table);
    const names = player.ranked(F, state, { ...player.DEFAULTS, ...rules }, () => 0.5).map((m) => Lessons.nameMove(F, state, m));
    return names.filter((n) => n.startsWith("3♦ > ")).slice(0, 2);
  };
  assert.deepEqual(order({ cellsFirst: true }), ["3♦ > cell", "3♦ > empty"]);
  assert.deepEqual(order({ cellsFirst: false }), ["3♦ > empty", "3♦ > cell"]);
});

test("the player never looks at a face-down card", () => {
  // Two tables that differ only in a hidden card get the same first move.
  const a = Lessons.build(K, { tableau: { 0: "(2♣) (5♦) 9♠", 1: "(K♦) 9♣", 2: "# # 10♥" } }).state;
  const b = Lessons.build(K, { tableau: { 0: "(2♣) (Q♥) 9♠", 1: "(K♦) 9♣", 2: "# # 10♥" } }).state;
  const first = (state) => Lessons.nameMove(K, state, player.choose(K, state, {}, { random: () => 0.5 }));
  assert.equal(first(a), first(b));
});

test("the shipped odds match the player: the recorded sample plays out the same again", () => {
  for (const [id, measured] of Object.entries(odds)) {
    assert.ok(player.experiments[id], `${id} is a known experiment`);
    assert.equal(measured.game, player.experiments[id].game);
    assert.equal(measured.rule, player.experiments[id].rule);
    assert.ok(measured.with <= measured.count && measured.without <= measured.count && measured.sample.count <= measured.count);
    assert.deepEqual(player.measure(games, id, measured.first, measured.sample.count), { with: measured.sample.with, without: measured.sample.without }, `${id}: regenerate with node tools/odds/run.js`);
  }
});

test("every lesson that quotes odds has them, and they say something", () => {
  for (const def of Lessons.list.filter((l) => l.odds)) {
    const measured = odds[def.id];
    assert.ok(measured, `${def.id}: measured in js/data/odds.js`);
    const line = Lessons.oddsLine(def, odds);
    assert.ok(line.length <= 150, `${def.id}: "${line}" (${line.length}) is short enough for a phone`);
    const per100 = (wins) => Math.round((100 * wins) / measured.count);
    assert.ok(Math.abs(per100(measured.with) - per100(measured.without)) >= 2, `${def.id}: the two ways differ enough to be worth quoting`);
    assert.ok(measured.with > measured.without, `${def.id}: the lesson's way won more often`);
  }
  assert.equal(Lessons.oddsLine({ id: "x", odds: { with: "a", without: "b" } }, odds), "", "no line without numbers");
});

test("the odds line reads as written", () => {
  const line = Lessons.oddsLine(
    { id: "t", odds: { with: "Holding cards back", without: "sending each home at once" } },
    { t: { count: 10000, with: 4830, without: 4264 } },
  );
  assert.equal(line, "The computer played 10,000 deals both ways, seeing only what you'd see. Holding cards back won 48 in 100; sending each home at once, 43.");
});
