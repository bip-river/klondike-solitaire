/*
  Drawing the table as it stands: the stock and waste, free cells, foundations and columns, each card a
  button with a spoken name. Keyboard focus survives each redraw.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { motion: Motion } = Solitaire;
  const { SUITS, SUIT_NAMES, RED, RANKS, topOf, cardColor, suitText, cardName, capitalize } = Solitaire.cards;
  const { $, board, revealed, validSource } = App;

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

  // The stock shows one back. A stock without a waste deals a card to each column, and shows a back for each
  // deal left, fanned a little, so the player can see how many there are.
  function renderStock() {
    const stock = $("stock");
    const table = App.game.table;
    stock.replaceChildren();
    const backs = table.waste ? Math.min(1, App.state.stock.length) : Math.ceil(App.state.stock.length / table.columns);
    for (let i = 0; i < backs; i++) {
      const back = document.createElement("div");
      back.className = "card face-down";
      back.setAttribute("aria-hidden", "true");
      if (i) back.style.left = `calc(var(--card-w) * ${(i * 0.11).toFixed(2)})`;
      stock.append(back);
    }
    const canRecycle = table.waste && !App.state.stock.length && App.state.waste.length > 0;
    stock.classList.toggle("is-empty", !App.state.stock.length);
    stock.classList.toggle("can-recycle", canRecycle);
    stock.tabIndex = App.state.stock.length || canRecycle ? 0 : -1;
    stock.setAttribute("aria-label", App.game.describe.stockLabel(App.state, App.mode));
  }

  // The whole waste is drawn, squared up under the last cards drawn, so a card is always there under one
  // that is moving.
  function renderWaste() {
    const waste = $("waste");
    waste.replaceChildren();
    const first = Math.max(0, App.state.waste.length - App.mode);
    App.state.waste.forEach((card, i) => {
      const el = createCardElement(card, "waste", i);
      el.style.left = `calc(var(--card-w) * ${(Math.max(0, i - first) * 0.22).toFixed(2)})`;
      el.style.zIndex = String(i + 1);
      if (i !== App.state.waste.length - 1) {
        el.classList.add("inert");
        hideFromKeyboard(el);
      }
      if (i < first - 1) el.classList.add("under");
      waste.append(el);
    });
    waste.classList.toggle("is-empty", !App.state.waste.length);
  }

  // Free cells (FreeCell): each holds any one card. The row is only on the table for games that have cells.
  function renderCells() {
    let wrap = $("cells");
    if (!App.game.table.cells) {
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
    App.state.cells.forEach((pile, i) => {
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

  // Each foundation is one suit's and marked with it, or (table.suitFoundations false) they are numbered and
  // take what the game sends them in turn: Spider's finished runs.
  function renderFoundations() {
    const wrap = $("foundations");
    wrap.replaceChildren();
    App.state.foundations.forEach((pile, i) => {
      const suit = App.game.table.suitFoundations ? SUITS[i] : null;
      const slot = document.createElement("div");
      slot.className = "pile foundation" + (suit && RED.has(suit) ? " red-suit" : "");
      slot.dataset.foundation = String(i);
      if (suit) slot.dataset.suit = suitText(suit);
      slot.tabIndex = 0;
      slot.setAttribute("role", "button");
      const name = suit ? `${capitalize(SUIT_NAMES[suit])} foundation` : `Foundation ${i + 1}`;
      slot.setAttribute("aria-label", `${name}, ${pile.length ? cardName(topOf(pile)) + " on top" : "empty"}`);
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
    if (!App.game.table.hiddenCards) return `Column ${col + 1}, ${pile.length} card${pile.length === 1 ? "" : "s"}, ${cardName(top)} on top`;
    return `Column ${col + 1}, ${hidden} hidden card${hidden === 1 ? "" : "s"}, ${top.faceUp ? cardName(top) : "face-down card"} on top`;
  }

  function renderTableau() {
    const wrap = $("tableau");
    wrap.replaceChildren();
    App.state.tableau.forEach((pile, col) => {
      const column = document.createElement("div");
      column.className = "column" + (pile.length ? "" : " is-empty");
      column.dataset.column = String(col);
      column.tabIndex = 0;
      column.setAttribute("role", "button");
      column.setAttribute("aria-label", columnLabel(pile, col));
      const { up, down, tight, inner } = App.stackSteps(pile);
      let offset = 0;
      pile.forEach((card, index) => {
        const el = createCardElement(card, "tableau" + col, index);
        el.style.top = offset.toFixed(1) + "px";
        el.style.zIndex = String(index + 1);
        column.append(el);
        if (index < pile.length - 1) offset += !card.faceUp ? down : inner.has(index) ? tight : up;
      });
      column.style.minHeight = (App.layout.cardH + offset).toFixed(1) + "px";
      wrap.append(column);
    });
  }

  // Draws the table as it stands, moving each card on from where it was (unless animate is false). The other
  // options shape the motion (see animateFrom). Returns when the moving cards land and when a card starts to
  // turn over, in seconds from now, for the sounds.
  function render({ animate = true, ...shape } = {}) {
    const before = animate && App.motion() > 0 ? Motion.measure(board, $("stock")) : null;
    const focus = captureFocus();
    $("stock-waste").hidden = !App.game.table.stock;
    $("waste").hidden = App.game.table.stock && !App.game.table.waste;
    // Games without a stock, or without a waste, leave no cards behind there from a game played before.
    if (App.game.table.stock) renderStock();
    else $("stock").replaceChildren();
    if (App.game.table.waste) renderWaste();
    else $("waste").replaceChildren();
    renderCells();
    renderFoundations();
    renderTableau();
    if (App.selected) {
      if (validSource(App.selected)) App.showSelection();
      else App.selected = null;
    }
    App.updateControls();
    restoreFocus(focus);
    board.dataset.shown = App.game.id;
    // The cards just turned over are only news for this render; with no animation to flip them,
    // forget them now so later moves don't replay the flip sound.
    const timing = before ? App.animateFrom(before, shape) : App.still();
    revealed.clear();
    if (App.lesson) App.decorateLesson();
    App.saveGame();
    return timing;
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

  Object.assign(App, { createCardElement, render });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
