/*
  Spider rules, with no page code, so they can be tested on their own (see tests/).

  Two packs, 104 cards, in one, two or four suits (the game's modes): four suits is the two packs as they
  are; in two suits every black card is a spade and every red card a heart; in one suit every card is a spade.
  Deal number N is the same shuffle in each, so its ranks lie in the same places whatever the suits.

  A game state is plain data:
    { stock: [...], foundations: [8 piles], tableau: [10 piles] }
  Each pile lists cards { suit, rank, faceUp, copy, id } from the bottom up. With two packs a card has twins,
  so `copy` tells them apart (0 and 1 in four suits, 0 to 3 in two, 0 to 7 in one) and the id carries it:
  the table follows each card by its id as it moves. Places are named "stock", "foundation0".."foundation7"
  and "tableau0".."tableau9". A source is { location, index }: one card and everything lying on top of it.

  Columns build down in any suit, but only cards in one suit and in order move together. A run from king down
  to ace in one suit is finished: it goes to the next empty foundation, by itself when the table plays out
  what needs no decision, or when the player sends it. The stock deals a card to each column whenever the
  player asks, with or without an empty column.

  Functions that change a state do so in place and assume the move was checked first. They return what
  happened ({ type, cards, revealed, ... }) so the table can animate it and play a sound.
*/
(function (Solitaire) {
  "use strict";

  const { SUITS, RANK_NAMES, topOf, cardName, encodeCard, decodeCard, seededRandom } = Solitaire.cards;

  const COLUMNS = 10;
  const FOUNDATIONS = 8;
  const SUIT_COUNTS = [1, 2, 4]; // the modes; a new player starts with one suit
  const HIDDEN = [5, 5, 5, 5, 4, 4, 4, 4, 4, 4]; // face-down cards dealt to each column, under one face up
  const RUN = 13; // king down to ace

  const suitsOf = (mode) => (SUIT_COUNTS.includes(mode) ? mode : SUIT_COUNTS[0]);
  const makeCard = (suit, rank, copy, faceUp = false) => ({ suit, rank, faceUp, copy, id: `${suit}${rank}.${copy}` });

  // ---------------------------------------------------------------------------
  // Dealing
  // ---------------------------------------------------------------------------

  // A card of the two packs as it is in a game of that many suits: in two, clubs are a second lot of spades
  // and diamonds a second lot of hearts; in one, every suit is another lot of spades.
  function recast(suit, rank, pack, suits) {
    const s = SUITS.indexOf(suit);
    if (suits === 4) return makeCard(suit, rank, pack);
    if (suits === 2) return makeCard(s === 0 || s === 3 ? "♠" : "♥", rank, pack + (s >= 2 ? 2 : 0));
    return makeCard("♠", rank, pack + 2 * s);
  }

  // The two packs shuffled together (Fisher–Yates, as Solitaire.cards.shuffledDeck does one), then ten columns
  // dealt a row at a time: six cards to the first four and five to the rest, the last of each face up. The
  // other fifty are the stock: five more rows.
  function deal(random = Math.random, mode) {
    const suits = suitsOf(mode);
    const deck = [];
    for (let pack = 0; pack < 2; pack++) {
      for (const suit of SUITS) {
        for (let rank = 1; rank <= 13; rank++) deck.push(recast(suit, rank, pack, suits));
      }
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const tableau = Array.from({ length: COLUMNS }, () => []);
    for (let row = 0; row <= Math.max(...HIDDEN); row++) {
      for (let col = 0; col < COLUMNS; col++) {
        if (row > HIDDEN[col]) continue;
        const card = deck.pop();
        card.faceUp = row === HIDDEN[col];
        tableau[col].push(card);
      }
    }
    return { stock: deck, foundations: Array.from({ length: FOUNDATIONS }, () => []), tableau };
  }

  // Deal number N: the packs shuffled with seededRandom(N) (js/core/cards.js), in that many suits.
  const numbered = (number, mode) => deal(seededRandom(number), mode);

  // ---------------------------------------------------------------------------
  // Where cards may go
  // ---------------------------------------------------------------------------

  // A card goes on any card one rank higher; it joins that card when the suit is the same too, and only
  // joined cards move together.
  const fits = (card, onto) => onto.rank === card.rank + 1;
  const joins = (card, onto) => fits(card, onto) && onto.suit === card.suit;
  const canPlaceOnTableau = (card, pile) => !pile.length || (topOf(pile).faceUp && fits(card, topOf(pile)));

  // How many cards at the top of a pile are joined: the run that can move together.
  function joined(pile) {
    let count = pile.length && topOf(pile).faceUp ? 1 : 0;
    while (count && count < pile.length && pile[pile.length - count - 1].faceUp && joins(pile[pile.length - count], pile[pile.length - count - 1])) count++;
    return count;
  }

  // Where a finished run starts in a pile whose top thirteen cards are one: king down to ace in one suit.
  // -1 when there is none.
  const finishedAt = (pile) => (pile.length >= RUN && topOf(pile).rank === 1 && joined(pile) >= RUN ? pile.length - RUN : -1);

  // A finished run goes to the next empty foundation; single cards never go there.
  const foundationIndex = (card, state) => (state ? state.foundations.findIndex((pile) => !pile.length) : 0);
  const canPlaceOnFoundation = () => false;
  const isWon = (state) => state.foundations.every((pile) => pile.length === RUN);

  function getPile(state, location) {
    if (location === "stock") return state.stock;
    if (location.startsWith("tableau")) return state.tableau[Number(location.slice(7))] || null;
    if (location.startsWith("foundation")) return state.foundations[Number(location.slice(10))] || null;
    return null;
  }

  function getRun(state, source) {
    const pile = getPile(state, source.location);
    return pile ? pile.slice(source.index) : [];
  }

  // A card that can be picked up: a face-up card in a column with nothing on it but cards joined to it.
  // Finished runs stay on the foundations.
  function validSource(state, source) {
    if (!source || typeof source.location !== "string" || !Number.isInteger(source.index) || !source.location.startsWith("tableau")) return false;
    const pile = getPile(state, source.location);
    return !!pile && source.index >= 0 && source.index < pile.length && pile.length - source.index <= joined(pile);
  }

  function canMoveToColumn(state, source, col) {
    if (!Number.isInteger(col) || col < 0 || col >= state.tableau.length || !validSource(state, source)) return false;
    if (source.location === "tableau" + col) return false;
    return canPlaceOnTableau(getRun(state, source)[0], state.tableau[col]);
  }

  // A finished run goes whole, whichever of its cards is taken: nobody means to send home half of one.
  function canMoveToFoundation(state, source) {
    if (!validSource(state, source)) return false;
    const start = finishedAt(getPile(state, source.location));
    return start >= 0 && source.index >= start && foundationIndex(null, state) >= 0;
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
    if (pile.length && !topOf(pile).faceUp) {
      topOf(pile).faceUp = true;
      revealed.push(topOf(pile).id);
    }
    return { cards, revealed };
  }

  function moveToColumn(state, source, col) {
    const { cards, revealed } = removeSource(state, source);
    state.tableau[col].push(...cards);
    return { type: "tableau", cards, revealed };
  }

  // A finished run leaves for a foundation, ace first, so the king ends on top. `cards` lists them in the
  // order they land.
  function moveToFoundation(state, source) {
    const { cards, revealed } = removeSource(state, { ...source, index: finishedAt(getPile(state, source.location)) });
    cards.reverse();
    state.foundations[foundationIndex(cards[0], state)].push(...cards);
    return { type: "foundation", cards, revealed, rank: RUN };
  }

  const canDraw = (state) => state.stock.length > 0;

  // A card from the stock to each column, face up, from the left. Allowed whenever there are cards left, with
  // or without an empty column.
  function draw(state) {
    const drawn = [];
    for (let col = 0; col < state.tableau.length && state.stock.length; col++) {
      const card = state.stock.pop();
      card.faceUp = true;
      state.tableau[col].push(card);
      drawn.push(card.id);
    }
    return { type: "draw", drawn, revealed: [] };
  }

  const canTurnOver = (state, col) => state.tableau[col].length > 0 && !topOf(state.tableau[col]).faceUp;

  function turnOver(state, col) {
    const card = topOf(state.tableau[col]);
    card.faceUp = true;
    return { type: "turn", revealed: [card.id] };
  }

  // Where one tap sends a card: a finished run to a foundation; otherwise the column where it joins the
  // longest run of its own suit, then a column of another suit, then an empty column. Returns null when there
  // is nothing to move, { type: "choose", columns } when two or more columns with cards are as good as each
  // other, and { type: "none" } when nothing takes it.
  function tapDestination(state, source) {
    const run = getRun(state, source);
    if (!run.length) return null;
    if (canMoveToFoundation(state, source)) return { type: "foundation" };
    const columns = columnsFor(state, source);
    const occupied = columns.filter((col) => state.tableau[col].length);
    if (occupied.length) {
      const worth = (col) => (topOf(state.tableau[col]).suit === run[0].suit ? joined(state.tableau[col]) : 0);
      const most = Math.max(...occupied.map(worth));
      const best = occupied.filter((col) => worth(col) === most);
      return best.length === 1 ? { type: "tableau", col: best[0] } : { type: "choose", columns: best };
    }
    // A column's only cards gain nothing by moving to another empty column.
    if (columns.length && source.index > 0) return { type: "tableau", col: columns[0] };
    return { type: "none" };
  }

  // What needs no decision: a finished run goes to its foundation.
  const canAutoFinish = (state) => state.tableau.some((pile) => finishedAt(pile) >= 0);

  // The finished runs to send home, one at a time. The caller makes each move before asking for the next.
  function* autoFinishSources(state) {
    for (let col = 0; col < state.tableau.length; col++) {
      while (finishedAt(state.tableau[col]) >= 0) yield { location: "tableau" + col, index: finishedAt(state.tableau[col]) };
    }
  }

  // A finished run is never needed again.
  const isSafeHome = () => true;

  // ---------------------------------------------------------------------------
  // A position in small
  //
  // For looking many moves ahead: Hint, below, and the solver that checks deals before they are offered as
  // winnable (js/solvers/spider-solver.js). They share all of this, so both judge a position alike.
  //
  // A card is suit × 16 + rank: the card that takes another in suit is that card + 1, and twins are one card.
  // A column is a list of cards with .h, how many of its first cards are face down. Columns are never changed
  // once made: positions share them, and each keeps what it is worth (.e) and two marks of its contents (.a
  // and .b). A finished run leaves the table as soon as it is made.
  // ---------------------------------------------------------------------------

  // What a position is worth, in points.
  const RUN_HOME = 1000; // a finished run
  const FACE_DOWN = 20; // against each card still face down
  const EMPTY = 30; // an empty column
  const IN_SUIT = 10; // a card on the next card up of its own suit
  const OFF_SUIT = 2; // against a card on the next card up of another suit: in order, but in the way
  const ADRIFT = 6; // against a card on any other card
  // And a run of n cards in one suit earns (n - 1)² more: long runs are what finishes.

  const hiddenIn = (pile) => pile.filter((card) => !card.faceUp).length;

  function column(cards, hidden) {
    cards.h = hidden;
    return cards;
  }

  // A game's state in small: { cols, stock, done }, done being the finished runs. The stock is in the game's
  // order: a row is dealt from its end.
  function small(state) {
    const card = (c) => (SUITS.indexOf(c.suit) << 4) | c.rank;
    return {
      cols: state.tableau.map((pile) => column(pile.map(card), hiddenIn(pile))),
      stock: state.stock.map(card),
      done: state.foundations.filter((pile) => pile.length).length,
    };
  }

  function worth(col) {
    if (col.e !== undefined) return col.e;
    const n = col.length;
    let e = EMPTY;
    if (n) {
      e = -FACE_DOWN * col.h;
      let run = 1;
      for (let i = col.h + 1; i < n; i++) {
        const under = col[i - 1];
        const over = col[i];
        if (under === over + 1) {
          e += IN_SUIT;
          run++;
          continue;
        }
        e += (run - 1) * (run - 1);
        run = 1;
        e -= (under & 15) === (over & 15) + 1 ? OFF_SUIT : ADRIFT;
      }
      e += (run - 1) * (run - 1);
    }
    col.e = e;
    return e;
  }

  // Two 32-bit marks of a column's contents, from which a position's key is made. Two positions that share a
  // key by chance cost a search one position.
  function mark(col) {
    let a = 0x811c9dc5 ^ col.h;
    let b = 0x9e3779b9 + col.h;
    for (let i = 0; i < col.length; i++) {
      a = Math.imul(a ^ col[i], 16777619);
      b = Math.imul(b + col[i], 0x5bd1e995);
      b ^= b >>> 15;
    }
    col.a = a;
    col.b = b;
  }

  // Take a finished run off the end of a column just made, and turn over the card left on top.
  // Returns how many runs that finished (0 or 1).
  function settle(col) {
    let n = col.length;
    let done = 0;
    if (n - col.h >= RUN && (col[n - 1] & 15) === 1) {
      let length = 1;
      while (length < RUN && col[n - length - 1] === col[n - length] + 1) length++;
      if (length === RUN) {
        col.length = n -= RUN;
        done = 1;
      }
    }
    if (n && col.h === n) col.h = n - 1;
    return done;
  }

  // Every move from a position but dealing: each run of one suit at a column's end, whole or in part, onto a
  // card one higher or into the first empty column (one empty column stands for them all; a column's only
  // cards gain nothing by moving to another). For each: visit(the columns after it, the runs it finished
  // (0 or 1), from which column, how many cards, to which column).
  function eachMove(cols, visit) {
    const firstEmpty = cols.findIndex((col) => !col.length);
    for (let from = 0; from < cols.length; from++) {
      const col = cols[from];
      const n = col.length;
      if (!n) continue;
      const faceUp = n - col.h;
      let length = 1;
      while (length < faceUp && col[n - length - 1] === col[n - length] + 1) length++;
      for (let k = 1; k <= length; k++) {
        const rank = col[n - k] & 15;
        for (let to = 0; to < cols.length; to++) {
          if (to === from) continue;
          const onto = cols[to];
          if (onto.length ? (onto[onto.length - 1] & 15) !== rank + 1 : to !== firstEmpty || k === n) continue;
          const next = cols.slice();
          const left = column(col.slice(0, n - k), col.h);
          const made = column(onto.concat(col.slice(n - k)), onto.h);
          settle(left);
          next[from] = left;
          next[to] = made;
          visit(next, settle(made), from, k, to);
        }
      }
    }
  }

  // A waiting list of positions, the one with the most .h at the front.
  function push(heap, node) {
    let i = heap.length;
    heap.push(node);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up].h >= node.h) break;
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = node;
  }

  function pop(heap) {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= heap.length) break;
        if (child + 1 < heap.length && heap[child + 1].h > heap[child].h) child++;
        if (heap[child].h <= last.h) break;
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = last;
    }
    return top;
  }

  // ---------------------------------------------------------------------------
  // Hints and "no moves left"
  // ---------------------------------------------------------------------------

  const NEWS = 40; // what a card turned over is taken to be worth, beyond one fewer face down: it is news
  const NEAR = 4; // and more where few are left face down in its column (four or fewer): that column empties sooner
  const EACH = 0.01; // against each move on the way: of two ways to the same gain, the shorter
  const LOOK = 1000; // positions looked at for one hint
  const MADE = 20000; // and positions made on the way: a crowded table makes fifty for each one it looks at

  // Where each move could lead. Hint sees what the player sees, so it follows moves only as far as they show
  // nothing new: a move that turns a card over ends its line, and is judged by what it leaves plus NEWS (and
  // NEAR) for the card. From the table as it stands it takes the most promising position first (worth), LOOK
  // of them at most, and for each move that can be made now it keeps the best place found through it. It
  // stops sooner once MADE positions have been made, which keeps the slowest hint short and loses no deals
  // (see tools/deals/spider-hint.js). It never deals: the stock is for when nothing here is better than
  // staying.
  // The same piles in other columns are one position to it: a row dealt later is as unknown on one as on
  // another.
  // Returns the moves that lead somewhere better, best first: positions { from, count, to, parent, done,
  // turns, best, value }, where best is the position to make for and value what it is judged at.
  function lookAround(state) {
    const start = small(state);
    const judge = (node) => {
      let h = node.done * RUN_HOME;
      let hidden = 0;
      let x = 0;
      let y = 0;
      for (const col of node.cols) {
        h += worth(col);
        hidden += col.h;
        if (col.a === undefined) mark(col);
        x = (x + col.a) | 0;
        y = (y + col.b) | 0;
      }
      node.h = h;
      node.hidden = hidden;
      node.key = (x >>> 0) * 2097152 + (y >>> 11);
      return node;
    };
    const root = judge({ cols: start.cols, done: start.done, parent: null, depth: 0, first: null });
    const seen = new Set([root.key]);
    const heap = [root];
    const firsts = [];
    let made = 0;
    for (let looked = 0; heap.length && looked < LOOK && made < MADE; looked++) {
      const node = pop(heap);
      eachMove(node.cols, (cols, done, from, count, to) => {
        made++;
        const child = judge({ cols, done: node.done + done, parent: node, depth: node.depth + 1, from, count, to });
        if (seen.has(child.key)) return;
        seen.add(child.key);
        child.turns = child.hidden < node.hidden;
        child.first = node.first || child;
        if (!node.first) firsts.push(child);
        const turned = cols[from].h < node.cols[from].h ? cols[from] : cols[to]; // the column a card turned over in
        const value = child.h + (child.turns ? NEWS + NEAR * Math.max(0, 5 - turned.h) : 0) - child.depth * EACH;
        if (!child.first.best || value > child.first.value) {
          child.first.best = child;
          child.first.value = value;
        }
        if (!child.turns) push(heap, child);
      });
    }
    return firsts.filter((first) => first.value > root.h).sort((a, b) => b.value - a.value);
  }

  // The moves that help on the table as it stands (not counting the stock), best first, each with the reason:
  // [{ source, target: { type: "foundation" } | { type: "tableau", col }, priority, reason: { idea, ... }, line }]
  // A finished run waiting to go home comes before everything. Otherwise each move is the first of a few
  // that together lead somewhere better (lookAround), and `line` is all of them, for Hint to follow through:
  // what they turn over (idea "reveal"), a run they finish ("finish"), a column they empty ("empty-column"),
  // or cards left in better order ("tidy"). The moves before a line's last make way for it ("make-way").
  // A line stops at a finished run: the run leaves the table then, and Hint looks again from there.
  function candidateMoves(state) {
    const home = [];
    state.tableau.forEach((pile, from) => {
      const finished = finishedAt(pile);
      if (finished >= 0) home.push({ source: { location: "tableau" + from, index: finished }, target: { type: "foundation" }, priority: RUN_HOME, reason: { idea: "run-home", card: pile[finished] } });
    });
    if (home.length) return home;
    const empties = state.tableau.filter((pile) => !pile.length).length;
    return lookAround(state).map((first) => {
      let steps = [];
      for (let at = first.best; at.parent; at = at.parent) steps.unshift(at);
      const finishing = steps.findIndex((step) => step.done > step.parent.done);
      if (finishing >= 0) steps = steps.slice(0, finishing + 1);
      const last = steps[steps.length - 1];
      const idea = finishing >= 0 ? "finish" : last.turns ? "reveal" : last.cols.filter((col) => !col.length).length > empties ? "empty-column" : "tidy";
      const lengths = state.tableau.map((pile) => pile.length);
      const line = steps.map((step, i) => {
        const source = { location: "tableau" + step.from, index: lengths[step.from] - step.count };
        lengths[step.from] -= step.count;
        lengths[step.to] += step.count;
        return { source, target: { type: "tableau", col: step.to }, reason: { idea: step === last ? idea : "make-way", ahead: steps.length - i } };
      });
      return { ...line[0], priority: first.value - first.parent.h, reason: { idea, ahead: line.length }, line };
    });
  }

  // Looking for anything at all. With the stock empty and nothing better in sight, the question left is
  // whether any moves, however many, turn over a hidden card or finish a run. The search goes through the
  // positions moves can reach from here, nearest first, and stops at the first that does either.
  // Twins are the same card to it, and so are the same piles in other columns. `avoid` is a Set of encoded
  // positions a line must not pass through. It gives up after `most` moves tried.
  // Returns { line, complete }: the moves, or null; and whether every position was looked at, so that no line
  // means there is none.
  const HIDDEN_BIT = 64;
  const slim = (card) => SUITS.indexOf(card.suit) * 16 + card.rank + (card.faceUp ? 0 : HIDDEN_BIT);
  const text = (pile) => String.fromCharCode(...pile);

  function lookAhead(state, { most = 6000, avoid = null } = {}) {
    const start = { piles: state.tableau.map((pile) => pile.map(slim)), from: null, move: null };
    start.keys = start.piles.map(text);
    const sameSuit = (a, b) => a >> 4 === b >> 4;
    const rankOf = (code) => code & 15;
    const linked = (pile, i) => i > 0 && pile[i - 1] < HIDDEN_BIT && sameSuit(pile[i], pile[i - 1]) && rankOf(pile[i - 1]) === rankOf(pile[i]) + 1;
    const run = (pile) => {
      let count = pile.length && topOf(pile) < HIDDEN_BIT ? 1 : 0;
      while (count && linked(pile, pile.length - count)) count++;
      return count;
    };
    const lineTo = (node) => {
      const moves = [];
      for (let at = node; at.move; at = at.from) moves.unshift(at.move);
      return moves;
    };
    // A line as the table makes it, checked against the positions to avoid.
    const allowed = (moves) => {
      if (!avoid) return true;
      const after = JSON.parse(JSON.stringify(state));
      return moves.every((move) => {
        moveToColumn(after, move.source, move.target.col);
        return !avoid.has(encode(after));
      });
    };
    const seen = new Set([start.keys.slice().sort().join("|")]);
    let level = [start];
    let tried = 0;
    for (let depth = 1; level.length; depth++) {
      const next = [];
      for (const node of level) {
        const firstEmpty = node.piles.findIndex((pile) => !pile.length);
        for (let from = 0; from < node.piles.length; from++) {
          const pile = node.piles[from];
          for (let index = pile.length - run(pile); index < pile.length; index++) {
            for (let col = 0; col < node.piles.length; col++) {
              const destination = node.piles[col];
              // Onto a card one rank higher, or into the first empty column (a column's only cards gain nothing there).
              const fitsThere = destination.length
                ? topOf(destination) < HIDDEN_BIT && rankOf(topOf(destination)) === rankOf(pile[index]) + 1
                : col === firstEmpty && index > 0;
              if (col === from || !fitsThere) continue;
              if (++tried > most) return { line: null, complete: false };
              const piles = node.piles.slice();
              piles[from] = pile.slice(0, index);
              piles[col] = destination.concat(pile.slice(index));
              const keys = node.keys.slice();
              keys[from] = text(piles[from]);
              keys[col] = text(piles[col]);
              const key = keys.slice().sort().join("|");
              if (seen.has(key)) continue;
              seen.add(key);
              const move = { source: { location: "tableau" + from, index }, target: { type: "tableau", col }, priority: 10 };
              const child = { piles, keys, from: node, move };
              const turns = index > 0 && pile[index - 1] >= HIDDEN_BIT;
              const finishes = rankOf(topOf(piles[col])) === 1 && run(piles[col]) >= RUN;
              if (turns || finishes) {
                move.reason = { idea: turns ? "reveal" : "finish", ahead: depth };
                const line = lineTo(child);
                if (allowed(line)) return { line, complete: false };
                continue;
              }
              move.reason = { idea: "make-way", ahead: depth };
              next.push(child);
            }
          }
        }
      }
      level = next;
    }
    return { line: null, complete: !level.length };
  }

  // The stock is always worth a try while it has cards: Hint turns to it once nothing on the table is better
  // than staying (candidateMoves).
  const stockCouldHelp = (state) => state.stock.length > 0;

  // With the stock empty and nothing better in sight: any moves at all that turn over a card or finish a run.
  function escapeLine(state, mode, seen = null) {
    return state.stock.length ? null : lookAhead(state, { avoid: seen }).line;
  }

  // Nothing left: the stock is empty, no finished run waits to go home, and no moves, however many, turn over
  // a hidden card or finish a run. Said only when every position has been looked at; while there are too many
  // for that, the game goes on.
  let lastStuck = { key: "", stuck: false };
  function isStuck(state) {
    if (isWon(state) || state.stock.length || canAutoFinish(state)) return false;
    const key = encode(state);
    if (lastStuck.key !== key) {
      const ahead = lookAhead(state);
      lastStuck = { key, stuck: !ahead.line && ahead.complete };
    }
    return lastStuck.stuck;
  }

  // ---------------------------------------------------------------------------
  // Saving: "stock|f1|…|f8|t1|…|t10". Each card is its letter (js/core/cards.js) and the digit that tells it
  // from its twins; each tableau pile starts with its count of face-down cards.
  // ---------------------------------------------------------------------------

  const code = (card) => encodeCard(card) + card.copy;

  function encode(state) {
    const plain = [state.stock, ...state.foundations].map((pile) => pile.map(code).join(""));
    const tableau = state.tableau.map((pile) => hiddenIn(pile) + pile.map(code).join(""));
    return plain.concat(tableau).join("|");
  }

  function decode(text) {
    if (typeof text !== "string") return null;
    const parts = text.split("|");
    if (parts.length !== 1 + FOUNDATIONS + COLUMNS) return null;
    try {
      const cards = (codes, faceUp) => {
        if (!/^(?:[A-Za-z][0-7])*$/.test(codes)) throw new Error("Malformed pile");
        return Array.from({ length: codes.length / 2 }, (_, i) => {
          const card = decodeCard(codes[2 * i], typeof faceUp === "function" ? faceUp(i) : faceUp);
          return makeCard(card.suit, card.rank, Number(codes[2 * i + 1]), card.faceUp);
        });
      };
      const tableau = parts.slice(1 + FOUNDATIONS).map((part) => {
        const match = /^(\d+)(.*)$/.exec(part);
        if (!match) throw new Error("Malformed tableau pile");
        return cards(match[2], (i) => i >= Number(match[1]));
      });
      return { stock: cards(parts[0], false), foundations: parts.slice(1, 1 + FOUNDATIONS).map((codes) => cards(codes, true)), tableau };
    } catch (error) {
      return null;
    }
  }

  // A complete, legal Spider position: all 104 cards of a game in one, two or four suits, once each; the stock
  // in whole rows, face down; each foundation empty or a finished run; face-down cards only under face-up ones.
  function isValid(candidate) {
    if (!candidate || typeof candidate !== "object" || !Array.isArray(candidate.stock)) return false;
    if (!Array.isArray(candidate.foundations) || candidate.foundations.length !== FOUNDATIONS || !candidate.foundations.every(Array.isArray)) return false;
    if (!Array.isArray(candidate.tableau) || candidate.tableau.length !== COLUMNS || !candidate.tableau.every(Array.isArray)) return false;
    const all = [...candidate.stock, ...candidate.foundations.flat(), ...candidate.tableau.flat()];
    if (all.length !== 2 * 52) return false;
    const well = (card) =>
      !!card && SUITS.includes(card.suit) && Number.isInteger(card.rank) && card.rank >= 1 && card.rank <= 13 && typeof card.faceUp === "boolean" && Number.isInteger(card.copy) && card.id === `${card.suit}${card.rank}.${card.copy}`;
    if (!all.every(well)) return false;
    // The suits in play say which game it is, and so how many twins each card has.
    const suits = new Set(all.map((card) => card.suit)).size;
    if (!SUIT_COUNTS.includes(suits) || (suits < 4 && all.some((card) => card.suit !== "♠" && (suits === 1 || card.suit !== "♥")))) return false;
    if (new Set(all.map((card) => card.id)).size !== all.length || all.some((card) => card.copy < 0 || card.copy >= FOUNDATIONS / suits)) return false;
    if (candidate.stock.length % COLUMNS || candidate.stock.some((card) => card.faceUp)) return false;
    for (const pile of candidate.foundations) {
      if (pile.length && pile.length !== RUN) return false;
      if (pile.some((card, i) => !card.faceUp || card.rank !== i + 1 || card.suit !== pile[0].suit)) return false;
    }
    return candidate.tableau.every((pile) => pile.every((card, i) => card.faceUp || i === 0 || !pile[i - 1].faceUp));
  }

  // A saved position, checked.
  function read(raw) {
    const candidate = typeof raw === "string" ? decode(raw) : raw;
    return isValid(candidate) ? candidate : null;
  }

  // ---------------------------------------------------------------------------
  // Wording that depends on Spider's rules
  // ---------------------------------------------------------------------------

  const SUIT_WORDS = { 1: "one suit", 2: "two suits", 4: "four suits" };
  const FINISHED = "king down to ace in one suit";

  const describe = {
    // For the list of games, and the Rules dialog (docs/rules.md says the same; a test keeps them in step).
    summary: "Two packs in ten columns: build runs from king down to ace in one suit, and each finished run leaves the table.",
    rules: [
      "Goal: build eight runs from King down to Ace, each in one suit. A finished run leaves the table for a foundation.",
      "Two packs, 104 cards: ten columns with the top card of each face up, and a stock of fifty.",
      "Build tableau columns downward on any suit (for example, any 8 on any 9).",
      "Only cards in one suit and in order move together (for example, the 8, 7 and 6 of spades).",
      "Any card, or any such run, can start an empty column.",
      "Tap the stock to deal one more card to every column. You can deal at any time, even with an empty column.",
      "A finished run goes to its foundation automatically. This can be turned off in Settings (Send cards home when there's nothing to decide); then tap the finished run to send it.",
      "Play with one suit, two suits or four: the more suits, the harder the game.",
    ],
    mode: (suits) => ({ name: SUIT_WORDS[suitsOf(suits)].replace(/^./, (letter) => letter.toUpperCase()) }),
    modeLabel: "Suits",
    winnableNote: "Each deal can be won, though a wrong guess can still lose it. In four suits about one deal in six is left out: no way to win it was found.",
    newGame: (suits, deal = {}) =>
      deal.winnable
        ? `Deal ${deal.label} in ${SUIT_WORDS[suitsOf(suits)]}: checked winnable. Tap the stock for a new row of cards.`
        : `New game dealt in ${SUIT_WORDS[suitsOf(suits)]}${deal.label ? `: deal ${deal.label}` : ""}. Tap the stock for a new row of cards.`,
    moved: (result) => (result.cards && result.cards.length > 1 ? `${result.cards.length} cards moved.` : "Card moved."),
    autoFinished: "A finished run has gone to its foundation.",
    sentHome: "The finished run has gone to its foundation.",
    stuckSummary: "The stock is empty, and nothing left to play turns over a hidden card or finishes a run.",
    drawn: () => "A card has been dealt to each column.",
    stockHint: () => "Try dealing a new row from the stock.",
    stockLabel(state) {
      const deals = Math.ceil(state.stock.length / COLUMNS);
      return deals ? `Stock, ${deals} deal${deals === 1 ? "" : "s"} left. Deal a card to each column` : "Stock is empty";
    },
    stockEmpty: "The stock is empty. Every card left is on the table.",
    emptyFoundation: () => `A finished run, ${FINISHED}, goes here.`,
    foundationBack: () => "Finished runs stay on the foundations.",
    foundationFixed: "Finished runs stay on the foundations.",
    noMove: (state, source) =>
      validSource(state, source)
        ? `No move for the ${cardName(getRun(state, source)[0])} right now.`
        : `The cards on the ${cardName(getRun(state, source)[0])} aren't in one suit and in order, so it can't move.`,

    columnRejection(state, source) {
      const card = getRun(state, source)[0];
      if (!card) return "That move isn't allowed.";
      if (card.rank === 13) return "A king can only go in an empty column.";
      return `The ${cardName(card)} goes on any ${RANK_NAMES[card.rank + 1]}, or in an empty column.`;
    },

    foundationRejection: () => `Only a finished run, ${FINISHED}, goes to a foundation.`,
    // When Hint finds nothing and can't be sure there is nothing: too many positions to look through them all.
    noHint: "Hint can't see a move that helps from here. Keep looking, undo, or restart this deal.",
  };

  Solitaire.registerGame({
    id: "spider",
    name: "Spider",
    // The table's shape: a stock that deals to the columns (no waste), ten columns, and eight foundations that
    // take the finished runs in turn. sideUnits and sideGaps size the cards for phones on their side: the card
    // widths and gaps across the screen (the stock with its backs fanned, ten columns, two foundations wide).
    // Columns grow long, so the cards are sized for eighteen overlapped in one (depth); beyond that the table
    // shows only an edge of the cards inside a run (joins).
    table: { stock: true, waste: false, cells: 0, columns: COLUMNS, hiddenCards: true, emptyColumn: "", foundations: FOUNDATIONS, suitFoundations: false, decks: 2, depth: 18, sideUnits: 13.44, sideGaps: 16 },
    // One, two or four suits (describe.mode names them). The suits change the cards a deal number deals.
    modes: SUIT_COUNTS,
    modeKey: "suits",
    modeDeals: true,
    // A finished run goes home with the move that finished it, and comes back with it on Undo.
    groupAutoMoves: true,
    numbering: "shuffle",
    deal,
    numbered,
    foundationIndex,
    canPlaceOnFoundation,
    canPlaceOnTableau,
    joins,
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
    stockCouldHelp,
    escapeLine,
    lookAhead,
    // For the solver that checks deals (js/solvers/spider-solver.js): a position in small, and what it is worth.
    small: { from: small, column, worth, mark, settle, eachMove, push, pop, RUN_HOME },
    isStuck,
    encode,
    decode,
    read,
    describe,
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
