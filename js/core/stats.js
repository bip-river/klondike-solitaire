/*
  Lifetime statistics, kept on this device: for each game and draw mode, games finished and won, win streaks,
  and personal bests (fastest win, fewest moves, longest streak). No page code: the table
  (js/app/statistics.js) decides when a game counts and how it ends, and stores this.

  A game counts once the player makes a move in it, and ends either won or, when a new deal replaces it first,
  not won. Undo and "Restart this deal" go back within the same game, so they don't end it. Played is always
  won plus not won: a game still in progress isn't in the figures yet.
*/
(function (Solitaire) {
  "use strict";

  const VERSION = 1;
  const isCount = (value) => Number.isInteger(value) && value >= 0;

  // The record a game is filed under: one per draw mode for games that have draw modes.
  const bucket = (gameId, drawMode = null) => (drawMode === 1 || drawMode === 3 ? `${gameId}-draw${drawMode}` : gameId);
  const isBucket = (value) => typeof value === "string" && /^[a-z]+(-draw[13])?$/.test(value);

  const emptyRecord = () => ({ played: 0, won: 0, streak: 0, bestStreak: 0, fastest: null, fewestMoves: null });

  // A stored record, checked so the figures always agree with each other; anything unreadable reads as zero.
  function readRecord(raw) {
    const record = emptyRecord();
    if (!raw || typeof raw !== "object") return record;
    record.played = isCount(raw.played) ? raw.played : 0;
    record.won = isCount(raw.won) ? Math.min(raw.won, record.played) : 0;
    record.streak = isCount(raw.streak) ? Math.min(raw.streak, record.won) : 0;
    record.bestStreak = Math.min(Math.max(isCount(raw.bestStreak) ? raw.bestStreak : 0, record.streak), record.won);
    if (record.won) {
      record.fastest = isCount(raw.fastest) ? raw.fastest : null;
      record.fewestMoves = isCount(raw.fewestMoves) ? raw.fewestMoves : null;
    }
    return record;
  }

  // Everything stored, checked: { version, records: { bucket: record } }.
  function read(raw) {
    const records = {};
    if (raw && typeof raw === "object" && raw.version === VERSION && raw.records && typeof raw.records === "object") {
      for (const [id, record] of Object.entries(raw.records)) if (isBucket(id)) records[id] = readRecord(record);
    }
    return { version: VERSION, records };
  }

  const recordFor = (all, id) => all.records[id] || emptyRecord();
  const withRecord = (all, id, record) => ({ version: VERSION, records: { ...all.records, [id]: record } });
  const lower = (best, value) => (isCount(value) ? (best === null ? value : Math.min(best, value)) : best);

  // A win: the time in seconds and the moves. Returns the new statistics and which personal bests it set
  // ("fastest", "fewestMoves", "bestStreak"); a first win sets no bests, since there was nothing to beat.
  function won(all, id, { seconds, moves }) {
    const before = recordFor(all, id);
    const after = { ...before, played: before.played + 1, won: before.won + 1, streak: before.streak + 1 };
    after.bestStreak = Math.max(before.bestStreak, after.streak);
    after.fastest = lower(before.fastest, seconds);
    after.fewestMoves = lower(before.fewestMoves, moves);
    const bests = !before.won
      ? []
      : [
          after.fastest < before.fastest && "fastest",
          after.fewestMoves < before.fewestMoves && "fewestMoves",
          after.bestStreak > before.bestStreak && after.streak > 1 && "bestStreak",
        ].filter(Boolean);
    return { stats: withRecord(all, id, after), bests };
  }

  // A game that ended without being won: it counts as played, and the win streak starts again.
  function notWon(all, id) {
    const before = recordFor(all, id);
    return withRecord(all, id, { ...before, played: before.played + 1, streak: 0 });
  }

  const winRate = (record) => (record.played ? Math.round((100 * record.won) / record.played) : null);

  Solitaire.stats = { VERSION, bucket, isBucket, read, recordFor, won, notWon, winRate, empty: () => read(null) };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
