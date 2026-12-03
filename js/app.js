/*
  The card table: sizes the cards to the screen, draws the piles, animates them, turns taps, drags and keys
  into moves, keeps the clock and score, and saves the game on this device.

  It holds no rules of its own. Every rule question (may this card go there? what does a tap do? is the
  game stuck?) goes to the current game's module in js/games. The game also describes its table: whether
  it has a stock and waste or free cells, and how many columns. Cards, sound, motion and preferences are
  shared pieces in js/core and js/ui.

  Saves: each game keeps its own game in progress ("heritage-<game>-save-v1"); preferences and the game
  being played are kept once for the whole app ("heritage-solitaire-v1").
*/
(() => {
  "use strict";

  const { cards: Cards, motion: Motion, preferences: Preferences, sound: Sound, dealNumbers: DealNumbers, stats: Stats, unlock: Unlock, games } = window.Solitaire;
  let game = games.klondike;
  const { SUITS, SUIT_NAMES, RED, RANKS, TEXT_STYLE, topOf, cardColor, suitText, cardName, capitalize } = Cards;

  const APP_KEY = "heritage-solitaire-v1";
  const saveKey = (g) => `heritage-${g.id}-save-v1`;
  const dealOrderKey = (g) => `heritage-${g.id}-deal-order-v1`; // where each draw mode is in its winnable list
  const STATS_KEY = "heritage-stats-v1"; // lifetime statistics for every game (js/core/stats.js)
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
  let history = []; // snapshots taken before each move: { state: encoded string, moves, score }
  let initialDeal = ""; // encoded opening deal, used by "Restart this deal"
  let dealNumber = null; // the deal's number (js/core/deal-numbers.js); null for games saved before numbering
  let winnableOnly = true; // deal from the checked-winnable list, where the game has one
  let tally = { bucket: null, finished: false }; // the statistics record this game counts towards, once a move is made, and whether it has been entered
  let lastBests = null; // personal bests set by the win just played, for the win dialog
  let moves = 0;
  let score = 0;
  let seconds = 0;
  let clock = null;
  let selected = null; // { location, index }: the chosen card and everything on top of it
  let hintTimer = null;
  let drawMode = 1;
  let hintsEnabled = true;
  let autoFinish = true;
  let paused = false;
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
  let stuckDismissed = false; // "Keep looking" silences the dialog until an undo or a new deal

  const playSound = Sound.create(() => preferences);
  const coachOn = () => Unlock.has("coach") && preferences.coach; // the Coach: part of the full version

  // Rule questions about the current table. Nothing moves while the game is paused.
  const getPile = (location) => game.getPile(state, location);
  const getRun = (source) => game.getRun(state, source);
  const validSource = (source) => game.validSource(state, source);
  const canMoveTo = (source, col) => !paused && game.canMoveToColumn(state, source, col);
  const canPlaceOnFoundation = (card) => game.canPlaceOnFoundation(state, card);
  const isWon = () => game.isWon(state);
  const sameSource = (a, b) => !!a && !!b && a.location === b.location && a.index === b.index;

  // ---------------------------------------------------------------------------
  // Saving and restoring
  // ---------------------------------------------------------------------------

  function readHistoryEntry(entry) {
    const [raw, entryMoves, entryScore] = Array.isArray(entry) ? entry : [entry && entry.state, entry && entry.moves, entry && entry.score];
    const snapshotState = game.read(raw);
    if (!snapshotState || !isCount(entryMoves) || !Number.isFinite(Number(entryScore))) return null;
    return { state: game.encode(snapshotState), moves: Number(entryMoves), score: Number(entryScore) };
  }

  function saveGame() {
    if (!state) return;
    try {
      localStorage.setItem(
        saveKey(game),
        JSON.stringify({
          version: SAVE_VERSION,
          state: game.encode(state),
          initialDeal,
          history: history.map((entry) => [entry.state, entry.moves, entry.score]),
          moves,
          score,
          seconds,
          ...(game.drawModes ? { drawMode } : {}),
          hintsEnabled,
          autoFinish,
          winnableOnly,
          dealNumber,
          tally,
          paused,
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

  // Preferences and the game last played. Before the collection, preferences lived in Klondike's save.
  function restoreApp() {
    const app = readSaved(APP_KEY);
    if (app && app.preferences) {
      preferences = Preferences.sanitize(app.preferences);
    } else {
      const legacy = readSaved(saveKey(games.klondike));
      if (legacy) preferences = Preferences.sanitize(legacy.preferences, legacy.autoFoundation);
    }
    if (app && Object.prototype.hasOwnProperty.call(games, app.game)) game = games[app.game];
  }

  // The current game's game in progress, if there is a sound one.
  function restoreGame() {
    const saved = readSaved(saveKey(game));
    if (!saved) return false;
    const restoredState = game.read(saved.state);
    if (!restoredState) return false;
    state = restoredState;
    history = (Array.isArray(saved.history) ? saved.history : []).map(readHistoryEntry).filter(Boolean);
    const deal = game.read(saved.initialDeal);
    // Earlier versions kept every snapshot, so the oldest one is the opening deal.
    initialDeal = deal ? game.encode(deal) : history.length ? history[0].state : game.encode(state);
    moves = isCount(saved.moves) ? Number(saved.moves) : 0;
    score = Number.isFinite(Number(saved.score)) ? Number(saved.score) : 0;
    seconds = isCount(saved.seconds) ? Math.floor(Number(saved.seconds)) : 0;
    drawMode = game.drawModes && saved.drawMode === 3 ? 3 : 1;
    hintsEnabled = saved.hintsEnabled !== false;
    autoFinish = saved.autoFinish !== false;
    winnableOnly = saved.winnableOnly !== false;
    dealNumber = DealNumbers.isDealNumber(saved.dealNumber) ? saved.dealNumber : null;
    tally = readTally(saved);
    paused = saved.paused === true;
    return true;
  }

  function snapshot() {
    history.push({ state: game.encode(state), moves, score });
  }

  // ---------------------------------------------------------------------------
  // Clock and status
  // ---------------------------------------------------------------------------

  // The message under the table. `spoken` goes before it for screen readers only, when the table itself shows
  // what the words refer to (the Coach's hints).
  function setStatus(message, spoken = "") {
    const el = $("status");
    el.textContent = message;
    if (spoken) {
      const before = document.createElement("span");
      before.className = "sr-only";
      before.textContent = spoken;
      el.prepend(before);
    }
  }

  function formatTime(total = seconds) {
    return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
  }

  // The clock starts with the first move and stops while paused, hidden in the background, or won.
  function startClock() {
    if (clock || paused || document.hidden || moves === 0 || isWon()) return;
    clock = setInterval(() => {
      seconds++;
      $("timer").textContent = formatTime();
    }, 1000);
  }

  function stopClock() {
    clearInterval(clock);
    clock = null;
  }

  function updateStats() {
    $("moves").textContent = moves;
    $("score").textContent = score;
    $("score").parentElement.hidden = !game.scored;
    const stat = game.describe.stat(state, drawMode);
    $("mode-stat").previousElementSibling.textContent = stat.label;
    $("mode-stat").textContent = stat.value;
    $("timer").textContent = formatTime();
    $("undo").disabled = !history.length || paused;
    $("hint").disabled = !hintsEnabled || paused;
    const pause = $("pause");
    pause.querySelector(".btn-icon").textContent = paused ? "▶" + TEXT_STYLE : "Ⅱ";
    pause.querySelector(".btn-label").textContent = paused ? "Resume" : "Pause";
    pause.setAttribute("aria-pressed", String(paused));
  }

  function updateModeLabels() {
    const mode = game.describe.mode(drawMode);
    document.querySelectorAll(".mode-label").forEach((el) => {
      el.textContent = mode.name.toUpperCase();
    });
    document.querySelectorAll(".game-label").forEach((el) => {
      el.textContent = game.name.toUpperCase();
    });
    document.querySelectorAll(".deal-label").forEach((el) => {
      el.textContent = dealNumber ? " · DEAL " + DealNumbers.format(dealNumber) : "";
    });
    document.title = `${game.name} Solitaire`;
    document.querySelector(".game-panel").setAttribute("aria-label", `${game.name} Solitaire game`);
    $("mode-stat").textContent = game.describe.stat(state, drawMode).value;
  }

  // ---------------------------------------------------------------------------
  // Layout: size the cards so the whole table fits the screen
  // ---------------------------------------------------------------------------

  function computeLayout() {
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

  function renderWaste() {
    const waste = $("waste");
    waste.replaceChildren();
    const first = Math.max(0, state.waste.length - drawMode);
    for (let i = first; i < state.waste.length; i++) {
      const el = createCardElement(state.waste[i], "waste", i);
      el.style.left = `calc(var(--card-w) * ${((i - first) * 0.22).toFixed(2)})`;
      el.style.zIndex = String(i - first + 1);
      if (i !== state.waste.length - 1) {
        el.classList.add("inert");
        hideFromKeyboard(el);
      }
      waste.append(el);
    }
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
      if (pile.length) {
        const el = createCardElement(topOf(pile), "foundation" + i, pile.length - 1);
        hideFromKeyboard(el); // the slot itself is the keyboard target
        slot.append(el);
      }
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

  function render({ animate = true, drawn = null } = {}) {
    const before = animate && preferences.animationSpeed > 0 ? Motion.measure(board, $("stock")) : null;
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
    board.classList.toggle("is-paused", paused);
    if (selected) {
      if (validSource(selected)) showSelection();
      else selected = null;
    }
    updateStats();
    restoreFocus(focus);
    // The cards just turned over are only news for this render; with no animation to flip them,
    // forget them now so later moves don't replay the flip sound.
    if (before) animateFrom(before, drawn);
    else revealed.clear();
    saveGame();
  }

  // ---------------------------------------------------------------------------
  // Animation (the motion itself lives in js/ui/motion.js)
  // ---------------------------------------------------------------------------

  const motion = () => (typeof Element.prototype.animate === "function" ? preferences.animationSpeed : 0);

  function animateFrom(before, drawn) {
    const speed = motion();
    if (speed) Motion.glide(board, before, { drawn, revealed, speed });
    revealed.clear();
  }

  function animateDeal() {
    const speed = motion();
    const cards = [...board.querySelectorAll(".column .card")];
    if (!speed) {
      playSound("deal");
      return 0;
    }
    const items = cards.map((el) => ({ el, row: Number(el.dataset.index), col: Number(el.dataset.location.slice(7)) }));
    Motion.deal(items, dealOrigin(), speed, (delay) => playSound("deal", { delay }));
    return (items.length * 32 + 300) * speed;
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
  const canMoveToCell = (source, i) => !paused && game.canMoveToCell(state, source, i);

  function clearSelection() {
    selected = null;
    board.querySelectorAll(".selected, .legal-target").forEach((el) => el.classList.remove("selected", "legal-target"));
  }

  function showSelection(onlyColumns) {
    runElements(selected).forEach((el) => el.classList.add("selected"));
    const columns = onlyColumns || state.tableau.map((_, col) => col).filter((col) => canMoveTo(selected, col));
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
  // Moves: the game module changes the cards; the table counts, scores, animates and sounds them
  // ---------------------------------------------------------------------------

  function record(result, counted = true) {
    if (counted) {
      moves++;
      countThisGame();
    }
    result.revealed.forEach((id) => revealed.add(id));
    score = game.score(score, result);
  }

  function finishMove(sound, message, rank) {
    const flipped = revealed.size > 0;
    clearSelection();
    clearHint();
    render();
    playSound(sound, { rank });
    if (flipped) playSound("flip", { delay: 0.12 });
    setStatus(message);
    startClock();
    checkWin();
    autoCompleteIfReady();
    checkStuck();
  }

  function moveToColumn(source, col) {
    if (!canMoveTo(source, col)) return false;
    snapshot();
    const result = game.moveToColumn(state, source, col);
    record(result);
    finishMove("move", game.describe.moved(result));
    return true;
  }

  function moveToFoundation(source) {
    if (paused || !game.canMoveToFoundation(state, source)) return false;
    snapshot();
    const result = game.moveToFoundation(state, source);
    record(result);
    finishMove("foundation", "Card moved to its foundation.", result.rank);
    return true;
  }

  function moveToCell(source, i) {
    if (!canMoveToCell(source, i)) return false;
    snapshot();
    const result = game.moveToCell(state, source, i);
    record(result);
    finishMove("move", game.describe.moved(result));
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
      setStatus(`The ${cardName(card)} fits in more than one place. Tap the column you want.`);
      return false;
    }
    rejectMove(source, game.describe.noMove(state, source));
    return false;
  }

  function drawStock() {
    if (paused) return;
    clearHint();
    clearSelection();
    if (!game.canDraw(state)) return;
    snapshot();
    const result = game.draw(state, drawMode);
    record(result);
    if (result.type === "draw") {
      render({ drawn: result.drawn });
      playSound("draw");
    } else {
      render();
      playSound("shuffle");
    }
    setStatus(game.describe.drawn(result));
    startClock();
    checkStuck();
  }

  function turnOverColumnTop(col) {
    if (!game.canTurnOver(state, col)) return;
    snapshot();
    record(game.turnOver(state, col));
    render();
    playSound("flip");
    setStatus("A hidden card has been turned over.");
    startClock();
    autoCompleteIfReady();
    checkStuck();
  }

  function undo() {
    if (!history.length || paused) return;
    const previous = history.pop();
    state = game.decode(previous.state);
    moves = previous.moves;
    score = previous.score;
    clearSelection();
    clearHint();
    render();
    playSound("undo");
    stuckDismissed = false;
    setStatus("Last move undone.");
    startClock();
  }

  function showWinDialog() {
    const deal = dealNumber ? ` deal ${DealNumbers.format(dealNumber)}` : "";
    $("win-summary").textContent = game.scored
      ? `Completed${deal} in ${formatTime()} with ${moves} moves and a score of ${score}.`
      : `Completed${deal} in ${formatTime()} with ${moves} moves.`;
    const standing = winRecordText();
    $("win-record").textContent = standing;
    $("win-record").hidden = !standing;
    const dialog = $("win-dialog");
    if (!dialog.open) dialog.showModal();
  }

  function checkWin() {
    if (!isWon() || winTimer) return;
    stopClock();
    const bests = enterWin();
    if (bests) lastBests = bests;
    playSound("win");
    const duration = celebrate();
    winTimer = setTimeout(() => {
      winTimer = null;
      if (isWon()) showWinDialog();
    }, duration);
  }

  // Play out what the game says needs no decision: in Klondike a game that is a formality to finish,
  // in FreeCell cards no other card could still need. Games that group these with the move that caused
  // them undo them together with it.
  function autoCompleteIfReady({ quiet = false } = {}) {
    if (!autoFinish || autoCompleting || paused || !game.canAutoFinish(state)) return;
    autoCompleting = true;
    const ranks = [];
    for (const source of game.autoFinishSources(state)) {
      if (!game.groupAutoMoves) snapshot();
      const result = game.moveToFoundation(state, source);
      record(result, !game.groupAutoMoves);
      ranks.push(result.rank);
    }
    autoCompleting = false;
    if (ranks.length) {
      render();
      ranks.slice(0, 24).forEach((rank, i) => playSound("foundation", { rank, delay: i * 0.07 }));
      if (!quiet) setStatus(game.describe.autoFinished);
      checkWin();
    }
  }

  // ---------------------------------------------------------------------------
  // Hints and "no moves left"
  // ---------------------------------------------------------------------------

  // When nothing useful can be played, say so plainly and offer a way forward.
  function checkStuck(delay = 650) {
    clearTimeout(stuckTimer);
    stuckTimer = setTimeout(() => {
      stuckTimer = null;
      if (paused || !game.isStuck(state, drawMode)) return;
      const key = game.encode(state);
      setStatus("No moves left. Undo, restart this deal, or start a new game.");
      if (stuckDismissed || key === stuckShownFor || document.querySelector("dialog[open]")) return;
      stuckShownFor = key;
      $("stuck-summary").textContent = game.describe.stuckSummary;
      $("stuck-undo").disabled = !history.length;
      playSound("stuck");
      $("stuck-dialog").showModal();
    }, delay * Math.max(0.5, preferences.animationSpeed || 0.5));
  }

  function clearHint() {
    clearTimeout(hintTimer);
    hintTimer = null;
    document.querySelectorAll(".hinted").forEach((el) => el.classList.remove("hinted"));
  }

  function hint() {
    if (!hintsEnabled || paused) return;
    clearHint();
    clearSelection();
    const [best] = game.candidateMoves(state);
    if (best) {
      const card = getRun(best.source)[0];
      const destination = best.target.type === "tableau" ? state.tableau[best.target.col] : null;
      const targetEl =
        best.target.type === "foundation" ? foundationSlot(card) : best.target.type === "cell" ? cellSlot(best.target.index) : columnTargetElement(best.target.col);
      [runElements(best.source)[0], targetEl].forEach((el) => el && el.classList.add("hinted"));
      const where =
        best.target.type === "cell"
          ? "to a free cell"
          : !destination
            ? "to its foundation"
            : !destination.length
              ? "into the empty column"
              : `onto the ${cardName(topOf(destination))}`;
      // With the Coach, the words say why the move helps and the glow shows which move it is, so the glow stays
      // until the next thing the player does. (Naming the move as well doesn't fit the status line on a phone.)
      const why = coachOn() ? game.describe.why(state, best) : "";
      if (why) {
        setStatus(why[0].toUpperCase() + why.slice(1), `Move the ${cardName(card)} ${where}: `);
        return;
      }
      setStatus(`Try moving the ${cardName(card)} ${where}.`);
    } else if (game.stockCouldHelp(state, drawMode)) {
      $("stock").classList.add("hinted");
      setStatus((coachOn() && game.describe.stockWhy(state)) || game.describe.stockHint(state));
    } else {
      setStatus("No moves left. Undo, restart this deal, or start a new game.");
    }
    hintTimer = setTimeout(clearHint, 2200 + 800 * preferences.animationSpeed);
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
        setStatus("Selection cleared.");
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
      setStatus("Tap a highlighted spot, or tap the card again to move it to the best spot.");
    }
  }

  function onFoundationTap(i) {
    clearHint();
    if (selected) {
      if (selected.location === "foundation" + i) {
        clearSelection();
        setStatus("Selection cleared.");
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
    setStatus(game.describe.foundationBack(topOf(pile)));
  }

  function onCellTap(i) {
    clearHint();
    if (selected) {
      if (selected.location === "cell" + i) {
        clearSelection();
        setStatus("Selection cleared.");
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
        setStatus("Selection cleared.");
        return;
      }
      rejectMove(selected, game.describe.columnRejection(state, selected, col));
      return;
    }
    turnOverColumnTop(col);
  }

  function activate(target) {
    if (paused) {
      togglePause();
      return;
    }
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
      setStatus("Selection cleared.");
    }
  }

  boardWrap.addEventListener("click", (event) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    activate(event.target);
  });

  board.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && selected) {
      clearSelection();
      setStatus("Selection cleared.");
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!event.target.matches('[role="button"]')) return;
    event.preventDefault();
    activate(event.target);
  });

  // ---------------------------------------------------------------------------
  // Dragging, with Pointer Events so it works the same for fingers, pens and mice
  // ---------------------------------------------------------------------------

  board.addEventListener("pointerdown", (event) => {
    if (paused || drag || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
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
    const result = Stats.won(readStats(), tally.bucket, { seconds, moves, score: game.scored ? score : null });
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

  const BEST_NAMES = { fastest: "fastest win", fewestMoves: "fewest moves", bestScore: "highest score", bestStreak: "longest winning streak" };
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
      if (games[id.split("-draw")[0]].scored) figures.push(["Best score", none(record.bestScore)]);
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
  // Game lifecycle
  // ---------------------------------------------------------------------------

  function startGame(deal, message) {
    stopClock();
    paused = false;
    lastBests = null;
    state = deal;
    history = [];
    moves = 0;
    score = 0;
    seconds = 0;
    clearSelection();
    clearHint();
    updateModeLabels();
    clearTimeout(winTimer);
    winTimer = null;
    clearTimeout(dealTimer);
    render({ animate: false });
    const dealing = animateDeal();
    setStatus(message);
    stuckShownFor = "";
    stuckDismissed = false;
    // The deal's own safe moves keep the deal's message (and its number) on the status line.
    if (game.groupAutoMoves) dealTimer = setTimeout(() => autoCompleteIfReady({ quiet: true }), dealing);
    checkStuck(1800);
  }

  // The deal being played, as the wording describes it: its number, and whether it is on the checked-winnable
  // list for the draw mode being played (a Draw One deal restarted in Draw Three makes no claim).
  const dealInfo = () => ({
    number: dealNumber,
    label: dealNumber ? DealNumbers.format(dealNumber) : "",
    winnable: !!dealNumber && DealNumbers.isWinnable(game.id, drawMode, dealNumber),
  });

  // A new numbered deal: from the checked-winnable list when that option is on and the game has a list,
  // taking the list in a shuffled order kept on this device so no deal comes round twice until all have.
  function freshDeal() {
    const orders = readSaved(dealOrderKey(game)) || {};
    const slot = "draw" + drawMode;
    const chosen = DealNumbers.choose(game.id, drawMode, winnableOnly, orders[slot]);
    dealNumber = chosen.number;
    if (chosen.order && chosen.order !== orders[slot]) {
      try {
        localStorage.setItem(dealOrderKey(game), JSON.stringify({ ...orders, version: 1, [slot]: chosen.order }));
      } catch (error) {
        // Without storage the order starts afresh each visit, so deals can repeat; nothing else is affected.
      }
    }
    return game.deal(Cards.seededRandom(dealNumber));
  }

  function newGame() {
    enterNotWon();
    const deal = freshDeal();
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
    updateModeLabels();
    computeLayout();
    render({ animate: false });
    if (isWon()) {
      setStatus("This game is complete. Deal again whenever you like.");
      showWinDialog();
    } else if (paused) {
      setStatus("Saved game restored in a paused state. Tap Resume to continue.");
    } else {
      startClock();
      if (restored) setStatus("Your saved game has been restored.");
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
    computeLayout();
  }

  // A game's saved game in progress, if it has one worth continuing.
  function savedGameFor(candidate) {
    const saved = readSaved(saveKey(candidate));
    const position = saved && candidate.read(saved.state);
    return position && !candidate.isWon(position) ? position : null;
  }

  function togglePause() {
    if (isWon()) return;
    paused = !paused;
    if (paused) {
      stopClock();
      clearSelection();
      clearHint();
      setStatus("Game paused. Tap Resume, or tap the table, to carry on.");
    } else {
      startClock();
      setStatus("Game resumed.");
    }
    render({ animate: false });
  }

  function applyPreferences() {
    document.body.classList.toggle("large-text", preferences.textSize === "large");
    document.body.classList.toggle("high-contrast", preferences.highContrast);
    document.documentElement.style.setProperty("--motion-scale", String(preferences.animationSpeed));
  }

  function readGameOptions() {
    drawMode = game.drawModes && Number($("draw-mode").value) === 3 ? 3 : 1;
    hintsEnabled = $("hints-enabled").checked;
    autoFinish = $("auto-finish").checked;
    winnableOnly = $("winnable-only").checked;
  }

  const chosenGame = () => games[$("game-choice").value] || game;

  // The dialog shows the chosen game's own options. Restart applies to the game on the table; for another
  // game the same button continues its saved game, when there is one.
  function updateNewGameDialog() {
    const chosen = chosenGame();
    $("draw-mode-row").hidden = !chosen.drawModes;
    // Offered for games with a checked-winnable list.
    $("winnable-row").hidden = !DealNumbers.winnable(chosen.id, 1).length;
    const current = dealInfo();
    $("current-deal").hidden = chosen !== game || !current.number;
    $("current-deal").textContent = current.number
      ? `This is ${game.name} deal ${current.label}${current.winnable ? ", checked winnable" : ""}.`
      : "";
    // Say so when dealing would end a counted game before it is won.
    const ending =
      chosen === game
        ? unfinished(tally) && !isWon() && "this game"
        : unfinished(readTally(readSaved(saveKey(chosen)))) && savedGameFor(chosen) && `your saved ${chosen.name} game`;
    $("deal-ends-game").hidden = !ending;
    $("deal-ends-game").textContent = ending ? `Dealing new cards ends ${ending}, and it counts as not won.` : "";
    $("auto-finish-label").textContent = chosen.describe.autoFinishOption;
    const restart = $("restart-deal");
    if (chosen === game) {
      restart.hidden = false;
      restart.textContent = "Restart this deal";
    } else {
      restart.hidden = !savedGameFor(chosen);
      restart.textContent = `Continue saved ${chosen.name} game`;
    }
    // Start from the draw mode last used for the chosen game.
    const saved = chosen === game ? { drawMode } : readSaved(saveKey(chosen)) || {};
    $("draw-mode").value = saved.drawMode === 3 ? "3" : "1";
  }

  // ---------------------------------------------------------------------------
  // Buttons and dialogs
  // ---------------------------------------------------------------------------

  $("open-settings").addEventListener("click", () => {
    $("tap-mode").value = preferences.tapMode;
    $("text-size").value = preferences.textSize;
    $("high-contrast").checked = preferences.highContrast;
    $("animation-speed").value = String(preferences.animationSpeed);
    $("sound-enabled").checked = preferences.soundEnabled;
    $("sound-volume").value = String(preferences.soundVolume);
    // The Coach is part of the full version: shown either way, so it can be found, but only switchable there.
    const unlocked = Unlock.has("coach");
    $("coach-enabled").disabled = !unlocked;
    $("coach-enabled").checked = unlocked && preferences.coach;
    $("coach-note").textContent = unlocked ? "Hints explain why a move helps." : "Hints that explain why a move helps. Part of the full version.";
    $("settings-dialog").showModal();
  });

  $("save-settings").addEventListener("click", () => {
    preferences = Preferences.sanitize({
      tapMode: $("tap-mode").value,
      textSize: $("text-size").value,
      highContrast: $("high-contrast").checked,
      animationSpeed: Number($("animation-speed").value),
      soundEnabled: $("sound-enabled").checked,
      soundVolume: Number($("sound-volume").value),
      // A locked Coach keeps the choice made before, for when it is unlocked.
      coach: Unlock.has("coach") ? $("coach-enabled").checked : preferences.coach,
    });
    applyPreferences();
    $("settings-dialog").close();
    computeLayout();
    clearSelection();
    render({ animate: false });
    setStatus("Settings saved on this device.");
  });

  $("cancel-settings").addEventListener("click", () => $("settings-dialog").close());

  $("open-stats").addEventListener("click", () => {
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
    setStatus("Statistics erased on this device.");
  });

  $("new-game").addEventListener("click", () => {
    $("game-choice").value = game.id;
    $("draw-mode").value = String(drawMode);
    $("hints-enabled").checked = hintsEnabled;
    $("auto-finish").checked = autoFinish;
    $("winnable-only").checked = winnableOnly;
    updateNewGameDialog();
    $("new-game-dialog").showModal();
  });

  $("game-choice").addEventListener("change", updateNewGameDialog);

  $("start-new-game").addEventListener("click", () => {
    enterGame(chosenGame());
    readGameOptions();
    $("new-game-dialog").close();
    newGame();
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
    // A game in progress keeps its draw mode and deal; the hint and finishing choices apply as set here.
    hintsEnabled = $("hints-enabled").checked;
    autoFinish = $("auto-finish").checked;
    winnableOnly = $("winnable-only").checked;
    if (!restored) {
      readGameOptions();
      newGame();
      return;
    }
    showTable(true);
    setStatus(paused ? "Saved game restored in a paused state. Tap Resume to continue." : `Your saved ${game.name} game has been restored.`);
  });

  $("cancel-new-game").addEventListener("click", () => $("new-game-dialog").close());
  $("undo").addEventListener("click", undo);
  $("hint").addEventListener("click", hint);
  $("pause").addEventListener("click", togglePause);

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

  restoreApp();
  document.documentElement.dataset.game = game.id;
  const restored = restoreGame();
  applyPreferences();
  if (!restored) {
    state = freshDeal();
    initialDeal = game.encode(state);
  }
  showTable(restored);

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
