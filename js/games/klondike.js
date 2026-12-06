/*
  Klondike rules, with no page code, so they can be tested on their own (see tests/) and so the other games
  in the collection can sit beside them with the same shape.

  A game state is plain data:
    { stock: [...], waste: [...], foundations: [4 piles, one per suit in SUITS order], tableau: [7 piles] }
  Each pile lists cards { suit, rank, faceUp, id } from the bottom up. Places on the table are named by
  location strings: "waste", "foundation0".."foundation3", "tableau0".."tableau6". A source is
  { location, index }: one card and everything lying on top of it.

  Functions that change a state do so in place and assume the move was checked first. They return what
  happened ({ type, cards, revealed, ... }) so the table can animate it and play a sound.
*/
(function (Solitaire) {
  "use strict";

  const { SUITS, SUIT_NAMES, RANK_NAMES, topOf, cardColor, cardName, isCard, shuffledDeck, seededRandom, encodeCard, decodeCard } = Solitaire.cards;

  const COLUMNS = 7;

  // ---------------------------------------------------------------------------
  // Dealing
  // ---------------------------------------------------------------------------

  // Seven columns of one to seven cards, the top card of each face up; the rest of the deck is the stock.
  function deal(random) {
    const deck = shuffledDeck(random);
    const tableau = Array.from({ length: COLUMNS }, () => []);
    for (let col = 0; col < COLUMNS; col++) {
      for (let row = 0; row <= col; row++) {
        const card = deck.pop();
        card.faceUp = row === col;
        tableau[col].push(card);
      }
    }
    return { stock: deck, waste: [], foundations: [[], [], [], []], tableau };
  }

  // Deal number N: the deck shuffled with seededRandom(N) (js/core/cards.js), the numbering the checked-winnable
  // lists (js/data/klondike-deals.js) were made for.
  const numbered = (number) => deal(seededRandom(number));

  // ---------------------------------------------------------------------------
  // Where cards may go
  // ---------------------------------------------------------------------------

  // Each foundation belongs to one suit, in SUITS order, so any foundation tap or drop can find the right pile.
  const foundationIndex = (card) => SUITS.indexOf(card.suit);
  const canPlaceOnFoundation = (state, card) => state.foundations[foundationIndex(card)].length === card.rank - 1;
  const isWon = (state) => state.foundations.every((pile) => pile.length === 13);

  // Build down in alternating colours; only a king starts an empty column.
  function canPlaceOnTableau(card, pile) {
    if (!pile.length) return card.rank === 13;
    const top = topOf(pile);
    return top.faceUp && top.rank === card.rank + 1 && cardColor(top) !== cardColor(card);
  }

  function getPile(state, location) {
    if (location === "waste") return state.waste;
    if (location.startsWith("tableau")) return state.tableau[Number(location.slice(7))] || null;
    if (location.startsWith("foundation")) return state.foundations[Number(location.slice(10))] || null;
    return null;
  }

  function getRun(state, source) {
    const pile = getPile(state, source.location);
    return pile ? pile.slice(source.index) : [];
  }

  // A card that can be picked up: the top of the waste or a foundation, or a face-up tableau card with a
  // properly built sequence on top of it.
  function validSource(state, source) {
    if (!source || typeof source.location !== "string" || !Number.isInteger(source.index)) return false;
    const pile = getPile(state, source.location);
    if (!pile || source.index < 0 || source.index >= pile.length) return false;
    if (source.location === "waste" && source.index !== pile.length - 1) return false;
    if (source.location.startsWith("foundation") && source.index !== pile.length - 1) return false;
    if (source.location.startsWith("tableau")) {
      for (let i = source.index; i < pile.length; i++) {
        if (!pile[i].faceUp) return false;
        if (i > source.index && (pile[i - 1].rank !== pile[i].rank + 1 || cardColor(pile[i - 1]) === cardColor(pile[i]))) return false;
      }
    }
    return true;
  }

  function canMoveToColumn(state, source, col) {
    if (!Number.isInteger(col) || col < 0 || col >= state.tableau.length || !validSource(state, source)) return false;
    if (source.location === "tableau" + col) return false;
    const run = getRun(state, source);
    return run.length > 0 && canPlaceOnTableau(run[0], state.tableau[col]);
  }

  function canMoveToFoundation(state, source) {
    if (!validSource(state, source) || source.location.startsWith("foundation")) return false;
    const run = getRun(state, source);
    return run.length === 1 && canPlaceOnFoundation(state, run[0]);
  }

  const columnsFor = (state, source) => state.tableau.map((_, col) => col).filter((col) => canMoveToColumn(state, source, col));

  // ---------------------------------------------------------------------------
  // Moves (each assumes it was checked first)
  // ---------------------------------------------------------------------------

  // Lifting cards off a column turns over the hidden card they uncover.
  function removeSource(state, source) {
    const pile = getPile(state, source.location);
    const cards = pile.splice(source.index);
    const revealed = [];
    if (source.location.startsWith("tableau") && pile.length && !topOf(pile).faceUp) {
      topOf(pile).faceUp = true;
      revealed.push(topOf(pile).id);
    }
    return { cards, revealed };
  }

  function moveToColumn(state, source, col) {
    const fromFoundation = source.location.startsWith("foundation");
    const { cards, revealed } = removeSource(state, source);
    state.tableau[col].push(...cards);
    return { type: "tableau", cards, revealed, fromFoundation };
  }

  function moveToFoundation(state, source) {
    const { cards, revealed } = removeSource(state, source);
    state.foundations[foundationIndex(cards[0])].push(cards[0]);
    return { type: "foundation", cards, revealed, rank: cards[0].rank };
  }

  const canDraw = (state) => state.stock.length > 0 || state.waste.length > 0;

  // Deal one or three cards to the waste; with the stock empty, turn the waste over to make a new stock.
  function draw(state, drawCount) {
    if (state.stock.length) {
      const count = Math.min(drawCount, state.stock.length);
      const drawn = [];
      for (let i = 0; i < count; i++) {
        const card = state.stock.pop();
        card.faceUp = true;
        state.waste.push(card);
        drawn.push(card.id);
      }
      return { type: "draw", drawn, revealed: [] };
    }
    // Turning the waste pile over keeps the draw order: the first card drawn comes up first again.
    state.stock = state.waste.reverse().map((card) => ({ ...card, faceUp: false }));
    state.waste = [];
    return { type: "recycle", revealed: [] };
  }

  const canTurnOver = (state, col) => state.tableau[col].length > 0 && !topOf(state.tableau[col]).faceUp;

  function turnOver(state, col) {
    const card = topOf(state.tableau[col]);
    card.faceUp = true;
    return { type: "turn", revealed: [card.id] };
  }

  // Where one tap sends a card: its foundation if it can go there, otherwise the one column that takes it.
  // Returns null when there is nothing to move, { type: "choose", columns } when two or more columns with
  // cards fit equally well, and { type: "none" } when nothing takes it.
  function tapDestination(state, source) {
    const run = getRun(state, source);
    if (!run.length) return null;
    if (run.length === 1 && canPlaceOnFoundation(state, run[0])) return { type: "foundation" };
    const columns = columnsFor(state, source);
    const occupied = columns.filter((col) => state.tableau[col].length);
    if (occupied.length === 1) return { type: "tableau", col: occupied[0] };
    if (occupied.length > 1) return { type: "choose", columns: occupied };
    // A king that already heads its own column gains nothing by moving to another empty one.
    const wholeColumn = source.location.startsWith("tableau") && source.index === 0;
    if (columns.length && !wholeColumn) return { type: "tableau", col: columns[0] };
    return { type: "none" };
  }

  // With the stock and waste empty and every card face up, the game can always be finished on the foundations.
  const canAutoFinish = (state) =>
    !state.stock.length && !state.waste.length && !state.tableau.some((pile) => pile.some((card) => !card.faceUp));

  // The cards to send home, one at a time, sweeping the columns left to right until none can go.
  // The caller makes each move before asking for the next.
  function* autoFinishSources(state) {
    let progress = true;
    while (progress) {
      progress = false;
      for (let col = 0; col < state.tableau.length; col++) {
        const pile = state.tableau[col];
        if (!pile.length || !canPlaceOnFoundation(state, topOf(pile))) continue;
        yield { location: "tableau" + col, index: pile.length - 1 };
        progress = true;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Hints and "no moves left": prefer moves that make progress, never suggest one that changes nothing
  // ---------------------------------------------------------------------------

  const hiddenIn = (pile) => pile.filter((card) => !card.faceUp).length;

  // A card no card left in play could need as a place to build: an ace or a two, or any card once both
  // foundations of the other colour hold the rank below it.
  function isSafeHome(state, card) {
    if (!canPlaceOnFoundation(state, card)) return false;
    if (card.rank <= 2) return true;
    return SUITS.every((suit, i) => cardColor({ suit }) === cardColor(card) || state.foundations[i].length >= card.rank - 1);
  }

  // A king the player can see that an empty column would take: on top of the waste, or heading a run with
  // hidden cards beneath it.
  function kingWaiting(state) {
    const wasteTop = topOf(state.waste);
    if (wasteTop && wasteTop.rank === 13) return wasteTop;
    for (const pile of state.tableau) {
      const index = pile.findIndex((card) => card.faceUp);
      if (index > 0 && pile[index].rank === 13) return pile[index];
    }
    return null;
  }

  // Turning over a hidden card, ranked by how many that column still hides: the most first.
  function revealing(state, pile, viaHome) {
    const hidden = hiddenIn(pile);
    const most = hidden > 1 && hidden === Math.max(...state.tableau.map(hiddenIn));
    return { priority: 80 + hidden, reason: { idea: "reveal", hidden, most, viaHome } };
  }

  // How much a move to a column helps, and why: { priority, reason }. Priority 0 means it changes nothing.
  function tableauMove(state, source, col, wasteTop) {
    const destination = state.tableau[col];
    if (source.location === "waste") {
      return destination.length
        ? { priority: 60, reason: { idea: "waste", card: wasteTop } }
        : { priority: 40, reason: { idea: "king-to-empty", card: wasteTop } };
    }
    const pile = getPile(state, source.location);
    const below = pile[source.index - 1];
    if (!below) {
      if (!destination.length) return { priority: 0 }; // a whole column into an empty one changes nothing
      const king = kingWaiting(state);
      return { priority: king ? 45 : 20, reason: { idea: "empty-column", king } };
    }
    if (!below.faceUp) return revealing(state, pile, false);
    if (canPlaceOnFoundation(state, below)) return { priority: 30, reason: { idea: "free-for-home", card: below } };
    if (wasteTop && canPlaceOnTableau(wasteTop, [below])) return { priority: 25, reason: { idea: "room-for-waste", card: wasteTop } };
    return { priority: 0 }; // a sideways shuffle between two equivalent cards
  }

  // How much sending a card home helps, and why. Home is best when no card could still need it; otherwise
  // it waits behind moves that open the game up, unless sending it turns over a hidden card itself.
  function foundationMove(state, source, card) {
    if (source.location !== "waste") {
      const pile = getPile(state, source.location);
      const below = pile[source.index - 1];
      if (below && !below.faceUp) return revealing(state, pile, true);
    }
    if (isSafeHome(state, card)) return { priority: 100, reason: { idea: "safe-home", card } };
    return { priority: 35, reason: { idea: "unsafe-home", card } };
  }

  // Useful moves on the table as it stands (not counting the stock), best first, each with the reason it helps:
  // [{ source, target: { type: "foundation" } | { type: "tableau", col }, priority, reason: { idea, ... } }]
  // { holdBack: false } leaves out holding a card back (below), to measure what it's worth.
  function candidateMoves(state, { holdBack = true } = {}) {
    const found = [];
    const wasteTop = topOf(state.waste);
    const sources = [];
    if (wasteTop) sources.push({ location: "waste", index: state.waste.length - 1 });
    state.tableau.forEach((pile, col) => {
      pile.forEach((card, index) => {
        if (card.faceUp) sources.push({ location: "tableau" + col, index });
      });
    });
    for (const source of sources) {
      if (!validSource(state, source)) continue;
      const run = getRun(state, source);
      if (run.length === 1 && canPlaceOnFoundation(state, run[0])) {
        found.push({ source, target: { type: "foundation" }, ...foundationMove(state, source, run[0]) });
      }
      for (let col = 0; col < state.tableau.length; col++) {
        if (!canMoveToColumn(state, source, col)) continue;
        const move = tableauMove(state, source, col, wasteTop);
        if (move.priority > 0) found.push({ source, target: { type: "tableau", col }, ...move });
      }
    }
    if (holdBack) holdingBack(state, found);
    return found.sort((a, b) => b.priority - a.priority);
  }

  // Holding a card back: a card on the table that isn't safe home waits, ranked last (Hint draws and looks for
  // a way out first: js/core/hints.js), while a card could still come into play on it:
  //   - a card that fits on it is out of sight, neither home nor face up on the table, so it may yet come from
  //     the stock or from under a hidden card (judged only by what a player can see); or
  //   - a run would turn over a hidden card, make room for the waste card or empty a column for a waiting king
  //     by moving onto it.
  // Freeing a card for home doesn't count as needing it: two cards that could each go home would swap a card
  // between them for ever.
  function holdingBack(state, found) {
    const inSight = (card) =>
      state.foundations.some((pile) => pile.some((c) => sameCard(c, card))) || state.tableau.some((pile) => pile.some((c) => c.faceUp && sameCard(c, card)));
    for (const move of found) {
      if (move.reason.idea !== "unsafe-home" || move.source.location === "waste") continue;
      const col = Number(move.source.location.slice(7));
      const card = move.reason.card;
      const fitting = SUITS.filter((suit) => cardColor({ suit }) !== cardColor(card)).map((suit) => ({ suit, rank: card.rank - 1 }));
      const wanted =
        fitting.some((c) => !inSight(c)) ||
        found.some((m) => m.target.type === "tableau" && m.target.col === col && (m.reason.idea === "reveal" || m.reason.idea === "room-for-waste" || (m.reason.idea === "empty-column" && m.reason.king)));
      if (wanted) {
        move.priority = 5;
        move.reason.heldBack = true;
      }
    }
  }

  // Cards that can become the top of the waste by drawing (and recycling) without playing anything.
  // In Draw One that is every card; in Draw Three only every third card comes up, so simulate the passes.
  function reachableWasteCards(state, drawCount) {
    if (drawCount === 1) return [...state.stock, ...state.waste];
    let stock = [...state.stock];
    let waste = [...state.waste];
    const tops = new Set(waste.length ? [topOf(waste)] : []);
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const key = stock.length + ":" + waste.length;
      if (seen.has(key)) break;
      seen.add(key);
      if (stock.length) {
        for (let k = 0; k < drawCount && stock.length; k++) waste.push(stock.pop());
        tops.add(topOf(waste));
      } else if (waste.length) {
        stock = waste.reverse();
        waste = [];
      } else {
        break;
      }
    }
    return [...tops];
  }

  function stockCouldHelp(state, drawCount) {
    return reachableWasteCards(state, drawCount).some((card) => canPlaceOnFoundation(state, card) || state.tableau.some((pile) => canPlaceOnTableau(card, pile)));
  }

  // Bringing a card back down from a foundation (borrowing it) when that lets a hidden card turn over: the
  // card comes down onto a column, and a run sitting on a hidden card can then move onto it. Not among the
  // candidate moves, because borrowing costs a move and only pays when nothing else will: Hint suggests it
  // once the table and the stock have nothing, and the game isn't stuck while one is there.
  function borrowMoves(state) {
    const found = [];
    state.foundations.forEach((pile, f) => {
      if (pile.length < 2) return; // an ace has nowhere to go
      const source = { location: "foundation" + f, index: pile.length - 1 };
      for (let col = 0; col < state.tableau.length; col++) {
        if (!canMoveToColumn(state, source, col)) continue;
        const after = { ...state, foundations: state.foundations.map((p) => p.slice()), tableau: state.tableau.map((p) => p.slice()) };
        moveToColumn(after, source, col);
        const frees = candidateMoves(after).find((m) => m.reason.idea === "reveal" && m.target.type === "tableau" && m.target.col === col);
        if (frees) found.push({ source, target: { type: "tableau", col }, priority: 10, reason: { idea: "borrow", card: topOf(pile), hidden: frees.reason.hidden } });
      }
    });
    return found;
  }

  const sameCard = (a, b) => a.suit === b.suit && a.rank === b.rank;
  const copyState = (state) => JSON.parse(JSON.stringify(state));
  // Enough of a copy for moves that turn no card over, such as bringing one back down from a foundation.
  const copyPiles = (state) => ({
    ...state,
    stock: state.stock.slice(),
    waste: state.waste.slice(),
    foundations: state.foundations.map((pile) => pile.slice()),
    tableau: state.tableau.map((pile) => pile.slice()),
  });

  // Drawing (and turning the pile over) until a stock or waste card is on top of the waste:
  // { draws: [{ draw: true }, ...], after }, or null if it can't get there.
  function drawsTo(state, card, drawCount) {
    const after = copyState(state);
    const draws = [];
    for (let i = 0; i <= 2 * (after.stock.length + after.waste.length) + 2; i++) {
      if (after.waste.length && sameCard(topOf(after.waste), card)) return { draws, after };
      if (!canDraw(after)) return null;
      draw(after, drawCount);
      draws.push({ draw: true });
    }
    return null;
  }

  // Once cards have come back down (borrowed), the moves that put a card on one of them and get something
  // into play, each with any draws it needs first, best first: a run that turns over a hidden card; a stock
  // or waste card; a card that lets another go home or makes room for the waste card; or a column's only
  // cards, emptying it for a king that is waiting on hidden cards or can be drawn.
  function comingIn(state, borrowed, drawCount) {
    const isBorrowed = (card) => borrowed.some((b) => sameCard(b, card));
    const ontoBorrowed = (col) => state.tableau[col].length > 0 && isBorrowed(topOf(state.tableau[col]));
    const stockCards = reachableWasteCards(state, drawCount);
    const kingComing = !!kingWaiting(state) || stockCards.some((card) => card.rank === 13);
    const useful = ["reveal", "waste", "free-for-home", "room-for-waste"];
    const finishes = candidateMoves(state)
      .filter((move) => move.target.type === "tableau" && ontoBorrowed(move.target.col) && !isBorrowed(getRun(state, move.source)[0]))
      .filter((move) => useful.includes(move.reason.idea) || (move.reason.idea === "empty-column" && kingComing))
      .map((move) => [move]);
    for (const card of stockCards) {
      state.tableau.forEach((pile, col) => {
        if (!ontoBorrowed(col) || !canPlaceOnTableau(card, [topOf(pile)])) return;
        const drawn = drawsTo(state, card, drawCount);
        if (!drawn) return;
        const source = { location: "waste", index: drawn.after.waste.length - 1 };
        finishes.push([...drawn.draws, { source, target: { type: "tableau", col }, priority: 60, reason: { idea: "waste", card } }]);
      });
    }
    return finishes;
  }

  function playLine(state, line, drawCount) {
    const after = copyState(state);
    for (const move of line) {
      if (move.draw) draw(after, drawCount);
      else moveToColumn(after, move.source, move.target.col);
    }
    return after;
  }

  // A way out when nothing on the table or in the stock helps: bring up to `most` cards back down from the
  // foundations, one after another, so that a card can then come into play on one of them (see comingIn).
  // Hint suggests it only then, and the game isn't stuck while there is one. The shortest such line, as
  // [move, ...] with draws as { draw: true }, or null. Borrowing frees a hidden card (borrowMoves) is the
  // simplest case: one card down, then a run onto it. Each card after the first builds on one already down,
  // or was under one in its foundation; others could come down on their own, in a shorter line. Given seen
  // (a Set of encoded positions), a line never passes through one of them, so following lines can't go round
  // in circles.
  function escapeLine(state, drawCount, seen = null, most = 4) {
    const been = (position) => !!seen && seen.has(encode(position));
    let level = [{ state, line: [], borrowed: [] }];
    for (let depth = 1; depth <= most && level.length; depth++) {
      const next = [];
      for (const node of level) {
        const isBorrowed = (card) => node.borrowed.some((b) => sameCard(b, card));
        node.state.foundations.forEach((pile, f) => {
          if (pile.length < 2) return; // an ace has nowhere to go
          const source = { location: "foundation" + f, index: pile.length - 1 };
          const card = topOf(pile);
          const exposed = node.borrowed.some((b) => b.suit === card.suit);
          for (let col = 0; col < node.state.tableau.length; col++) {
            if (!canMoveToColumn(node.state, source, col)) continue;
            const onto = topOf(node.state.tableau[col]);
            if (depth > 1 && !exposed && !(onto && isBorrowed(onto))) continue;
            const after = copyPiles(node.state);
            moveToColumn(after, source, col);
            if (been(after)) continue;
            const borrow = { source, target: { type: "tableau", col }, priority: 10, reason: { idea: "borrow", card } };
            next.push({ state: after, line: [...node.line, borrow], borrowed: [...node.borrowed, card] });
          }
        });
      }
      for (const node of next) {
        // The finish's draws only turn the stock, so only where it ends could have been seen.
        const finish = comingIn(node.state, node.borrowed, drawCount).find((moves) => !seen || !been(playLine(node.state, moves, drawCount)));
        if (finish) return [...node.line, ...finish];
      }
      level = next;
    }
    return null;
  }

  const isStuck = (state, drawCount) =>
    !isWon(state) && candidateMoves(state).length === 0 && !stockCouldHelp(state, drawCount) && !escapeLine(state, drawCount);

  // ---------------------------------------------------------------------------
  // Saving: "stock|waste|f♠|f♥|f♦|f♣|t1|…|t7", one letter per card, each tableau pile starting with its
  // count of face-down cards. Kept exactly as before so existing saved games still load.
  // ---------------------------------------------------------------------------

  function encode(state) {
    const plain = [state.stock, state.waste, ...state.foundations].map((pile) => pile.map(encodeCard).join(""));
    const tableau = state.tableau.map((pile) => pile.filter((card) => !card.faceUp).length + pile.map(encodeCard).join(""));
    return plain.concat(tableau).join("|");
  }

  function decode(text) {
    if (typeof text !== "string") return null;
    const parts = text.split("|");
    if (parts.length !== 13) return null;
    try {
      const cards = (codes, faceUp) => [...codes].map((code) => decodeCard(code, faceUp));
      const tableau = parts.slice(6).map((part) => {
        const match = /^(\d+)([A-Za-z]*)$/.exec(part);
        if (!match) throw new Error("Malformed tableau pile");
        const hidden = Number(match[1]);
        return [...match[2]].map((code, i) => decodeCard(code, i >= hidden));
      });
      return {
        stock: cards(parts[0], false),
        waste: cards(parts[1], true),
        foundations: parts.slice(2, 6).map((codes) => cards(codes, true)),
        tableau,
      };
    } catch (error) {
      return null;
    }
  }

  // A complete, legal Klondike position: all 52 cards once each, face down only where they can be.
  function isValid(candidate) {
    if (!candidate || typeof candidate !== "object") return false;
    if (!Array.isArray(candidate.stock) || !Array.isArray(candidate.waste)) return false;
    if (!Array.isArray(candidate.foundations) || candidate.foundations.length !== 4 || !candidate.foundations.every(Array.isArray)) return false;
    if (!Array.isArray(candidate.tableau) || candidate.tableau.length !== COLUMNS || !candidate.tableau.every(Array.isArray)) return false;
    const all = [...candidate.stock, ...candidate.waste, ...candidate.foundations.flat(), ...candidate.tableau.flat()];
    if (all.length !== 52) return false;
    const seen = new Set();
    for (const card of all) {
      if (!isCard(card) || seen.has(card.id)) return false;
      seen.add(card.id);
    }
    if (candidate.stock.some((card) => card.faceUp) || candidate.waste.some((card) => !card.faceUp)) return false;
    for (const pile of candidate.foundations) {
      for (let i = 0; i < pile.length; i++) {
        if (!pile[i].faceUp || pile[i].rank !== i + 1 || pile[i].suit !== pile[0].suit) return false;
      }
    }
    for (const pile of candidate.tableau) {
      let faceUpStarted = false;
      for (let i = 0; i < pile.length; i++) {
        const card = pile[i];
        if (card.faceUp) faceUpStarted = true;
        else if (faceUpStarted) return false;
        const below = pile[i - 1];
        if (below && below.faceUp && card.faceUp && (below.rank !== card.rank + 1 || cardColor(below) === cardColor(card))) return false;
      }
    }
    return true;
  }

  // Older saves could put any suit in any foundation; reorder them to match the suit labels.
  function normalizeFoundations(candidate) {
    candidate.foundations = SUITS.map((suit) => candidate.foundations.find((pile) => pile.length && pile[0].suit === suit) || []);
    return candidate;
  }

  // A saved position, checked: accepts the compact string format and the object format of earlier versions.
  function read(raw) {
    const candidate = typeof raw === "string" ? decode(raw) : raw;
    return isValid(candidate) ? normalizeFoundations(candidate) : null;
  }

  // ---------------------------------------------------------------------------
  // Wording that depends on Klondike's rules
  // ---------------------------------------------------------------------------

  const describe = {
    // For the list of games, and the Rules dialog (docs/rules.md says the same; a test keeps them in step).
    summary: "The classic: turn over the hidden cards and draw from the stock as you build down in alternating colors.",
    rules: [
      "Goal: move all 52 cards to the four foundations.",
      "Build each foundation upward by suit, starting with an Ace.",
      "Build tableau columns downward in alternating colors (for example, a black 8 on a red 9).",
      "Move a face-up sequence together when its first card fits the destination column.",
      "Only a King can start an empty tableau column.",
      "Draw from the stock one card at a time, or three at a time in Draw Three.",
      "When the stock runs out, turn the waste pile over to go through it again, in the same order.",
    ],
    mode: (drawCount) => (drawCount === 3 ? { name: "Draw Three" } : { name: "Draw One" }),
    autoFinished: "The remaining foundation moves were completed automatically.",
    stuckSummary: "Nothing more can be played, even after going through the stock again.",
    // Under "Winnable deals only": what the checked list promises, and what it leaves out (docs/deals.md).
    winnableNote: "Each deal can be won, though a wrong guess can still lose it. The hardest deals are left out.",
    newGame: (drawCount, deal = {}) =>
      deal.winnable
        ? `${describe.mode(drawCount).name} deal ${deal.label}: checked winnable. Tap the stock to draw.`
        : `New ${describe.mode(drawCount).name} game dealt${deal.label ? `: deal ${deal.label}` : ""}. Tap the stock to draw.`,
    moved: (result) => (result.fromFoundation ? "Card moved back to the tableau." : "Card moved."),
    drawn: (result) => (result.type === "recycle" ? "Stock recycled. Draw again when ready." : result.drawn.length === 1 ? "One card drawn. Play it to a column or foundation." : `${result.drawn.length} cards drawn. Play the top waste card.`),
    stockHint: (state) => (state.stock.length ? "Try drawing from the stock." : "Try turning the waste pile over and drawing again."),
    // The stock's spoken name, and what a tap on it says when there is nothing left to draw or turn over.
    stockLabel: (state, drawCount) =>
      state.stock.length
        ? `Stock, ${state.stock.length} cards left. Draw ${drawCount === 3 ? "three cards" : "a card"}`
        : state.waste.length
          ? "Recycle the waste pile into the stock"
          : "Stock is empty",
    stockEmpty: "The stock and the waste are empty. Every card left is on the table.",
    emptyFoundation: (i) => `The ace of ${SUIT_NAMES[SUITS[i]]} starts this foundation.`,
    foundationBack: (card) => `Tap a highlighted column to move the ${cardName(card)} back down.`,
    noMove: (state, source) => `No move for the ${cardName(getRun(state, source)[0])} right now.`,

    columnRejection(state, source, col) {
      const card = getRun(state, source)[0];
      if (!card) return "That move isn't allowed.";
      if (card.rank === 13) return "A king can only go in an empty column.";
      if (!state.tableau[col].length) return "Only a king can go in an empty column.";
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
  };

  Solitaire.registerGame({
    id: "klondike",
    name: "Klondike",
    // The table's shape. sideUnits and sideGaps size the cards for phones on their side: the card widths and
    // gaps across the screen (stock and fanned waste, seven columns, two foundations wide).
    // Only a king may start an empty column, and the column says so.
    table: { stock: true, cells: 0, columns: 7, hiddenCards: true, emptyColumn: "K", sideUnits: 10.44, sideGaps: 13 },
    // Draw One and Draw Three (describe.mode names them); a new player starts with the first.
    modes: [1, 3],
    modeKey: "draw",
    // Each card the automatic finish plays is its own step to undo.
    groupAutoMoves: false,
    // Deal numbers are the seeded shuffle's (numbered, above).
    numbering: "shuffle",
    deal,
    numbered,
    foundationIndex,
    canPlaceOnFoundation,
    canPlaceOnTableau,
    isWon,
    getPile,
    getRun,
    validSource,
    canMoveToColumn,
    canMoveToFoundation,
    moveToColumn,
    moveToFoundation,
    canDraw,
    draw,
    canTurnOver,
    turnOver,
    tapDestination,
    canAutoFinish,
    autoFinishSources,
    candidateMoves,
    isSafeHome,
    reachableWasteCards,
    stockCouldHelp,
    borrowMoves,
    escapeLine,
    isStuck,
    encode,
    decode,
    read,
    describe,
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
