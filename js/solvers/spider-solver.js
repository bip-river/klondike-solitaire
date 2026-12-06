/*
  A Spider solver, with no page code, for checking deals before they are offered as winnable. The page doesn't
  load it: it is for tools/deals/spider.js and the tests.

  It plays with every card known, the face-down cards and the stock too, the usual way solvers define a
  winnable deal: a real player can still lose a winnable deal by guessing wrong. It follows the game's own
  rules (js/games/spider.js): build down on any suit, move only cards in one suit and in order, any card or
  such run into an empty column, a row dealt from the stock at any time, and a finished run leaving the table
  as soon as it is made.

  It answers "win" with a plan, or "unknown". It never says a deal can't be won: Spider's positions are far
  too many to try them all, so finding nothing proves nothing. A "win" is only trusted after replay() has
  played the plan through the real rules.

  How it looks. A game of Spider falls into stages, one before each row dealt from the stock and one after the
  last. Within a stage it takes the most promising position first, judging a position by what a player would
  (see worth): finished runs, hidden cards turned over, empty columns, cards joined in one suit, and against
  those, cards lying on the wrong card. When a stage's effort is spent, or its best position hasn't been
  bettered for a while, the best few hundred positions each deal the row, and the best thirty of what that
  leaves start the next stage.

  The search is fickle: a small change early on sends it down another road, and the roads differ more than
  any change to the judging does. So a deal is tried several times, each try with its own small nudge to the
  judging, short tries first and patient ones after (see TRIES). One try wins about four four-suit deals in
  ten; twelve win about eight.

  The position in small, what it is worth and the moves from it are the game's own (small, in
  js/games/spider.js), which Hint uses too: a card is suit × 16 + rank, and a column a list of cards with .h,
  how many of its first cards are face down.
*/
(function (Solitaire) {
  "use strict";

  const { from: fromGame, column, worth, mark, settle, eachMove, push, pop, RUN_HOME } = Solitaire.games.spider.small;

  const COLUMNS = 10;
  const RUNS = 8;

  const NUDGE = 3; // how far a try's nudge can move a position's worth, either way

  const STAGE = 20000; // positions looked at in a stage, at most
  const LAST = 60000; // and in the last, with the stock empty
  const KEEP = 300; // the best positions of a stage, each of which deals the row
  const WIDTH = 30; // the best of those, after the row, that start the next stage

  // A try gives up on a stage once this many positions have gone by without a better one: short tries first.
  const TRIES = [1000, 1000, 3000, 3000, 3000, 3000, Infinity, Infinity, Infinity, Infinity, Infinity, Infinity];

  const DEAL = -1; // a move is DEAL, or (from column << 8) | (cards moved << 4) | to column

  // One try: seed picks its nudge (0 for none), patience is how long a stage may go without a better position.
  function attempt(start, seed, patience) {
    const stock = start.stock;
    let nodes = 0;

    // What a position is worth, and its key. The key takes the columns in order: a row dealt later lands a
    // particular card on each, so which column is which matters. Two positions that share a key by chance cost
    // the search one position, never a wrong answer: every win is replayed.
    function finish(node) {
      let h = node.done * RUN_HOME;
      let x = 0x811c9dc5;
      let y = 0x2545f491;
      for (let c = 0; c < COLUMNS; c++) {
        const col = node.cols[c];
        h += worth(col);
        if (col.a === undefined) mark(col);
        x = Math.imul(x ^ col.a, 16777619);
        x ^= x >>> 13;
        y = Math.imul(y + col.b, 0x5bd1e995);
        y ^= y >>> 15;
      }
      if (seed) h += ((Math.imul(x ^ seed, 0x9e3779b1) >>> 24) / 127.5 - 1) * NUDGE;
      node.h = h;
      node.key = (x >>> 0) * 2097152 + (y >>> 11);
      return node;
    }

    function moves(node, out) {
      eachMove(node.cols, (cols, done, from, count, to) => {
        out.push(finish({ cols, left: node.left, done: node.done + done, parent: node, move: (from << 8) | (count << 4) | to }));
      });
    }

    function deal(node) {
      const next = [];
      let done = node.done;
      for (let c = 0; c < COLUMNS; c++) {
        const col = column(node.cols[c].concat([stock[node.left - 1 - c]]), node.cols[c].h);
        done += settle(col);
        next.push(col);
      }
      return finish({ cols: next, left: node.left - COLUMNS, done, parent: node, move: DEAL });
    }

    function plan(node) {
      const steps = [];
      for (let at = node; at.parent; at = at.parent) {
        steps.push(at.move === DEAL ? { deal: true } : { from: at.move >> 8, count: (at.move >> 4) & 15, to: at.move & 15 });
      }
      return steps.reverse();
    }

    let beam = [finish({ cols: start.cols, left: stock.length, done: start.done, parent: null, move: 0 })];
    if (beam[0].done === RUNS) return { result: "win", plan: [], nodes };
    for (;;) {
      const left = beam[0].left;
      const budget = left ? STAGE : LAST;
      const seen = new Set();
      let heap = []; // the positions waiting, the most promising at the front
      const kept = []; // the stage's best positions, the least of them first once there are KEEP
      const keep = (node) => {
        if (kept.length < KEEP) {
          kept.push(node);
          if (kept.length === KEEP) kept.sort((p, q) => p.h - q.h);
          return;
        }
        if (node.h <= kept[0].h) return;
        let i = 0;
        while (i + 1 < KEEP && kept[i + 1].h < node.h) {
          kept[i] = kept[i + 1];
          i++;
        }
        kept[i] = node;
      };
      for (const node of beam) {
        if (seen.has(node.key)) continue;
        seen.add(node.key);
        push(heap, node);
        keep(node);
      }
      let looked = 0;
      let best = -Infinity;
      let since = 0;
      const out = [];
      while (heap.length && looked < budget && looked - since < patience) {
        const node = pop(heap);
        looked++;
        if (node.h > best) {
          best = node.h;
          since = looked;
        }
        out.length = 0;
        moves(node, out);
        for (const child of out) {
          if (seen.has(child.key)) continue;
          seen.add(child.key);
          if (child.done === RUNS) return { result: "win", plan: plan(child), nodes: nodes + looked };
          push(heap, child);
          keep(child);
        }
        // A position that isn't among the best "positions still to look at" can never be reached in this
        // stage, so the waiting list is cut back to those when it has grown to several times as many.
        if (heap.length > 4 * (budget - looked) + 1000) {
          heap.sort((p, q) => q.h - p.h); // a list sorted best first is a heap as it stands
          heap.length = budget - looked;
        }
      }
      nodes += looked;
      if (!left) return { result: "unknown", nodes };
      const dealt = new Map();
      for (const node of kept) {
        const next = deal(node);
        if (next.done === RUNS) return { result: "win", plan: plan(next), nodes };
        if (!dealt.has(next.key)) dealt.set(next.key, next);
      }
      beam = [...dealt.values()].sort((p, q) => q.h - p.h).slice(0, WIDTH);
    }
  }

  // Look for a way to win from the game's state, in up to `tries` tries (at most TRIES.length).
  // Returns { result: "win", plan, nodes, tries } or { result: "unknown", nodes, tries }; nodes counts the
  // positions looked at over every try made, and tries the tries made.
  function solve(state, { tries = TRIES.length } = {}) {
    let nodes = 0;
    const most = Math.min(tries, TRIES.length);
    for (let t = 0; t < most; t++) {
      const result = attempt(fromGame(state), t && t * 7919 + 1, TRIES[t]);
      nodes += result.nodes;
      if (result.result === "win") return { result: "win", plan: result.plan, nodes, tries: t + 1 };
    }
    return { result: "unknown", nodes, tries: most };
  }

  // Play a plan through the game's own rules, sending each finished run home as the table does. True only if
  // every step was legal and the game ends won. It changes the state it is given.
  function replay(game, state, plan) {
    const home = () => {
      for (const source of game.autoFinishSources(state)) game.moveToFoundation(state, source);
    };
    home();
    for (const step of plan) {
      if (step.deal) {
        if (!game.canDraw(state)) return false;
        game.draw(state);
      } else {
        const source = { location: "tableau" + step.from, index: state.tableau[step.from].length - step.count };
        if (!game.canMoveToColumn(state, source, step.to)) return false;
        game.moveToColumn(state, source, step.to);
      }
      home();
    }
    return game.isWon(state);
  }

  // Not under Solitaire.solvers, where the table looks for a solver to watch a game with: this one can't say a
  // position is lost, and takes seconds where the table has milliseconds.
  Solitaire.dealSolvers = Solitaire.dealSolvers || {};
  Solitaire.dealSolvers.spider = { solve, replay, TRIES };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
