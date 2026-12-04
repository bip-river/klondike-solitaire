/*
  The lessons' working parts, with no page code: setting out a lesson's table, and naming moves in a short,
  readable way so lessons can be written by hand and checked by tests (tests/lessons.test.js).

  A move is named by the card that moves (the top card of a run) and where it goes:
    "6♥ > 7♣"   onto the column whose top card is the 7♣
    "A♠ > home" to its foundation
    "K♠ > empty" into an empty column
    "9♦ > cell"  into a free cell (any free cell)
    "draw"       turn over a card from the stock

  A table is written per pile, bottom card first. In Klondike, cards in brackets are face down, "#" is a face-down
  card that the lesson never turns over (any unused card), and a column left out is a short face-down pile that
  plays no part. FreeCell tables list every card, all face up.
    { stock: "J♠ 9♦ 5♣", waste: "", foundations: { "♥": 4 }, tableau: { 0: "# (2♠) A♠", 1: "6♠ 5♥" } }
    { cells: ["K♠", "", "", ""], foundations: {}, tableau: { 0: "Q♦ 9♠ 8♥", 1: "", … } }
*/
(function (Solitaire) {
  "use strict";

  const { SUITS, RANKS, makeCard, topOf, encodeCard } = Solitaire.cards;

  const RANK_OF = Object.fromEntries(RANKS.map((r, i) => [r, i]).filter(([r]) => r));

  // "10♦" -> { suit, rank }
  function parseCard(text) {
    const suit = text.slice(-1);
    const rank = RANK_OF[text.slice(0, -1)];
    if (!SUITS.includes(suit) || !rank) throw new Error(`Not a card: "${text}"`);
    return { suit, rank };
  }

  const label = (card) => RANKS[card.rank] + card.suit;
  const idOf = (text) => {
    const { suit, rank } = parseCard(text);
    return makeCard(suit, rank).id;
  };

  const words = (text) => (text || "").trim().split(/\s+/).filter(Boolean);

  // A lesson's table: { state, dim, fillers }. `dim` lists the piles that play no part (column numbers, and
  // "stock" for an unused stock), shown faded; `fillers` holds the ids of the "#" cards.
  function build(game, spec = {}) {
    const used = new Set();
    const take = (card) => {
      const id = makeCard(card.suit, card.rank, true).id;
      if (used.has(id)) throw new Error(`${label(card)} appears twice`);
      used.add(id);
      return card;
    };
    const foundations = SUITS.map((suit) =>
      Array.from({ length: (spec.foundations || {})[suit] || 0 }, (_, i) => take(makeCard(suit, i + 1, true))),
    );
    const listed = (text, faceUp) => words(text).map((t) => take(parseCard(t))).map((c) => makeCard(c.suit, c.rank, faceUp));

    const columns = game.table.columns;
    const dim = [];
    const pending = []; // [pile, index] slots for "#" cards, filled once every named card is known
    const tableau = Array.from({ length: columns }, (_, col) => {
      const given = spec.tableau && Object.prototype.hasOwnProperty.call(spec.tableau, col);
      if (!given && game.table.stock) {
        dim.push(col);
        return Array.from({ length: 2 + (col % 3) }, () => null);
      }
      let seenFaceUp = false;
      return words(given ? spec.tableau[col] : "").map((token) => {
        if (token === "#") {
          if (seenFaceUp) throw new Error(`Column ${col}: "#" cards go under the face-up ones`);
          return null;
        }
        const hidden = /^\(.+\)$/.test(token);
        if (hidden && !game.table.hiddenCards) throw new Error(`Column ${col}: every card is face up in ${game.name}`);
        if (hidden && seenFaceUp) throw new Error(`Column ${col}: face-down cards go under the face-up ones`);
        if (!hidden) seenFaceUp = true;
        const card = take(parseCard(hidden ? token.slice(1, -1) : token));
        return makeCard(card.suit, card.rank, !hidden);
      });
    });
    tableau.forEach((pile, col) => pile.forEach((card, i) => card === null && pending.push([col, i])));

    const state = game.table.stock
      ? { stock: listed(spec.stock, false), waste: listed(spec.waste, true), foundations, tableau }
      : { cells: Array.from({ length: 4 }, (_, i) => listed((spec.cells || [])[i], true)), foundations, tableau };
    if (!game.table.stock && pending.length) throw new Error('FreeCell tables list every card; "#" is for Klondike');

    // Fill the "#" slots from the cards not named, kings first, so they are unlikely to matter if seen.
    const spare = [];
    for (let rank = 13; rank >= 1; rank--) for (const suit of SUITS) if (!used.has(makeCard(suit, rank, true).id)) spare.push({ suit, rank });
    if (pending.length > spare.length) throw new Error("Not enough cards left for the face-down fillers");
    const fillers = new Set();
    pending.forEach(([col, i], n) => {
      const card = makeCard(spare[n].suit, spare[n].rank, false);
      tableau[col][i] = card;
      fillers.add(card.id);
    });
    if (game.table.stock && !state.stock.length && !state.waste.length) dim.push("stock");
    return { state, dim, fillers };
  }

  // Where a pile's cards can be picked up from: every location with cards, in the game's own names.
  function locations(game, state) {
    const list = state.tableau.map((_, col) => "tableau" + col);
    if (game.table.stock) list.push("waste");
    if (state.cells) state.cells.forEach((_, i) => list.push("cell" + i));
    state.foundations.forEach((_, i) => list.push("foundation" + i));
    return list;
  }

  // The name of a move, before it is made: "6♥ > 7♣", "A♠ > home", "K♠ > empty", "9♦ > cell" or "draw".
  function nameMove(game, state, move) {
    if (move.draw) return "draw";
    const card = game.getRun(state, move.source)[0];
    if (!card) return "";
    const t = move.target;
    if (t.type === "foundation") return `${label(card)} > home`;
    if (t.type === "cell") return `${label(card)} > cell`;
    const pile = state.tableau[t.col];
    return `${label(card)} > ${pile.length ? label(topOf(pile)) : "empty"}`;
  }

  // The move a name stands for on this table, or null: { source, target } or { draw: true }.
  function findMove(game, state, name) {
    if (name === "draw") return game.table.stock ? { draw: true } : null;
    const match = /^(\S+) > (\S+)$/.exec(name || "");
    if (!match) return null;
    const id = idOf(match[1]);
    let source = null;
    for (const location of locations(game, state)) {
      const pile = game.getPile(state, location) || [];
      const index = pile.findIndex((card) => card.id === id && card.faceUp);
      if (index >= 0) source = { location, index };
    }
    if (!source || !game.validSource(state, source)) return null;
    const to = match[2];
    let target;
    if (to === "home") target = { type: "foundation" };
    else if (to === "cell") {
      const index = state.cells ? state.cells.findIndex((pile) => !pile.length) : -1;
      if (index < 0) return null;
      target = { type: "cell", index };
    } else if (to === "empty") {
      const col = state.tableau.findIndex((pile, c) => !pile.length && "tableau" + c !== source.location);
      if (col < 0) return null;
      target = { type: "tableau", col };
    } else {
      const topId = idOf(to);
      const col = state.tableau.findIndex((pile) => pile.length && topOf(pile).id === topId);
      if (col < 0) return null;
      target = { type: "tableau", col };
    }
    return { source, target };
  }

  // Whether a move can be made as the rules stand.
  function isLegal(game, state, move) {
    if (move.draw) return !!game.table.stock && game.canDraw(state);
    const { source, target } = move;
    if (target.type === "foundation") return game.canMoveToFoundation(state, source);
    if (target.type === "cell") return game.canMoveToCell(state, source, target.index);
    return game.canMoveToColumn(state, source, target.col);
  }

  // Every legal move on the table, each with its name (one free cell stands for all of them).
  function legalMoves(game, state) {
    const moves = [];
    if (game.table.stock && game.canDraw(state)) moves.push({ draw: true, name: "draw" });
    for (const location of locations(game, state)) {
      const pile = game.getPile(state, location) || [];
      for (let index = 0; index < pile.length; index++) {
        const source = { location, index };
        if (!game.validSource(state, source)) continue;
        const targets = [{ type: "foundation" }, ...state.tableau.map((_, col) => ({ type: "tableau", col }))];
        const freeCell = state.cells ? state.cells.findIndex((p) => !p.length) : -1;
        if (freeCell >= 0) targets.push({ type: "cell", index: freeCell });
        for (const target of targets) {
          if (target.type === "tableau" && location === "tableau" + target.col) continue;
          const move = { source, target };
          if (isLegal(game, state, move)) moves.push({ ...move, name: nameMove(game, state, move) });
        }
      }
    }
    return moves;
  }

  // Make a move on a state, as the table would (the stock in Draw One).
  function apply(game, state, move) {
    if (move.draw) return game.draw(state, 1);
    const { source, target } = move;
    if (target.type === "foundation") return game.moveToFoundation(state, source);
    if (target.type === "cell") return game.moveToCell(state, source, target.index);
    return game.moveToColumn(state, source, target.col);
  }

  // The piles a move touches, to check against a step's faded ones.
  function pilesOf(move) {
    if (move.draw) return ["stock"];
    const piles = [move.source.location.startsWith("tableau") ? Number(move.source.location.slice(7)) : move.source.location];
    if (move.source.location === "waste") piles.push("stock");
    if (move.target.type === "tableau") piles.push(move.target.col);
    return piles;
  }

  // The faded piles for a step: its table's own, plus any the step adds. A step without a table keeps the last
  // step's, unless it gives its own (on top of the table's).
  function stepDim(built, step, previous = []) {
    if (step.table || step.dim) return [...built.dim, ...(step.dim || [])];
    return previous;
  }

  const touches = (move, dim) => pilesOf(move).some((pile) => dim.includes(pile));

  // What a step makes of a move, by its name: "answer", "wrong" (a tempting move with its own lesson) or "miss".
  function judge(step, name) {
    const answers = [].concat(step.answer || []);
    if (answers.includes(name)) return "answer";
    if (step.wrong && Object.prototype.hasOwnProperty.call(step.wrong, name)) return "wrong";
    return "miss";
  }

  // ---------------------------------------------------------------------------
  // Plan steps: a goal in place of one answer. Any move is allowed, and after each the lesson works out whether
  // the goal can still be reached; once it can't, the step says why. A goal names what must hold, all of it:
  //   { home: ["A♣", "2♣"] }   those cards on their foundations
  //   { empty: 1 }             at least that many empty columns
  //   { freeCells: 2 }         at least that many empty free cells
  //   { on: { "9♥": "10♠" } }  each card sitting right on the other, in a column
  // The search looks at every card, so plan steps are for FreeCell, where every card shows.
  // ---------------------------------------------------------------------------

  // How many positions a plan's search may look at before it gives up. Past it nothing is claimed either way;
  // the tests check that every search a lesson's own lines and expected mistakes need ends well inside it.
  const PLAN_LIMIT = 20000;

  // Among lines of the same length, the one a good player would choose: build on a card first, then send a
  // card home, then park it in a free cell, and an empty column last (as "Keep a column empty" teaches).
  const preference = (move) => (move.target.type === "tableau" ? (move.name.endsWith("> empty") ? 3 : 0) : move.target.type === "foundation" ? 1 : 2);
  const preferred = (game, state, dim) =>
    legalMoves(game, state)
      .filter((move) => !move.draw && !touches(move, dim))
      .sort((a, b) => preference(a) - preference(b));

  const copy = (state) => JSON.parse(JSON.stringify(state));

  // A position as the search counts it. Which free cell holds a card, and which order the step's own columns
  // stand in, change nothing a goal or a move asks about (moves are named by their cards), so positions that
  // differ only in those are one position. The faded columns keep their places.
  function positionKey(state, dim) {
    const pile = (cards) => cards.map((card) => encodeCard(card) + (card.faceUp ? "" : "?")).join("");
    const own = state.tableau.filter((_, col) => !dim.includes(col)).map(pile).sort();
    const cells = (state.cells || []).map(pile).sort();
    return [state.foundations.map(pile).join(","), cells.join(","), own.join(","), state.stock ? pile(state.stock) + "/" + pile(state.waste) : ""].join("|");
  }

  function reached(game, state, goal = {}) {
    const isHome = (text) => {
      const { suit, rank } = parseCard(text);
      return state.foundations.some((pile) => pile.some((card) => card.suit === suit && card.rank === rank));
    };
    const sitsOn = ([upper, lower]) => {
      const [a, b] = [parseCard(upper), parseCard(lower)];
      const same = (card, c) => card && card.suit === c.suit && card.rank === c.rank;
      return state.tableau.some((pile) => pile.some((card, i) => same(card, b) && same(pile[i + 1], a)));
    };
    const empty = (piles) => piles.filter((pile) => !pile.length).length;
    return (
      (goal.home || []).every(isHome) &&
      Object.entries(goal.on || {}).every(sitsOn) &&
      empty(state.tableau) >= (goal.empty || 0) &&
      empty(state.cells || []) >= (goal.freeCells || 0)
    );
  }

  // The shortest line of moves from a position to a goal, leaving the faded piles alone: a list of move names
  // ([] once the goal is met), null when no line reaches it, or undefined if the search gave up past `limit`
  // positions. It looks at every position the moves can reach, so null means the goal can't be reached.
  function plan(game, state, goal, dim = [], limit = PLAN_LIMIT) {
    if (reached(game, state, goal)) return [];
    const seen = new Set([positionKey(state, dim)]);
    let frontier = [{ state, line: [] }];
    while (frontier.length) {
      const next = [];
      for (const { state: from, line } of frontier) {
        for (const move of preferred(game, from, dim)) {
          const after = copy(from);
          apply(game, after, move);
          const key = positionKey(after, dim);
          if (seen.has(key)) continue;
          if (seen.size >= limit) return undefined;
          seen.add(key);
          const line2 = [...line, move.name];
          if (reached(game, after, goal)) return line2;
          next.push({ state: after, line: line2 });
        }
      }
      frontier = next;
    }
    return null;
  }

  // The moves on offer that leave the goal out of reach, by name.
  function deadEnds(game, state, goal, dim = []) {
    return preferred(game, state, dim)
      .filter((move) => {
        const after = copy(state);
        apply(game, after, move);
        return plan(game, after, goal, dim) === null;
      })
      .map((move) => move.name);
  }

  // The line on a lesson's "By the numbers" screen saying how often its rule won, from js/data/odds.js, or ""
  // without one: "The computer played 10,000 deals both ways, seeing only what you'd see. Holding cards back
  // won 51 in 100; sending each home at once, 48."
  function oddsLine(lesson, odds) {
    const measured = lesson.odds && odds && odds[lesson.id];
    if (!measured || !(measured.count > 0)) return "";
    const per100 = (wins) => Math.round((100 * wins) / measured.count);
    // Only a difference worth quoting: the lesson's way won more, by at least 2 in 100.
    if (per100(measured.with) - per100(measured.without) < 2) return "";
    const deals = measured.count.toLocaleString("en-US");
    const how = measured.how ? `, ${measured.how}` : "";
    return `The computer played ${deals} deals both ways${how}. ${lesson.odds.with} won ${per100(measured.with)} in 100; ${lesson.odds.without}, ${per100(measured.without)}.`;
  }

  // The lessons themselves are added by js/data/lessons.js.
  Solitaire.lessons = { parseCard, label, build, nameMove, findMove, isLegal, legalMoves, apply, pilesOf, stepDim, touches, judge, reached, plan, deadEnds, PLAN_LIMIT, oddsLine, list: [] };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
