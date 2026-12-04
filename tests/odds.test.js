const test = require("node:test");
const assert = require("node:assert/strict");
const { Lessons, Klondike: K, FreeCell: F, freecellPosition } = require("./helpers.js");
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
});

test("the FreeCell rule changes where the planner parks a card", () => {
  // Looking one move ahead, with nothing else to gain: a free cell with the rule, the empty column without.
  // (The lesson's own table leaves too much else to do, and the planner sees it.)
  const table = freecellPosition({ tableau: ["Q♦ 9♠ 8♥ 7♣ 6♦ 5♠ 4♥", "J♣ 10♥ 3♦", "", "K♥ Q♥", "K♣ Q♣", "K♦ 5♦", "K♠ 8♣", "3♥ 2♥"] });
  const parks = (cellsFirst) => {
    const [move] = player.plan(F, table, { cellsFirst }, new Set(), 1);
    return Lessons.nameMove(F, table, move);
  };
  assert.equal(parks(true), "4♥ > cell");
  assert.equal(parks(false), "8♥ > empty");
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
    assert.equal(measured.how, player.experiments[id].how);
    assert.ok(measured.with <= measured.count && measured.without <= measured.count && measured.sample.count <= measured.count);
    assert.deepEqual(player.measure(games, id, measured.first, measured.sample.count), { with: measured.sample.with, without: measured.sample.without }, `${id}: regenerate with node tools/odds/run.js`);
  }
});

test("a lesson quotes its numbers only when its way won more, by at least 2 in 100", () => {
  const quoting = [];
  for (const def of Lessons.list.filter((l) => l.odds)) {
    const measured = odds[def.id];
    assert.ok(measured, `${def.id}: measured in js/data/odds.js`);
    const line = Lessons.oddsLine(def, odds);
    const per100 = (wins) => Math.round((100 * wins) / measured.count);
    assert.equal(!!line, per100(measured.with) - per100(measured.without) >= 2, `${def.id}: quoted only when the difference is worth quoting`);
    assert.ok(line.length <= 150, `${def.id}: "${line}" (${line.length}) is short enough for a phone`);
    if (line) quoting.push(def.id);
  }
  assert.ok(quoting.length > 0, "some lesson still has numbers to show");
  assert.equal(Lessons.oddsLine({ id: "x", odds: { with: "a", without: "b" } }, odds), "", "no line without numbers");
  const close = { count: 10000, with: 5288, without: 5192 };
  assert.equal(Lessons.oddsLine({ id: "t", odds: { with: "a", without: "b" } }, { t: close }), "", "53 against 52 isn't worth quoting");
  assert.equal(Lessons.oddsLine({ id: "t", odds: { with: "a", without: "b" } }, { t: { ...close, with: 5192, without: 5288 } }), "", "nor is a rule that lost");
});

test("the odds line reads as written", () => {
  const line = Lessons.oddsLine(
    { id: "t", odds: { with: "Holding cards back", without: "sending each home at once" } },
    { t: { count: 10000, with: 4830, without: 4264, how: "seeing only what you'd see" } },
  );
  assert.equal(line, "The computer played 10,000 deals both ways, seeing only what you'd see. Holding cards back won 48 in 100; sending each home at once, 43.");
  const plain = Lessons.oddsLine({ id: "t", odds: { with: "Using a free cell first", without: "the empty column first" } }, { t: { count: 10000, with: 8462, without: 8178 } });
  assert.equal(plain, "The computer played 10,000 deals both ways. Using a free cell first won 85 in 100; the empty column first, 82.", "without a how, it says nothing about how");
});
