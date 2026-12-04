/*
  A Klondike solver, with no page code, for checking deals before they are offered as winnable, and for
  noticing when a move has lost a deal that could have been won (the table runs it a little at a time).

  It plays with every card known (the face-down cards too), the usual way solvers define a winnable deal:
  a real player can still lose a winnable deal by guessing wrong. It follows the game's own rules: Draw One
  or Draw Three, unlimited passes through the stock, kings only into empty columns, and cards may come back
  down from the foundations.

  It answers "win" with a plan, "notFound" when the search ran out of moves to try, or "unknown" when it hit
  its effort limit. A "win" is only trusted after replay() has played the plan through the real rules in
  js/games/klondike.js. Its usual search leaves out moves that rarely matter, so its "notFound" is not a proof
  the deal can't be won; with { complete: true } it leaves out only moves that can't help, and its "notFound"
  is a proof.

  Inside, cards are numbers 0–51 (suit index × 13 + rank − 1). The stock and waste are one list in the order
  the cards are drawn, with a count of how many are in the waste: drawing and turning the pile over then
  only move that count, exactly as the game does.
*/
(function (Solitaire) {
  "use strict";

  const { SUITS } = Solitaire.cards;

  const suitOf = (c) => (c / 13) | 0;
  const rankOf = (c) => (c % 13) + 1;
  const isRed = (c) => suitOf(c) === 1 || suitOf(c) === 2;
  const toInt = (card) => SUITS.indexOf(card.suit) * 13 + card.rank - 1;
  const fits = (card, pile) =>
    pile.length ? rankOf(pile[pile.length - 1]) === rankOf(card) + 1 && isRed(pile[pile.length - 1]) !== isRed(card) : rankOf(card) === 13;

  // From the game's state to the solver's: columns with their count of face-down cards, foundation heights,
  // and the stock and waste as one list in draw order (waste bottom to top, then the stock from the top down).
  function fromGame(state) {
    return {
      cols: state.tableau.map((pile) => pile.map(toInt)),
      down: state.tableau.map((pile) => pile.filter((card) => !card.faceUp).length),
      found: SUITS.map((_, i) => state.foundations[i].length),
      talon: [...state.waste.map(toInt), ...state.stock.map(toInt).reverse()],
      drawn: state.waste.length,
    };
  }

  const canFound = (s, c) => s.found[suitOf(c)] === rankOf(c) - 1;

  // A card no card left in play could need to build on: both foundations of the other colour hold the rank below.
  // Strictly (for a complete search), the other suit of its own colour must also hold two ranks below. Without
  // that, a chain can need it: with the 4♠ and 4♣ home but the 2♦ hidden under the 3♦, the 5♥ may have to come
  // back down so the 4♠ can come down onto it and take the 3♦.
  function isSafe(s, c, strict = false) {
    const r = rankOf(c);
    if (r <= 2) return true;
    const red = isRed(c);
    for (let i = 0; i < 4; i++) {
      if ((i === 1 || i === 2) !== red && s.found[i] < r - 1) return false;
      if (strict && (i === 1 || i === 2) === red && i !== suitOf(c) && s.found[i] < r - 2) return false;
    }
    return true;
  }

  // Waste counts at which each stock and waste card can be on top, drawing (and turning the pile over) only.
  function reachable(s, drawCount) {
    const n = s.talon.length;
    if (drawCount === 1) return Array.from({ length: n }, (_, i) => i + 1);
    const seen = new Set();
    const tops = [];
    let pos = s.drawn;
    if (pos > 0) tops.push(pos);
    while (!seen.has(pos)) {
      seen.add(pos);
      pos = pos === n ? 0 : Math.min(pos + drawCount, n);
      if (pos > 0 && !tops.includes(pos)) tops.push(pos);
    }
    return tops;
  }

  const copy = (s) => ({ cols: s.cols.slice(), down: s.down.slice(), found: s.found.slice(), talon: s.talon, drawn: s.drawn });

  // Lifting cards off a column turns over the face-down card they uncover.
  function liftFrom(s, col, index) {
    const pile = s.cols[col];
    const cards = pile.slice(index);
    s.cols[col] = pile.slice(0, index);
    if (index > 0 && s.down[col] >= index) s.down[col] = index - 1;
    return cards;
  }

  function takeFromTalon(s, pos) {
    const card = s.talon[pos - 1];
    s.talon = s.talon.slice(0, pos - 1).concat(s.talon.slice(pos));
    s.drawn = pos - 1;
    return card;
  }

  function key(s, drawCount) {
    const cols = s.cols.map((pile, i) => s.down[i] + ":" + String.fromCharCode(...pile.map((c) => 48 + c))).sort();
    const talon = drawCount === 1 ? s.talon.slice().sort((a, b) => a - b) : s.talon;
    return s.found.join(",") + "|" + cols.join("|") + "|" + String.fromCharCode(...talon.map((c) => 48 + c)) + (drawCount === 1 ? "" : "@" + s.drawn);
  }

  // Send home every card no other card could need (strictly so, for a complete search). In Draw One a stock or
  // waste card can always be reached without disturbing the others, so those go too; in Draw Three taking one out
  // shifts what comes up later.
  function autoMoves(s, drawCount, plan, strict) {
    let progress = true;
    while (progress) {
      progress = false;
      for (let col = 0; col < 7; col++) {
        const pile = s.cols[col];
        if (pile.length > s.down[col]) {
          const c = pile[pile.length - 1];
          if (canFound(s, c) && isSafe(s, c, strict)) {
            liftFrom(s, col, pile.length - 1);
            s.found[suitOf(c)]++;
            plan.push({ from: "tableau", col, index: pile.length - 1, to: "foundation" });
            progress = true;
          }
        }
      }
      if (drawCount === 1) {
        for (let pos = 1; pos <= s.talon.length; pos++) {
          const c = s.talon[pos - 1];
          if (canFound(s, c) && isSafe(s, c, strict)) {
            takeFromTalon(s, pos);
            s.found[suitOf(c)]++;
            plan.push({ from: "talon", card: c, to: "foundation" });
            progress = true;
            pos--;
          }
        }
      }
    }
  }

  // Candidate moves from a position, most promising first. Moves that change nothing (a king that heads its
  // column moving to another empty one, shuffling a run between two equivalent cards) are left out.
  // The usual search also leaves out moves that rarely matter: splitting a run unless the card it uncovers can
  // then go home or take a stock card, and bringing a foundation card back down unless a card could build on
  // it. With `complete`, those are tried too, and only a card no card could need, however many come back down
  // (isSafe, strictly), stays home. Only a complete search that finds nothing shows a deal can't be won.
  function moves(s, drawCount, complete = false) {
    const found = [];
    const reveal = [];
    const other = [];
    const tops = reachable(s, drawCount);
    const firstEmpty = s.cols.findIndex((pile) => !pile.length);

    for (let col = 0; col < 7; col++) {
      const pile = s.cols[col];
      if (pile.length > s.down[col] && canFound(s, pile[pile.length - 1])) found.push({ from: "tableau", col, index: pile.length - 1, to: "foundation" });
    }
    for (const pos of tops) {
      if (canFound(s, s.talon[pos - 1])) found.push({ from: "talon", pos, to: "foundation" });
    }

    for (let col = 0; col < 7; col++) {
      const pile = s.cols[col];
      for (let index = s.down[col]; index < pile.length; index++) {
        const head = pile[index];
        const below = index > 0 ? pile[index - 1] : -1;
        let useful;
        if (index === s.down[col]) {
          useful = index > 0 || rankOf(head) !== 13; // turns a card over, or empties the column
        } else {
          // Splitting a run only helps if the card it uncovers can then go home or take a stock card (searching
          // completely, any split is tried).
          useful = complete || canFound(s, below) || tops.some((pos) => fits(s.talon[pos - 1], [below]));
        }
        if (!useful) continue;
        for (let to = 0; to < 7; to++) {
          if (to === col || !fits(head, s.cols[to])) continue;
          if (!s.cols[to].length && to !== firstEmpty) continue;
          const move = { from: "tableau", col, index, to: "tableau", toCol: to };
          if (index === s.down[col] && index > 0) reveal.push({ move, weight: s.down[col] });
          else other.push(move);
        }
      }
    }
    reveal.sort((a, b) => b.weight - a.weight);

    const fromTalon = [];
    for (const pos of tops) {
      const c = s.talon[pos - 1];
      for (let to = 0; to < 7; to++) {
        if (!fits(c, s.cols[to]) || (!s.cols[to].length && to !== firstEmpty)) continue;
        fromTalon.push({ from: "talon", pos, to: "tableau", toCol: to });
      }
    }

    // A foundation card comes back down only when a stock card or a column's run could then build on it
    // (or, searching completely, when it isn't safe home).
    const back = [];
    for (let f = 0; f < 4; f++) {
      if (s.found[f] < 3) continue;
      const c = f * 13 + s.found[f] - 1;
      if (isSafe(s, c, complete)) continue;
      const wanted = (x) => rankOf(x) === rankOf(c) - 1 && isRed(x) !== isRed(c);
      const someoneWants = tops.some((pos) => wanted(s.talon[pos - 1])) || s.cols.some((pile, i) => pile.slice(s.down[i]).some(wanted));
      if (!someoneWants && !complete) continue;
      for (let to = 0; to < 7; to++) {
        if (fits(c, s.cols[to]) && (s.cols[to].length || (complete && to === firstEmpty))) back.push({ from: "foundation", suit: f, to: "tableau", toCol: to });
      }
    }

    return [...found, ...reveal.map((r) => r.move), ...fromTalon, ...other, ...back];
  }

  function apply(s, move) {
    const next = copy(s);
    let cards;
    if (move.from === "tableau") cards = liftFrom(next, move.col, move.index);
    else if (move.from === "talon") cards = [takeFromTalon(next, move.pos)];
    else cards = [move.suit * 13 + --next.found[move.suit]];
    if (move.to === "foundation") next.found[suitOf(cards[0])]++;
    else next.cols[move.toCol] = next.cols[move.toCol].concat(cards);
    // The plan names stock and waste cards by card, since where they sit changes as the game is replayed.
    const planned = move.from === "talon" ? { from: "talon", card: cards[0], to: move.to, toCol: move.toCol } : move;
    return { next, planned };
  }

  // A search for a way to win that can be run a little at a time, so the page can think between frames:
  // step(budget) examines up to `budget` more positions and returns the result once there is one, null until
  // then. Options: drawCount (1 or 3), maxNodes (effort limit, positions examined), complete (see moves).
  // The search is depth-first, most promising move first, with every position it has examined remembered.
  function search(gameState, { drawCount = 1, maxNodes = 200000, complete = false } = {}) {
    const seen = new Set();
    let nodes = 0;
    let limited = false;
    let result = null;
    const plan = [];
    const stack = []; // a frame for each position being searched: { s, before, moves, i }

    // Looks at a position: true if it's won, false if it's been seen or the effort limit is reached, or
    // null once its moves are on the stack to try.
    function enter(s) {
      const before = plan.length;
      s = copy(s);
      autoMoves(s, drawCount, plan, complete);
      if (s.found.every((n) => n === 13)) return true;
      const k = key(s, drawCount);
      if (seen.has(k) || ++nodes > maxNodes) {
        if (nodes > maxNodes) limited = true;
        plan.length = before;
        return false;
      }
      seen.add(k);
      stack.push({ s, before, moves: moves(s, drawCount, complete), i: 0 });
      return null;
    }

    const finish = (won) => {
      result = { result: won ? "win" : limited ? "unknown" : "notFound", plan: won ? plan.slice() : null, nodes };
      stack.length = 0;
      return result;
    };

    let started = false;
    function step(budget = Infinity) {
      if (result) return result;
      if (!started) {
        started = true;
        const first = enter(fromGame(gameState));
        if (first !== null) return finish(first);
      }
      const stopAt = nodes + budget;
      while (stack.length) {
        if (nodes >= stopAt) return null;
        const frame = stack[stack.length - 1];
        if (limited || frame.i >= frame.moves.length) {
          // Nothing more to try here: back up to the position before, taking back the move that led here.
          plan.length = frame.before;
          stack.pop();
          if (stack.length) plan.pop();
          continue;
        }
        const { next, planned } = apply(frame.s, frame.moves[frame.i++]);
        plan.push(planned);
        const entered = enter(next);
        if (entered === true) return finish(true);
        if (entered === false) plan.pop();
      }
      return finish(false);
    }

    return { step, get nodes() { return nodes; } };
  }

  // Search for a way to win, all at once. Options as for search().
  const solve = (gameState, options) => search(gameState, options).step();

  // Play a plan through the real rules. True only if every move is legal there and the game ends won.
  // gameState is changed; pass a copy.
  function replay(game, gameState, plan, drawCount) {
    const id = (c) => SUITS[suitOf(c)] + rankOf(c);
    for (const step of plan) {
      let source;
      if (step.from === "talon") {
        // Draw (turning the pile over as needed) until the card is on top of the waste.
        const limit = 2 * (gameState.stock.length + gameState.waste.length) + 2;
        for (let i = 0; i < limit; i++) {
          const top = gameState.waste[gameState.waste.length - 1];
          if (top && top.id === id(step.card)) break;
          if (!game.canDraw(gameState)) return false;
          game.draw(gameState, drawCount);
        }
        const top = gameState.waste[gameState.waste.length - 1];
        if (!top || top.id !== id(step.card)) return false;
        source = { location: "waste", index: gameState.waste.length - 1 };
      } else if (step.from === "tableau") {
        source = { location: "tableau" + step.col, index: step.index };
      } else {
        source = { location: "foundation" + step.suit, index: gameState.foundations[step.suit].length - 1 };
      }
      if (step.to === "foundation") {
        if (!game.canMoveToFoundation(gameState, source)) return false;
        game.moveToFoundation(gameState, source);
      } else {
        if (!game.canMoveToColumn(gameState, source, step.toCol)) return false;
        game.moveToColumn(gameState, source, step.toCol);
      }
    }
    return game.isWon(gameState);
  }

  Solitaire.solvers = Solitaire.solvers || {};
  Solitaire.solvers.klondike = { solve, search, replay };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
