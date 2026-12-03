/*
  A player that sees only what a person sees, for measuring how much a lesson's rule is worth. It is not
  loaded by the page: tools/odds/run.js uses it to write js/data/odds.js, and tests/odds.test.js checks it.

  Unlike the solver (js/solvers/klondike-solver.js), it never looks at a face-down card. Each turn it makes the
  best move by the game's own hint ranking (candidateMoves), skipping any move that would bring back a
  position it has already seen; with nothing to make, it draws from the stock, and it stops once a whole pass
  through the stock brings nothing new. In FreeCell, safe cards go home on their own after each move, as they
  do on the table.

  A lesson's rule can be switched on or off, so the same deals can be played both ways:
    deepest     Klondike: turn over the column with the most hidden cards first (off: any column, at random)
    holdBack    Klondike: keep a card out of its foundation while a card of the other colour may need it
                (off: every card goes home as soon as it can)
    borrow      Klondike: when stuck, bring a card down from a foundation if that lets a hidden card turn over
    cellsFirst  FreeCell: park a card in a free cell rather than an empty column (off: the empty column first)
  The rest of the ranking is the hint ranking as it is. Moves it ranks equally are made in the order a player
  scans the table: the waste or free cells, then the columns left to right.
*/
(function (Solitaire) {
  "use strict";

  const { seededRandom } = Solitaire.cards;

  // The hint ranking's own choices, as each rule stands by default.
  const DEFAULTS = { deepest: true, holdBack: true, borrow: false, cellsFirst: false };

  const clone = (state) => JSON.parse(JSON.stringify(state));

  function apply(game, state, move, drawCount) {
    if (move.draw) return game.draw(state, drawCount);
    if (move.target.type === "foundation") return game.moveToFoundation(state, move.source);
    if (move.target.type === "cell") return game.moveToCell(state, move.source, move.target.index);
    return game.moveToColumn(state, move.source, move.target.col);
  }

  // Where a move's card sits in a player's scan of the table: the waste or free cells, then the columns.
  function scanOrder(source) {
    const { location, index } = source;
    if (location === "waste") return -1;
    if (location.startsWith("cell")) return -10 + Number(location.slice(4));
    return Number(location.slice(7)) * 100 + index;
  }

  // The hint ranking with the rules applied: the moves worth making, best first.
  function ranked(game, state, rules, random) {
    const moves = game.candidateMoves(state).map((move) => ({ ...move }));
    for (const move of moves) {
      const idea = move.reason && move.reason.idea;
      if (game.id === "klondike") {
        if (!rules.deepest && idea === "reveal") move.priority = 80 + random();
        if (!rules.holdBack && idea === "unsafe-home") move.priority = 100;
      } else if (rules.cellsFirst) {
        // Uncovering a card: into a free cell (10) before an empty column (25 by the hint ranking), and a
        // parked card stays put rather than filling an empty column (20). Freeing a card for its foundation
        // already prefers the free cell.
        if (idea === "uncover" && move.reason.toEmpty) move.priority = 9;
        if (idea === "cell-to-empty") move.priority = 8;
      }
    }
    return moves.sort((a, b) => b.priority - a.priority || scanOrder(a.source) - scanOrder(b.source));
  }

  // Klondike, when stuck: a card brought down from a foundation that lets a hidden card turn over.
  function borrowing(game, state) {
    for (let f = 0; f < state.foundations.length; f++) {
      const pile = state.foundations[f];
      if (pile.length < 2) continue; // an ace has nowhere to go
      const source = { location: "foundation" + f, index: pile.length - 1 };
      for (let col = 0; col < state.tableau.length; col++) {
        if (!game.canMoveToColumn(state, source, col)) continue;
        const after = clone(state);
        game.moveToColumn(after, source, col);
        const frees = game.candidateMoves(after).some((m) => m.reason && m.reason.idea === "reveal" && m.target.type === "tableau" && m.target.col === col);
        if (frees) return { source, target: { type: "tableau", col } };
      }
    }
    return null;
  }

  const won = (game, state) => game.isWon(state) || (game.id === "klondike" && game.canAutoFinish(state));

  // The move the player makes next, other than drawing, or null: the best-ranked one that brings no position
  // already seen, then (if borrowing, and the stock can't help) a borrow.
  function choose(game, state, options = {}, { random = Math.random, seen = new Set() } = {}) {
    const rules = { ...DEFAULTS, ...options };
    const drawCount = rules.drawCount || 1;
    const fresh = (move) => {
      const after = clone(state);
      apply(game, after, move, drawCount);
      return !seen.has(game.encode(after));
    };
    const move = ranked(game, state, rules, random).find(fresh);
    if (move) return move;
    if (rules.borrow && game.id === "klondike" && !game.stockCouldHelp(state, drawCount)) {
      const borrow = borrowing(game, state);
      if (borrow && fresh(borrow)) return borrow;
    }
    return null;
  }

  // Plays numbered deal `number` to the end; true when it is won.
  function play(game, number, options = {}) {
    const drawCount = options.drawCount || 1;
    const random = seededRandom((number * 2654435761) >>> 0); // for "any column, at random"
    const state = game.deal(seededRandom(number));
    const seen = new Set([game.encode(state)]);
    let idle = 0; // draws in a row with nothing else made
    for (let turn = 0; turn < 3000; turn++) {
      if (won(game, state)) return true;
      const move = choose(game, state, options, { random, seen });
      if (move) {
        apply(game, state, move, drawCount);
        idle = 0;
      } else if (game.table.stock && game.canDraw(state) && game.stockCouldHelp(state, drawCount) && idle <= state.stock.length + state.waste.length) {
        game.draw(state, drawCount);
        idle++;
      } else {
        return false;
      }
      if (game.id === "freecell") for (const source of game.autoFinishSources(state)) game.moveToFoundation(state, source);
      seen.add(game.encode(state));
    }
    return false;
  }

  // The measurements: for each lesson with a rule to measure, its game and the rule played both ways.
  const experiments = {
    "klondike-deepest": { game: "klondike", rule: "deepest" },
    "klondike-hold-back": { game: "klondike", rule: "holdBack" },
    "klondike-borrow": { game: "klondike", rule: "borrow" },
    "freecell-empty-column": { game: "freecell", rule: "cellsFirst" },
  };

  // Plays deals first … first + count − 1 with the experiment's rule on and off: { with, without } wins.
  function measure(games, id, first, count) {
    const { game: gameId, rule } = experiments[id];
    const game = games[gameId];
    const tally = { with: 0, without: 0 };
    for (let n = first; n < first + count; n++) {
      if (play(game, n, { [rule]: true })) tally.with++;
      if (play(game, n, { [rule]: false })) tally.without++;
    }
    return tally;
  }

  Solitaire.players = Solitaire.players || {};
  Solitaire.players.bySight = { DEFAULTS, ranked, choose, play, experiments, measure };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
