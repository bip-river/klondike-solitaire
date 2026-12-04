/*
  A player that sees only what a person sees, for measuring how much a lesson's rule is worth. It is not
  loaded by the page: tools/odds/run.js uses it to write js/data/odds.js, and tests/odds.test.js checks it.

  Klondike: it plays as Hint suggests (js/core/hints.js), and like Hint, and unlike the solver
  (js/solvers/klondike-solver.js), it never looks at a face-down card to choose a move. Each turn it makes the
  best move by the game's own ranking (candidateMoves), never back to a position it has already had; with
  nothing to make, it draws while a stock card could be played, then looks for a way out that starts by
  bringing cards back down from a foundation, then sends home a card it was holding back. It stops when Hint
  has nothing left, or once a whole pass through the stock brings nothing new.

  FreeCell: every card is face up, so a person can plan, and so does this player. Before each stretch of moves
  it tries up to PLAN positions, the most promising first, and makes the moves to the best position it found,
  never through one already seen this game. A position looks better with more cards home, the next card each
  foundation needs nearer the top of its column, fewer cards sitting on lower ones, and more free spaces.
  Following the most promising line first goes deep fast: most won games are worked out to the end in the
  first search, before the first move, so this is closer to a small solver than to looking a few moves ahead.
  Safe cards go home on their own after each move, as they do on the table. (A first version played FreeCell
  by the hint ranking alone, like Klondike; it won 1 deal in 9, too few to measure a rule by.)

  A lesson's rule can be switched on or off, so the same deals can be played both ways:
    deepest     Klondike: turn over the column with the most hidden cards first (off: any column, at random)
    holdBack    Klondike: keep a card out of its foundation while a card of the other colour may need it
                (off: every card goes home as soon as it can)
    borrow      Klondike: when stuck, bring cards back down from a foundation if that gets a card into play
                (off: never)
    cellsFirst  FreeCell: an empty column is worth two free cells, since it doubles how many cards move
                together, so a free cell is used first (off: it is worth half a free cell, so it is used first)
  Klondike's ranking is otherwise the hint ranking as it is. Moves it ranks equally are made in the order a
  player scans the table: the waste, then the columns left to right.
*/
(function (Solitaire) {
  "use strict";

  const { seededRandom, SUITS, cardColor, encodeCard } = Solitaire.cards;

  // Each rule as the game's Hint has it, for when it isn't the one being measured. Hint suggests a borrow once
  // nothing else helps, and in FreeCell it parks a lone card in a free cell before an empty column.
  // (Klondike's Hint is js/core/hints.js, which the tools and tests load before this file.)
  const DEFAULTS = { deepest: true, holdBack: true, borrow: true, cellsFirst: true };

  // How many positions the FreeCell player looks ahead before each stretch of moves.
  const PLAN = 1000;

  function apply(game, state, move, drawCount) {
    if (move.draw) return game.draw(state, drawCount);
    if (move.target.type === "foundation") return game.moveToFoundation(state, move.source);
    if (move.target.type === "cell") return game.moveToCell(state, move.source, move.target.index);
    return game.moveToColumn(state, move.source, move.target.col);
  }

  // Where a move's card sits in a player's scan of the table: the waste, then the columns.
  function scanOrder(source) {
    const { location, index } = source;
    if (location === "waste") return -1;
    return Number(location.slice(7)) * 100 + index;
  }

  // Klondike's hint ranking with the rules applied: the moves worth making, best first.
  function ranked(game, state, rules, random) {
    const moves = game.candidateMoves(state, { holdBack: rules.holdBack }).map((move) => ({ ...move }));
    for (const move of moves) {
      const idea = move.reason && move.reason.idea;
      if (!rules.deepest && idea === "reveal") move.priority = 80 + random();
      if (!rules.holdBack && idea === "unsafe-home") move.priority = 100;
    }
    return moves.sort((a, b) => b.priority - a.priority || scanOrder(a.source) - scanOrder(b.source));
  }

  const won = (game, state) => game.isWon(state) || (game.id === "klondike" && game.canAutoFinish(state));

  // Klondike: the move the player makes next, other than drawing, or null: Hint's own suggestion
  // (js/core/hints.js), with the rules applied to its ranking and, unless borrowing, no way out that starts by
  // bringing cards down from a foundation. Hint never goes back to a position the game has had (seen); memory
  // keeps a line of moves it has started, from one turn to the next.
  function choose(game, state, options = {}, { random = Math.random, seen = new Set(), memory = {} } = {}) {
    const rules = { ...DEFAULTS, ...options };
    const drawCount = rules.drawCount || 1;
    memory.seen = seen;
    const move = Solitaire.hints.next(game, state, drawCount, memory, { moves: () => ranked(game, state, rules, random), lines: rules.borrow });
    return move && !move.draw ? move : null;
  }

  // ---------------------------------------------------------------------------
  // FreeCell: nothing is hidden, so the player plans
  // ---------------------------------------------------------------------------

  const copy = (state) => ({ cells: state.cells.map((p) => p.slice()), foundations: state.foundations.map((p) => p.slice()), tableau: state.tableau.map((p) => p.slice()) });

  // A position's key, the same whichever free cell or column holds what.
  const positionKey = (state) =>
    state.cells.map((p) => (p.length ? encodeCard(p[0]) : "")).sort().join("") +
    "/" + state.foundations.map((p) => p.length).join(",") +
    "/" + state.tableau.map((p) => p.map(encodeCard).join("")).sort().join("|");

  const follows = (below, card) => below.rank === card.rank + 1 && cardColor(below) !== cardColor(card);

  function runStart(pile) {
    let start = pile.length - 1;
    while (start > 0 && follows(pile[start - 1], pile[start])) start--;
    return start;
  }

  // Every move worth trying: any card or run that can move, to a foundation, a column (one empty column
  // stands for all) or the first free cell. A whole column into an empty one changes nothing.
  function planMoves(game, state) {
    const moves = [];
    const sources = [];
    state.cells.forEach((pile, i) => pile.length && sources.push({ location: "cell" + i, index: 0 }));
    state.tableau.forEach((pile, col) => {
      if (pile.length) for (let index = runStart(pile); index < pile.length; index++) sources.push({ location: "tableau" + col, index });
    });
    const cell = state.cells.findIndex((pile) => !pile.length);
    for (const source of sources) {
      const column = source.location.startsWith("tableau") && state.tableau[Number(source.location.slice(7))];
      if (game.canMoveToFoundation(state, source)) moves.push({ source, target: { type: "foundation" } });
      let triedEmpty = false;
      state.tableau.forEach((pile, col) => {
        if ((!pile.length && triedEmpty) || !game.canMoveToColumn(state, source, col)) return;
        if (!pile.length) {
          triedEmpty = true;
          if (column && source.index === 0) return;
        }
        moves.push({ source, target: { type: "tableau", col } });
      });
      if (cell >= 0 && column && source.index === column.length - 1) moves.push({ source, target: { type: "cell", index: cell } });
    }
    return moves;
  }

  function planApply(game, state, move) {
    apply(game, state, move);
    for (const source of game.autoFinishSources(state)) game.moveToFoundation(state, source);
  }

  // How good a position looks. Cards home count most; then the next card each foundation needs, the nearer the
  // top of its column the better; fewer cards sitting on a lower card (each must move before that one can go
  // home); and free spaces, a free cell counting 10 and an empty column 10 × emptyColumn.
  function outlook(state, emptyColumn) {
    let value = 0;
    state.foundations.forEach((pile, f) => {
      value += 100 * pile.length;
      if (pile.length === 13) return;
      for (const column of state.tableau) {
        const at = column.findIndex((card) => card.suit === SUITS[f] && card.rank === pile.length + 1);
        if (at >= 0) {
          value -= 6 * (column.length - 1 - at);
          break;
        }
      }
    });
    value += 10 * state.cells.filter((pile) => !pile.length).length;
    value += 10 * emptyColumn * state.tableau.filter((pile) => !pile.length).length;
    for (const column of state.tableau) {
      let lowest = Infinity;
      for (const card of column) {
        if (card.rank > lowest) value -= 3;
        else lowest = card.rank;
      }
    }
    return value;
  }

  // A queue that hands back the best-looking position first (a binary heap).
  function push(heap, node) {
    heap.push(node);
    for (let i = heap.length - 1; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (heap[parent].value >= heap[i].value) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  }

  function pop(heap) {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const left = 2 * i + 1;
        let best = i;
        if (left < heap.length && heap[left].value > heap[best].value) best = left;
        if (left + 1 < heap.length && heap[left + 1].value > heap[best].value) best = left + 1;
        if (best === i) break;
        [heap[best], heap[i]] = [heap[i], heap[best]];
        i = best;
      }
    }
    return top;
  }

  // FreeCell: the moves to the best-looking position within `budget` positions ahead, or to a win, never through
  // a position in `seen`; null when every move leads back to one.
  function plan(game, state, options = {}, seen = new Set(), budget = PLAN) {
    const emptyColumn = { ...DEFAULTS, ...options }.cellsFirst ? 2 : 0.5;
    const queue = [{ state, moves: [], value: outlook(state, emptyColumn) }];
    const visited = new Set([positionKey(state)]);
    let best = null;
    for (let looked = 0; queue.length && looked < budget; looked++) {
      const node = pop(queue);
      for (const move of planMoves(game, node.state)) {
        const after = copy(node.state);
        planApply(game, after, move);
        const key = positionKey(after);
        if (visited.has(key) || seen.has(key)) continue;
        visited.add(key);
        const next = { state: after, moves: [...node.moves, move], value: outlook(after, emptyColumn) };
        if (game.isWon(after)) return next.moves;
        if (!best || next.value > best.value) best = next;
        push(queue, next);
      }
    }
    return best && best.moves;
  }

  function planAndPlay(game, number, options) {
    const state = game.deal(seededRandom(number));
    for (const source of game.autoFinishSources(state)) game.moveToFoundation(state, source);
    const seen = new Set([positionKey(state)]);
    for (let stretch = 0; stretch < 400 && !game.isWon(state); stretch++) {
      const moves = plan(game, state, options, seen);
      if (!moves) return false;
      for (const move of moves) {
        planApply(game, state, move);
        seen.add(positionKey(state));
      }
    }
    return game.isWon(state);
  }

  // ---------------------------------------------------------------------------
  // Playing and measuring
  // ---------------------------------------------------------------------------

  // Plays numbered deal `number` to the end; true when it is won.
  function play(game, number, options = {}) {
    if (game.id === "freecell") return planAndPlay(game, number, options);
    const drawCount = options.drawCount || 1;
    const random = seededRandom((number * 2654435761) >>> 0); // for "any column, at random"
    const state = game.deal(seededRandom(number));
    const seen = new Set([game.encode(state)]);
    const memory = {};
    let idle = 0; // draws in a row with nothing else made
    for (let turn = 0; turn < 3000; turn++) {
      if (won(game, state)) return true;
      const move = choose(game, state, options, { random, seen, memory });
      if (move) {
        apply(game, state, move, drawCount);
        idle = 0;
      } else if (game.canDraw(state) && game.stockCouldHelp(state, drawCount) && idle <= state.stock.length + state.waste.length) {
        game.draw(state, drawCount);
        idle++;
      } else {
        return false;
      }
      seen.add(game.encode(state));
    }
    return false;
  }

  // The measurements: for each lesson with a rule to measure, its game, the rule played both ways, and, where
  // it helps, how the player plays in the lesson's words. FreeCell's says nothing: "planning ahead" would
  // undersell a player that mostly works a deal out before moving. Its planner is slow, so the tests replay
  // fewer of its deals.
  const sees = "seeing only what you'd see";
  const experiments = {
    "klondike-deepest": { game: "klondike", rule: "deepest", how: sees },
    "klondike-hold-back": { game: "klondike", rule: "holdBack", how: sees },
    "klondike-borrow": { game: "klondike", rule: "borrow", how: sees },
    "freecell-empty-column": { game: "freecell", rule: "cellsFirst", sample: 20 },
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
  Solitaire.players.bySight = { DEFAULTS, PLAN, ranked, choose, plan, play, experiments, measure };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
