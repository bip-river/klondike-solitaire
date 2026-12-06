/*
  The card table's shared context. The table is split by job into the files in js/app, which index.html loads
  in this order: context, storage, status, layout, animation, render, selection, moves, advice, input,
  statistics, lesson-mode, dealing, new-game-dialog, games-dialog, rules-dialog, settings-dialog, menu, main.
  They share one object, Solitaire.app, called App in each file. It holds:

  - the state of the table that more than one part reads or changes: the game being played, its cards and
    history, the deal, time and moves, the selection, preferences, timers, and a lesson on the table;
  - the constants and small helpers below, which the other files take from it as they load;
  - each part's functions that other parts call (App.render(), App.newGame(), …), added as the part's last
    step. They are called only once every file has loaded, from main.js on.

  The table holds no rules of its own. Every rule question (may this card go there? what does a tap do? is the
  game stuck?) goes to the current game's module in js/games. The game also describes its table: whether it
  has a stock and waste or free cells, and how many columns. Cards, sound, motion and preferences are shared
  pieces in js/core and js/ui.

  Saves: each game keeps its own game in progress ("heritage-<game>-save-v1"); preferences and the game being
  played are kept once for the whole app ("heritage-solitaire-v1").
*/
(function (Solitaire) {
  "use strict";

  const App = (Solitaire.app = {});
  const { cards: Cards, preferences: Preferences, sound: Sound, games } = Solitaire;

  App.game = Object.values(games)[0]; // the game on the table: until one is restored, the first offered

  const APP_KEY = "heritage-solitaire-v1";
  const saveKey = (g) => `heritage-${g.id}-save-v1`;
  const dealOrderKey = (g) => `heritage-${g.id}-deal-order-v1`; // where the game is in each of its lists of deals
  const STATS_KEY = "heritage-stats-v1"; // lifetime statistics for every game (js/core/stats.js)
  const LESSONS_KEY = "heritage-lessons-v1"; // which lessons have been finished
  const SAVE_VERSION = 2;
  const SIDE_LAYOUT_QUERY = "(orientation: landscape) and (max-height: 520px)";

  const $ = (id) => document.getElementById(id);
  const board = $("board");
  const boardWrap = $("board-wrap");
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const mediaMatches = (query) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const isCount = (value) => value !== null && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

  // Start-up (main.js) sets these in turn. Nothing is saved until the game has been restored or dealt whole, so
  // a start-up that fails part-way can never write half a game over a good save; and the page itself checks
  // `started` once everything has loaded, and says so if the game didn't come up (index.html).
  App.restored = false;
  App.started = false;
  App.state = undefined;
  App.history = []; // snapshots taken before each move: { state: encoded string, moves }
  App.initialDeal = ""; // encoded opening deal, used by "Restart this deal"
  App.dealNumber = null; // the deal's number (js/core/deal-numbers.js); null for games saved before numbering
  App.winnableOnly = true; // deal from the checked-winnable list, where the game has one
  App.level = "any"; // the difficulty level new deals come from, in a game that has levels (FreeCell)
  App.tally = { bucket: null, finished: false }; // the statistics record this game counts towards, once a move is made, and whether it has been entered
  App.lastBests = null; // personal bests set by the win just played, for the win dialog
  App.moves = 0;
  App.seconds = 0; // counted while the game is played on screen, shown when it is won
  App.selected = null; // { location, index }: the chosen card and everything on top of it
  App.hintMemory = {}; // Hint's memory for this game: the positions it has had, and a line of moves Hint has started (js/core/hints.js)
  App.lastTouch = -Infinity; // when a finger or key last came down, anywhere on the page (see untilStill in advice.js)
  const STILL = 600; // milliseconds after it before the loss watch thinks
  App.mode = 1; // the mode the game is played in, for a game with modes: Klondike's draw count, Spider's suits
  App.preferences = Preferences.defaults();
  App.drag = null;
  App.layout = { cardW: 44, cardH: 63, indexSize: 13, stackRoom: Infinity };
  const revealed = new Set(); // ids of cards turned face up by the latest move, animated with a flip
  App.winTimer = null;
  App.dealTimer = null; // FreeCell's first safe moves wait for the deal to land
  App.stuckTimer = null;
  App.stuckShownFor = ""; // the board the "no moves left" notice was last shown for
  App.stuckDismissed = false; // "Close" silences the dialog until an undo or a new deal
  App.lesson = null; // a lesson on the table, with the game it stepped in for (see lesson-mode.js)

  App.sound = Sound.create(() => App.preferences); // main.js tells it when the page is touched and hidden
  const playSound = App.sound.play;

  // Rule questions about the current table.
  const getPile = (location) => App.game.getPile(App.state, location);
  const getRun = (source) => App.game.getRun(App.state, source);
  const validSource = (source) => App.game.validSource(App.state, source);
  const canMoveTo = (source, col) => App.game.canMoveToColumn(App.state, source, col);
  const canPlaceOnFoundation = (card) => App.game.canPlaceOnFoundation(App.state, card);
  const isWon = () => App.game.isWon(App.state);
  const sameSource = (a, b) => !!a && !!b && a.location === b.location && a.index === b.index;

  Object.assign(App, {
    APP_KEY, saveKey, dealOrderKey, STATS_KEY, LESSONS_KEY, SAVE_VERSION, SIDE_LAYOUT_QUERY, $, board, boardWrap, clamp, mediaMatches, isCount, STILL,
    revealed, playSound, getPile, getRun, validSource, canMoveTo, canPlaceOnFoundation, isWon, sameSource,
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
