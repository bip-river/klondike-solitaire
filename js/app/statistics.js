/*
  Lifetime statistics (js/core/stats.js). A game counts from the player's first move and ends won, or not won
  when a new deal replaces it first. Undo and restarting the same deal stay within the same game. Also the
  line under a win, and the Statistics dialog.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { stats: Stats, games } = Solitaire;
  const { STATS_KEY, $, isWon } = App;

  const statsBucket = () => Stats.bucket(App.game.id, App.game.modes ? App.mode : null, App.game.modeKey);
  const freshTally = () => ({ bucket: null, finished: false });
  const unfinished = (t) => !!t.bucket && !t.finished;
  function readTally(saved) {
    const t = saved && saved.tally;
    return t && typeof t === "object" && Stats.isBucket(t.bucket) ? { bucket: t.bucket, finished: t.finished === true } : freshTally();
  }

  const readStats = () => Stats.read(App.readSaved(STATS_KEY));
  function writeStats(all) {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(all));
    } catch (error) {
      // Without storage nothing is kept; the game's own save warns about that.
    }
  }

  function countThisGame() {
    if (!App.tally.bucket && !App.tally.finished) App.tally.bucket = statsBucket();
  }

  // Enter this game's win, once. Returns the personal bests it set, or null if the game wasn't counted.
  function enterWin() {
    if (!unfinished(App.tally)) return null;
    App.tally.finished = true;
    const result = Stats.won(readStats(), App.tally.bucket, { seconds: App.seconds, moves: App.moves });
    writeStats(result.stats);
    App.saveGame();
    return result.bests;
  }

  // This game is being replaced: if it counted and wasn't won, it ends not won. The next game starts uncounted.
  function enterNotWon() {
    if (unfinished(App.tally) && !isWon()) writeStats(Stats.notWon(readStats(), App.tally.bucket));
    App.tally = freshTally();
  }

  // "Klondike Draw One", "FreeCell".
  function bucketLabel(id) {
    const { gameId, mode } = Stats.parts(id);
    const g = games[gameId];
    if (!g) return gameId || id;
    return mode && g.modes ? `${g.name} ${g.describe.mode(mode).name}` : g.name;
  }

  const BEST_NAMES = { fastest: "fastest win", fewestMoves: "fewest moves", bestStreak: "longest winning streak" };
  const listOf = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

  // The line under a win: how this game and mode are going, and any personal bests just set.
  function winRecordText() {
    if (!App.tally.bucket) return "";
    const record = Stats.recordFor(readStats(), App.tally.bucket);
    if (!record.played) return "";
    const parts = [`${record.won} of ${record.played} ${bucketLabel(App.tally.bucket)} games won (${Stats.winRate(record)}%).`];
    if (record.streak > 1) parts.push(`${record.streak}\u00a0wins in a row.`);
    if (App.lastBests && App.lastBests.length) parts.push(`New personal best: ${listOf(App.lastBests.map((b) => BEST_NAMES[b]))}.`);
    return parts.join(" ");
  }

  // Every record there can be, in a fixed order: each game, and each mode of games that have them.
  const allBuckets = () => Object.values(games).flatMap((g) => (g.modes ? g.modes.map((m) => Stats.bucket(g.id, m, g.modeKey)) : [Stats.bucket(g.id)]));

  function renderStats() {
    const all = readStats();
    const groups = allBuckets().map((id) => {
      const record = Stats.recordFor(all, id);
      const section = document.createElement("section");
      section.className = "stats-group";
      const heading = document.createElement("h3");
      heading.textContent = bucketLabel(id);
      section.append(heading);
      if (!record.played) {
        const empty = document.createElement("p");
        empty.className = "stats-empty";
        empty.textContent = "No games finished yet.";
        section.append(empty);
        return section;
      }
      const none = (value) => (value === null ? "–" : value);
      const figures = [
        ["Played", record.played],
        ["Won", `${record.won} (${Stats.winRate(record)}%)`],
        ["Win streak", record.streak],
        ["Best streak", record.bestStreak],
        ["Fastest win", record.fastest === null ? "–" : App.formatTime(record.fastest)],
        ["Fewest moves", none(record.fewestMoves)],
      ];
      const list = document.createElement("dl");
      list.className = "stats-grid";
      for (const [label, value] of figures) {
        const item = document.createElement("div");
        const term = document.createElement("dt");
        const detail = document.createElement("dd");
        term.textContent = label;
        detail.textContent = String(value);
        item.append(term, detail);
        list.append(item);
      }
      section.append(list);
      return section;
    });
    $("stats-list").replaceChildren(...groups);
  }

  let eraseArmed = false; // erasing takes a second tap
  function disarmErase() {
    eraseArmed = false;
    $("erase-stats").textContent = "Erase statistics";
  }

  // Statistics, from the menu; erasing takes a second tap.
  $("open-stats").addEventListener("click", () => {
    $("menu-dialog").close();
    renderStats();
    disarmErase();
    $("stats-dialog").showModal();
  });
  $("close-stats").addEventListener("click", () => $("stats-dialog").close());
  $("stats-dialog").addEventListener("close", disarmErase);
  $("erase-stats").addEventListener("click", () => {
    if (!eraseArmed) {
      eraseArmed = true;
      $("erase-stats").textContent = "Tap again to erase every game's statistics";
      return;
    }
    try {
      localStorage.removeItem(STATS_KEY);
    } catch (error) {
      // Nothing stored, nothing to erase.
    }
    disarmErase();
    renderStats();
    App.announce("Statistics erased on this device.");
  });

  Object.assign(App, { statsBucket, unfinished, readTally, countThisGame, enterWin, enterNotWon, winRecordText });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
