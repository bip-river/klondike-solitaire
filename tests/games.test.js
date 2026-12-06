// The game contract (js/games/registry.js): every game the table hosts provides what the table asks of it,
// and a game module that doesn't is refused, saying what's missing.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
require("./helpers");
require("../js/core/stats.js");
require("../js/core/deal-numbers.js");

const Solitaire = globalThis.Solitaire;
const { games, registerGame, gameContract } = Solitaire;

// A game's own definition again, without what registering filled in, to register under another id.
let copies = 0;
function copyOf(game, changes = {}) {
  const def = { ...game, id: "copy" + game.id + String.fromCharCode(97 + (copies++ % 26)), describe: { ...game.describe }, table: { ...game.table } };
  delete def.modeOf;
  return Object.assign(def, changes);
}

test("the games are offered in the order they were registered: Klondike, FreeCell, Baker's Game, then Spider", () => {
  assert.deepEqual(Object.keys(games), ["klondike", "freecell", "bakers", "spider"]);
});

for (const game of Object.values(games)) {
  test(`${game.name} meets the contract`, () => {
    assert.deepEqual(gameContract.problems(game), []);
  });

  test(`${game.name}: a deal fills the table it describes`, () => {
    const state = game.numbered(1);
    assert.equal(state.tableau.length, game.table.columns);
    assert.equal(state.foundations.length, game.table.foundations);
    assert.equal(!!state.stock, game.table.stock);
    assert.equal(!!state.waste, game.table.waste);
    assert.equal(state.cells ? state.cells.length : 0, game.table.cells);
    const cards = [...state.tableau.flat(), ...(state.stock || []), ...(state.waste || []), ...(state.cells || []).flat()];
    assert.equal(cards.length, 52 * game.table.decks);
    assert.equal(new Set(cards.map((card) => card.id)).size, cards.length, "every card has an id of its own, twins included");
    assert.equal(cards.some((card) => !card.faceUp), game.table.hiddenCards);
    assert.equal(game.isWon(state), false);
  });

  test(`${game.name}: a deal by number is always the same cards, and survives saving`, () => {
    const once = game.encode(game.numbered(617));
    assert.equal(game.encode(game.numbered(617)), once);
    assert.notEqual(game.encode(game.numbered(618)), once);
    assert.equal(game.encode(game.decode(once)), once);
    assert.equal(game.encode(game.read(once)), once);
    assert.equal(game.read("not a game"), null);
  });

  test(`${game.name}: Hint has moves to rank, and a tap knows where each card goes`, () => {
    const state = game.numbered(5);
    const moves = game.candidateMoves(state);
    assert.ok(Array.isArray(moves) && moves.length > 0);
    for (const move of moves) assert.ok(game.validSource(state, move.source));
    for (let col = 0; col < game.table.columns; col++) {
      const pile = state.tableau[col];
      const source = { location: "tableau" + col, index: pile.length - 1 };
      const destination = game.tapDestination(state, source);
      assert.ok(destination === null || ["foundation", "tableau", "cell", "choose", "none"].includes(destination.type), JSON.stringify(destination));
    }
  });

  test(`${game.name}: its words are words`, () => {
    const state = game.numbered(5);
    const source = { location: "tableau0", index: state.tableau[0].length - 1 };
    const said = [
      game.describe.summary,
      game.describe.newGame(1, { label: "#5" }),
      game.describe.newGame(1, {}),
      game.describe.moved({ type: "move", cards: [], revealed: [] }),
      game.describe.autoFinished,
      game.describe.stuckSummary,
      game.describe.emptyFoundation(0),
      game.describe.foundationBack(state.tableau[0][state.tableau[0].length - 1]),
      game.describe.foundationFixed,
      game.describe.noMove(state, source),
      game.describe.columnRejection(state, source, 1),
      game.describe.foundationRejection(state, source),
      game.describe.tableNote(state),
      game.describe.sentHome,
      game.describe.noHint,
      ...(game.table.stock ? [game.describe.stockLabel(state, 1), game.describe.stockEmpty, game.describe.stockHint(state), game.describe.drawn(game.draw(state, 1))] : []),
      ...(game.modes ? [game.describe.modeLabel] : []),
    ];
    for (const words of said) assert.equal(typeof words, "string");
    if (game.table.stock) for (const words of said.slice(-4 - (game.modes ? 1 : 0))) assert.match(words, /\S/);
    for (const mode of game.modes || []) assert.match(game.describe.mode(mode).name, /\S/);
    for (const level of game.levels || []) assert.match(game.describe.levelNote({ level, listed: 10, range: 1000000, impossible: 0 }), /\S/);
    if (game.levels) assert.match(game.describe.levelNote({ level: null, listed: 0, range: 1000000, impossible: 8 }), /\S/);
  });

  test(`${game.name}: the rules in the game are the rules in docs/rules.md`, () => {
    const doc = fs.readFileSync(path.join(__dirname, "../docs/rules.md"), "utf8");
    const section = doc.split(/^## /m).find((part) => part.startsWith(game.name + "\n"));
    assert.ok(section, `docs/rules.md has a section for ${game.name}`);
    const listed = section.split("\n").filter((line) => line.startsWith("- ")).map((line) => line.slice(2));
    assert.deepEqual(listed, game.describe.rules);
  });

  test(`${game.name}: a mode it has, or its first`, () => {
    const modes = game.modes || [1];
    for (const mode of modes) assert.equal(game.modeOf(mode), game.modes ? mode : 1);
    assert.equal(game.modeOf(99), modes[0]);
    assert.equal(game.modeOf(undefined), modes[0]);
    assert.equal(game.modeOf("3"), modes[0]); // saved values are taken as they are, not converted
  });

  test(`${game.name}: each mode has a statistics record and a deal list of its own`, () => {
    const { stats: Stats, dealNumbers: DealNumbers } = Solitaire;
    const records = (game.modes || [null]).map((mode) => Stats.bucket(game.id, mode, game.modeKey));
    for (const record of records) assert.ok(Stats.isBucket(record), record);
    assert.equal(new Set(records).size, records.length);
    if (game.modes) {
      for (const mode of game.modes) assert.deepEqual(Stats.parts(Stats.bucket(game.id, mode, game.modeKey)), { gameId: game.id, key: game.modeKey, mode });
      assert.equal(new Set(game.modes.map((mode) => DealNumbers.winnableList(game, mode))).size, game.modes.length);
    }
  });

  test(`${game.name}: a deal by number depends on the mode only where the game says so`, () => {
    for (const mode of game.modes || []) {
      const same = game.encode(game.numbered(617, mode)) === game.encode(game.numbered(617, game.modes[0]));
      assert.equal(same, mode === game.modes[0] || !game.modeDeals);
    }
  });
}

test("a game is named as a game of it, without saying game twice", () => {
  assert.equal(games.klondike.asGame, "Klondike game");
  assert.equal(games.freecell.asGame, "FreeCell game");
  assert.equal(games.bakers.asGame, "Baker's Game");
  assert.equal(games.spider.asGame, "Spider game");
});

test("the table's shape comes from the game, and the stylesheet names no game", () => {
  assert.equal(games.klondike.table.emptyColumn, "K", "only a king starts a Klondike column, and the column says so");
  assert.equal(games.freecell.table.emptyColumn, "", "any card starts a FreeCell column");
  assert.equal(games.bakers.table.emptyColumn, "", "and a Baker's Game column");
  // What a game doesn't say is the usual: four foundations, one per suit; one pack; a waste beside a stock.
  const usual = { foundations: 4, suitFoundations: true, decks: 1, depth: 0 };
  for (const id of ["klondike", "freecell", "bakers"]) assert.deepEqual({ ...games[id].table, ...usual }, games[id].table, id);
  assert.equal(games.klondike.table.waste, true);
  assert.equal(games.freecell.table.waste, false);
  assert.deepEqual(
    { ...games.spider.table, stock: true, waste: false, columns: 10, foundations: 8, suitFoundations: false, decks: 2, depth: 18 },
    games.spider.table,
    "Spider: a stock that deals to ten columns, and eight foundations for its finished runs",
  );
  assert.throws(() => registerGame(copyOf(games.spider, { table: { ...games.spider.table, foundations: "eight" } })), /needs table\.foundations/);
  assert.throws(() => registerGame(copyOf(games.spider, { table: { ...games.spider.table, decks: 0 } })), /needs table\.decks/);
  assert.throws(() => registerGame(copyOf(games.klondike, { table: { ...games.klondike.table, emptyColumn: 13 } })), /needs table\.emptyColumn/);
  const css = fs.readFileSync(path.join(__dirname, "../style.css"), "utf8");
  assert.doesNotMatch(css, /data-game/, "style.css lays the table out by its shape: --columns, --empty-column, data-cells");
  for (const hook of ["var(--columns)", "var(--empty-column)", "[data-cells]"]) assert.ok(css.includes(hook), `style.css uses ${hook}`);
  const layout = fs.readFileSync(path.join(__dirname, "../js/app/layout.js"), "utf8");
  for (const hook of ['"--columns"', '"--empty-column"', '"data-cells"']) assert.ok(layout.includes(hook), `js/app/layout.js sets ${hook}`);
});

test("Klondike's draw modes are Draw One and Draw Three", () => {
  assert.deepEqual(games.klondike.modes, [1, 3]);
  assert.deepEqual(games.klondike.modes.map((n) => games.klondike.describe.mode(n).name), ["Draw One", "Draw Three"]);
  assert.equal(games.klondike.modeKey, "draw");
  assert.equal(games.klondike.describe.modeLabel, "Draw mode");
});

test("Spider's modes are its suits: one, two or four", () => {
  assert.deepEqual(games.spider.modes, [1, 2, 4]);
  assert.deepEqual(games.spider.modes.map((n) => games.spider.describe.mode(n).name), ["One suit", "Two suits", "Four suits"]);
  assert.equal(games.spider.modeKey, "suits");
  assert.equal(games.spider.describe.modeLabel, "Suits");
  assert.equal(games.spider.modeDeals, true, "the suits change the cards a deal number deals");
  assert.equal(games.klondike.modeDeals, false, "a Klondike deal is the same cards in either draw mode");
});

test("a game without a stock, hidden cards or free cells gets them filled in as doing nothing", () => {
  const F = games.freecell;
  const state = F.numbered(1);
  assert.equal(F.canDraw(state), false);
  assert.deepEqual(F.draw(state, 1), { type: "draw", drawn: [], revealed: [] });
  assert.equal(F.canTurnOver(state, 0), false);
  assert.deepEqual(F.turnOver(state, 0), { type: "turn", revealed: [] });
  assert.deepEqual(F.reachableWasteCards(state), []);
  assert.equal(F.stockCouldHelp(state, 1), false);
  assert.equal(F.describe.drawn({}), "");
  assert.equal(F.modes, null);
  assert.deepEqual(games.spider.reachableWasteCards(games.spider.numbered(1)), [], "a stock without a waste has no waste cards to reach");
  const K = games.klondike;
  assert.equal(K.canMoveToCell(K.numbered(1), { location: "waste", index: 0 }, 0), false);
  assert.equal(K.describe.tableNote(K.numbered(1)), "");
  assert.equal(K.describe.foundationFixed, "Cards on the foundations stay there.");
});

test("a game missing part of the contract is refused, naming what's missing", () => {
  const F = games.freecell;
  const K = games.klondike;
  const noStuck = copyOf(F);
  delete noStuck.isStuck;
  assert.throws(() => registerGame(noStuck), /FreeCell.*needs isStuck/);
  // What only some games need is asked of those games only.
  const noDraw = copyOf(K);
  delete noDraw.canDraw;
  assert.throws(() => registerGame(noDraw), /needs canDraw/);
  const noWasteCards = copyOf(K);
  delete noWasteCards.reachableWasteCards;
  assert.throws(() => registerGame(noWasteCards), /needs reachableWasteCards/);
  assert.throws(() => registerGame(copyOf(games.spider, { describe: { ...games.spider.describe, stockLabel: undefined } })), /needs describe\.stockLabel/);
  assert.throws(() => registerGame(copyOf(F, { describe: { ...F.describe, rules: [] } })), /needs describe\.rules, a list of sentences/);
  assert.throws(() => registerGame(copyOf(K, { describe: { ...K.describe, summary: undefined } })), /needs describe\.summary/);
  const noCellWords = copyOf(F, { describe: { ...F.describe, cellRejection: undefined } });
  assert.throws(() => registerGame(noCellWords), /needs describe\.cellRejection/);
  assert.throws(() => registerGame(copyOf(K, { modes: [1, "three"] })), /needs modes/);
  assert.throws(() => registerGame(copyOf(K, { modeKey: "Draw count" })), /needs modeKey/);
  assert.throws(() => registerGame(copyOf(F, { levels: [{ id: "easy" }] })), /needs levels/);
  assert.throws(() => registerGame(copyOf(F, { table: { columns: 8 } })), /needs table\.sideUnits/);
  assert.throws(() => registerGame({ ...copyOf(F), id: "freecell" }), /already registered/);
  // Statistics keep records only for ids of letters, so "eight-off" would lose its record.
  assert.throws(() => registerGame(copyOf(F, { id: "eight-off" })), /needs an id of lower-case letters only/);
  assert.deepEqual(Object.keys(games), ["klondike", "freecell", "bakers", "spider"]);
});

test("a game that has everything is registered, with the defaults filled in", () => {
  const F = games.freecell;
  const def = copyOf(F, { groupAutoMoves: undefined });
  delete def.groupAutoMoves;
  delete def.hintFollowsSolver;
  delete def.numbering;
  delete def.levels;
  delete def.describe.levelNote;
  const registered = registerGame(def);
  try {
    assert.equal(games[def.id], registered);
    assert.equal(registered.groupAutoMoves, false);
    assert.equal(registered.hintFollowsSolver, false);
    assert.equal(registered.linesFirst, false);
    assert.equal(registered.modeDeals, false);
    assert.equal(registered.numbering, "shuffle");
    assert.equal(registered.levels, null);
    assert.deepEqual(registered.table, F.table);
  } finally {
    delete games[def.id];
  }
});
