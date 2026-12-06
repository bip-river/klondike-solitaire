/*
  The table's side of card motion: which cards move, from where, and when the sounds come. The motion itself
  (gliding, turning over, dealing, sweeping up, the win celebrations) lives in js/ui/motion.js.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { cards: Cards, motion: Motion } = Solitaire;
  const { $, board, revealed, playSound } = App;

  const motion = () => (typeof Element.prototype.animate === "function" ? App.preferences.animationSpeed : 0);
  const lively = () => App.preferences.feel === "lively";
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
    if (App.game.table.stock && App.state.stock.some((card) => card.id === id)) return { toStock: true };
    for (let col = 0; col < App.state.tableau.length; col++) {
      const index = App.state.tableau[col].findIndex((card) => card.id === id);
      if (index < 0) continue;
      if (App.state.tableau[col][index].faceUp) return null;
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
    if (!lively() || !speed || board.dataset.shown !== App.game.id || !board.querySelector(".card")) return 0;
    const took = Motion.gather(board, dealOrigin(), speed);
    playSound("gather");
    playSound("shuffle", { delay: (took * 0.7) / 1000 });
    return (took + 160 * speed) / speed;
  }

  function dealOrigin() {
    if (App.game.table.stock) return $("stock").getBoundingClientRect();
    const tableau = $("tableau").getBoundingClientRect();
    return { left: tableau.left + (tableau.width - App.layout.cardW) / 2, top: tableau.top };
  }

  function celebrate() {
    const speed = motion();
    if (!speed) return 0;
    // Each foundation sends out the suit it holds.
    const slots = [...board.querySelectorAll(".foundation")].map((slot, i) => {
      const pile = App.state.foundations[i];
      return { rect: slot.getBoundingClientRect(), suit: pile.length ? pile[0].suit : Cards.SUITS[i % 4] };
    });
    return Motion.celebrate(slots, speed, (suit, rank) => {
      const el = App.createCardElement(Cards.makeCard(suit, rank, true), "celebration", 0);
      el.removeAttribute("role");
      el.tabIndex = -1;
      return el;
    });
  }

  function shake(elements) {
    if (App.preferences.animationSpeed) Motion.shake(elements);
  }

  Object.assign(App, { motion, still, animateFrom, animateDeal, gatherTable, celebrate, shake });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
