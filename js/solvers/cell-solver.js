/*
  A solver for the games played with free cells (js/games/cell-games.js: FreeCell, Baker's Game), with no
  page code: from a position, a way to win, made of the game's own moves. Every card shows in these games,
  so Hint may follow it without peeking at anything. Each game of the family that's on offer gets its own:
  Solitaire.solvers.freecell, Solitaire.solvers.bakers.

  It looks at the most promising position first (best-first), never at one it has already seen, and after each
  move sends home the cards no card could need, as the table does. Its moves are every move the rules allow,
  counting one free cell and one empty column for all of them, and no card ever comes back from a foundation,
  so when it runs out of positions without a win the deal can't be won from there ("notFound"). It answers
  "unknown" when it reaches its effort limit first.

  search(state, { maxNodes }) gives { step(budget) }: each step looks at up to `budget` more positions and
  returns { result: "win" | "notFound" | "unknown", plan, nodes } once there is an answer, null until then.
  solve(state, options) does it all at once.
  A plan is a list of moves ({ source, target, card }, card being the code of the card that moves), the cards
  sent home after each included and marked auto, so it can be followed whether or not the table sends those
  home itself. replay(game, state, plan) plays a plan
  through the rules, sending those cards home after each move as the table does, and says whether it ends won.
  It changes state; pass a copy.

  A position looks more promising with more cards home, the next card each foundation needs nearer the top of
  its column, fewer cards sitting on lower ones, and more free spaces, an empty column counting as two free
  cells: the measure of the "Keep a column empty" lesson's player (js/solvers/sight-player.js), weighted more
  towards digging out the cards the foundations need next. On FreeCell's deals 1 to 600 that left 1 deal
  unsettled within 100,000 positions, against 4.
*/
(function (Solitaire) {
  "use strict";

  const { SUITS, encodeCard } = Solitaire.cards;
  const EMPTY_COLUMN = 2; // an empty column is worth this many free cells

  // Where the movable sequence at the top of a column starts, by the game's build rule.
  function runStart(game, pile) {
    let start = pile.length - 1;
    while (start > 0 && game.follows(pile[start - 1], pile[start])) start--;
    return start;
  }

  // The same key whichever free cell or column holds what.
  const keyOf = (state) =>
    state.cells.map((p) => (p.length ? encodeCard(p[0]) : "")).sort().join("") +
    "/" + state.foundations.map((p) => p.length).join(",") +
    "/" + state.tableau.map((p) => p.map(encodeCard).join("")).sort().join("|");

  // Every move worth trying: any card or run that can move, home, to a column (one empty column stands for
  // all) or to the first free cell. A whole column into an empty one changes nothing.
  function movesFrom(game, state) {
    const moves = [];
    const sources = [];
    state.cells.forEach((pile, i) => pile.length && sources.push({ location: "cell" + i, index: 0 }));
    state.tableau.forEach((pile, col) => {
      if (pile.length) for (let index = runStart(game, pile); index < pile.length; index++) sources.push({ location: "tableau" + col, index });
    });
    const cell = state.cells.findIndex((pile) => !pile.length);
    for (const source of sources) {
      const column = source.location.startsWith("tableau") && state.tableau[Number(source.location.slice(7))];
      const card = column ? column[source.index] : state.cells[Number(source.location.slice(4))][0];
      const code = encodeCard(card);
      if (game.canMoveToFoundation(state, source)) moves.push({ source, target: { type: "foundation" }, card: code });
      let triedEmpty = false;
      state.tableau.forEach((pile, col) => {
        if (pile.length && !game.follows(pile[pile.length - 1], card)) return; // the rules' first test, made cheaply
        if ((!pile.length && triedEmpty) || !game.canMoveToColumn(state, source, col)) return;
        if (!pile.length) {
          triedEmpty = true;
          if (column && source.index === 0) return;
        }
        moves.push({ source, target: { type: "tableau", col }, card: code });
      });
      if (cell >= 0 && column && source.index === column.length - 1) moves.push({ source, target: { type: "cell", index: cell }, card: code });
    }
    return moves;
  }

  // A position to change, sharing the cards (moves never change a card) but not the piles.
  const copy = (state) => ({
    cells: state.cells.map((pile) => pile.slice()),
    foundations: state.foundations.map((pile) => pile.slice()),
    tableau: state.tableau.map((pile) => pile.slice()),
  });

  function apply(game, state, move) {
    if (move.target.type === "foundation") return game.moveToFoundation(state, move.source);
    if (move.target.type === "cell") return game.moveToCell(state, move.source, move.target.index);
    return game.moveToColumn(state, move.source, move.target.col);
  }

  // The cards no card could need, sent home one at a time: the moves, marked auto.
  function sendHome(game, state) {
    const sent = [];
    for (const source of game.autoFinishSources(state)) {
      const { cards } = game.moveToFoundation(state, source);
      sent.push({ source, target: { type: "foundation" }, auto: true, card: encodeCard(cards[0]) });
    }
    return sent;
  }

  function outlook(state) {
    let value = 0;
    state.foundations.forEach((pile, f) => {
      value += 100 * pile.length;
      if (pile.length === 13) return;
      for (const column of state.tableau) {
        const at = column.findIndex((card) => card.suit === SUITS[f] && card.rank === pile.length + 1);
        if (at >= 0) {
          value -= 15 * (column.length - 1 - at);
          break;
        }
      }
    });
    value += 10 * state.cells.filter((pile) => !pile.length).length;
    value += 10 * EMPTY_COLUMN * state.tableau.filter((pile) => !pile.length).length;
    for (const column of state.tableau) {
      let lowest = Infinity;
      for (const card of column) {
        if (card.rank > lowest) value -= 6;
        else lowest = card.rank;
      }
    }
    return value;
  }

  // A queue that hands back the most promising position first (a binary heap); among equals, the older.
  const better = (a, b) => a.value > b.value || (a.value === b.value && a.order < b.order);
  function push(heap, node) {
    heap.push(node);
    for (let i = heap.length - 1; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (!better(heap[i], heap[parent])) break;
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
        if (left < heap.length && better(heap[left], heap[best])) best = left;
        if (left + 1 < heap.length && better(heap[left + 1], heap[best])) best = left + 1;
        if (best === i) break;
        [heap[best], heap[i]] = [heap[i], heap[best]];
        i = best;
      }
    }
    return top;
  }

  // Positions are kept encoded (game.encode), with the moves that led to each from its parent, to keep a
  // large search small in memory.
  function search(game, gameState, { maxNodes = 100000 } = {}) {
    let result = null;
    let order = 0;
    const seen = new Set();
    const queue = [];

    const planTo = (node) => {
      const steps = [];
      for (let n = node; n; n = n.parent) steps.unshift(...n.steps);
      return steps;
    };
    const finish = (outcome, node) => {
      result = { result: outcome, plan: node ? planTo(node) : null, nodes: seen.size };
      queue.length = 0;
      return result;
    };

    let started = false;
    function step(budget = Infinity) {
      if (result) return result;
      if (!started) {
        started = true;
        const state = JSON.parse(JSON.stringify(gameState));
        const root = { code: null, parent: null, steps: sendHome(game, state), value: outlook(state), order: order++ };
        if (game.isWon(state)) return finish("win", root);
        root.code = game.encode(state);
        seen.add(keyOf(state));
        push(queue, root);
      }
      const stopAt = seen.size + budget;
      while (queue.length) {
        if (seen.size >= stopAt) return null;
        const node = pop(queue);
        const state = game.decode(node.code);
        for (const move of movesFrom(game, state)) {
          const after = copy(state);
          apply(game, after, move);
          const steps = [move, ...sendHome(game, after)];
          const key = keyOf(after);
          if (seen.has(key)) continue;
          seen.add(key);
          const child = { code: game.encode(after), parent: node, steps, value: outlook(after), order: order++ };
          if (game.isWon(after)) return finish("win", child);
          if (seen.size > maxNodes) return finish("unknown");
          push(queue, child);
        }
      }
      return finish("notFound");
    }

    return { step, get nodes() { return seen.size; } };
  }


  // The moves marked auto are passed over: the cards no card could need go home after every move here, as
  // they do on the table, and as they did while the plan was found.
  function replay(game, state, plan) {
    const home = () => {
      for (const source of game.autoFinishSources(state)) game.moveToFoundation(state, source);
    };
    home();
    for (const move of plan) {
      if (move.auto) continue;
      const legal =
        move.target.type === "foundation"
          ? game.canMoveToFoundation(state, move.source)
          : move.target.type === "cell"
            ? game.canMoveToCell(state, move.source, move.target.index)
            : game.canMoveToColumn(state, move.source, move.target.col);
      if (!legal) return false;
      apply(game, state, move);
      home();
    }
    return game.isWon(state);
  }

  // A game's own solver. complete: its "notFound" is always a proof (js/core/lost-move.js needs no second
  // search to be sure).
  const solverFor = (game) => ({
    solve: (gameState, options) => search(game, gameState, options).step(),
    search: (gameState, options) => search(game, gameState, options),
    replay,
    complete: true,
  });

  Solitaire.solvers = Solitaire.solvers || {};
  for (const game of Object.values(Solitaire.games)) if (game.family === "cells") Solitaire.solvers[game.id] = solverFor(game);
})((globalThis.Solitaire = globalThis.Solitaire || {}));
