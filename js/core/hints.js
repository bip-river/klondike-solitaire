/*
  What Hint suggests next, for any game. The table (js/app/advice.js) asks it, and so do the tools that measure how
  often following Hint wins, so both follow exactly the same suggestions.

  In FreeCell, where every card shows, the table passes in a way to win found by the solver
  (js/solvers/cell-solver.js), and Hint suggests its next move: following Hint then wins every deal the solver
  has found a way through. Without one, and in Klondike, where Hint sees only what the player sees:

  First the best move on the table, by the game's own ranking (candidateMoves); then the stock, if a card in it
  could be played; then, in Klondike, a way out that starts by bringing cards back down from a foundation
  (escapeLine); and last a move the ranking holds back (Klondike's holdingBack: a card kept from its
  foundation). A way out is a line of moves, and Hint remembers it so the next presses follow it through
  rather than suggest sending a borrowed card straight back up. It is dropped as soon as the table differs
  from where the line expects it to be. Spider's lines are a few moves that together open the game, and come
  before its stock (linesFirst): dealing a row buries every column, so it waits until nothing else helps.

  Hint never suggests a move back to a position the game has already had (memory.seen), so it can't go round
  in circles; a draw is the exception, since going round the stock comes back to where it started.

  next() returns a move ({ source, target, reason, ... }), { draw: true } for the stock, or null when there is
  nothing left to suggest. memory is an object the caller keeps for the game it's playing: { seen, line },
  where seen is a Set of the positions (game.encode) the game has had, and line is kept by next().
*/
(function (Solitaire) {
  "use strict";

  const { encodeCard } = Solitaire.cards;
  const copy = (state) => JSON.parse(JSON.stringify(state));

  function apply(game, state, move, drawCount) {
    if (move.draw) return game.draw(state, drawCount);
    if (move.target.type === "foundation") return game.moveToFoundation(state, move.source);
    if (move.target.type === "cell") return game.moveToCell(state, move.source, move.target.index);
    return game.moveToColumn(state, move.source, move.target.col);
  }

  // Each move of a line with the position it's made from.
  function keyed(game, state, line, drawCount) {
    const after = copy(state);
    return line.map((move) => {
      const key = game.encode(after);
      apply(game, after, move, drawCount);
      return { key, move };
    });
  }

  const legal = (game, state, move) =>
    move.target.type === "foundation"
      ? game.canMoveToFoundation(state, move.source)
      : move.target.type === "cell"
        ? game.canMoveToCell(state, move.source, move.target.index)
        : game.canMoveToColumn(state, move.source, move.target.col);

  // The plan's next step still to make, if it can be made: a step marked auto (a card the table sends home
  // itself, after a move) is passed over once its card is home. Each step names the card it moves, so it can't
  // be taken for a move of whatever card is in that place now. Null when the plan no longer fits the table.
  function nextStep(game, state, plan) {
    const home = (code) => state.foundations.some((pile) => pile.some((card) => encodeCard(card) === code));
    const step = plan.find((move) => !(move.auto && home(move.card)));
    if (!step || !legal(game, state, step)) return null;
    const moving = game.getRun(state, step.source)[0];
    return moving && encodeCard(moving) === step.card ? step : null;
  }

  // options: plan, a way to win from this position, whose next step comes first (see nextStep). And for
  // measuring what a lesson's rule is worth (js/solvers/sight-player.js): moves, the candidate moves best first
  // in place of the game's ranking; lines: false to never look for a way out.
  function next(game, state, drawCount, memory = {}, { moves: ranking = null, lines = true, plan = null } = {}) {
    // A winning plan needs no guard against circles: each move it makes leaves a shorter plan to follow.
    const step = plan && nextStep(game, state, plan);
    if (step) return { ...step, reason: { idea: "winning-line" } };
    const seen = memory.seen || new Set();
    // Never back to a position this game has already had: that is how a hint goes round in circles. Drawing
    // is the exception, since going round the stock comes back to where it started.
    const fresh = (move) => {
      if (move.draw) return true;
      const after = copy(state);
      apply(game, after, move, drawCount);
      return !seen.has(game.encode(after));
    };
    if (memory.line) {
      const key = game.encode(state);
      const step = memory.line.find((s) => s.key === key);
      if (step) return step.move;
      memory.line = null;
    }
    const moves = (ranking ? ranking() : game.candidateMoves(state)).filter(fresh);
    const best = moves.find((move) => !move.reason.heldBack);
    if (best) return best;
    const wayOut = () => {
      const line = lines && game.escapeLine && game.escapeLine(state, drawCount, seen);
      if (!line) return null;
      memory.line = keyed(game, state, line, drawCount);
      return line[0];
    };
    const first = game.linesFirst ? wayOut() : null;
    if (first) return first;
    if (game.stockCouldHelp(state, drawCount)) return { draw: true };
    return (game.linesFirst ? null : wayOut()) || moves[0] || null; // last, a move held back, now that nothing else helps
  }

  Solitaire.hints = { next, apply };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
