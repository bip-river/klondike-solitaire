/*
  The Coach's lessons from mistakes, for every game: let the move happen, and when the player goes back over it
  (Undo, or "Show where it turned" once no moves are left), say what it cost and show a better move.

  It only compares a move with the other moves on the table at the time, ranked by the game's own hints
  (game.candidateMoves), so in Klondike it knows nothing the player couldn't see. The wording is the game's:
  game.describe.mistake says what a move cost, and game.describe.why why the better one helps.

  Moves are written as short codes so they can be kept with the saved game: "tableau3:4>t5" (the cards from
  index 4 of column 3 onto column 5), "waste:9>f" (to a foundation), "tableau0:2>c" (to a free cell), and
  "draw", "turn" and "auto" for moves that carry no lesson.
*/
(function (Solitaire) {
  "use strict";

  // A lesson only when the better move was a good one and clearly better than the move made, so near-equal
  // choices and moves the hints would barely prefer pass without comment.
  const GOOD = 40;
  const CLEAR_GAP = 20;

  function encodeMove(source, target) {
    if (!source) return target;
    const to = target.type === "foundation" ? "f" : target.type === "cell" ? "c" : "t" + target.col;
    return `${source.location}:${source.index}>${to}`;
  }

  function decodeMove(code) {
    const match = typeof code === "string" && /^([a-z]+\d?):(\d+)>(f|c|t\d+)$/.exec(code);
    if (!match) return null;
    const [, location, index, to] = match;
    const target = to === "f" ? { type: "foundation" } : to === "c" ? { type: "cell" } : { type: "tableau", col: Number(to.slice(1)) };
    return { source: { location, index: Number(index) }, target };
  }

  // Any free cell is as good as another, so only the kind of target counts there.
  const sameMove = (a, b) =>
    a.source.location === b.source.location &&
    a.source.index === b.source.index &&
    a.target.type === b.target.type &&
    (a.target.type !== "tableau" || a.target.col === b.target.col);

  // What the move made from `before` (a code) cost, and the better move: { text, better } or null.
  function lesson(game, before, code) {
    const move = decodeMove(code);
    // Bringing a card down from a foundation is a deliberate tactic, not something to correct.
    if (!move || move.source.location.startsWith("foundation")) return null;
    const moves = game.candidateMoves(before);
    const best = moves[0];
    if (!best || best.priority < GOOD) return null;
    const made = moves.find((m) => sameMove(m, move));
    if (made === best || best.priority - (made ? made.priority : 0) < CLEAR_GAP) return null;
    const why = game.describe.why(before, best);
    if (!why) return null;
    return { text: `${game.describe.mistake(before, made || move)} Better: ${why}`, better: best };
  }

  // The latest move in a game (snapshots oldest first: { state, move }) that a clearly better move was passed up
  // for: its index and lesson, or null.
  function turningPoint(game, steps) {
    for (let i = steps.length - 1; i >= 0; i--) {
      const found = lesson(game, steps[i].state, steps[i].move);
      if (found) return { index: i, ...found };
    }
    return null;
  }

  Solitaire.coach = { encodeMove, decodeMove, lesson, turningPoint, GOOD, CLEAR_GAP };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
