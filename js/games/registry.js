/*
  The games the table can host, in the order they are offered, and what a game module must provide.

  A game module ends with Solitaire.registerGame({ ... }). Registering checks the game against the contract
  below and refuses it, naming what's missing, before anything can go wrong at the table. It then fills in
  what a game without a stock, face-down cards or free cells would otherwise have to write itself (drawing
  nothing, turning nothing over, no cell taking a card), and the wording only some games need. The registered
  game is Solitaire.games[id]; the order of registration is the order games are offered and listed in.

  Places on the table are named "tableau0".., "foundation0".., "cell0".., "stock" and "waste". A source is
  { location, index }: one card and everything lying on top of it. A move's result says what happened, with
  `revealed`: the ids of cards it turned face up. The game's state is plain data that encode and decode turn
  into a short string for saves and history; the table never looks inside it beyond the piles named here.

  See docs/architecture.md for what each member does, and what a new kind of game needs beyond this.
*/
(function (Solitaire) {
  "use strict";

  // Every game: dealing, the rules for its columns and foundations, a tap's best spot, what plays itself out,
  // the moves Hint ranks, "no moves left", saving, and the wording of what happens.
  const REQUIRED = [
    "deal", // (random?, mode?) -> state: a fresh shuffle
    "numbered", // (number, mode?) -> state: deal number N, always the same cards (in that mode, where modeDeals)
    "foundationIndex", // (card, state) -> which foundation the card goes to
    "canPlaceOnFoundation", // (state, card)
    "isWon", // (state)
    "getPile", // (state, location) -> the cards there
    "getRun", // (state, source) -> the card and those on top of it
    "validSource", // (state, source) -> may this run be picked up?
    "canMoveToColumn", // (state, source, col)
    "canMoveToFoundation", // (state, source)
    "moveToColumn", // (state, source, col) -> result
    "moveToFoundation", // (state, source) -> result
    "tapDestination", // (state, source) -> { type: "foundation" | "tableau" | "cell" | "choose" | "none" }, or null
    "canAutoFinish", // (state) -> is there anything to play out with no decision to make?
    "autoFinishSources", // (state) -> the cards to send home, in order
    "isSafeHome", // (state, card) -> could no card left in play still need this one?
    "candidateMoves", // (state, options) -> the moves worth considering, best first
    "isStuck", // (state, drawCount) -> nothing useful left to play
    "encode", // (state) -> string
    "decode", // (string) -> state, or null
    "read", // (string or old object) -> a sound state, or null
  ];
  // Games with a stock (table.stock), with a waste beside it (table.waste), with face-down cards
  // (table.hiddenCards), with free cells (table.cells).
  const WITH_STOCK = ["canDraw", "draw", "stockCouldHelp"];
  const WITH_WASTE = ["reachableWasteCards"];
  const WITH_HIDDEN = ["canTurnOver", "turnOver"];
  const WITH_CELLS = ["canMoveToCell", "moveToCell"];

  // The words for what happens at the table (describe). Strings, or functions that return them. Besides these,
  // describe.rules: the game's rules, a list of sentences, for the Rules dialog.
  const WORDING = ["summary", "newGame", "moved", "autoFinished", "stuckSummary", "emptyFoundation", "foundationBack", "noMove", "columnRejection", "foundationRejection"];
  const WORDING_WITH_STOCK = ["drawn", "stockHint", "stockLabel", "stockEmpty"];
  const WORDING_WITH_CELLS = ["cellRejection"];

  // What a game without a stock, face-down cards or free cells does instead: nothing.
  const NOTHING = {
    canDraw: () => false,
    draw: () => ({ type: "draw", drawn: [], revealed: [] }),
    reachableWasteCards: () => [],
    stockCouldHelp: () => false,
    canTurnOver: () => false,
    turnOver: () => ({ type: "turn", revealed: [] }),
    canMoveToCell: () => false,
  };
  const QUIET = {
    tableNote: () => "", // nothing kept in view during play
    drawn: () => "",
    stockHint: () => "",
    foundationFixed: "Cards on the foundations stay there.", // for games whose foundation cards can't come back
    winnableNote: "Each deal can be won.", // under "Winnable deals only", for a game with a checked-winnable list
    modeLabel: "Draw mode", // what the New game dialog calls the choice of mode, for a game with modes
    sentHome: "Card moved to its foundation.",
    // What Hint says when it has nothing to suggest and the game isn't stuck.
    noHint: "Every move left goes back to a position you've already had. Undo, restart this deal, or start a new game.",
  };

  // What's wrong with a game module, as a list of short reasons; empty when it can be registered.
  function problems(game) {
    const found = [];
    const has = (name) => typeof game[name] === "function";
    const said = (name) => !!game.describe && (typeof game.describe[name] === "function" || typeof game.describe[name] === "string");
    // The id names the game's saves and its statistics, whose records take only letters (js/core/stats.js).
    if (typeof game.id !== "string" || !/^[a-z]+$/.test(game.id)) found.push("an id of lower-case letters only");
    if (typeof game.name !== "string" || !game.name) found.push("a name");
    const table = game.table || {};
    if (!(Number.isInteger(table.columns) && table.columns > 0)) found.push("table.columns");
    if (!(table.sideUnits > 0 && table.sideGaps >= 0)) found.push("table.sideUnits and table.sideGaps (card sizes for phones on their side)");
    if (table.cells !== undefined && !(Number.isInteger(table.cells) && table.cells >= 0)) found.push("table.cells, a whole number");
    if (table.foundations !== undefined && !(Number.isInteger(table.foundations) && table.foundations > 0)) found.push("table.foundations, how many there are");
    if (table.decks !== undefined && !(Number.isInteger(table.decks) && table.decks > 0)) found.push("table.decks, how many packs it is played with");
    if (table.depth !== undefined && !(Number.isInteger(table.depth) && table.depth >= 0)) found.push("table.depth, how many cards a long column holds");
    if (table.emptyColumn !== undefined && typeof table.emptyColumn !== "string") found.push("table.emptyColumn, the mark an empty column shows");
    const waste = table.waste === undefined ? table.stock : table.waste;
    const needed = [...REQUIRED, ...(table.stock ? WITH_STOCK : []), ...(waste ? WITH_WASTE : []), ...(table.hiddenCards ? WITH_HIDDEN : []), ...(table.cells ? WITH_CELLS : [])];
    for (const name of needed) if (!has(name)) found.push(name);
    const words = [...WORDING, ...(table.stock ? WORDING_WITH_STOCK : []), ...(table.cells ? WORDING_WITH_CELLS : [])];
    if (game.modes) words.push("mode");
    if (game.levels) words.push("levelNote");
    for (const name of words) if (!said(name)) found.push("describe." + name);
    const rules = game.describe && game.describe.rules;
    if (!(Array.isArray(rules) && rules.length && rules.every((rule) => typeof rule === "string" && rule))) found.push("describe.rules, a list of sentences");
    if (game.modes && !(Array.isArray(game.modes) && game.modes.length && game.modes.every((n) => Number.isInteger(n) && n > 0))) {
      found.push("modes, a list of whole numbers (how many cards a draw turns over, how many suits are in play)");
    }
    if (game.modes && game.modeKey !== undefined && !(typeof game.modeKey === "string" && /^[a-z]+$/.test(game.modeKey))) {
      found.push("modeKey, a word of lower-case letters for what its modes count");
    }
    if (game.levels && !(Array.isArray(game.levels) && game.levels.every((l) => l && typeof l.id === "string" && typeof l.name === "string" && typeof l.needs === "string"))) {
      found.push("levels, each with an id, a name and what it needs");
    }
    return found.map((what) => "needs " + what);
  }

  function registerGame(def) {
    const missing = problems(def);
    if (missing.length) throw new Error(`The game "${def.name || def.id}" can't be registered: it ${missing.join(", ")}.`);
    if (Solitaire.games[def.id]) throw new Error(`A game with the id "${def.id}" is already registered.`);
    const game = {
      numbering: "shuffle", // how deal numbers are turned into cards: the seeded shuffle's, unless the game says
      // The modes the game is played in, or null: a list of whole numbers, the first the default, which
      // describe.mode names. Klondike's are how many cards a draw turns over (Draw One, Draw Three); Spider's
      // are how many suits are in play. Each mode has its own statistics and its own list of checked deals.
      modes: null,
      modeKey: "draw", // what the numbers count, in a word: it names those records and lists ("klondike-draw3")
      modeDeals: false, // does the mode change the cards a deal number deals (Spider's suits)?
      levels: null, // or difficulty levels for new deals, each with an id, a name and what it needs
      groupAutoMoves: false, // do the cards it plays out undo together with the move that freed them?
      hintFollowsSolver: false, // may Hint follow the solver's way to win? Only where every card shows
      linesFirst: false, // does Hint try a line of moves (escapeLine) before it turns to the stock? (Spider)
      ...NOTHING,
      ...def,
      // emptyColumn: the mark an empty column shows, for a game where not every card may start one ("K").
      // waste: is there a waste beside the stock? Without one, the stock deals a card to each column, and
      // shows a back for each deal left. suitFoundations: is each foundation one suit's, in SUITS order, and
      // marked with it? Otherwise finished runs go to them in turn (Spider). decks: packs of 52 in play.
      // depth: for a game whose columns grow long, how many overlapped cards one should hold: the cards are
      // sized so that many fit (0: about ten, as suits Klondike and FreeCell).
      table: { stock: false, waste: !!(def.table && def.table.stock), cells: 0, hiddenCards: false, emptyColumn: "", foundations: 4, suitFoundations: true, decks: 1, depth: 0, ...def.table },
      describe: { ...QUIET, ...def.describe },
    };
    // The game named as a game of it: "Klondike game", "FreeCell game", and "Baker's Game" as it is.
    game.asGame = /\bgame$/i.test(game.name) ? game.name : `${game.name} game`;
    // A mode this game has: the one given when it's one of them, else the first (1 for games without).
    game.modeOf = (value) => (game.modes ? (game.modes.includes(value) ? value : game.modes[0]) : 1);
    Solitaire.games[game.id] = game;
    return game;
  }

  Solitaire.games = Solitaire.games || {};
  Solitaire.registerGame = registerGame;
  Solitaire.gameContract = { REQUIRED, WITH_STOCK, WITH_WASTE, WITH_HIDDEN, WITH_CELLS, WORDING, problems };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
