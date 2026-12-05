/*
  Noticing the move that lost a deal: the table asks, a little at a time, whether the game's last positions
  went from one that could be won to one that can't, and if so, which move did it.

  It uses the game's solver, which sees every card. "Could be won" means the solver found a way; "can't" means
  a complete search found none, which is a proof. Klondike's usual search isn't complete, so a second one makes
  sure (js/solvers/klondike-solver.js); FreeCell's always is (js/solvers/cell-solver.js). Anything less
  certain says nothing: a position the solver couldn't settle within its effort limit stops the question, so
  the table never claims a move lost a deal unless it did.

  A deal can't be won again once it's lost, so the positions of a game are won, won, …, lost, lost: the losing
  move is the one between the last position that could be won and the first that can't. The current position
  is looked at first. Only if it's lost does the search go back through earlier positions, most of which it
  will have settled already, while each was the current one.

  Most moves keep a won deal won, and searching afresh each time would cost the most where it tells the least.
  So the way to win found for one position is tried first on the next, played through the real rules (the
  solver's replay): as it was, or without one of its first few moves, the one the player has just made. Only
  when that fails does a search start.

  watch(game, solver, drawCount, options) gives { think, mark, planFor, statusOf }:
  - think(line, ms) works for about ms milliseconds on line, the game's positions so far (game.encode), oldest
    first and the current one last. It returns undefined while it's still working (call it again later), or
    the answer: the index i of the position the losing move was made from (line[i] to line[i + 1]), or -1 when
    there's nothing to say.
  - mark(position, "win") records what's already known, such as a deal from the checked-winnable list.
  - planFor(position) is the way to win it found so far, or null; FreeCell's Hint follows it.
  - statusOf(line) is what's known of line's current position: "win", "lost", "unknown", or undefined.
  options: maxNodes, the solver's effort limit for a position; scoutNodes, a smaller limit for a position that
  comes soon after one the solver couldn't settle (see effort); now, a clock in milliseconds; wantPlans, for a
  game whose Hint follows the ways to win found here (see needsPlan).
*/
(function (Solitaire) {
  "use strict";

  const SLICE = 100; // positions the solver examines between looks at the clock
  const RECOVERY = 5; // after the first position it couldn't settle, this many positions only scout (see effort)

  function watch(game, solver, drawCount, { maxNodes = 100000, scoutNodes = 5000, now = () => performance.now(), wantPlans = false } = {}) {
    const known = new Map(); // position -> "win" | "lost" | "unknown"
    const plans = new Map(); // position -> a way to win it, where one was found
    const planless = new Set(); // positions marked won whose way to win was looked for and not found
    let job = null; // the search under way: { position, nodes, complete, search }
    let misses = 0; // full-effort searches that couldn't settle their position, this game

    const start = (position, nodes, complete) => ({ position, nodes, complete, search: solver.search(game.decode(position), { drawCount, maxNodes: nodes, complete }) });

    // The nearest position before line[i] with an answer, which is where a way to win can be carried from.
    function settledBefore(line, i) {
      for (let j = i - 1; j >= 0; j--) if (known.has(line[j])) return line[j];
      return undefined;
    }

    // How hard to try on line[i], the current position. A loss can only be named after a position that could be
    // won, so that's where the full effort goes. But within a few positions of one the solver couldn't settle,
    // in a hard stretch of the game, a scout's effort is enough to find most wins (most take a few dozen
    // positions), so the watch picks up again once the game gets easier, without spending the full effort on
    // every other move of a hard deal: a win a scout finds there is often followed by another hard position.
    // Each full search that can't settle doubles that stretch (5 positions, then 10, 20, …), so a long game on a
    // deal the solver keeps failing on soon costs only scouts.
    function effort(line, i, from) {
      const stretch = RECOVERY * 2 ** Math.max(0, misses - 1);
      const recent = line.slice(Math.max(0, i - stretch), i);
      const hard = (from !== undefined && known.get(from) === "unknown") || recent.some((p) => known.get(p) === "unknown");
      return hard ? scoutNodes : maxNodes;
    }

    // A position marked won, from a checked list, comes with no way to win it. Where Hint follows these ways
    // (wantPlans), that's still to find: without it Hint would fall back on its own ranking for the first move
    // of a deal, which can be the move that loses it. Looked for once; a search that reaches its effort limit
    // leaves the position won, as marked.
    const needsPlan = (position, status) => wantPlans && status === "win" && !plans.has(position) && !planless.has(position);

    // The position whose answer is needed next, or the answer itself.
    // - A search already under way is finished while its position is still in the game, even if moves have been
    //   made since: dropping it for the newest position each time would, in a hard stretch, never finish any.
    // - Every position after a lost one is lost too, with no search: that keeps a game that goes on after its
    //   deal is lost from costing a proof a move.
    function next(line) {
      const firstLost = line.findIndex((position) => known.get(position) === "lost");
      const status = (i) => (firstLost >= 0 && i > firstLost ? "lost" : known.get(line[i]));
      const last = line.length - 1;
      const current = status(last);
      if (current === undefined || needsPlan(line[last], current)) {
        if (job && line.includes(job.position)) return { position: job.position };
        const from = settledBefore(line, last);
        return { position: line[last], nodes: effort(line, last, from), from };
      }
      if (current !== "lost") return { answer: -1 };
      for (let i = last - 1; i >= 0; i--) {
        const before = status(i);
        if (before === undefined) return { position: line[i], nodes: maxNodes, from: settledBefore(line, i) };
        if (before === "win") return { answer: i };
        if (before === "unknown") return { answer: -1 };
      }
      return { answer: -1 }; // lost from the deal
    }

    // The way to win the position before, if it still wins this one: as it was (the move made was beside the
    // point, like a draw), or without one of its first few moves (the one just made). Steps marked auto are
    // the table's own (FreeCell sends safe cards home itself), so they aren't counted among those moves.
    function carried(position, from) {
      const plan = from !== undefined && plans.get(from);
      if (!plan || !solver.replay) return null;
      const moves = plan.map((_, i) => i).filter((i) => !plan[i].auto).slice(0, 4);
      const tries = [plan, ...moves.map((skip) => plan.filter((_, i) => i !== skip))];
      return tries.find((tried) => solver.replay(game, game.decode(position), tried, drawCount)) || null;
    }

    // Settle one position: a way to win carried over from the position before; else the usual search, since it
    // finds a win quickly; if that finds none, a complete search to prove there is none. True once settled,
    // false if the time ran out first.
    function settle(position, nodes, from, deadline) {
      if (!job || job.position !== position) {
        const plan = carried(position, from);
        if (plan) {
          known.set(position, "win");
          plans.set(position, plan);
          return true;
        }
        job = start(position, nodes, false);
      }
      while (now() < deadline) {
        const found = job.search.step(SLICE);
        if (!found) continue;
        if (found.result === "notFound" && !job.complete && !solver.complete) {
          job = start(position, job.nodes, true);
          continue;
        }
        // A position marked won stays won when the search for its way to win gives up: the list it came from
        // tried harder. That isn't a position the solver couldn't settle, so it doesn't count as a miss.
        if (!(found.result === "unknown" && known.get(position) === "win")) {
          known.set(position, found.result === "win" ? "win" : found.result === "notFound" ? "lost" : "unknown");
          if (found.result === "unknown" && job.nodes >= maxNodes) misses++;
        }
        if (found.plan) plans.set(position, found.plan);
        else if (known.get(position) === "win") planless.add(position);
        job = null;
        return true;
      }
      return false;
    }

    function think(line, ms = Infinity) {
      const deadline = now() + ms;
      for (;;) {
        const step = next(line);
        if (step.answer !== undefined) return step.answer;
        if (!settle(step.position, step.nodes, step.from, deadline)) return undefined;
      }
    }

    const mark = (position, status) => known.set(position, status);
    const planFor = (position) => plans.get(position) || null;
    function statusOf(line) {
      const firstLost = line.findIndex((position) => known.get(position) === "lost");
      return firstLost >= 0 ? "lost" : known.get(line[line.length - 1]);
    }

    return { think, mark, planFor, statusOf };
  }

  Solitaire.lostMove = { watch };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
