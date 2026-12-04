/*
  The card table: sizes the cards to the screen, draws the piles, animates them, turns taps, drags and keys
  into moves, keeps time and moves (shown only when a game is won), and saves the game on this device.

  It holds no rules of its own. Every rule question (may this card go there? what does a tap do? is the
  game stuck?) goes to the current game's module in js/games. The game also describes its table: whether
  it has a stock and waste or free cells, and how many columns. Cards, sound, motion and preferences are
  shared pieces in js/core and js/ui.

  Saves: each game keeps its own game in progress ("heritage-<game>-save-v1"); preferences and the game
  being played are kept once for the whole app ("heritage-solitaire-v1").
*/
(() => {
  "use strict";

  const { cards: Cards, motion: Motion, preferences: Preferences, sound: Sound, dealNumbers: DealNumbers, stats: Stats, lessons: Lessons, hints: Hints, games } = window.Solitaire;
  let game = games.klondike;
  const { SUITS, SUIT_NAMES, RED, RANKS, topOf, cardColor, suitText, cardName, capitalize } = Cards;

  const APP_KEY = "heritage-solitaire-v1";
  const saveKey = (g) => `heritage-${g.id}-save-v1`;
  const dealOrderKey = (g) => `heritage-${g.id}-deal-order-v1`; // where each draw mode is in its winnable list
  const STATS_KEY = "heritage-stats-v1"; // lifetime statistics for every game (js/core/stats.js)
  const LESSONS_KEY = "heritage-lessons-v1"; // which lessons have been finished
  const SAVE_VERSION = 2;
  const SIDE_LAYOUT_QUERY = "(orientation: landscape) and (max-height: 520px)";

  const $ = (id) => document.getElementById(id);
  const board = $("board");
  const boardWrap = $("board-wrap");
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const mediaMatches = (query) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const isCount = (value) => value !== null && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

  // ---------------------------------------------------------------------------
  // Table state
  // ---------------------------------------------------------------------------

  let state;
  let history = []; // snapshots taken before each move: { state: encoded string, moves }
  let initialDeal = ""; // encoded opening deal, used by "Restart this deal"
  let dealNumber = null; // the deal's number (js/core/deal-numbers.js); null for games saved before numbering
  let winnableOnly = true; // deal from the checked-winnable list, where the game has one
  let level = "any"; // the difficulty level new deals come from, in a game that has levels (FreeCell)
  let tally = { bucket: null, finished: false }; // the statistics record this game counts towards, once a move is made, and whether it has been entered
  let lastBests = null; // personal bests set by the win just played, for the win dialog
  let moves = 0;
  let seconds = 0; // counted while the game is played on screen, shown when it is won
  let clock = null;
  let selected = null; // { location, index }: the chosen card and everything on top of it
  let hintTimer = null;
  let hintMemory = {}; // Hint's memory for this game: the positions it has had, and a line of moves Hint has started (js/core/hints.js)
  let hintWaiting = null; // FreeCell: the position Hint was pressed on while the solver was still looking for a way to win
  let lossWatch = null; // looking for the move that lost the deal: { owner, watcher, told } (see watchForLoss)
  let lossTimer = null;
  let lastTouch = -Infinity; // when a finger or key last came down, anywhere on the page (see untilStill)
  const STILL = 600; // milliseconds after it before the loss watch thinks
  let drawMode = 1;
  let preferences = Preferences.defaults();
  let drag = null;
  let suppressClick = false;
  let autoCompleting = false;
  let storageWarningShown = false;
  let layout = { cardW: 44, cardH: 63, indexSize: 13, stackRoom: Infinity };
  const revealed = new Set(); // ids of cards turned face up by the latest move, animated with a flip
  let winTimer = null;
  let dealTimer = null; // FreeCell's first safe moves wait for the deal to land
  let stuckTimer = null;
  let stuckShownFor = ""; // the board the "no moves left" notice was last shown for
  let stuckDismissed = false; // "Close" silences the dialog until an undo or a new deal
  let lesson = null; // a lesson on the table, with the game it stepped in for (see "Lessons" below)

  const playSound = Sound.create(() => preferences);

  // Rule questions about the current table.
  const getPile = (location) => game.getPile(state, location);
  const getRun = (source) => game.getRun(state, source);
  const validSource = (source) => game.validSource(state, source);
  const canMoveTo = (source, col) => game.canMoveToColumn(state, source, col);
  const canPlaceOnFoundation = (card) => game.canPlaceOnFoundation(state, card);
  const isWon = () => game.isWon(state);
  const sameSource = (a, b) => !!a && !!b && a.location === b.location && a.index === b.index;

  // ---------------------------------------------------------------------------
  // Saving and restoring
  // ---------------------------------------------------------------------------

  // A snapshot as saved: [state, moves]. Anything after the moves (a score, or a move code, in earlier versions)
  // is ignored, and the oldest saves keep an object.
  function readHistoryEntry(entry) {
    const [raw, entryMoves] = Array.isArray(entry) ? entry : [entry && entry.state, entry && entry.moves];
    const snapshotState = game.read(raw);
    if (!snapshotState || !isCount(entryMoves)) return null;
    return { state: game.encode(snapshotState), moves: Number(entryMoves) };
  }

  function saveGame() {
    if (!state || lesson) return; // a lesson's cards are never saved over the game
    try {
      localStorage.setItem(
        saveKey(game),
        JSON.stringify({
          version: SAVE_VERSION,
          state: game.encode(state),
          initialDeal,
          history: history.map((entry) => [entry.state, entry.moves]),
          moves,
          seconds,
          ...(game.drawModes ? { drawMode } : {}),
          winnableOnly,
          ...(game.levels ? { level } : {}),
          dealNumber,
          numbering: game.numbering,
          tally,
        }),
      );
      localStorage.setItem(APP_KEY, JSON.stringify({ version: 1, game: game.id, preferences }));
      storageWarningShown = false;
    } catch (error) {
      if (!storageWarningShown) {
        storageWarningShown = true;
        setTimeout(() => setStatus("Browser storage is unavailable, so this game may not be saved."), 0);
      }
    }
  }

  function readSaved(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      return saved && typeof saved === "object" ? saved : null;
    } catch (error) {
      return null;
    }
  }

  // Preferences and the game last played. Before the collection, preferences lived in Klondike's save; before
  // the hint and finishing choices were preferences, they were kept with each game.
  function restoreApp() {
    const app = readSaved(APP_KEY);
    if (app && Object.prototype.hasOwnProperty.call(games, app.game)) game = games[app.game];
    const legacy = readSaved(saveKey(app && app.preferences ? game : games.klondike)) || {};
    const raw = app && app.preferences ? app.preferences : legacy.preferences;
    preferences = Preferences.sanitize(raw, legacy.autoFoundation, { hints: legacy.hintsEnabled, autoFinish: legacy.autoFinish });
  }

  // The current game's game in progress, if there is a sound one.
  function restoreGame() {
    const saved = readSaved(saveKey(game));
    if (!saved) return false;
    const restoredState = game.read(saved.state);
    if (!restoredState) return false;
    state = restoredState;
    history = (Array.isArray(saved.history) ? saved.history : []).map(readHistoryEntry).filter(Boolean);
    hintMemory = {};
    const deal = game.read(saved.initialDeal);
    // Earlier versions kept every snapshot, so the oldest one is the opening deal.
    initialDeal = deal ? game.encode(deal) : history.length ? history[0].state : game.encode(state);
    moves = isCount(saved.moves) ? Number(saved.moves) : 0;
    seconds = isCount(saved.seconds) ? Math.floor(Number(saved.seconds)) : 0;
    drawMode = game.drawModes && saved.drawMode === 3 ? 3 : 1;
    winnableOnly = saved.winnableOnly !== false;
    if (game.levels) level = isLevel(game, saved.level) ? saved.level : "any";
    // A deal number means the cards it was dealt by. FreeCell's numbers were the seeded shuffle's before they
    // were Microsoft's, and saves from then don't say: their cards play on, but the number no longer fits them.
    const numbering = typeof saved.numbering === "string" ? saved.numbering : "shuffle";
    dealNumber = numbering === game.numbering && DealNumbers.isDealNumber(saved.dealNumber) ? saved.dealNumber : null;
    tally = readTally(saved);
    return true;
  }

  function snapshot() {
    history.push({ state: game.encode(state), moves });
  }

  // ---------------------------------------------------------------------------
  // Clock and status
  // ---------------------------------------------------------------------------

  // The line under the table stays quiet, showing only the game and deal, until something needs saying: why a
  // move was refused, a hint, a choice to make. `spoken` is heard by screen readers only, before the message.
  function setStatus(message, spoken = "") {
    if (message) endWelcome();
    $("status-row").classList.remove("warning", "warning-in"); // only the warning that a move lost the deal is marked
    const el = $("status");
    el.textContent = message;
    if (spoken) {
      const before = document.createElement("span");
      before.className = "sr-only";
      before.textContent = spoken;
      el.prepend(before);
    }
    $("status-row").classList.toggle("speaking", !!message);
  }

  // What just happened, for screen readers; the line itself stays quiet.
  const announce = (message) => setStatus("", message);

  // "4:05", or "1:02:05" past an hour.
  function formatTime(total = seconds) {
    const pad = (n) => String(n).padStart(2, "0");
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
  }

  // Time counts from the first move while the game is on screen, and stops when it is won. It isn't shown
  // during play; the win message and Statistics use it.
  function startClock() {
    if (lesson || clock || document.hidden || moves === 0 || isWon()) return;
    clock = setInterval(() => {
      seconds++;
    }, 1000);
  }

  function stopClock() {
    clearInterval(clock);
    clock = null;
  }

  // The controls, and the one figure that helps during play: how many cards FreeCell can move at once.
  function updateControls() {
    $("undo").disabled = !history.length;
    $("hint").hidden = !preferences.hints;
    if (lesson) lessonControls();
    const note = game.describe.tableNote(state);
    $("can-move").hidden = !note;
    $("can-move").textContent = note;
  }

  // "Klondike · Draw One · Deal 5,171", shown on the quiet line under the table.
  function updateTableLabel() {
    const parts = [game.name];
    if (game.drawModes) parts.push(game.describe.mode(drawMode).name);
    if (lesson) parts.splice(1, parts.length, "Lesson");
    else if (dealNumber) {
      const deal = dealInfo();
      if (deal.level) parts.push(deal.level.name);
      parts.push("Deal " + deal.label);
    }
    $("table-label").textContent = parts.join(" · ");
    document.title = `${game.name} Solitaire`;
    document.querySelector(".game-panel").setAttribute("aria-label", `${game.name} Solitaire game`);
  }

  // ---------------------------------------------------------------------------
  // Layout: size the cards so the whole table fits the screen
  // ---------------------------------------------------------------------------

  function computeLayout() {
    if (lesson) sizeLessonPanel();
    const app = document.querySelector(".app");
    const wrapStyle = getComputedStyle(boardWrap);
    const padX = parseFloat(wrapStyle.paddingLeft) + parseFloat(wrapStyle.paddingRight);
    const padY = parseFloat(wrapStyle.paddingTop) + parseFloat(wrapStyle.paddingBottom);
    const width = boardWrap.clientWidth - padX;
    // Everything on the page apart from the board (header, stats, status line, bottom bar) is "chrome".
    const chrome = app.offsetHeight - boardWrap.offsetHeight + padY;
    const height = Math.max(180, window.innerHeight - chrome);
    const side = mediaMatches(SIDE_LAYOUT_QUERY);
    const gap = side || width < 500 ? 4 : Math.round(clamp(width * 0.014, 6, 14));
    const table = game.table;

    let cardW = side
      ? Math.min((width - table.sideGaps * gap) / table.sideUnits, (height - gap) / 2.86, height / 3.9)
      : Math.min((width - (table.columns - 1) * gap) / table.columns, height / 6.3);
    cardW = Math.floor(clamp(cardW, 28, 92));
    const cardH = Math.round(cardW * 1.43);
    const rowGap = side ? 0 : Math.round(Math.max(8, cardW * 0.22));
    const tableauH = Math.max(cardH, side ? height : height - cardH - rowGap);
    const indexSize = Math.round(clamp(cardW * 0.3, 10, 22) * (preferences.textSize === "large" ? 1.18 : 1) * 10) / 10;

    layout = { cardW, cardH, indexSize, stackRoom: tableauH - cardH };
    const root = document.documentElement.style;
    root.setProperty("--card-w", cardW + "px");
    root.setProperty("--card-h", cardH + "px");
    root.setProperty("--gap", gap + "px");
    root.setProperty("--row-gap", rowGap + "px");
    root.setProperty("--tableau-h", tableauH + "px");
    root.setProperty("--index-size", indexSize + "px");
    board.classList.toggle("compact-cards", cardW < 60);
  }

  // Overlap cards generously when there is room and squeeze a column only when it would overflow:
  // first down to a comfortable strip, then the face-down cards, then down to just the rank and suit.
  function stackSteps(pile) {
    const { cardW, indexSize, stackRoom } = layout;
    const comfortableUp = indexSize + cardW * 0.1;
    const tightestUp = indexSize * 0.82 + cardW * 0.06; // the rank and suit glyphs stay readable
    let up = Math.max(cardW * 0.5, comfortableUp + cardW * 0.1);
    let down = cardW * 0.2;
    let hidden = 0;
    let shown = 0;
    for (let i = 0; i < pile.length - 1; i++) {
      if (pile[i].faceUp) shown++;
      else hidden++;
    }
    const overflows = () => hidden * down + shown * up > stackRoom;
    if (overflows() && shown) up = Math.max(comfortableUp, (stackRoom - hidden * down) / shown);
    if (overflows() && hidden) down = Math.max(cardW * 0.08, (stackRoom - shown * up) / hidden);
    if (overflows() && shown) up = Math.max(tightestUp, (stackRoom - hidden * down) / shown);
    return { up, down };
  }

  let layoutFrame = 0;
  function scheduleLayout() {
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(() => {
      if (drag) return;
      computeLayout();
      render({ animate: false });
    });
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  function createCardElement(card, location, index) {
    const el = document.createElement("div");
    el.className = "card " + (card.faceUp ? cardColor(card) : "face-down");
    el.dataset.location = location;
    el.dataset.index = String(index);
    if (!card.faceUp) {
      el.setAttribute("aria-hidden", "true");
      return el;
    }
    el.dataset.card = card.id;
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", capitalize(cardName(card)));
    const rank = RANKS[card.rank];
    const suit = suitText(card.suit);
    el.innerHTML =
      `<span class="index" aria-hidden="true">${rank}<span class="index-suit">${suit}</span></span>` +
      `<span class="pip" aria-hidden="true">${suit}</span>` +
      `<span class="index index-bottom" aria-hidden="true">${rank}<span class="index-suit">${suit}</span></span>`;
    return el;
  }

  function hideFromKeyboard(el) {
    el.tabIndex = -1;
    el.removeAttribute("role");
    el.setAttribute("aria-hidden", "true");
  }

  function renderStock() {
    const stock = $("stock");
    stock.replaceChildren();
    if (state.stock.length) {
      const back = document.createElement("div");
      back.className = "card face-down";
      back.setAttribute("aria-hidden", "true");
      stock.append(back);
    }
    const canRecycle = !state.stock.length && state.waste.length > 0;
    stock.classList.toggle("is-empty", !state.stock.length);
    stock.classList.toggle("can-recycle", canRecycle);
    stock.tabIndex = state.stock.length || canRecycle ? 0 : -1;
    stock.setAttribute(
      "aria-label",
      state.stock.length
        ? `Stock, ${state.stock.length} cards left. Draw ${drawMode === 3 ? "three cards" : "a card"}`
        : canRecycle
          ? "Recycle the waste pile into the stock"
          : "Stock is empty",
    );
  }

  // The whole waste is drawn, squared up under the last cards drawn, so a card is always there under one
  // that is moving.
  function renderWaste() {
    const waste = $("waste");
    waste.replaceChildren();
    const first = Math.max(0, state.waste.length - drawMode);
    state.waste.forEach((card, i) => {
      const el = createCardElement(card, "waste", i);
      el.style.left = `calc(var(--card-w) * ${(Math.max(0, i - first) * 0.22).toFixed(2)})`;
      el.style.zIndex = String(i + 1);
      if (i !== state.waste.length - 1) {
        el.classList.add("inert");
        hideFromKeyboard(el);
      }
      if (i < first - 1) el.classList.add("under");
      waste.append(el);
    });
    waste.classList.toggle("is-empty", !state.waste.length);
  }

  // Free cells (FreeCell): each holds any one card. The row is only on the table for games that have cells.
  function renderCells() {
    let wrap = $("cells");
    if (!game.table.cells) {
      if (wrap) wrap.remove();
      return;
    }
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "piles cells";
      wrap.id = "cells";
      wrap.setAttribute("aria-label", "Free cells");
      $("stock-waste").after(wrap);
    }
    wrap.replaceChildren();
    state.cells.forEach((pile, i) => {
      const slot = document.createElement("div");
      slot.className = "pile cell";
      slot.dataset.cell = String(i);
      slot.tabIndex = 0;
      slot.setAttribute("role", "button");
      slot.setAttribute("aria-label", `Free cell ${i + 1}, ${pile.length ? cardName(topOf(pile)) : "empty"}`);
      slot.classList.toggle("is-empty", !pile.length);
      if (pile.length) {
        const el = createCardElement(topOf(pile), "cell" + i, 0);
        hideFromKeyboard(el); // the slot itself is the keyboard target
        slot.append(el);
      }
      wrap.append(slot);
    });
  }

  function renderFoundations() {
    const wrap = $("foundations");
    wrap.replaceChildren();
    state.foundations.forEach((pile, i) => {
      const suit = SUITS[i];
      const slot = document.createElement("div");
      slot.className = "pile foundation" + (RED.has(suit) ? " red-suit" : "");
      slot.dataset.foundation = String(i);
      slot.dataset.suit = suitText(suit);
      slot.tabIndex = 0;
      slot.setAttribute("role", "button");
      slot.setAttribute("aria-label", `${capitalize(SUIT_NAMES[suit])} foundation, ${pile.length ? cardName(topOf(pile)) + " on top" : "empty"}`);
      slot.classList.toggle("is-empty", !pile.length);
      // The whole pile is drawn, so the card under one landing or leaving stays in sight.
      pile.forEach((card, index) => {
        const el = createCardElement(card, "foundation" + i, index);
        hideFromKeyboard(el); // the slot itself is the keyboard target
        el.style.zIndex = String(index + 1);
        if (index < pile.length - 1) el.classList.add("inert");
        if (index < pile.length - 2) el.classList.add("under");
        slot.append(el);
      });
      wrap.append(slot);
    });
  }

  function columnLabel(pile, col) {
    const hidden = pile.filter((card) => !card.faceUp).length;
    if (!pile.length) return `Column ${col + 1}, empty`;
    const top = topOf(pile);
    if (!game.table.hiddenCards) return `Column ${col + 1}, ${pile.length} card${pile.length === 1 ? "" : "s"}, ${cardName(top)} on top`;
    return `Column ${col + 1}, ${hidden} hidden card${hidden === 1 ? "" : "s"}, ${top.faceUp ? cardName(top) : "face-down card"} on top`;
  }

  function renderTableau() {
    const wrap = $("tableau");
    wrap.replaceChildren();
    state.tableau.forEach((pile, col) => {
      const column = document.createElement("div");
      column.className = "column" + (pile.length ? "" : " is-empty");
      column.dataset.column = String(col);
      column.tabIndex = 0;
      column.setAttribute("role", "button");
      column.setAttribute("aria-label", columnLabel(pile, col));
      const { up, down } = stackSteps(pile);
      let offset = 0;
      pile.forEach((card, index) => {
        const el = createCardElement(card, "tableau" + col, index);
        el.style.top = offset.toFixed(1) + "px";
        el.style.zIndex = String(index + 1);
        column.append(el);
        if (index < pile.length - 1) offset += card.faceUp ? up : down;
      });
      column.style.minHeight = (layout.cardH + offset).toFixed(1) + "px";
      wrap.append(column);
    });
  }

  // Draws the table as it stands, moving each card on from where it was (unless animate is false). The other
  // options shape the motion (see animateFrom). Returns when the moving cards land and when a card starts to
  // turn over, in seconds from now, for the sounds.
  function render({ animate = true, ...shape } = {}) {
    const before = animate && motion() > 0 ? Motion.measure(board, $("stock")) : null;
    const focus = captureFocus();
    $("stock-waste").hidden = !game.table.stock;
    if (game.table.stock) {
      renderStock();
      renderWaste();
    } else {
      // Games without a stock leave no cards behind in it from a game played before.
      $("stock").replaceChildren();
      $("waste").replaceChildren();
    }
    renderCells();
    renderFoundations();
    renderTableau();
    if (selected) {
      if (validSource(selected)) showSelection();
      else selected = null;
    }
    updateControls();
    restoreFocus(focus);
    board.dataset.shown = game.id;
    // The cards just turned over are only news for this render; with no animation to flip them,
    // forget them now so later moves don't replay the flip sound.
    const timing = before ? animateFrom(before, shape) : still();
    revealed.clear();
    if (lesson) decorateLesson();
    saveGame();
    return timing;
  }

  // ---------------------------------------------------------------------------
  // Animation (the motion itself lives in js/ui/motion.js)
  // ---------------------------------------------------------------------------

  const motion = () => (typeof Element.prototype.animate === "function" ? preferences.animationSpeed : 0);
  const lively = () => preferences.feel === "lively";
  const still = () => ({ land: 0, flip: null, lands: new Map() }); // nothing moved

  // shape: { order, stagger, start } to send cards one after another (start and stagger in milliseconds),
  // and revealAfter, how long a card turned face up waits for the cards that covered it to move off.
  function animateFrom(before, shape) {
    const speed = motion();
    if (!speed) return still();
    return Motion.glide(board, before, { ...shape, revealed, speed, away: whereHidden, stock: $("stock") });
  }

  // Where a card that was face up and is no longer shown has gone: face down in a column (Undo), or back into
  // the stock (turning the waste over, or Undo after a draw).
  function whereHidden(id) {
    if (game.table.stock && state.stock.some((card) => card.id === id)) return { toStock: true };
    for (let col = 0; col < state.tableau.length; col++) {
      const index = state.tableau[col].findIndex((card) => card.id === id);
      if (index < 0) continue;
      if (state.tableau[col][index].faceUp) return null;
      const el = board.querySelector(`.card[data-location="tableau${col}"][data-index="${index}"]`);
      return el ? { el } : null;
    }
    return null;
  }

  // The deal, after `after` milliseconds (while the cards on the table are swept up). Returns how long it takes.
  function animateDeal(after = 0) {
    const speed = motion();
    const cards = [...board.querySelectorAll(".column .card")];
    if (!speed) {
      playSound("deal");
      return 0;
    }
    const items = cards.map((el) => ({ el, row: Number(el.dataset.index), col: Number(el.dataset.location.slice(7)) }));
    return Motion.deal(items, dealOrigin(), speed, (delay) => playSound("deal", { delay }), after);
  }

  // Lively: before a new deal of the same game, the cards on the table are swept up into the pack and
  // riffled. Returns how long that takes, in unscaled milliseconds (0 when the table is calm or still).
  function gatherTable() {
    const speed = motion();
    if (!lively() || !speed || board.dataset.shown !== game.id || !board.querySelector(".card")) return 0;
    const took = Motion.gather(board, dealOrigin(), speed);
    playSound("gather");
    playSound("shuffle", { delay: (took * 0.7) / 1000 });
    return (took + 160 * speed) / speed;
  }

  function dealOrigin() {
    if (game.table.stock) return $("stock").getBoundingClientRect();
    const tableau = $("tableau").getBoundingClientRect();
    return { left: tableau.left + (tableau.width - layout.cardW) / 2, top: tableau.top };
  }

  function celebrate() {
    const speed = motion();
    if (!speed) return 0;
    const slots = [...board.querySelectorAll(".foundation")].map((slot) => slot.getBoundingClientRect());
    return Motion.celebrate(slots, speed, (suit, rank) => {
      const el = createCardElement(Cards.makeCard(suit, rank, true), "celebration", 0);
      el.removeAttribute("role");
      el.tabIndex = -1;
      return el;
    });
  }

  function shake(elements) {
    if (preferences.animationSpeed) Motion.shake(elements);
  }

  // ---------------------------------------------------------------------------
  // Keyboard focus survives re-rendering
  // ---------------------------------------------------------------------------

  function captureFocus() {
    const el = document.activeElement;
    if (!el || !board.contains(el)) return null;
    if (el.dataset.card) return { card: el.dataset.card };
    if (el.id === "stock") return { stock: true };
    if (el.dataset.foundation) return { foundation: el.dataset.foundation };
    if (el.dataset.cell) return { cell: el.dataset.cell };
    if (el.dataset.column) return { column: el.dataset.column };
    return null;
  }

  function restoreFocus(key) {
    if (!key) return;
    let el = null;
    if (key.card) {
      const cardEl = board.querySelector(`.card[data-card="${key.card}"]`);
      el = cardEl && (cardEl.tabIndex >= 0 ? cardEl : cardEl.closest('[tabindex="0"]'));
    } else if (key.stock) {
      el = $("stock");
    } else if (key.foundation) {
      el = board.querySelector(`.foundation[data-foundation="${key.foundation}"]`);
    } else if (key.cell) {
      el = board.querySelector(`.cell[data-cell="${key.cell}"]`);
    } else if (key.column) {
      el = board.querySelector(`.column[data-column="${key.column}"]`);
    }
    if (el && el.tabIndex >= 0 && document.activeElement !== el) el.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------------------
  // Selection and highlights
  // ---------------------------------------------------------------------------

  function runElements(source) {
    if (source.location.startsWith("tableau")) {
      return [...board.querySelectorAll(`.card[data-location="${source.location}"]`)].filter((el) => Number(el.dataset.index) >= source.index);
    }
    return [...board.querySelectorAll(`.card[data-location="${source.location}"][data-index="${source.index}"]`)];
  }

  function columnTargetElement(col) {
    const column = board.querySelector(`.column[data-column="${col}"]`);
    return column && (column.querySelector(".card:last-child") || column);
  }

  const foundationSlot = (card) => board.querySelector(`.foundation[data-foundation="${game.foundationIndex(card)}"]`);
  const cellSlot = (i) => board.querySelector(`.cell[data-cell="${i}"]`);
  const cellIndexes = () => (game.table.cells ? state.cells.map((_, i) => i) : []);
  const canMoveToCell = (source, i) => game.canMoveToCell(state, source, i);

  function clearSelection() {
    selected = null;
    board.querySelectorAll(".selected, .legal-target").forEach((el) => el.classList.remove("selected", "legal-target"));
  }

  function showSelection(onlyColumns) {
    runElements(selected).forEach((el) => el.classList.add("selected"));
    const columns = (onlyColumns || state.tableau.map((_, col) => col).filter((col) => canMoveTo(selected, col))).filter((col) => !lessonFades(col));
    columns.forEach((col) => {
      const target = columnTargetElement(col);
      if (target) target.classList.add("legal-target");
    });
    const run = getRun(selected);
    if (!onlyColumns && run.length === 1 && !selected.location.startsWith("foundation") && canPlaceOnFoundation(run[0])) {
      const slot = foundationSlot(run[0]);
      if (slot) slot.classList.add("legal-target");
    }
    if (!onlyColumns) {
      cellIndexes()
        .filter((i) => canMoveToCell(selected, i))
        .forEach((i) => cellSlot(i).classList.add("legal-target"));
    }
  }

  function select(source, onlyColumns) {
    clearSelection();
    selected = source;
    showSelection(onlyColumns);
  }

  function rejectMove(source, message) {
    setStatus(message);
    playSound("invalid");
    if (source && validSource(source)) shake(runElements(source));
  }

  // ---------------------------------------------------------------------------
  // Moves: the game module changes the cards; the table counts, animates and sounds them
  // ---------------------------------------------------------------------------

  function record(result, counted = true) {
    if (counted) {
      moves++;
      if (!lesson) countThisGame();
      endWelcome();
    }
    result.revealed.forEach((id) => revealed.add(id));
  }

  // The move's sound comes as the card lands, and the flick as a card it uncovered turns over.
  function finishMove(sound, message, rank) {
    const flipped = revealed.size > 0;
    clearSelection();
    clearHint();
    const timing = render();
    playSound(sound, { rank, delay: timing.land });
    if (flipped) playSound("flip", { delay: timing.flip === null ? 0.12 : timing.flip });
    announce(message);
    startClock();
    checkWin(timing.land);
    autoCompleteIfReady({ after: timing.land });
    checkStuck();
  }

  function moveToColumn(source, col) {
    if (!canMoveTo(source, col)) return false;
    if (lessonStops({ source, target: { type: "tableau", col } })) return true;
    snapshot();
    const result = game.moveToColumn(state, source, col);
    record(result);
    finishMove("move", game.describe.moved(result));
    lessonMoved();
    return true;
  }

  function moveToFoundation(source) {
    if (!game.canMoveToFoundation(state, source)) return false;
    if (lessonStops({ source, target: { type: "foundation" } })) return true;
    snapshot();
    const result = game.moveToFoundation(state, source);
    record(result);
    finishMove("foundation", "Card moved to its foundation.", result.rank);
    lessonMoved();
    return true;
  }

  function moveToCell(source, i) {
    if (!canMoveToCell(source, i)) return false;
    if (lessonStops({ source, target: { type: "cell", index: i } })) return true;
    snapshot();
    const result = game.moveToCell(state, source, i);
    record(result);
    finishMove("cell", game.describe.moved(result));
    lessonMoved();
    return true;
  }

  // One tap: the game decides the best spot. When two columns fit equally well, both are highlighted
  // and the player chooses.
  function autoMove(source) {
    const destination = game.tapDestination(state, source);
    if (!destination) return false;
    if (destination.type === "foundation") return moveToFoundation(source);
    if (destination.type === "tableau") return moveToColumn(source, destination.col);
    if (destination.type === "cell") return moveToCell(source, destination.index);
    const card = getRun(source)[0];
    if (destination.type === "choose") {
      select(source, destination.columns);
      playSound("choose");
      setStatus(`The ${cardName(card)} fits in more than one place. Tap the column you want.`);
      return false;
    }
    rejectMove(source, game.describe.noMove(state, source));
    return false;
  }

  function drawStock() {
    clearHint();
    clearSelection();
    if (!game.canDraw(state)) {
      // Nothing left to draw or turn over: say so, rather than a tap that seems to do nothing.
      if (game.table.stock && !lesson) {
        setStatus("The stock and the waste are empty. Every card left is on the table.");
        playSound("invalid");
        shake([$("stock")]);
      }
      return;
    }
    if (lessonStops({ draw: true })) return;
    snapshot();
    const result = game.draw(state, drawMode);
    record(result);
    const timing = render();
    playSound(result.type === "draw" ? "draw" : "recycle", { land: timing.land });
    announce(game.describe.drawn(result));
    startClock();
    checkStuck();
    lessonMoved();
  }

  function turnOverColumnTop(col) {
    if (lesson || !game.canTurnOver(state, col)) return; // in a lesson, hidden cards turn over as they are uncovered
    snapshot();
    record(game.turnOver(state, col));
    const timing = render({ revealAfter: 0 });
    playSound("flip", { delay: timing.flip || 0 });
    announce("A hidden card has been turned over.");
    startClock();
    autoCompleteIfReady();
    checkStuck();
  }

  function undo() {
    if (lesson && lesson.phase === "wrong" && step().goal && history.length) {
      // A plan step's mistake is taken back on its own, so the plan can go on from just before it.
      lesson.phase = "do";
      lesson.marks = [];
      showLesson(step().ask);
    } else if (lesson && lesson.phase !== "do") {
      // Once a step has been answered, going back starts it again.
      if (lesson.phase !== "watch") loadStep(lesson.index, true);
      return;
    }
    if (!history.length) return;
    const previous = history.pop();
    state = game.decode(previous.state);
    moves = previous.moves;
    clearSelection();
    clearHint();
    playSound("undo", { land: render().land });
    stuckDismissed = false;
    announce("Last move undone.");
    startClock();
    watchForLoss();
  }

  function showWinDialog() {
    const deal = dealNumber ? `Deal ${DealNumbers.format(dealNumber)}, won` : "Won";
    $("win-summary").textContent = `${deal} in ${formatTime()} with ${moves} moves.`;
    const standing = winRecordText();
    $("win-record").textContent = standing;
    $("win-record").hidden = !standing;
    $("win-record").classList.toggle("best", !!(lastBests && lastBests.length)); // a personal best shines in
    const dialog = $("win-dialog");
    if (!dialog.open) dialog.showModal();
  }

  // The win is counted at once; the celebration starts `after` seconds from now, once the last card has landed.
  function checkWin(after = 0) {
    if (lesson || !isWon() || winTimer) return;
    stopClock();
    const bests = enterWin();
    if (bests) lastBests = bests;
    const best = !!(bests && bests.length);
    winTimer = setTimeout(() => {
      winTimer = null;
      if (!isWon()) return; // taken back before the last card landed
      playSound("win", { best, delay: 0.12 });
      winTimer = setTimeout(() => {
        winTimer = null;
        if (isWon()) showWinDialog();
      }, celebrate());
    }, after * 1000);
  }

  // Play out what the game says needs no decision: in Klondike a game that is a formality to finish,
  // in FreeCell cards no other card could still need. Games that group these with the move that caused
  // them undo them together with it. The cards go home one after another, starting `after` seconds from now
  // (once the move that freed them has landed), each chiming as it lands.
  function autoCompleteIfReady({ quiet = false, after = 0 } = {}) {
    if (lesson || !preferences.autoFinish || autoCompleting || !game.canAutoFinish(state)) return;
    autoCompleting = true;
    const sent = [];
    for (const source of game.autoFinishSources(state)) {
      if (!game.groupAutoMoves) snapshot();
      const result = game.moveToFoundation(state, source);
      record(result, !game.groupAutoMoves);
      sent.push(result.cards[0]);
    }
    autoCompleting = false;
    if (sent.length) {
      const stagger = Math.min(90, 2600 / sent.length);
      const timing = render({ order: sent.map((card) => card.id), stagger, start: (after * 1000) / (motion() || 1) }); // start is scaled by the speed
      sent.forEach((card, i) => {
        const lands = timing.lands.get(card.id);
        playSound("foundation", { rank: card.rank, delay: lands === undefined ? after + i * 0.07 : lands });
      });
      if (!quiet) announce(game.describe.autoFinished);
      // A win waits for the last card to land, or with no motion, for the last chime.
      const heard = preferences.soundEnabled && preferences.soundVolume > 0;
      checkWin(Math.max(timing.land, heard ? after + (sent.length - 1) * 0.07 : 0));
    }
  }

  // ---------------------------------------------------------------------------
  // Hints and "no moves left"
  // ---------------------------------------------------------------------------

  // When nothing useful can be played, say so plainly and offer a way forward. Called after every move and
  // whenever a game comes on the table, so it also starts looking for a move that lost the deal.
  function checkStuck(delay = 650) {
    watchForLoss();
    clearTimeout(stuckTimer);
    if (lesson) return;
    stuckTimer = setTimeout(() => {
      stuckTimer = null;
      if (!game.isStuck(state, drawMode)) return;
      const key = game.encode(state);
      setStatus("No moves left. Undo, restart this deal, or start a new game.");
      if (stuckDismissed || key === stuckShownFor || document.querySelector("dialog[open]")) return;
      stuckShownFor = key;
      $("stuck-summary").textContent = game.describe.stuckSummary;
      $("stuck-undo").disabled = !history.length;
      const offer = suggestedLesson();
      $("stuck-lesson").hidden = !offer;
      if (offer) {
        $("stuck-lesson").textContent = `Take a lesson: ${offer.title}`;
        $("stuck-lesson").dataset.lesson = offer.id;
      }
      playSound("stuck");
      $("stuck-dialog").showModal();
    }, delay * Math.max(0.5, preferences.animationSpeed || 0.5));
  }

  function clearHint() {
    clearTimeout(hintTimer);
    hintTimer = null;
    hintWaiting = null;
    document.querySelectorAll(".hinted").forEach((el) => el.classList.remove("hinted"));
  }

  // Light up a move on the table: the card that moves and where it goes.
  function glow(move) {
    const card = getRun(move.source)[0];
    const targetEl =
      move.target.type === "foundation" ? foundationSlot(card) : move.target.type === "cell" ? cellSlot(move.target.index) : columnTargetElement(move.target.col);
    [runElements(move.source)[0], targetEl].forEach((el) => el && el.classList.add("hinted"));
  }

  // "Move the 9 of clubs onto the 10 of hearts"
  function moveName(move) {
    const card = getRun(move.source)[0];
    const destination = move.target.type === "tableau" ? state.tableau[move.target.col] : null;
    const where =
      move.target.type === "cell"
        ? "to a free cell"
        : !destination
          ? "to its foundation"
          : !destination.length
            ? "into the empty column"
            : `onto the ${cardName(topOf(destination))}`;
    const back = move.source.location.startsWith("foundation") ? " back down" : "";
    return `Move the ${cardName(card)}${back} ${where}`;
  }

  function hint() {
    if (lesson) {
      lessonShowMe();
      return;
    }
    if (!preferences.hints) return;
    clearHint();
    clearSelection();
    // In FreeCell, the next move of the solver's way to win (winningPlan). Otherwise the best move on the table,
    // then the stock, then (Klondike) a line that starts by bringing cards back down from a foundation, which
    // later presses follow through; never back to a position this game has had (js/core/hints.js).
    const line = [...history.map((entry) => entry.state), game.encode(state)];
    hintMemory.seen = new Set(line);
    const solved = solverHints() ? winningPlan(line) : { plan: null };
    if (solved.thinking) {
      setStatus("Looking for a way to win…");
      hintWaiting = line[line.length - 1]; // the hint comes when the answer does (thinkAboutLoss)
      clearTimeout(lossTimer);
      lossTimer = setTimeout(thinkAboutLoss, 0); // asked for, so no waiting for the table to be still
      return;
    }
    const move = solved.lost ? null : Hints.next(game, state, drawMode, hintMemory, { plan: solved.plan });
    if (solved.lost && solved.lostAt >= 0) {
      lossWatch.told = line[solved.lostAt + 1];
      tellLoss(solved.lostAt, line.length - 1 - solved.lostAt);
    } else if (solved.lost) {
      setStatus("There's no way to win from here. Undo, restart this deal, or start a new game.");
    } else if (move && move.draw) {
      $("stock").classList.add("hinted");
      setStatus(game.describe.stockHint(state));
      playSound("hint");
    } else if (move) {
      glow(move);
      setStatus(`Try ${moveName(move).replace(/^Move/, "moving")}.`);
      playSound("hint");
    } else if (game.isStuck(state, drawMode)) {
      setStatus("No moves left. Undo, restart this deal, or start a new game.");
    } else {
      setStatus("Every move left goes back to a position you've already had. Undo, restart this deal, or start a new game.");
    }
    hintTimer = setTimeout(clearHint, 2200 + 800 * preferences.animationSpeed);
  }

  // In FreeCell, what the solver knows of the position on the table, given a little more time if it's still
  // looking (js/core/lost-move.js):
  // - { plan }: a way to win; or plan null when the solver gave up (too hard to settle), and Hint uses its own
  //   ranking;
  // - { thinking: true }: it hasn't finished yet;
  // - { lost: true, lostAt }: it has shown there is no way to win, lostAt being the index of the position the
  //   losing move was made from, or -1 when that isn't known (say, a deal that couldn't be won from the start).
  function winningPlan(line) {
    watchForLoss();
    if (!lossWatch) return { plan: null };
    const answer = lossWatch.watcher.think(line, 150);
    const plan = lossWatch.watcher.planFor(line[line.length - 1]);
    if (plan) return { plan };
    const status = lossWatch.watcher.statusOf(line);
    if (status === "lost") return { lost: true, lostAt: answer === undefined ? -1 : answer };
    if (answer === undefined) return { thinking: true };
    return { plan: null };
  }

  // ---------------------------------------------------------------------------
  // The move that lost the deal
  // ---------------------------------------------------------------------------

  // After each move, in the pauses of play (untilStill), the game's solver, which sees every card, works out a
  // little at a time whether the deal can still be won (js/core/lost-move.js). When a move has turned a deal that could be won into one that
  // can't, the line under the table says so and offers to go back to before it. It says nothing it isn't sure
  // of: a position too hard to settle stops the question. In FreeCell the ways to win it finds are also what
  // Hint follows, so it runs for Hint even when the warning is turned off. Lessons are left alone. `told` is
  // the first lost position of the move already named, so it's named once.
  function solverHints() {
    return !!game.hintFollowsSolver && preferences.hints;
  }

  function watchForLoss() {
    clearTimeout(lossTimer);
    lossTimer = null;
    const solver = window.Solitaire.solvers && window.Solitaire.solvers[game.id];
    if (lesson || !(preferences.warnLost || solverHints()) || !solver || !window.Solitaire.lostMove || isWon()) return;
    const owner = `${game.id}|${drawMode}|${initialDeal}`;
    if (!lossWatch || lossWatch.owner !== owner) {
      lossWatch = { owner, watcher: window.Solitaire.lostMove.watch(game, solver, drawMode), told: null };
      if (dealInfo().winnable) lossWatch.watcher.mark(initialDeal, "win"); // checked when the list was made
    }
    // The move named has been taken back (Undo, the way back, a restart): made again, it's named again.
    const told = lossWatch.told;
    if (told && game.encode(state) !== told && !history.some((entry) => entry.state === told)) lossWatch.told = null;
    lossTimer = setTimeout(thinkAboutLoss, STILL);
  }

  // The watch thinks only while play is still: no finger or key on the table for a moment, no card being dragged,
  // no card moving. A touch stops it after the slice it is in (a few milliseconds), and it starts again in the
  // next pause, so play never shares the phone with it. Hint, when it waits for the answer, is the exception: the
  // player asked and is waiting. Returns how long to wait before thinking; 0 when the table is still.
  function untilStill() {
    if (drag) return STILL;
    const running = (animation) => {
      const timing = animation.playState === "running" && animation.effect && animation.effect.getComputedTiming();
      return !!timing && timing.endTime !== Infinity;
    };
    if (typeof document.getAnimations === "function" && document.getAnimations().some(running)) return 100;
    return Math.max(0, Math.ceil(STILL - (performance.now() - lastTouch)));
  }

  function thinkAboutLoss() {
    lossTimer = null;
    if (lesson || !(preferences.warnLost || solverHints()) || !lossWatch || lossWatch.owner !== `${game.id}|${drawMode}|${initialDeal}`) return;
    if (document.hidden) {
      lossTimer = setTimeout(thinkAboutLoss, 1000);
      return;
    }
    const wait = hintWaiting ? 0 : untilStill();
    if (wait > 0) {
      lossTimer = setTimeout(thinkAboutLoss, wait);
      return;
    }
    const line = [...history.map((entry) => entry.state), game.encode(state)];
    const answer = lossWatch.watcher.think(line, 8); // a few milliseconds at a time, so the cards keep moving smoothly
    if (answer === undefined) {
      lossTimer = setTimeout(thinkAboutLoss, 0);
      return;
    }
    if (hintWaiting === line[line.length - 1]) {
      if (answer < 0) lossWatch.told = null;
      hint(); // the answer Hint was waiting for; it names a losing move itself
      return;
    }
    if (answer < 0) {
      lossWatch.told = null; // back where the deal can be won: the same move made again is named again
      return;
    }
    const firstLost = line[answer + 1];
    if (lossWatch.told === firstLost || !preferences.warnLost) return;
    lossWatch.told = firstLost;
    tellLoss(answer, line.length - 1 - answer);
  }

  // "That move lost this deal. Undo", or, when the answer took a few moves to come, which move and a way back.
  function tellLoss(index, back) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "link-button";
    button.id = "loss-back";
    button.textContent = back === 1 ? "Undo" : `Go back ${back} moves`;
    button.addEventListener("click", () => goBackTo(index));
    const which = back === 1 ? "That move" : back === 2 ? "The move before last" : `The move ${back} moves back`;
    setStatus(`${which} lost this deal. `);
    $("status").append(button);
    // The one message worth noticing unasked: it slides in, marked, with a single soft note.
    const row = $("status-row");
    row.classList.add("warning");
    void row.offsetWidth; // start the slide again for a second warning
    row.classList.add("warning-in");
    playSound("lost");
  }

  // Back to the position before the move that lost the deal, as if undoing every move since.
  function goBackTo(index) {
    const entry = history[index];
    if (lesson || !entry) return;
    state = game.decode(entry.state);
    moves = entry.moves;
    history.length = index;
    clearSelection();
    clearHint();
    playSound("undo", { land: render().land });
    stuckDismissed = false;
    announce("Back to before the move that lost the deal.");
    startClock();
    watchForLoss();
  }

  // ---------------------------------------------------------------------------
  // Taps, clicks and keys
  // ---------------------------------------------------------------------------

  function onCardTap(location, index) {
    clearHint();
    if (location.startsWith("foundation")) {
      onFoundationTap(Number(location.slice(10)));
      return;
    }
    const pile = getPile(location);
    const card = pile && pile[index];
    if (!card) return;
    if (!card.faceUp) {
      onColumnTap(Number(location.slice(7)));
      return;
    }
    const source = { location, index };
    if (selected) {
      if (sameSource(selected, source)) {
        // Tapping the chosen card again sends it to the best spot (a double tap does the same).
        const chosen = selected;
        clearSelection();
        autoMove(chosen);
        return;
      }
      if (location.startsWith("tableau") && moveToColumn(selected, Number(location.slice(7)))) return;
      if (preferences.tapMode === "auto") {
        clearSelection();
        announce("Selection cleared.");
        return;
      }
    }
    // A card with unbuilt cards on top can't be picked up (in Klondike every face-up card can be).
    if (!validSource(source)) {
      clearSelection();
      rejectMove(source, game.describe.noMove(state, source));
      return;
    }
    if (preferences.tapMode === "auto") {
      autoMove(source);
    } else {
      select(source);
      playSound("select");
      setStatus("Tap a highlighted spot, or tap the card again to move it to the best spot.");
    }
  }

  function onFoundationTap(i) {
    clearHint();
    // A card chosen on another foundation (to bring it back down) is let go, and this foundation's card is
    // chosen instead: a foundation card can't go to another foundation, so that's the only thing the tap can mean.
    if (selected && selected.location.startsWith("foundation") && selected.location !== "foundation" + i) clearSelection();
    if (selected) {
      if (selected.location === "foundation" + i) {
        clearSelection();
        announce("Selection cleared.");
      } else if (!moveToFoundation(selected)) {
        rejectMove(selected, game.describe.foundationRejection(state, selected));
      }
      return;
    }
    const pile = state.foundations[i];
    if (!pile.length) {
      setStatus(game.describe.emptyFoundation(i));
      return;
    }
    const source = { location: "foundation" + i, index: pile.length - 1 };
    if (!validSource(source)) {
      setStatus(game.describe.foundationFixed);
      return;
    }
    if (!state.tableau.some((_, col) => canMoveTo(source, col))) {
      rejectMove(source, `No column can take the ${cardName(topOf(pile))} right now.`);
      return;
    }
    select(source);
    playSound("select");
    setStatus(game.describe.foundationBack(topOf(pile)));
  }

  function onCellTap(i) {
    clearHint();
    if (selected) {
      if (selected.location === "cell" + i) {
        clearSelection();
        announce("Selection cleared.");
      } else if (!moveToCell(selected, i)) {
        rejectMove(selected, game.describe.cellRejection(state, selected, i));
      }
      return;
    }
    if (state.cells[i].length) onCardTap("cell" + i, 0);
    else setStatus("This free cell is empty. Any single card can wait here.");
  }

  function onColumnTap(col) {
    clearHint();
    if (selected) {
      if (moveToColumn(selected, col)) return;
      if (selected.location === "tableau" + col) {
        clearSelection();
        announce("Selection cleared.");
        return;
      }
      rejectMove(selected, game.describe.columnRejection(state, selected, col));
      return;
    }
    turnOverColumnTop(col);
  }

  function activate(target) {
    const cardEl = target.closest(".card");
    if (cardEl && cardEl.dataset.location && !cardEl.classList.contains("inert")) {
      onCardTap(cardEl.dataset.location, Number(cardEl.dataset.index));
      return;
    }
    if (target.closest("#stock")) {
      drawStock();
      return;
    }
    const slot = target.closest(".foundation");
    if (slot) {
      onFoundationTap(Number(slot.dataset.foundation));
      return;
    }
    const cell = target.closest(".cell");
    if (cell) {
      onCellTap(Number(cell.dataset.cell));
      return;
    }
    const column = target.closest(".column");
    if (column) {
      onColumnTap(Number(column.dataset.column));
      return;
    }
    if (selected) {
      // Tapping the empty table cancels a selection.
      clearSelection();
      announce("Selection cleared.");
    }
  }

  // Once a game is won, the table is still while the last cards land and the win plays out.
  const winning = () => !!winTimer;

  boardWrap.addEventListener("click", (event) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (winning()) return;
    activate(event.target);
  });

  board.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && selected) {
      clearSelection();
      announce("Selection cleared.");
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!event.target.matches('[role="button"]') || winning()) return;
    event.preventDefault();
    activate(event.target);
  });

  // ---------------------------------------------------------------------------
  // Dragging, with Pointer Events so it works the same for fingers, pens and mice
  // ---------------------------------------------------------------------------

  const touched = () => {
    lastTouch = performance.now();
  };
  window.addEventListener("pointerdown", touched, true);
  window.addEventListener("keydown", touched, true);

  board.addEventListener("pointerdown", (event) => {
    if (drag || winning() || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const cardEl = event.target.closest(".card[data-card]");
    if (!cardEl || cardEl.classList.contains("inert")) return;
    const source = { location: cardEl.dataset.location, index: Number(cardEl.dataset.index) };
    if (!validSource(source)) return;
    drag = {
      source,
      cardEl,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      threshold: event.pointerType === "mouse" ? 4 : 8,
      elements: null,
    };
    window.addEventListener("pointermove", onDragMove, { passive: false });
    window.addEventListener("pointerup", onDragEnd);
    window.addEventListener("pointercancel", onDragCancel);
  });

  function onDragMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.elements) {
      if (Math.hypot(dx, dy) < drag.threshold) return;
      clearHint();
      clearSelection();
      drag.elements = runElements(drag.source);
      drag.elements.forEach((el, i) => {
        el.dataset.z = el.style.zIndex;
        el.style.zIndex = String(1000 + i);
        el.classList.add("dragging");
      });
      playSound("lift");
      try {
        drag.cardEl.setPointerCapture(event.pointerId);
      } catch (error) {
        // Capture is a nicety; window listeners still receive the events.
      }
    }
    event.preventDefault();
    drag.elements.forEach((el) => {
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    });
  }

  function stopDragListeners() {
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragEnd);
    window.removeEventListener("pointercancel", onDragCancel);
  }

  // The drop goes to the legal pile the dragged card overlaps most, so near misses still land.
  function dropTarget(current) {
    const rect = current.elements[0].getBoundingClientRect();
    const overlap = (other) =>
      Math.max(0, Math.min(rect.right, other.right) - Math.max(rect.left, other.left)) *
      Math.max(0, Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top));
    const run = getRun(current.source);
    const candidates = [];
    board.querySelectorAll(".column").forEach((column) => {
      const col = Number(column.dataset.column);
      if (current.source.location === "tableau" + col) return;
      candidates.push({ type: "tableau", col, area: overlap(column.getBoundingClientRect()), legal: canMoveTo(current.source, col) });
    });
    if (!current.source.location.startsWith("foundation")) {
      const area = [...board.querySelectorAll(".foundation")].reduce((sum, slot) => sum + overlap(slot.getBoundingClientRect()), 0);
      candidates.push({ type: "foundation", area, legal: run.length === 1 && canPlaceOnFoundation(run[0]) });
    }
    cellIndexes().forEach((index) => {
      if (current.source.location === "cell" + index) return;
      candidates.push({ type: "cell", index, area: overlap(cellSlot(index).getBoundingClientRect()), legal: canMoveToCell(current.source, index) });
    });
    const touched = candidates.filter((candidate) => candidate.area > 0).sort((a, b) => b.area - a.area);
    return touched.find((candidate) => candidate.legal) || (touched.length ? { ...touched[0], rejected: true } : null);
  }

  function onDragEnd(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag;
    drag = null;
    stopDragListeners();
    if (!current.elements) return; // it was a tap; the click handler takes it from here
    suppressClick = true;
    setTimeout(() => {
      suppressClick = false;
    }, 0);
    const target = dropTarget(current);
    if (target && !target.rejected) {
      const moved =
        target.type === "foundation"
          ? moveToFoundation(current.source)
          : target.type === "cell"
            ? moveToCell(current.source, target.index)
            : moveToColumn(current.source, target.col);
      if (moved) return;
    }
    Motion.snapBack(current.elements, 160 * preferences.animationSpeed);
    if (target && target.rejected) {
      playSound("invalid");
      setStatus(
        target.type === "foundation"
          ? game.describe.foundationRejection(state, current.source)
          : target.type === "cell"
            ? game.describe.cellRejection(state, current.source, target.index)
            : game.describe.columnRejection(state, current.source, target.col),
      );
    }
  }

  function onDragCancel(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag;
    drag = null;
    stopDragListeners();
    if (current.elements) Motion.snapBack(current.elements, 160 * preferences.animationSpeed);
  }

  // ---------------------------------------------------------------------------
  // Lifetime statistics (js/core/stats.js). A game counts from the player's first move and ends won, or not
  // won when a new deal replaces it first. Undo and restarting the same deal stay within the same game.
  // ---------------------------------------------------------------------------

  const statsBucket = () => Stats.bucket(game.id, game.drawModes ? drawMode : null);
  const freshTally = () => ({ bucket: null, finished: false });
  const unfinished = (t) => !!t.bucket && !t.finished;
  function readTally(saved) {
    const t = saved && saved.tally;
    return t && typeof t === "object" && Stats.isBucket(t.bucket) ? { bucket: t.bucket, finished: t.finished === true } : freshTally();
  }

  const readStats = () => Stats.read(readSaved(STATS_KEY));
  function writeStats(all) {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(all));
    } catch (error) {
      // Without storage nothing is kept; the game's own save warns about that.
    }
  }

  function countThisGame() {
    if (!tally.bucket && !tally.finished) tally.bucket = statsBucket();
  }

  // Enter this game's win, once. Returns the personal bests it set, or null if the game wasn't counted.
  function enterWin() {
    if (!unfinished(tally)) return null;
    tally.finished = true;
    const result = Stats.won(readStats(), tally.bucket, { seconds, moves });
    writeStats(result.stats);
    saveGame();
    return result.bests;
  }

  // This game is being replaced: if it counted and wasn't won, it ends not won. The next game starts uncounted.
  function enterNotWon() {
    if (unfinished(tally) && !isWon()) writeStats(Stats.notWon(readStats(), tally.bucket));
    tally = freshTally();
  }

  // "Klondike Draw One", "FreeCell".
  function bucketLabel(id) {
    const [gameId, mode] = id.split("-draw");
    const g = games[gameId];
    if (!g) return gameId;
    return mode ? `${g.name} ${g.describe.mode(Number(mode)).name}` : g.name;
  }

  const BEST_NAMES = { fastest: "fastest win", fewestMoves: "fewest moves", bestStreak: "longest winning streak" };
  const listOf = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

  // The line under a win: how this game and mode are going, and any personal bests just set.
  function winRecordText() {
    if (!tally.bucket) return "";
    const record = Stats.recordFor(readStats(), tally.bucket);
    if (!record.played) return "";
    const parts = [`${record.won} of ${record.played} ${bucketLabel(tally.bucket)} games won (${Stats.winRate(record)}%).`];
    if (record.streak > 1) parts.push(`${record.streak}\u00a0wins in a row.`);
    if (lastBests && lastBests.length) parts.push(`New personal best: ${listOf(lastBests.map((b) => BEST_NAMES[b]))}.`);
    return parts.join(" ");
  }

  // Every record there can be, in a fixed order: each game, and each draw mode of games that have them.
  const allBuckets = () => Object.values(games).flatMap((g) => (g.drawModes ? [1, 3].map((m) => Stats.bucket(g.id, m)) : [Stats.bucket(g.id)]));

  function renderStats() {
    const all = readStats();
    const groups = allBuckets().map((id) => {
      const record = Stats.recordFor(all, id);
      const section = document.createElement("section");
      section.className = "stats-group";
      const heading = document.createElement("h3");
      heading.textContent = bucketLabel(id);
      section.append(heading);
      if (!record.played) {
        const empty = document.createElement("p");
        empty.className = "stats-empty";
        empty.textContent = "No games finished yet.";
        section.append(empty);
        return section;
      }
      const none = (value) => (value === null ? "–" : value);
      const figures = [
        ["Played", record.played],
        ["Won", `${record.won} (${Stats.winRate(record)}%)`],
        ["Win streak", record.streak],
        ["Best streak", record.bestStreak],
        ["Fastest win", record.fastest === null ? "–" : formatTime(record.fastest)],
        ["Fewest moves", none(record.fewestMoves)],
      ];
      const list = document.createElement("dl");
      list.className = "stats-grid";
      for (const [label, value] of figures) {
        const item = document.createElement("div");
        const term = document.createElement("dt");
        const detail = document.createElement("dd");
        term.textContent = label;
        detail.textContent = String(value);
        item.append(term, detail);
        list.append(item);
      }
      section.append(list);
      return section;
    });
    $("stats-list").replaceChildren(...groups);
  }

  let eraseArmed = false; // erasing takes a second tap
  function disarmErase() {
    eraseArmed = false;
    $("erase-stats").textContent = "Erase statistics";
  }

  // ---------------------------------------------------------------------------
  // Lessons (js/core/lessons.js, written in js/data/lessons.js). A lesson borrows the table: the game in
  // progress is kept aside, untouched and uncounted, and comes back when the lesson is left. Each step either
  // walks the player through one move or asks them to find it; a wrong move is allowed, then shown for what it
  // cost, and the step can be tried again. A plan step sets a goal instead, and any moves may reach it: after
  // each, the lesson works out whether the goal is still in reach, and says why once it isn't.
  // ---------------------------------------------------------------------------

  const step = () => lesson.def.steps[lesson.index];
  const lessonFades = (pile) => !!lesson && lesson.dim.includes(pile);
  const pace = () => 520 * Math.max(0.6, preferences.animationSpeed || 0.6);

  // The words for a move named the lessons' way: "Move the 6 of hearts onto the 7 of clubs", "Tap the stock".
  function lessonMoveName(name) {
    const move = Lessons.findMove(game, state, name);
    if (!move) return "";
    return move.draw ? "Tap the stock" : moveName(move);
  }

  function glowName(name) {
    const move = Lessons.findMove(game, state, name);
    if (!move) return;
    if (move.draw) $("stock").classList.add("hinted");
    else glow(move);
  }

  // Before a move is made: a lesson may refuse it (saying why), and names it so it can be answered once made.
  function lessonStops(move) {
    if (!lesson || lesson.auto) return false;
    const refuse = (message) => {
      render({ animate: false }); // puts a dragged card back
      setStatus(message);
      if (message) playSound("invalid");
      return true;
    };
    const current = step();
    if (lesson.phase === "watch") return refuse("");
    if (lesson.phase === "end") return refuse("This lesson is done. Choose what's next below.");
    if (lesson.phase === "wrong") return refuse(current.goal ? "Undo that move, or tap Try again." : "Tap Try again to have another go.");
    if (lesson.phase !== "do") return refuse(`Tap ${$("lesson-next").textContent} to go on.`);
    if (Lessons.touches(move, lesson.dim)) return refuse("The faded cards sit this step out.");
    if (current.say && !current.do) return refuse("Read on, then tap Next.");
    const name = Lessons.nameMove(game, state, move);
    if (current.do && name !== current.do) return refuse(`${lessonMoveName(current.do)}, as the glowing cards show.`);
    lesson.pending = name;
    return false;
  }

  // After a move: the lesson answers it.
  function lessonMoved() {
    if (!lesson || lesson.auto || !lesson.pending) return;
    const name = lesson.pending;
    const current = step();
    lesson.pending = null;
    clearHint();
    if (current.goal) {
      planMoved(current, name);
      return;
    }
    if (current.do) {
      lesson.phase = "after";
      showLesson(current.done, "next");
      return;
    }
    const verdict = Lessons.judge(current, name);
    const wrong = verdict === "wrong" ? current.wrong[name] : null;
    if (verdict === "miss") {
      lesson.phase = "wrong";
      showLesson(current.miss || "Not this time.", "again");
      playSound("wrong", { delay: 0.3 });
      return;
    }
    lesson.phase = "watch";
    updateControls();
    playLesson(wrong ? wrong.play || [] : current.play || [], () => {
      if (wrong) {
        lesson.phase = "wrong";
        lesson.marks = markIds(wrong.mark);
        render({ animate: false });
        showLesson(wrong.say, "again");
        playSound("wrong", { delay: 0.3 });
      } else {
        lesson.phase = "right";
        showLesson(current.right, "next");
        playSound("right", { delay: 0.3 });
      }
    });
  }

  const markIds = (marks) =>
    (marks || []).map((text) => {
      const card = Lessons.parseCard(text);
      return card.suit + card.rank;
    });

  // A plan step, after each move: the goal reached; or out of reach, with the step's own words for a mistake it
  // expects; or still ahead, and nothing is said. Whether the goal is still in reach is worked out once the
  // cards have landed, so the search (js/core/lessons.js) never shares the phone with the cards' motion; a
  // search that gives up claims nothing either way.
  function planMoved(current, name) {
    if (Lessons.reached(game, state, current.goal)) {
      lesson.phase = "right";
      showLesson(current.right, "next");
      playSound("right", { delay: 0.3 });
      return;
    }
    lesson.phase = "watch";
    updateControls();
    lesson.timer = setTimeout(() => {
      if (!lesson) return;
      if (Lessons.plan(game, state, current.goal, lesson.dim) !== null) {
        lesson.phase = "do";
        updateControls();
        return;
      }
      const wrong = Object.prototype.hasOwnProperty.call(current.wrong || {}, name) ? current.wrong[name] : null;
      lesson.phase = "wrong";
      lesson.marks = markIds(wrong && wrong.mark);
      render({ animate: false });
      showLesson(wrong ? wrong.say : current.stuck, "again");
      playSound("wrong", { delay: 0.1 });
    }, pace());
  }

  // Moves the lesson makes itself, one at a time, to show where a move leads.
  function playLesson(names, done) {
    const queue = [...names];
    const next = () => {
      if (!lesson) return;
      const name = queue.shift();
      if (!name) {
        done();
        return;
      }
      const move = Lessons.findMove(game, state, name);
      lesson.auto = true;
      if (move && move.draw) drawStock();
      else if (move && move.target.type === "foundation") moveToFoundation(move.source);
      else if (move && move.target.type === "cell") moveToCell(move.source, move.target.index);
      else if (move) moveToColumn(move.source, move.target.col);
      lesson.auto = false;
      lesson.timer = setTimeout(next, pace());
    };
    if (queue.length) lesson.timer = setTimeout(next, pace());
    else done();
  }

  // Room under the table for the lesson's longest words and buttons, so the cards keep one size all lesson.
  // Measured on a hidden copy of the panel, so nothing is read out.
  function sizeLessonPanel() {
    const panel = $("lesson-panel");
    const { def } = lesson;
    panel.style.minHeight = "";
    const probe = panel.cloneNode(true);
    probe.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    probe.removeAttribute("id");
    probe.setAttribute("aria-hidden", "true");
    Object.assign(probe.style, { position: "absolute", visibility: "hidden", left: "0", top: "0", width: panel.offsetWidth + "px" });
    probe.querySelectorAll("[aria-live]").forEach((el) => el.removeAttribute("aria-live"));
    const [meta, text] = probe.querySelectorAll("p");
    const buttons = [...probe.querySelectorAll("button")];
    panel.parentNode.appendChild(probe);
    meta.textContent = `${def.title} · ${def.steps.length} of ${def.steps.length}`;
    let tallest = 0;
    const measure = (words, shown) => {
      text.textContent = words;
      buttons.forEach((button) => (button.hidden = !shown.includes(button)));
      tallest = Math.max(tallest, probe.offsetHeight);
    };
    // Each line with the button it's shown with (Next and Try again are the same size).
    for (const s of def.steps) {
      measure(s.say || s.ask, s.say && !s.do ? [buttons[0]] : []);
      const replies = [s.done, s.right, s.miss, s.stuck, ...Object.values(s.wrong || {}).map((w) => w.say)];
      for (const line of replies.filter(Boolean)) measure(line, [buttons[0]]);
    }
    if (lessonNumbers(def)) measure(lessonNumbers(def), [buttons[0]]);
    measure(def.end, buttons.slice(2));
    probe.remove();
    panel.style.minHeight = tallest + "px";
  }

  // The lesson's words under the table, and the one button that goes with them.
  function showLesson(text, action = "") {
    const { def, index } = lesson;
    const last = index === def.steps.length - 1;
    const where = { end: "Done", numbers: "By the numbers" }[action] || `${index + 1} of ${def.steps.length}`;
    $("lesson-meta").textContent = `${def.title} · ${where}`;
    $("lesson-text").textContent = text;
    $("lesson-next").hidden = action !== "next" && action !== "numbers";
    // The last step goes on to the numbers, when the lesson has them; they end with Finish.
    $("lesson-next").textContent = action === "numbers" || (last && !lessonNumbers()) ? "Finish" : "Next";
    $("lesson-again").hidden = action !== "again";
    const following = nextLesson();
    $("lesson-next-lesson").hidden = action !== "end" || !following;
    $("lesson-leave").hidden = action !== "end";
    updateControls();
  }

  // Sets out a step: a fresh table, the cards as the last step left them, or (trying again) as this one began.
  function loadStep(index, again = false) {
    clearTimeout(lesson.timer);
    const current = lesson.def.steps[index];
    if (again) {
      state = game.decode(lesson.start);
    } else {
      if (current.table) {
        lesson.built = Lessons.build(game, current.table);
        state = lesson.built.state;
      }
      lesson.dim = Lessons.stepDim(lesson.built, current, lesson.dim);
    }
    lesson.index = index;
    lesson.start = game.encode(state);
    lesson.phase = "do";
    lesson.pending = null;
    lesson.marks = [];
    history = [];
    hintMemory = {};
    moves = 0;
    clearSelection();
    clearHint();
    setStatus("");
    render({ animate: false });
    showLesson(current.say || current.ask, current.say && !current.do ? "next" : "");
  }

  function decorateLesson() {
    $("stock-waste").classList.toggle("lesson-dim", lesson.dim.includes("stock"));
    $("stock-waste").inert = lesson.dim.includes("stock");
    board.querySelectorAll(".column").forEach((column) => {
      const faded = lesson.dim.includes(Number(column.dataset.column));
      column.classList.toggle("lesson-dim", faded);
      column.inert = faded;
    });
    lesson.marks.forEach((id) => {
      const card = board.querySelector(`.card[data-card="${id}"]`);
      if (card) card.classList.add("lesson-mark");
    });
    // The move a walkthrough step asks for stays lit until it is made.
    if (lesson.phase === "do" && step().do) glowName(step().do);
  }

  // "Show me": lights the move the step wants, and names it. In a plan step, the next move of the shortest way
  // to the goal from where the cards are now.
  function lessonShowMe() {
    const current = step();
    if (lesson.phase !== "do") return;
    const name = current.goal ? (Lessons.plan(game, state, current.goal, lesson.dim) || [])[0] : current.do || [].concat(current.answer || [])[0];
    if (!name) {
      if (current.goal) setStatus("Undo a move or two, then try Show me again.");
      return;
    }
    clearSelection();
    clearHint();
    glowName(name);
    setStatus(`${lessonMoveName(name)}.`);
    playSound("hint");
  }

  function lessonControls() {
    const current = step();
    $("undo").disabled = lesson.phase === "watch" || lesson.phase === "end" || (lesson.phase === "do" && !history.length);
    $("hint").hidden = false;
    $("hint").disabled = lesson.phase !== "do" || !(current.do || current.answer || current.goal);
    // In a plan step, Undo takes back the move that put the goal out of reach.
    if (current.goal && lesson.phase === "wrong") $("undo").disabled = !history.length;
  }

  // The bar's first and third buttons mean "Leave" and "Show me" during a lesson.
  function lessonLabels(on) {
    $("new-game").querySelector(".btn-icon").textContent = on ? "✕" : "↻";
    $("new-game").querySelector(".btn-label").textContent = on ? "Leave" : "New game";
    $("new-game").setAttribute("aria-label", on ? "Leave the lesson" : "New game");
    $("hint").querySelector(".btn-label").textContent = on ? "Show me" : "Hint";
    if (!on) $("hint").disabled = false;
  }

  function startLesson(def) {
    endWelcome();
    if (lesson) clearTimeout(lesson.timer);
    else {
      stopClock();
      saveGame();
      clearTimeout(winTimer);
      winTimer = null;
      clearTimeout(dealTimer);
      clearTimeout(stuckTimer);
    }
    const kept = lesson
      ? lesson.kept
      : { game, state: game.encode(state), history, initialDeal, dealNumber, winnableOnly, level, tally, moves, seconds, drawMode, lastBests };
    lesson = { def, kept, index: 0, phase: "do", dim: [], marks: [], built: null, start: "", pending: null, auto: false, timer: null };
    game = games[def.game];
    document.documentElement.dataset.game = game.id;
    drawMode = 1;
    document.body.classList.add("in-lesson");
    $("lesson-panel").hidden = false;
    lessonLabels(true);
    updateTableLabel();
    computeLayout();
    loadStep(0);
    announce(`Lesson: ${def.title}.`);
  }

  // Back to the game that was on the table, exactly as it was.
  function leaveLesson() {
    if (!lesson) return;
    clearTimeout(lesson.timer);
    const kept = lesson.kept;
    lesson = null;
    document.body.classList.remove("in-lesson");
    $("lesson-panel").hidden = true;
    $("stock-waste").classList.remove("lesson-dim");
    $("stock-waste").inert = false;
    lessonLabels(false);
    ({ game, history, initialDeal, dealNumber, winnableOnly, level, tally, moves, seconds, drawMode, lastBests } = kept);
    state = game.decode(kept.state);
    document.documentElement.dataset.game = game.id;
    clearSelection();
    clearHint();
    setStatus("");
    updateTableLabel();
    computeLayout();
    render({ animate: false });
    announce(`Back to your ${game.name} game.`);
    startClock();
    checkStuck(400);
  }

  // How often the lesson's rule won, played both ways by the computer (js/data/odds.js), or "".
  const lessonNumbers = (def = lesson.def) => Lessons.oddsLine(def, window.Solitaire.odds);

  // Between the last step and the end: the lesson's rule, by the numbers.
  function showNumbers() {
    lesson.phase = "numbers";
    clearHint();
    showLesson(lessonNumbers(), "numbers");
  }

  function finishLesson() {
    markLessonDone(lesson.def.id);
    lesson.phase = "end";
    clearHint();
    showLesson(lesson.def.end, "end");
    playSound("foundation", { rank: 13 });
  }

  const nextLesson = () => Lessons.list[Lessons.list.indexOf(lesson.def) + 1] || null;

  // What's kept about lessons: the ones finished, and whether a first visit was offered one.
  function lessonRecord() {
    const saved = readSaved(LESSONS_KEY) || {};
    return {
      done: new Set(Array.isArray(saved.done) ? saved.done.filter((id) => typeof id === "string") : []),
      offered: saved.offered === true,
    };
  }

  function keepLessonRecord(change) {
    const record = { ...lessonRecord(), ...change };
    try {
      localStorage.setItem(LESSONS_KEY, JSON.stringify({ version: 1, done: [...record.done], offered: record.offered }));
    } catch (error) {
      // Without storage the record is forgotten; the lessons themselves still work.
    }
  }

  const lessonsDone = () => lessonRecord().done;

  function markLessonDone(id) {
    const done = lessonsDone();
    done.add(id);
    keepLessonRecord({ done });
  }

  // The lesson to suggest for a game: the first one not yet finished, how to play before playing better.
  const suggestedLesson = () => {
    const done = lessonsDone();
    return Lessons.list.find((l) => l.game === game.id && !done.has(l.id)) || null;
  };

  // A first visit, with nothing yet saved on this device: one quiet offer of a lesson on the line under the
  // table, in place of the game's name. It goes with the first move or message, and is never made again.
  function isFirstVisit() {
    try {
      return [APP_KEY, STATS_KEY, LESSONS_KEY, ...Object.values(games).map(saveKey)].every((key) => localStorage.getItem(key) === null);
    } catch (error) {
      return false; // with no storage the offer couldn't be remembered as made, so it isn't made
    }
  }

  function offerFirstLesson() {
    const def = suggestedLesson();
    if (!def) return;
    keepLessonRecord({ offered: true });
    const button = document.createElement("button");
    button.type = "button";
    button.className = "link-button";
    button.id = "welcome-lesson";
    button.textContent = "Try a one-minute lesson";
    button.addEventListener("click", () => startLesson(def));
    $("welcome").replaceChildren("New to solitaire? ", button);
    $("welcome").hidden = false;
    $("status-row").classList.add("welcoming");
  }

  function endWelcome() {
    if ($("welcome").hidden) return;
    $("welcome").hidden = true;
    $("welcome").replaceChildren();
    $("status-row").classList.remove("welcoming");
  }

  // The list in the Lessons dialog: each game's "How to play", then "Play better", then "Think ahead".
  function renderLessons() {
    const done = lessonsDone();
    const groups = [];
    for (const g of Object.values(games)) {
      for (const [track, name] of [["basics", "How to play"], ["better", "Play better"], ["expert", "Think ahead"]]) {
        const items = Lessons.list.filter((l) => l.game === g.id && l.track === track);
        if (!items.length) continue;
        const section = document.createElement("section");
        section.className = "lesson-group";
        const heading = document.createElement("h3");
        heading.textContent = `${g.name} · ${name}`;
        section.append(heading);
        for (const l of items) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = "lesson-item";
          item.dataset.lesson = l.id;
          const title = document.createElement("span");
          title.className = "lesson-item-title";
          title.textContent = l.title;
          const blurb = document.createElement("span");
          blurb.className = "lesson-item-blurb";
          blurb.textContent = l.blurb;
          item.append(title, blurb);
          if (done.has(l.id)) {
            const tick = document.createElement("span");
            tick.className = "lesson-item-done";
            tick.textContent = "✓";
            item.append(tick);
            item.setAttribute("aria-label", `${l.title}: ${l.blurb} Done.`);
          }
          section.append(item);
        }
        groups.push(section);
      }
    }
    $("lessons-list").replaceChildren(...groups);
  }

  // ---------------------------------------------------------------------------
  // Game lifecycle
  // ---------------------------------------------------------------------------

  function startGame(deal, message) {
    const gathering = gatherTable(); // copies of the cards being left are swept up while the new deal waits
    stopClock();
    lastBests = null;
    state = deal;
    history = [];
    hintMemory = {};
    moves = 0;
    seconds = 0;
    clearSelection();
    clearHint();
    updateTableLabel();
    clearTimeout(winTimer);
    winTimer = null;
    clearTimeout(dealTimer);
    render({ animate: false });
    const dealing = animateDeal(gathering);
    announce(message);
    stuckShownFor = "";
    stuckDismissed = false;
    // The deal's own safe moves keep the deal's message for screen readers.
    if (game.groupAutoMoves) dealTimer = setTimeout(() => autoCompleteIfReady({ quiet: true }), dealing);
    checkStuck(1800 + gathering);
  }

  // A deal as the wording describes it: its number; whether it is on the checked-winnable list for the draw
  // mode being played (a Draw One deal restarted in Draw Three makes no claim); its difficulty level, in a game
  // with levels; and whether it is one of the deals known to be impossible.
  function describeDeal(candidate, number, draw = drawMode) {
    return {
      number,
      label: number ? DealNumbers.format(number) : "",
      winnable: !!number && !candidate.levels && DealNumbers.isWinnable(candidate.id, draw, number),
      level: (number && candidate.levels && candidate.levels.find((each) => DealNumbers.isListed(candidate.id, each.id, number))) || null,
      impossible: !!number && DealNumbers.impossible(candidate.id).includes(number),
    };
  }
  const dealInfo = () => describeDeal(game, dealNumber);

  const isLevel = (candidate, value) => value === "any" || (!!candidate.levels && candidate.levels.some((each) => each.id === value));

  // A new numbered deal: the number asked for, if there is one; else from the list the options choose (the
  // checked-winnable list for the draw mode, or the difficulty level's), taking it in a shuffled order kept on
  // this device so no deal comes round twice until all have; else any number.
  function freshDeal(asked = null) {
    if (asked) {
      dealNumber = asked;
      return game.numbered(dealNumber);
    }
    const orders = readSaved(dealOrderKey(game)) || {};
    const slot = game.levels ? level : "draw" + drawMode;
    const list = game.levels ? (level === "any" ? null : level) : winnableOnly ? slot : null;
    const chosen = DealNumbers.choose(game.id, list, orders[slot]);
    dealNumber = chosen.number;
    if (chosen.order && chosen.order !== orders[slot]) {
      try {
        localStorage.setItem(dealOrderKey(game), JSON.stringify({ ...orders, version: 1, [slot]: chosen.order }));
      } catch (error) {
        // Without storage the order starts afresh each visit, so deals can repeat; nothing else is affected.
      }
    }
    return game.numbered(dealNumber);
  }

  function newGame(asked = null) {
    enterNotWon();
    const deal = freshDeal(asked);
    initialDeal = game.encode(deal);
    startGame(deal, game.describe.newGame(drawMode, dealInfo()));
  }

  function restartDeal() {
    const deal = game.read(initialDeal);
    if (!deal) {
      newGame();
      return;
    }
    // The same deal again stays the same game, unless that game was won (this is a new one) or the draw
    // mode changed (a different game, so the one being left ends not won).
    if (tally.finished || tally.bucket !== statsBucket()) enterNotWon();
    startGame(deal, "The same deal has been restarted from the beginning.");
  }

  // Lay out and show the current game as it stands, after starting up or switching to a saved game.
  function showTable(restored) {
    updateTableLabel();
    computeLayout();
    render({ animate: false });
    if (isWon()) {
      announce("This game is complete. Deal again whenever you like.");
      showWinDialog();
    } else {
      startClock();
      announce(restored ? `Your saved ${game.name} game has been restored.` : game.describe.newGame(drawMode, dealInfo()));
      checkStuck(400);
    }
  }

  // Put another game on the table. The one being left is saved first, so switching back picks it up again.
  function enterGame(next) {
    if (next === game) return;
    stopClock();
    saveGame();
    clearSelection();
    clearHint();
    clearTimeout(winTimer);
    winTimer = null;
    clearTimeout(dealTimer);
    stuckShownFor = "";
    stuckDismissed = false;
    game = next;
    document.documentElement.dataset.game = game.id;
    // The deal and the board below are replaced right away; this keeps a stray render from mixing the two.
    state = game.deal();
    dealNumber = null;
    tally = readTally(readSaved(saveKey(game))); // so dealing afresh here ends this game's saved one fairly
    lastBests = null;
    history = [];
    hintMemory = {};
    computeLayout();
  }

  // A game's saved game in progress, if it has one worth continuing.
  function savedGameFor(candidate) {
    const saved = readSaved(saveKey(candidate));
    const position = saved && candidate.read(saved.state);
    return position && !candidate.isWon(position) ? position : null;
  }

  function applyPreferences() {
    document.body.classList.toggle("large-text", preferences.textSize === "large");
    document.body.classList.toggle("high-contrast", preferences.highContrast);
    document.documentElement.style.setProperty("--motion-scale", String(preferences.animationSpeed));
    document.documentElement.dataset.feel = preferences.feel;
  }

  function readGameOptions() {
    drawMode = game.drawModes && Number($("draw-mode").value) === 3 ? 3 : 1;
    winnableOnly = $("winnable-only").checked;
    if (game.levels && isLevel(game, $("deal-level").value)) level = $("deal-level").value;
  }

  const chosenGame = () => games[$("game-choice").value] || game;

  // The deal number typed in the New game dialog: null when the field is empty, false when it isn't a number
  // that can be dealt.
  function askedDeal() {
    const typed = $("deal-number").value.trim();
    return typed ? DealNumbers.parse(typed) || false : null;
  }

  // What the chosen level deals from.
  function levelNote(candidate, value) {
    const chosen = candidate.levels && candidate.levels.find((each) => each.id === value);
    if (!chosen) {
      const out = DealNumbers.impossible(candidate.id).length;
      return `Any of Microsoft's ${DealNumbers.RANGE.toLocaleString("en-US")} numbered deals${out ? `, except the ${out} that can't be won` : ""}.`;
    }
    const count = DealNumbers.listed(candidate.id, chosen.id).length;
    return count
      ? `Deals that need ${chosen.needs} to be won: ${count.toLocaleString("en-US")} of Microsoft's first 32,000.`
      : "This level's list is missing, so any deal will be dealt.";
  }

  // The typed deal number, checked as it is typed: what it is, and the button that plays it.
  function updateAskedDeal() {
    const chosen = chosenGame();
    const asked = askedDeal();
    const note = $("deal-number-note");
    const start = $("start-new-game");
    note.classList.toggle("is-error", asked === false);
    start.disabled = asked === false;
    start.textContent = asked ? `Play deal ${DealNumbers.format(asked)}` : "Deal new cards";
    let text = "";
    if (asked === false) text = `Deal numbers run from 1 to ${DealNumbers.RANGE.toLocaleString("en-US")}.`;
    else if (asked) {
      const draw = chosen.drawModes && Number($("draw-mode").value) === 3 ? 3 : 1;
      const deal = describeDeal(chosen, asked, draw);
      if (deal.impossible) text = `Deal ${deal.label} can't be won: every way of playing it has been tried.`;
      else if (deal.level) text = `Deal ${deal.label} is rated ${deal.level.name}: it needs ${deal.level.needs}.`;
      else if (chosen.drawModes) text = deal.winnable ? `Deal ${deal.label} is checked winnable in ${chosen.describe.mode(draw).name}.` : `Deal ${deal.label} hasn't been checked winnable in ${chosen.describe.mode(draw).name}.`;
    }
    note.textContent = text;
    note.hidden = !text;
  }

  // The dialog shows the chosen game's own options. Restart applies to the game on the table; for another
  // game the same button continues its saved game, when there is one.
  function updateNewGameDialog() {
    const chosen = chosenGame();
    $("draw-mode-row").hidden = !chosen.drawModes;
    // Offered for games with a checked-winnable list.
    $("winnable-row").hidden = !DealNumbers.winnable(chosen.id, 1).length;
    $("level-row").hidden = !chosen.levels;
    const current = dealInfo();
    $("current-deal").hidden = chosen !== game || !current.number;
    $("current-deal").textContent = current.number
      ? `This is ${game.name} deal ${current.label}${
          current.impossible ? ", which can't be won" : current.level ? `, rated ${current.level.name}` : current.winnable ? ", checked winnable" : ""
        }.`
      : "";
    // Say so when dealing would end a counted game before it is won.
    const ending =
      chosen === game
        ? unfinished(tally) && !isWon() && "this game"
        : unfinished(readTally(readSaved(saveKey(chosen)))) && savedGameFor(chosen) && `your saved ${chosen.name} game`;
    $("deal-ends-game").hidden = !ending;
    $("deal-ends-game").textContent = ending ? `Dealing new cards ends ${ending}, and it counts as not won.` : "";
    const restart = $("restart-deal");
    if (chosen === game) {
      restart.hidden = false;
      restart.textContent = "Restart this deal";
    } else {
      restart.hidden = !savedGameFor(chosen);
      restart.textContent = `Continue saved ${chosen.name} game`;
    }
    // Start from the draw mode and level last used for the chosen game.
    const saved = chosen === game ? { drawMode, level } : readSaved(saveKey(chosen)) || {};
    $("draw-mode").value = saved.drawMode === 3 ? "3" : "1";
    if (chosen.levels) {
      $("deal-level").value = isLevel(chosen, saved.level) ? saved.level : "any";
      $("level-note").textContent = levelNote(chosen, $("deal-level").value);
    }
    updateAskedDeal();
  }

  // ---------------------------------------------------------------------------
  // Buttons and dialogs
  // ---------------------------------------------------------------------------

  // The menu: Statistics and Settings, in a small panel beside its button.
  function openMenu() {
    const menu = $("menu-dialog");
    menu.showModal();
    const button = $("open-menu").getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    const margin = 8;
    let left;
    let top;
    if (mediaMatches(SIDE_LAYOUT_QUERY)) {
      // Phones on their side: to the left of the control rail.
      left = button.left - box.width - margin;
      top = clamp(button.bottom - box.height, margin, window.innerHeight - box.height - margin);
    } else {
      left = clamp(button.right - box.width, margin, window.innerWidth - box.width - margin);
      top = button.top - box.height - margin;
      if (top < margin) top = Math.min(button.bottom + margin, window.innerHeight - box.height - margin);
    }
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  }

  $("open-menu").addEventListener("click", openMenu);
  // A tap outside the menu closes it.
  $("menu-dialog").addEventListener("click", (event) => {
    if (event.target === $("menu-dialog")) $("menu-dialog").close();
  });

  function openSettings() {
    $("tap-mode").value = preferences.tapMode;
    $("hints-enabled").checked = preferences.hints;
    $("auto-finish").checked = preferences.autoFinish;
    $("warn-lost").checked = preferences.warnLost;
    $("text-size").value = preferences.textSize;
    $("high-contrast").checked = preferences.highContrast;
    $("animation-speed").value = String(preferences.animationSpeed);
    // One control for sound: all the way down is off.
    $("sound-volume").value = String(preferences.soundEnabled ? preferences.soundVolume : 0);
    $("feel").value = preferences.feel;
    $("settings-dialog").showModal();
  }

  // Moving the volume plays a card tap at the new level, so it can be set by ear.
  let lastSample = 0;
  $("sound-volume").addEventListener("input", () => {
    const now = performance.now();
    if (now - lastSample < 90) return;
    lastSample = now;
    playSound("move", { volume: Number($("sound-volume").value) });
  });

  $("open-settings").addEventListener("click", () => {
    $("menu-dialog").close();
    openSettings();
  });

  $("save-settings").addEventListener("click", () => {
    const volume = Number($("sound-volume").value);
    preferences = Preferences.sanitize({
      tapMode: $("tap-mode").value,
      hints: $("hints-enabled").checked,
      autoFinish: $("auto-finish").checked,
      warnLost: $("warn-lost").checked,
      textSize: $("text-size").value,
      highContrast: $("high-contrast").checked,
      animationSpeed: Number($("animation-speed").value),
      soundEnabled: volume > 0,
      soundVolume: volume > 0 ? volume : preferences.soundVolume, // the last volume heard, for turning it back up
      feel: $("feel").value,
    });
    applyPreferences();
    $("settings-dialog").close();
    computeLayout();
    clearSelection();
    clearHint();
    render({ animate: false });
    announce("Settings saved.");
    saveGame();
    autoCompleteIfReady(); // switching on the automatic moves may have some to make now
  });

  $("cancel-settings").addEventListener("click", () => $("settings-dialog").close());

  $("open-stats").addEventListener("click", () => {
    $("menu-dialog").close();
    renderStats();
    disarmErase();
    $("stats-dialog").showModal();
  });
  $("close-stats").addEventListener("click", () => $("stats-dialog").close());
  $("stats-dialog").addEventListener("close", disarmErase);
  $("erase-stats").addEventListener("click", () => {
    if (!eraseArmed) {
      eraseArmed = true;
      $("erase-stats").textContent = "Tap again to erase every game's statistics";
      return;
    }
    try {
      localStorage.removeItem(STATS_KEY);
    } catch (error) {
      // Nothing stored, nothing to erase.
    }
    disarmErase();
    renderStats();
    announce("Statistics erased on this device.");
  });

  $("new-game").addEventListener("click", () => {
    if (lesson) {
      leaveLesson();
      return;
    }
    $("game-choice").value = game.id;
    $("draw-mode").value = String(drawMode);
    $("winnable-only").checked = winnableOnly;
    $("deal-number").value = ""; // a number asked for is for one deal
    updateNewGameDialog();
    $("new-game-dialog").showModal();
  });

  $("game-choice").addEventListener("change", updateNewGameDialog);
  $("draw-mode").addEventListener("change", updateAskedDeal);
  $("deal-level").addEventListener("change", () => {
    $("level-note").textContent = levelNote(chosenGame(), $("deal-level").value);
  });
  $("deal-number").addEventListener("input", updateAskedDeal);
  $("deal-number").addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (!$("start-new-game").disabled) $("start-new-game").click();
  });

  $("start-new-game").addEventListener("click", () => {
    const asked = askedDeal();
    if (asked === false) return;
    enterGame(chosenGame());
    readGameOptions();
    $("new-game-dialog").close();
    newGame(asked);
  });

  $("restart-deal").addEventListener("click", () => {
    const chosen = chosenGame();
    $("new-game-dialog").close();
    if (chosen === game) {
      readGameOptions();
      restartDeal();
      return;
    }
    enterGame(chosen);
    const restored = restoreGame();
    // A game in progress keeps its draw mode and deal; the options are for the deals after it.
    winnableOnly = $("winnable-only").checked;
    if (game.levels && isLevel(game, $("deal-level").value)) level = $("deal-level").value;
    if (!restored) {
      readGameOptions();
      newGame();
      return;
    }
    showTable(true);
  });

  $("cancel-new-game").addEventListener("click", () => $("new-game-dialog").close());

  $("open-lessons").addEventListener("click", () => {
    $("menu-dialog").close();
    renderLessons();
    $("lessons-dialog").showModal();
  });
  $("close-lessons").addEventListener("click", () => $("lessons-dialog").close());
  $("lessons-list").addEventListener("click", (event) => {
    const item = event.target.closest(".lesson-item");
    const def = item && Lessons.list.find((l) => l.id === item.dataset.lesson);
    if (!def) return;
    $("lessons-dialog").close();
    startLesson(def);
  });
  $("lesson-next").addEventListener("click", () => {
    if (!lesson) return;
    if (lesson.index + 1 < lesson.def.steps.length) loadStep(lesson.index + 1);
    else if (lesson.phase !== "numbers" && lessonNumbers()) showNumbers();
    else finishLesson();
  });
  $("lesson-again").addEventListener("click", () => lesson && loadStep(lesson.index, true));
  $("lesson-next-lesson").addEventListener("click", () => {
    const following = lesson && nextLesson();
    if (following) startLesson(following);
  });
  $("lesson-leave").addEventListener("click", leaveLesson);
  $("undo").addEventListener("click", undo);
  $("hint").addEventListener("click", hint);

  $("stuck-undo").addEventListener("click", () => {
    $("stuck-dialog").close();
    undo();
  });
  $("stuck-restart").addEventListener("click", () => {
    $("stuck-dialog").close();
    restartDeal();
  });
  $("stuck-new").addEventListener("click", () => {
    $("stuck-dialog").close();
    newGame();
  });
  $("stuck-lesson").addEventListener("click", (event) => {
    const def = Lessons.list.find((l) => l.id === event.currentTarget.dataset.lesson);
    $("stuck-dialog").close();
    if (def) startLesson(def);
  });
  $("stuck-close").addEventListener("click", () => {
    stuckDismissed = true;
    $("stuck-dialog").close();
  });

  $("play-again").addEventListener("click", () => {
    $("win-dialog").close();
    newGame();
  });

  // ---------------------------------------------------------------------------
  // Start up
  // ---------------------------------------------------------------------------

  const firstVisit = isFirstVisit();
  restoreApp();
  document.documentElement.dataset.game = game.id;
  const restored = restoreGame();
  applyPreferences();
  if (!restored) {
    state = freshDeal();
    initialDeal = game.encode(state);
  }
  showTable(restored);
  if (firstVisit) offerFirstLesson();

  window.addEventListener("resize", scheduleLayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleLayout);

  // Phones may close a backgrounded page without warning, so save and stop the clock when it is hidden.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopClock();
      saveGame();
    } else {
      startClock();
    }
  });
  window.addEventListener("pagehide", saveGame);
})();
