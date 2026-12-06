/*
  Saving and restoring on this device: each game's own game in progress, and the preferences and game last
  played, kept once for the whole app. Saves from earlier versions are read too; damaged ones are ignored.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { preferences: Preferences, dealNumbers: DealNumbers, games } = Solitaire;
  const { APP_KEY, saveKey, SAVE_VERSION, isCount } = App;

  let storageWarningShown = false;

  // A snapshot as saved: [state, moves]. Anything after the moves (a score, or a move code, in earlier versions)
  // is ignored, and the oldest saves keep an object.
  function readHistoryEntry(entry) {
    const [raw, entryMoves] = Array.isArray(entry) ? entry : [entry && entry.state, entry && entry.moves];
    const snapshotState = App.game.read(raw);
    if (!snapshotState || !isCount(entryMoves)) return null;
    return { state: App.game.encode(snapshotState), moves: Number(entryMoves) };
  }

  // The preferences and the game being played, kept once for the whole app. During a lesson, the game being
  // played is the one the lesson borrowed the table from.
  function savePreferences() {
    if (!App.restored) return; // not before start-up has read them (see context.js)
    const game = App.lesson ? App.lesson.kept.game : App.game;
    try {
      localStorage.setItem(APP_KEY, JSON.stringify({ version: 1, game: game.id, preferences: App.preferences }));
    } catch (error) {
      // Without storage, preferences last until the page closes; saveGame says so when it fails.
    }
  }

  function saveGame() {
    if (!App.restored || !App.state || App.lesson) return; // a lesson's cards are never saved over the game
    try {
      localStorage.setItem(
        saveKey(App.game),
        JSON.stringify({
          version: SAVE_VERSION,
          state: App.game.encode(App.state),
          initialDeal: App.initialDeal,
          history: App.history.map((entry) => [entry.state, entry.moves]),
          moves: App.moves,
          seconds: App.seconds,
          ...(App.game.modes ? { drawMode: App.mode } : {}), // kept under its first name, from when Klondike's draw count was the only mode
          winnableOnly: App.winnableOnly,
          ...(App.game.levels ? { level: App.level } : {}),
          dealNumber: App.dealNumber,
          numbering: App.game.numbering,
          tally: App.tally,
        }),
      );
      savePreferences();
      storageWarningShown = false;
    } catch (error) {
      if (!storageWarningShown) {
        storageWarningShown = true;
        setTimeout(() => App.setStatus("Browser storage is unavailable, so this game may not be saved."), 0);
      }
    }
  }

  function readSaved(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      return saved && typeof saved === "object" ? saved : null;
    } catch (error) {
      return null;
    }
  }

  // Preferences and the game last played. Before the collection, preferences lived in Klondike's save; before
  // the hint and finishing choices were preferences, they were kept with each game.
  function restoreApp() {
    const app = readSaved(APP_KEY);
    if (app && Object.prototype.hasOwnProperty.call(games, app.game)) App.game = games[app.game];
    const legacy = readSaved(saveKey(app && app.preferences ? App.game : games.klondike)) || {};
    const raw = app && app.preferences ? app.preferences : legacy.preferences;
    App.preferences = Preferences.sanitize(raw, legacy.autoFoundation, { hints: legacy.hintsEnabled, autoFinish: legacy.autoFinish });
  }

  // The current game's game in progress, if there is a sound one.
  function restoreGame() {
    const saved = readSaved(saveKey(App.game));
    if (!saved) return false;
    const restoredState = App.game.read(saved.state);
    if (!restoredState) return false;
    App.state = restoredState;
    App.history = (Array.isArray(saved.history) ? saved.history : []).map(readHistoryEntry).filter(Boolean);
    App.hintMemory = {};
    const deal = App.game.read(saved.initialDeal);
    // Earlier versions kept every snapshot, so the oldest one is the opening deal.
    App.initialDeal = deal ? App.game.encode(deal) : App.history.length ? App.history[0].state : App.game.encode(App.state);
    App.moves = isCount(saved.moves) ? Number(saved.moves) : 0;
    App.seconds = isCount(saved.seconds) ? Math.floor(Number(saved.seconds)) : 0;
    App.mode = App.game.modeOf(saved.drawMode);
    App.winnableOnly = saved.winnableOnly !== false;
    if (App.game.levels) App.level = App.isLevel(App.game, saved.level) ? saved.level : "any";
    // A deal number means the cards it was dealt by. FreeCell's numbers were the seeded shuffle's before they
    // were Microsoft's, and saves from then don't say: their cards play on, but the number no longer fits them.
    const numbering = typeof saved.numbering === "string" ? saved.numbering : "shuffle";
    App.dealNumber = numbering === App.game.numbering && DealNumbers.isDealNumber(saved.dealNumber) ? saved.dealNumber : null;
    App.tally = App.readTally(saved);
    return true;
  }

  function snapshot() {
    App.history.push({ state: App.game.encode(App.state), moves: App.moves });
  }

  Object.assign(App, { saveGame, savePreferences, readSaved, restoreApp, restoreGame, snapshot });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
