/*
  FreeCell rules, with no page code, in the same shape as the Klondike module so the table can host either.

  A game state is plain data:
    { cells: [4 piles of at most one card], foundations: [4 piles, one per suit in SUITS order], tableau: [8 piles] }
  Every card is face up from the deal. Places are named "cell0".."cell3", "foundation0".."foundation3" and
  "tableau0".."tableau7". A source is { location, index }: one card and everything lying on top of it.

  Only one card moves at a time under the rules, but like most FreeCell games this one moves a built sequence
  in one go when there is room to do it card by card through the free cells and empty columns (a "supermove").
*/
(function (Solitaire) {
  "use strict";

  const { SUITS, SUIT_NAMES, RANK_NAMES, topOf, cardColor, cardName, isCard, makeCard, shuffledDeck, encodeCard, decodeCard } = Solitaire.cards;

  const COLUMNS = 8;
  const CELLS = 4;

  // ---------------------------------------------------------------------------
  // Dealing
  // ---------------------------------------------------------------------------

  // The whole deck face up, dealt across eight columns: the first four get seven cards, the others six.
  function deal(random) {
    const deck = shuffledDeck(random);
    const tableau = Array.from({ length: COLUMNS }, () => []);
    for (let i = 0; deck.length; i++) {
      const card = deck.pop();
      card.faceUp = true;
      tableau[i % COLUMNS].push(card);
    }
    return { cells: Array.from({ length: CELLS }, () => []), foundations: [[], [], [], []], tableau };
  }

  // Deal number N, numbered as Microsoft FreeCell numbers its deals, so #617 here is #617 in Windows FreeCell,
  // in FreeCell Pro, in PySol and in the published lists of solutions and ratings. Microsoft's generator: a
  // linear congruential random source seeded with N, taking 15 bits a time; a deck in rank order (A♣ A♦ A♥ A♠,
  // 2♣ …); each card dealt is picked at random from those left, and the last one left takes its place. The
  // cards are dealt across the columns in rows, the first row furthest from play. Good for 1 to 2,147,483,647
  // (deals beyond that are numbered differently by the programs that have them).
  const MS_SUITS = ["♣", "♦", "♥", "♠"];
  function numbered(number) {
    let seed = number;
    const random = () => {
      seed = (seed * 214013 + 2531011) % 0x80000000; // exact: the product stays below 2^53
      return Math.floor(seed / 0x10000) & 0x7fff;
    };
    const deck = [];
    for (let rank = 1; rank <= 13; rank++) for (const suit of MS_SUITS) deck.push(makeCard(suit, rank, true));
    const tableau = Array.from({ length: COLUMNS }, () => []);
    for (let i = 0; deck.length; i++) {
      const j = random() % deck.length;
      tableau[i % COLUMNS].push(deck[j]);
      deck[j] = deck[deck.length - 1];
      deck.pop();
    }
    return { cells: Array.from({ length: CELLS }, () => []), foundations: [[], [], [], []], tableau };
  }

  // ---------------------------------------------------------------------------
  // Where cards may go
  // ---------------------------------------------------------------------------

  const foundationIndex = (card) => SUITS.indexOf(card.suit);
  const canPlaceOnFoundation = (state, card) => state.foundations[foundationIndex(card)].length === card.rank - 1;
  const isWon = (state) => state.foundations.every((pile) => pile.length === 13);

  // Build down in alternating colours; any card can start an empty column.
  function canPlaceOnTableau(card, pile) {
    if (!pile.length) return true;
    const top = topOf(pile);
    return top.rank === card.rank + 1 && cardColor(top) !== cardColor(card);
  }

  const follows = (below, card) => below.rank === card.rank + 1 && cardColor(below) !== cardColor(card);

  function getPile(state, location) {
    if (location.startsWith("tableau")) return state.tableau[Number(location.slice(7))] || null;
    if (location.startsWith("foundation")) return state.foundations[Number(location.slice(10))] || null;
    if (location.startsWith("cell")) return state.cells[Number(location.slice(4))] || null;
    return null;
  }

  function getRun(state, source) {
    const pile = getPile(state, source.location);
    return pile ? pile.slice(source.index) : [];
  }

  // A card that can be picked up: a free cell's card, or a column card with a built sequence on top of it.
  // Cards on the foundations stay there.
  function validSource(state, source) {
    if (!source || typeof source.location !== "string" || !Number.isInteger(source.index)) return false;
    if (source.location.startsWith("foundation")) return false;
    const pile = getPile(state, source.location);
    if (!pile || source.index < 0 || source.index >= pile.length) return false;
    if (source.location.startsWith("tableau")) {
      for (let i = source.index + 1; i < pile.length; i++) {
        if (!follows(pile[i - 1], pile[i])) return false;
      }
    }
    return true;
  }

  // How many cards can move together: one more than the free cells, doubled for each empty column that is
  // not the destination. This is what moving them one at a time through the spare spaces allows.
  function maxRun(state, toEmptyColumn) {
    const freeCells = state.cells.filter((pile) => !pile.length).length;
    const emptyColumns = state.tableau.filter((pile) => !pile.length).length - (toEmptyColumn ? 1 : 0);
    return (freeCells + 1) * 2 ** Math.max(0, emptyColumns);
  }

  function canMoveToColumn(state, source, col) {
    if (!Number.isInteger(col) || col < 0 || col >= state.tableau.length || !validSource(state, source)) return false;
    if (source.location === "tableau" + col) return false;
    const run = getRun(state, source);
    const destination = state.tableau[col];
    return run.length > 0 && run.length <= maxRun(state, !destination.length) && canPlaceOnTableau(run[0], destination);
  }

  function canMoveToFoundation(state, source) {
    if (!validSource(state, source)) return false;
    const run = getRun(state, source);
    return run.length === 1 && canPlaceOnFoundation(state, run[0]);
  }

  function canMoveToCell(state, source, i) {
    if (!Number.isInteger(i) || i < 0 || i >= state.cells.length || !validSource(state, source)) return false;
    if (source.location === "cell" + i || state.cells[i].length) return false;
    return getRun(state, source).length === 1;
  }

  const columnsFor = (state, source) => state.tableau.map((_, col) => col).filter((col) => canMoveToColumn(state, source, col));
  const firstFreeCell = (state) => state.cells.findIndex((pile) => !pile.length);

  // ---------------------------------------------------------------------------
  // Moves (each assumes it was checked first). Nothing is ever hidden, so nothing is revealed.
  // ---------------------------------------------------------------------------

  const removeSource = (state, source) => getPile(state, source.location).splice(source.index);

  function moveToColumn(state, source, col) {
    const cards = removeSource(state, source);
    state.tableau[col].push(...cards);
    return { type: "tableau", cards, revealed: [], fromFoundation: false };
  }

  function moveToFoundation(state, source) {
    const cards = removeSource(state, source);
    state.foundations[foundationIndex(cards[0])].push(cards[0]);
    return { type: "foundation", cards, revealed: [], rank: cards[0].rank };
  }

  function moveToCell(state, source, i) {
    const cards = removeSource(state, source);
    state.cells[i].push(cards[0]);
    return { type: "cell", cards, revealed: [] };
  }

  // Where one tap sends a card: its foundation, else the one column with cards that takes it, else a free
  // cell (for a single card), else an empty column. Free cells come before empty columns because an empty
  // column is worth more: it doubles how many cards can move together.
  function tapDestination(state, source) {
    const run = getRun(state, source);
    if (!run.length) return null;
    if (run.length === 1 && canPlaceOnFoundation(state, run[0]) && validSource(state, source)) return { type: "foundation" };
    const columns = columnsFor(state, source);
    const occupied = columns.filter((col) => state.tableau[col].length);
    if (occupied.length === 1) return { type: "tableau", col: occupied[0] };
    if (occupied.length > 1) return { type: "choose", columns: occupied };
    const cell = firstFreeCell(state);
    if (run.length === 1 && cell >= 0 && source.location.startsWith("tableau") && validSource(state, source)) return { type: "cell", index: cell };
    // A column's whole contents gain nothing by moving to another empty column.
    const wholeColumn = source.location.startsWith("tableau") && source.index === 0;
    if (columns.length && !wholeColumn) return { type: "tableau", col: columns[0] };
    return { type: "none" };
  }

  // ---------------------------------------------------------------------------
  // Safe automatic moves: a card goes home on its own only when no card left in play could still need it
  // as a place to build. Aces and twos always can; any other card once both foundations of the other colour
  // hold the rank below it. A finished-looking game (every column in order) plays out this way too.
  // ---------------------------------------------------------------------------

  function isSafeHome(state, card) {
    if (!canPlaceOnFoundation(state, card)) return false;
    if (card.rank <= 2) return true;
    return SUITS.every((suit, i) => cardColor({ suit }) === cardColor(card) || state.foundations[i].length >= card.rank - 1);
  }

  // Always worth looking: the sources below are empty when no card is safe to send.
  const canAutoFinish = () => true;

  // The safe cards to send home, one at a time, from the free cells and then the columns, until none is left.
  // The caller makes each move before asking for the next.
  function* autoFinishSources(state) {
    let progress = true;
    while (progress) {
      progress = false;
      const tops = [
        ...state.cells.map((pile, i) => ({ pile, location: "cell" + i })),
        ...state.tableau.map((pile, col) => ({ pile, location: "tableau" + col })),
      ];
      for (const { pile, location } of tops) {
        if (!pile.length || !isSafeHome(state, topOf(pile))) continue;
        yield { location, index: pile.length - 1 };
        progress = true;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Hints and "no moves left": prefer moves that make progress, never suggest one that changes nothing
  // ---------------------------------------------------------------------------

  // Where the movable sequence at the top of a column starts.
  function runStart(pile) {
    let start = pile.length - 1;
    while (start > 0 && follows(pile[start - 1], pile[start])) start--;
    return start;
  }

  // How much a move to a column helps, and why: { priority, reason }. Priority 0 means it changes nothing.
  function columnMove(state, source, col) {
    const toEmpty = !state.tableau[col].length;
    if (source.location.startsWith("cell")) {
      return toEmpty ? { priority: 20, reason: { idea: "cell-to-empty" } } : { priority: 70, reason: { idea: "free-cell" } };
    }
    const pile = getPile(state, source.location);
    const below = pile[source.index - 1];
    // Moving a whole column into an empty one changes nothing.
    if (!below) return toEmpty ? { priority: 0 } : { priority: 60, reason: { idea: "empty-column" } };
    if (canPlaceOnFoundation(state, below)) return { priority: toEmpty ? 40 : 75, reason: { idea: "free-for-home", card: below, toEmpty } };
    if (follows(below, pile[source.index])) return { priority: 0 }; // splits a sequence between two equivalent cards
    // Uncovering a card into an empty column. A lone card waits behind a free cell when one is open (the cell
    // move ranks 10): an empty column doubles how many cards move together, a free cell adds one, as the "Keep
    // a column empty" lesson teaches. A run can't go to a free cell, so it isn't held back.
    const lone = source.index === pile.length - 1;
    if (toEmpty) return { priority: lone && firstFreeCell(state) >= 0 ? 8 : 25, reason: { idea: "uncover", card: below, toEmpty } };
    return { priority: 50, reason: { idea: "uncover", card: below, toEmpty } };
  }

  // How much parking a card in a free cell helps, and why.
  function cellMove(state, source) {
    const pile = getPile(state, source.location);
    const below = pile[source.index - 1];
    if (!below) return { priority: 15, reason: { idea: "cell-empties-column" } };
    if (canPlaceOnFoundation(state, below)) return { priority: 45, reason: { idea: "cell-free-for-home", card: below } };
    if (follows(below, pile[source.index])) return { priority: 5, reason: { idea: "cell-split" } };
    return { priority: 10, reason: { idea: "cell-uncover", card: below } };
  }

  // Sending a card home: first when no card could still need it. Otherwise it waits just behind freeing a card
  // for its own foundation, since a card that goes home here never comes back.
  const foundationMove = (state, card) =>
    isSafeHome(state, card) ? { priority: 100, reason: { idea: "safe-home", card } } : { priority: 72, reason: { idea: "unsafe-home", card } };

  // Useful moves on the table as it stands, best first, each with the reason it helps:
  // [{ source, target: { type: "foundation" } | { type: "tableau", col } | { type: "cell", index }, priority, reason }]
  function candidateMoves(state) {
    const found = [];
    const sources = [];
    state.cells.forEach((pile, i) => {
      if (pile.length) sources.push({ location: "cell" + i, index: 0 });
    });
    state.tableau.forEach((pile, col) => {
      for (let index = pile.length ? runStart(pile) : pile.length; index < pile.length; index++) sources.push({ location: "tableau" + col, index });
    });
    const cell = firstFreeCell(state);
    for (const source of sources) {
      const run = getRun(state, source);
      if (canMoveToFoundation(state, source)) found.push({ source, target: { type: "foundation" }, ...foundationMove(state, run[0]) });
      for (let col = 0; col < state.tableau.length; col++) {
        if (!canMoveToColumn(state, source, col)) continue;
        const move = columnMove(state, source, col);
        if (move.priority > 0) found.push({ source, target: { type: "tableau", col }, ...move });
      }
      if (cell >= 0 && run.length === 1 && source.location.startsWith("tableau")) {
        found.push({ source, target: { type: "cell", index: cell }, ...cellMove(state, source) });
      }
    }
    return found.sort((a, b) => b.priority - a.priority);
  }

  const isStuck = (state) => !isWon(state) && candidateMoves(state).length === 0;

  // ---------------------------------------------------------------------------
  // Saving: "c1|c2|c3|c4|f♠|f♥|f♦|f♣|t1|…|t8", one letter per card. Every card is face up.
  // ---------------------------------------------------------------------------

  function encode(state) {
    return [...state.cells, ...state.foundations, ...state.tableau].map((pile) => pile.map(encodeCard).join("")).join("|");
  }

  function decode(text) {
    if (typeof text !== "string") return null;
    const parts = text.split("|");
    if (parts.length !== CELLS + 4 + COLUMNS) return null;
    try {
      const piles = parts.map((codes) => [...codes].map((code) => decodeCard(code, true)));
      return { cells: piles.slice(0, CELLS), foundations: piles.slice(CELLS, CELLS + 4), tableau: piles.slice(CELLS + 4) };
    } catch (error) {
      return null;
    }
  }

  // A complete, legal FreeCell position: all 52 cards once each, face up, at most one per cell, and each
  // foundation its own suit from the ace up.
  function isValid(candidate) {
    if (!candidate || typeof candidate !== "object") return false;
    const piles = (list, length) => Array.isArray(list) && list.length === length && list.every(Array.isArray);
    if (!piles(candidate.cells, CELLS) || !piles(candidate.foundations, 4) || !piles(candidate.tableau, COLUMNS)) return false;
    if (candidate.cells.some((pile) => pile.length > 1)) return false;
    const all = [...candidate.cells.flat(), ...candidate.foundations.flat(), ...candidate.tableau.flat()];
    if (all.length !== 52) return false;
    const seen = new Set();
    for (const card of all) {
      if (!isCard(card) || !card.faceUp || seen.has(card.id)) return false;
      seen.add(card.id);
    }
    return candidate.foundations.every((pile, i) => pile.every((card, rank) => card.suit === SUITS[i] && card.rank === rank + 1));
  }

  const read = (raw) => {
    const candidate = typeof raw === "string" ? decode(raw) : raw;
    return isValid(candidate) ? candidate : null;
  };

  // ---------------------------------------------------------------------------
  // Wording that depends on FreeCell's rules
  // ---------------------------------------------------------------------------

  const describe = {
    // For the list of games, and the Rules dialog (docs/rules.md says the same; a test keeps them in step).
    summary: "Every card face up from the start, and four free cells to work with. Nearly every deal can be won.",
    rules: [
      "Goal: move all 52 cards to the four foundations.",
      "All 52 cards are dealt face up into eight columns.",
      "Build each foundation upward by suit, starting with an Ace. Cards on the foundations stay there.",
      "Build tableau columns downward in alternating colors. Any card can start an empty column.",
      "Each of the four free cells holds one card.",
      "A sequence moves together when there is room to move it one card at a time: one more card than the empty free cells, doubled for each empty column that isn't the destination.",
      "A card goes to its foundation automatically when no card left in play could still need it (an Ace or 2, or any card once both foundations of the other color reach the rank below it). This can be turned off in Settings (Send cards home when there's nothing to decide).",
    ],
    // Kept in view during play: how many cards can move together right now.
    tableNote: (state) => `Can move ${maxRun(state, false)}`,
    autoFinished: "Cards no other card can need were sent to the foundations.",
    stuckSummary: "Nothing more can be played: the free cells are full and no card fits anywhere.",
    newGame: (drawCount, deal = {}) =>
      deal.impossible
        ? `FreeCell deal ${deal.label}: this one can't be won. Every card is face up, so see how far you get.`
        : `New FreeCell game dealt${deal.label ? `: deal ${deal.label}${deal.level ? `, ${deal.level.name}` : ""}` : ""}. Every card is face up, so plan ahead.`,
    moved: (result) => (result.type === "cell" ? "Card parked in a free cell." : "Card moved."),
    emptyFoundation: (i) => `The ace of ${SUIT_NAMES[SUITS[i]]} starts this foundation.`,
    foundationBack: (card) => `The ${cardName(card)} stays on its foundation.`,
    foundationFixed: "In FreeCell, cards on the foundations stay there.",
    // What a difficulty level deals from (level null for Any), for the New game dialog.
    levelNote: ({ level, listed, range, impossible }) =>
      !level
        ? `Any of Microsoft's ${range.toLocaleString("en-US")} numbered deals${impossible ? `, except the ${impossible} that can't be won` : ""}.`
        : listed
          ? `Deals that need ${level.needs} to be won: ${listed.toLocaleString("en-US")} of Microsoft's first 32,000.`
          : "This level's list is missing, so any deal will be dealt.",

    noMove(state, source) {
      const run = getRun(state, source);
      if (!run.length) return "That move isn't allowed.";
      if (!validSource(state, source)) return "Only the top card, or a built sequence on top, can move.";
      const fits = state.tableau.some((pile, col) => source.location !== "tableau" + col && pile.length && canPlaceOnTableau(run[0], pile));
      if (fits) return tooMany(state, run.length, false);
      return `No move for the ${cardName(run[0])} right now.`;
    },

    columnRejection(state, source, col) {
      const run = getRun(state, source);
      const card = run[0];
      if (!card) return "That move isn't allowed.";
      if (!validSource(state, source)) return "Only the top card, or a built sequence on top, can move.";
      const destination = state.tableau[col];
      if (destination && canPlaceOnTableau(card, destination)) return tooMany(state, run.length, !destination.length);
      if (card.rank === 13) return "Nothing builds on a king: it can go to an empty column or a free cell.";
      return `The ${cardName(card)} goes on a ${cardColor(card) === "red" ? "black" : "red"} ${RANK_NAMES[card.rank + 1]}.`;
    },

    foundationRejection(state, source) {
      const run = getRun(state, source);
      if (run.length !== 1) return "Cards go up to a foundation one at a time.";
      const card = run[0];
      const pile = state.foundations[foundationIndex(card)];
      return pile.length
        ? `The ${SUIT_NAMES[card.suit]} foundation needs the ${RANK_NAMES[pile.length + 1]} next.`
        : `The ${SUIT_NAMES[card.suit]} foundation starts with the ace.`;
    },

    cellRejection(state, source, i) {
      if (state.cells[i] && state.cells[i].length) return "Each free cell holds one card.";
      if (getRun(state, source).length > 1) return "A free cell holds a single card, not a sequence.";
      return "That move isn't allowed.";
    },
  };

  function tooMany(state, length, toEmptyColumn) {
    const limit = maxRun(state, toEmptyColumn);
    return length > limit
      ? `Only ${limit} ${limit === 1 ? "card" : "cards"} can move together right now. Free a cell or empty a column to move more.`
      : "That move isn't allowed.";
  }

  // FreeCell has no stock and no hidden cards: the registry fills in drawing and turning over as doing nothing.
  Solitaire.registerGame({
    id: "freecell",
    name: "FreeCell",
    // The table's shape. Phones on their side fit eight columns plus the cells and foundations stacked two
    // wide on either side.
    table: { stock: false, cells: CELLS, columns: COLUMNS, hiddenCards: false, sideUnits: 12, sideGaps: 15 },
    // Cards sent home automatically are part of the move that freed them, and undo with it.
    groupAutoMoves: true,
    // Every card shows, so Hint may follow a way to win found by the solver (js/solvers/freecell-solver.js).
    hintFollowsSolver: true,
    // Deal numbers are Microsoft's (numbered, above), so saves can tell them from the earlier shuffle's.
    numbering: "microsoft",
    // Difficulty levels for new deals: lists of Microsoft's first 32,000 deals by the fewest free cells each
    // needs to be won (js/data/freecell-deals.js).
    levels: [
      { id: "easy", name: "Easy", needs: "one free cell at most" },
      { id: "medium", name: "Medium", needs: "two free cells" },
      { id: "hard", name: "Hard", needs: "three free cells" },
      { id: "expert", name: "Expert", needs: "all four free cells" },
    ],
    deal,
    numbered,
    foundationIndex,
    canPlaceOnFoundation,
    canPlaceOnTableau,
    isWon,
    getPile,
    getRun,
    validSource,
    maxRun,
    canMoveToColumn,
    canMoveToFoundation,
    canMoveToCell,
    moveToColumn,
    moveToFoundation,
    moveToCell,
    tapDestination,
    canAutoFinish,
    autoFinishSources,
    isSafeHome,
    candidateMoves,
    isStuck,
    encode,
    decode,
    read,
    describe,
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
