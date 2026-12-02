/*
  Card motion shared by every game: cards glide from where they were to where they are now, flip as they
  turn over, fly out of the stock for a deal, shake when a move is refused, snap back after a dropped drag,
  and fountain off the foundations for a win. The caller decides the speed (0 means no motion).
*/
(function (Solitaire) {
  "use strict";

  const SPRING = "cubic-bezier(.22, 1.25, .36, 1)"; // a gentle overshoot, like a card settling onto felt

  // Where every face-up card (and the stock) is now, so the next render can glide each card from there.
  function measure(board, stockEl) {
    const rects = new Map();
    board.querySelectorAll(".card[data-card]").forEach((el) => rects.set(el.dataset.card, el.getBoundingClientRect()));
    if (stockEl) rects.set("__stock", stockEl.getBoundingClientRect());
    return rects;
  }

  // drawn: ids of cards that just left the stock (they flip as they travel);
  // revealed: ids of hidden cards that just turned face up (they flip in place).
  function glide(board, before, { drawn, revealed, speed }) {
    board.querySelectorAll(".card[data-card]").forEach((el) => {
      const id = el.dataset.card;
      const fromStock = drawn && drawn.includes(id);
      const from = before.get(id) || (fromStock ? before.get("__stock") : null);
      if (revealed.has(id)) {
        // A hidden card turning face up: a quick 3D flip in place.
        el.animate(
          [{ transform: "perspective(500px) rotateY(90deg)", filter: "brightness(.8)" }, { transform: "perspective(500px) rotateY(0deg)", filter: "none" }],
          { duration: 240 * speed, delay: 90 * speed, easing: "cubic-bezier(.3, .7, .4, 1)", fill: "backwards" },
        );
        return;
      }
      if (!from) return;
      const to = el.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const zIndex = el.style.zIndex;
      el.style.zIndex = String(500 + Number(zIndex || 0));
      const keyframes = fromStock
        ? [
            { transform: `translate(${dx}px, ${dy}px) perspective(500px) rotateY(-100deg)` },
            { transform: "translate(0, 0) perspective(500px) rotateY(0deg)" },
          ]
        : [
            { transform: `translate(${dx}px, ${dy}px) scale(1.06)`, boxShadow: "0 14px 26px #0008" },
            { transform: "translate(0, 0) scale(1)", boxShadow: "0 1px 3px #061d1680" },
          ];
      const animation = el.animate(keyframes, { duration: (fromStock ? 260 : 300) * speed, easing: fromStock ? "cubic-bezier(.2, .8, .3, 1)" : SPRING });
      animation.onfinish = animation.oncancel = () => {
        el.style.zIndex = zIndex;
      };
      // A soft glow on the foundation a card lands on.
      if (el.dataset.location.startsWith("foundation")) {
        el.parentElement.animate(
          [{ boxShadow: "0 0 0 0 #ffe08a00" }, { boxShadow: "0 0 0 6px #ffe08a66", offset: 0.6 }, { boxShadow: "0 0 0 12px #ffe08a00" }],
          { duration: 520 * speed, delay: 200 * speed },
        );
      }
    });
  }

  // A new deal: cards fly from the stock one at a time, row by row as in a real deal.
  // items: [{ el, row, col }]; onLand(delaySeconds) is called for every other card, for a soft tap sound.
  function deal(items, stockRect, speed, onLand) {
    items
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .forEach(({ el }, order) => {
        const to = el.getBoundingClientRect();
        const delay = order * 32 * speed;
        el.animate(
          [{ transform: `translate(${stockRect.left - to.left}px, ${stockRect.top - to.top}px) rotate(-6deg)` }, { transform: "translate(0, 0) rotate(0deg)" }],
          { duration: 300 * speed, delay, easing: "cubic-bezier(.2, .8, .3, 1)", fill: "backwards" },
        );
        if (order % 2 === 0) onLand((delay + 220 * speed) / 1000);
      });
  }

  // A win: a fountain of cards springs from the foundations. slots[i] is the rectangle of the foundation
  // for suit i; makeCard(suit, rank) builds a face-up card element. Returns how long to wait before the dialog.
  function celebrate(slots, speed, makeCard) {
    const layer = document.createElement("div");
    layer.className = "celebration";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
    const duration = 1700 * speed;
    let longest = 0;
    for (let rank = 13; rank >= 1; rank--) {
      Solitaire.cards.SUITS.forEach((suit, i) => {
        const from = slots[i];
        const el = makeCard(suit, rank);
        el.style.left = from.left + "px";
        el.style.top = from.top + "px";
        layer.append(el);
        const vx = (Math.random() - 0.5) * window.innerWidth * 0.9;
        const vy = -(window.innerHeight * (0.35 + Math.random() * 0.35));
        const spin = (Math.random() - 0.5) * 540;
        const frames = [];
        for (let f = 0; f <= 10; f++) {
          const t = f / 10;
          const x = vx * t;
          const y = vy * t + window.innerHeight * 1.6 * t * t; // a simple arc under gravity
          frames.push({ transform: `translate(${x}px, ${y}px) rotate(${spin * t}deg)`, opacity: t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25 });
        }
        const delay = ((13 - rank) * 4 + i) * 22 * speed;
        longest = Math.max(longest, delay + duration);
        el.animate(frames, { duration, delay, easing: "linear", fill: "both" });
      });
    }
    setTimeout(() => layer.remove(), longest + 100);
    return Math.min(longest, 1900 * speed);
  }

  function shake(elements) {
    elements.forEach((el) => {
      el.classList.remove("shake");
      void el.offsetWidth; // restart the animation if it is already running
      el.classList.add("shake");
      el.addEventListener("animationend", () => el.classList.remove("shake"), { once: true });
    });
  }

  // A dropped drag that didn't land returns to where it came from.
  function snapBack(elements, duration) {
    elements.forEach((el) => {
      const from = el.style.transform;
      el.style.transform = "";
      el.classList.remove("dragging");
      const restoreZ = () => {
        el.style.zIndex = el.dataset.z || "";
      };
      if (duration && from && typeof el.animate === "function") {
        const animation = el.animate([{ transform: from }, { transform: "translate(0, 0)" }], { duration, easing: "ease-out" });
        animation.onfinish = animation.oncancel = restoreZ;
      } else {
        restoreZ();
      }
    });
  }

  Solitaire.motion = { measure, glide, deal, celebrate, shake, snapBack };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
