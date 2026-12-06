/*
  Card motion shared by every game: cards glide from where they were to where they are now, turn over showing
  both sides (in place, out of the stock, or back into it), fly out of the stock for a deal, shake when a move
  is refused, snap back after a dropped drag, are swept up before a new deal, and celebrate a win.

  The caller decides the speed (0 means no motion). glide() says when each card lands and when a card starts
  to turn, in seconds from now, so the table can time its sounds to the cards.
*/
(function (Solitaire) {
  "use strict";

  const SPRING = "cubic-bezier(.22, 1.25, .36, 1)"; // a gentle overshoot, like a card settling onto felt
  const GLIDE = 300; // milliseconds for a card to glide to its new place
  const CONTACT = 0.4; // the spring first reaches the place at this share of the glide: the moment a card lands
  const TURN = 260; // milliseconds for a card to turn over where it lies
  const TRAVEL_TURN = 320; // milliseconds for a card to turn over on its way to or from the stock
  const TURN_IN = "cubic-bezier(.45, 0, .9, .6)"; // the first side gathering speed as it turns edge-on
  const TURN_OUT = "cubic-bezier(.1, .45, .35, 1)"; // the second side turning flat and settling
  const PERSPECTIVE = "perspective(600px)";
  const MOST_GHOSTS = 6; // cards flown into the stock at once; any below them are hidden by them anyway

  // Where a card lies, without the tilt, lift or half-turn it may have in the middle of a motion.
  function placeOf(el) {
    const r = el.getBoundingClientRect();
    const w = el.offsetWidth || r.width;
    const h = el.offsetHeight || r.height;
    return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
  }

  // Where every face-up card (and the stock) is now, so the next render can move each card on from there.
  // The elements are kept too: a card that turns face down is shown leaving with a copy of its face.
  function measure(board, stockEl) {
    const before = new Map();
    board.querySelectorAll(".card[data-card]").forEach((el) => before.set(el.dataset.card, { rect: placeOf(el), el }));
    if (stockEl) {
      before.set("__stock", { rect: placeOf(stockEl), el: null });
      before.stockEmpty = !stockEl.querySelector(".card");
    }
    return before;
  }

  // ---------------------------------------------------------------------------
  // Ghosts: copies of cards for the moments the table no longer holds them (a face just turned away, a back
  // that just turned up, a card on its way into the stock). They never take a tap.
  // ---------------------------------------------------------------------------

  function ghostOf(el) {
    const ghost = el ? el.cloneNode(true) : document.createElement("div");
    if (!el) ghost.className = "card face-down";
    ghost.classList.remove("selected", "legal-target", "hinted", "dragging", "shake", "lesson-mark", "inert", "under");
    ghost.classList.add("ghost");
    ghost.removeAttribute("style");
    for (const key of Object.keys(ghost.dataset)) delete ghost.dataset[key];
    ["tabindex", "role", "aria-label"].forEach((name) => ghost.removeAttribute(name));
    ghost.setAttribute("aria-hidden", "true");
    return ghost;
  }

  // A ghost lying exactly where a real card lies, in the same pile, so cards above it still cover it.
  function ghostBeside(real, source) {
    const ghost = ghostOf(source);
    ghost.style.top = real.style.top;
    ghost.style.left = real.style.left;
    ghost.style.zIndex = real.style.zIndex;
    real.before(ghost);
    return ghost;
  }

  let layer = null;
  function overlay() {
    if (!layer || !layer.isConnected) {
      layer = document.createElement("div");
      layer.className = "motion-layer";
      layer.setAttribute("aria-hidden", "true");
      document.body.append(layer);
    }
    return layer;
  }

  // A ghost above the whole table, at a place on screen: for cards in flight.
  function ghostFlying(source, rect) {
    const ghost = ghostOf(source);
    Object.assign(ghost.style, { left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px" });
    overlay().append(ghost);
    return ghost;
  }

  // A card turning over, where it lies or on its way somewhere. `first` shows the side seen at the start, from
  // where the card starts; it turns edge-on halfway, and `second`, the other side, turns in from there to where
  // the card ends. dx, dy: how far the end is from the start. Ghosts are removed once their part is done.
  function turn(first, second, { dx = 0, dy = 0, delay = 0, duration, secondIsGhost = false }) {
    const half = duration * 0.45;
    const lift = dx || dy ? " scale(1.06)" : "";
    const flat = `translate(0px, 0px) ${PERSPECTIVE} rotateY(0deg)`;
    const out = first.animate([{ transform: flat }, { transform: `translate(${dx / 2}px, ${dy / 2}px)${lift} ${PERSPECTIVE} rotateY(90deg)` }], {
      duration: half,
      delay,
      easing: TURN_IN,
      fill: "both",
    });
    out.onfinish = out.oncancel = () => first.remove();
    const back = second.animate([{ transform: `translate(${-dx / 2}px, ${-dy / 2}px)${lift} ${PERSPECTIVE} rotateY(-90deg)` }, { transform: flat }], {
      duration: duration - half,
      delay: delay + half,
      easing: TURN_OUT,
      fill: secondIsGhost ? "both" : "backwards",
    });
    if (secondIsGhost) back.onfinish = back.oncancel = () => second.remove();
    return back;
  }

  // ---------------------------------------------------------------------------
  // Moving the table on from how it was (measure) to how it is now
  // ---------------------------------------------------------------------------

  // revealed: ids of hidden cards that just turned face up (they turn over where they lie, after revealAfter
  //   milliseconds, once the cards that covered them have moved off);
  // order and stagger: ids sent one after another, stagger milliseconds apart (a cascade to the foundations);
  // start: milliseconds before anything moves;
  // away(id): where a card no longer shown face up has gone: { el } for a card now face down in a column,
  //   { toStock: true } for a card back in the stock, or null to let it go;
  // stock: the stock pile, which waits for the cards flying into it when it was empty;
  // dealt: ids of cards the stock just dealt to the columns (a game without a waste).
  // Cards that appear in the waste with nowhere to come from came out of the stock, and turn over on the way.
  // Returns { land, flip, lands } in seconds from now: when the last moving card lands, when the first card
  // starts to turn over (null when none does), and when each moving card lands.
  function glide(board, before, { speed, revealed = new Set(), order = [], stagger = 0, start = 0, revealAfter = 110, away = () => null, stock = null, dealt = [] }) {
    const timing = { land: 0, flip: null, lands: new Map() };
    const landsAt = (id, ms) => {
      if (id) timing.lands.set(id, ms / 1000);
      timing.land = Math.max(timing.land, ms / 1000);
    };
    const turnsAt = (ms) => {
      timing.flip = timing.flip === null ? ms / 1000 : Math.min(timing.flip, ms / 1000);
    };
    const present = new Set();
    const fromStock = [];
    const toColumns = [];
    // Cards still flying from the last move arrive at once, so the two moves don't cross.
    if (layer) layer.querySelectorAll(".ghost").forEach((ghost) => ghost.getAnimations().forEach((animation) => animation.finish()));

    board.querySelectorAll(".card[data-card]").forEach((el) => {
      const id = el.dataset.card;
      present.add(id);
      const was = before.get(id);
      if (revealed.has(id)) {
        // A hidden card turning face up: its back turns away and its face turns in.
        const delay = (start + revealAfter) * speed;
        turn(ghostBeside(el, null), el, { delay, duration: TURN * speed });
        turnsAt(delay);
        return;
      }
      if (!was) {
        if (el.dataset.location === "waste" && before.has("__stock")) fromStock.push(el);
        else if (dealt.includes(id) && before.has("__stock")) toColumns.push(el);
        return;
      }
      const to = placeOf(el);
      const dx = was.rect.left - to.left;
      const dy = was.rect.top - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const queued = order.indexOf(id);
      const delay = (start + (queued >= 0 ? queued * stagger : 0)) * speed;
      const zIndex = el.style.zIndex;
      // A card waiting its turn keeps its place in the pile it is leaving: the ones sent first lie on top.
      el.style.zIndex = String(500 + (queued >= 0 ? order.length - queued : Number(zIndex || 0)));
      const lifted = { transform: `translate(${dx}px, ${dy}px) scale(1.06)`, boxShadow: "0 14px 26px #0008" };
      const settled = { transform: "translate(0, 0) scale(1)", boxShadow: "0 1px 3px #061d1680" };
      // While it waits it lies flat where it was; it lifts as it sets off.
      const frames = delay > 0 ? [{ transform: `translate(${dx}px, ${dy}px) scale(1)`, boxShadow: settled.boxShadow }, { ...lifted, offset: 0.08 }, settled] : [lifted, settled];
      const animation = el.animate(frames, { duration: GLIDE * speed, delay, easing: SPRING, fill: "backwards" });
      animation.onfinish = animation.oncancel = () => {
        el.style.zIndex = zIndex;
      };
      const contact = delay + GLIDE * CONTACT * speed;
      landsAt(id, contact);
      // A soft glow on the foundation, as the card lands on it.
      if (el.dataset.location.startsWith("foundation")) {
        el.parentElement.animate(
          [{ boxShadow: "0 0 0 0 #ffe08a00" }, { boxShadow: "0 0 0 6px #ffe08a66", offset: 0.4 }, { boxShadow: "0 0 0 12px #ffe08a00" }],
          { duration: 520 * speed, delay: contact },
        );
      }
    });

    // Out of the stock: each card's back turns away on the way and its face turns in, one card after another
    // (the last three; any under them, after Undo turned the waste back, go together with the first).
    const stockRect = before.has("__stock") ? before.get("__stock").rect : null;
    fromStock
      .sort((a, b) => Number(a.dataset.index) - Number(b.dataset.index))
      .forEach((el, k, all) => {
        const to = placeOf(el);
        const delay = (start + Math.max(0, k - Math.max(0, all.length - 3)) * 60) * speed;
        const zIndex = el.style.zIndex;
        el.style.zIndex = String(500 + Number(zIndex || 0));
        const animation = turn(ghostFlying(null, stockRect), el, { dx: to.left - stockRect.left, dy: to.top - stockRect.top, delay, duration: TRAVEL_TURN * speed });
        animation.onfinish = animation.oncancel = () => {
          el.style.zIndex = zIndex;
        };
        landsAt(el.dataset.card, delay + TRAVEL_TURN * 0.9 * speed);
      });

    // Dealt to the columns: the same, a card to each column from the left.
    toColumns
      .sort((a, b) => dealt.indexOf(a.dataset.card) - dealt.indexOf(b.dataset.card))
      .forEach((el, k) => {
        const to = placeOf(el);
        const delay = (start + k * 45) * speed;
        const zIndex = el.style.zIndex;
        el.style.zIndex = String(500 + Number(zIndex || 0));
        const animation = turn(ghostFlying(null, stockRect), el, { dx: to.left - stockRect.left, dy: to.top - stockRect.top, delay, duration: TRAVEL_TURN * speed });
        animation.onfinish = animation.oncancel = () => {
          el.style.zIndex = zIndex;
        };
        landsAt(el.dataset.card, delay + TRAVEL_TURN * 0.9 * speed);
      });

    // Cards no longer face up: turned face down where they lie, or flown back into the stock.
    const leaving = [...before.keys()].filter((id) => id !== "__stock" && !present.has(id));
    const toStock = [];
    leaving.forEach((id) => {
      const dest = away(id);
      if (!dest) return;
      const was = before.get(id);
      if (dest.el) {
        const delay = start * speed;
        turn(ghostBeside(dest.el, was.el), dest.el, { delay, duration: TURN * 0.9 * speed });
        turnsAt(delay);
      } else if (dest.toStock && stockRect) {
        toStock.push(was);
      }
    });
    // Cards going back from the columns (a dealt row taken back) each lie somewhere else, so all of them fly.
    const fromColumns = toStock.filter((was) => was.el && (was.el.dataset.location || "").startsWith("tableau")).length;
    toStock.slice(-Math.max(MOST_GHOSTS, fromColumns)).forEach((was, k, all) => {
      const delay = (start + (all.length - 1 - k) * 25) * speed; // the top card first
      const face = ghostFlying(was.el, was.rect);
      const back = ghostFlying(null, stockRect);
      face.style.zIndex = back.style.zIndex = String(k + 1);
      turn(face, back, { dx: stockRect.left - was.rect.left, dy: stockRect.top - was.rect.top, delay, duration: TRAVEL_TURN * speed, secondIsGhost: true });
      turnsAt(delay);
      landsAt(null, delay + TRAVEL_TURN * 0.9 * speed);
    });
    // A stock that was empty shows its new back only once the cards have arrived in it.
    const stockBack = toStock.length && before.stockEmpty && stock && stock.querySelector(".card");
    if (stockBack) stockBack.animate([{ opacity: 0 }, { opacity: 0 }], { duration: timing.land * 1000 });
    return timing;
  }

  // A new deal: cards fly from the stock one at a time, row by row as in a real deal, after `start` milliseconds.
  // items: [{ el, row, col }]; onLand(delaySeconds) is called for every other card, for a soft tap sound.
  // Returns how long the deal takes, in milliseconds.
  function deal(items, stockRect, speed, onLand, start = 0) {
    items
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .forEach(({ el }, order) => {
        const to = el.getBoundingClientRect();
        const delay = start * speed + order * 32 * speed;
        el.animate(
          [{ transform: `translate(${stockRect.left - to.left}px, ${stockRect.top - to.top}px) rotate(-6deg)` }, { transform: "translate(0, 0) rotate(0deg)" }],
          { duration: 300 * speed, delay, easing: "cubic-bezier(.2, .8, .3, 1)", fill: "backwards" },
        );
        if (order % 2 === 0) onLand((delay + 220 * speed) / 1000);
      });
    return start * speed + (items.length * 32 + 300) * speed;
  }

  // Before a new deal: every card on the table is swept back into the pack at `to`, from the right-hand
  // columns first. Returns how long it takes, in milliseconds.
  function gather(board, to, speed) {
    const cards = [...board.querySelectorAll(".card")].reverse();
    if (!cards.length) return 0;
    const step = Math.min(8, 360 / cards.length);
    const travel = 300;
    cards.forEach((el, i) => {
      const from = placeOf(el);
      const ghost = ghostFlying(el, from);
      ghost.style.zIndex = String(i + 1); // each card lands on top of the ones before it
      const spin = (Math.random() - 0.5) * 16;
      const animation = ghost.animate(
        [
          { transform: "translate(0, 0) rotate(0deg)" },
          { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) rotate(${spin}deg)` },
        ],
        { duration: travel * speed, delay: i * step * speed, easing: "cubic-bezier(.45, 0, .2, 1)", fill: "both" },
      );
      animation.onfinish = animation.oncancel = () => ghost.remove();
    });
    return ((cards.length - 1) * step + travel) * speed;
  }

  // ---------------------------------------------------------------------------
  // A win: cards burst from the foundations in one of a few ways, never the same way twice in a row.
  // Each way gives, for card k of 52 starting at its foundation `from`, the start point and the path.
  // ---------------------------------------------------------------------------

  const CELEBRATIONS = {
    // A fountain: cards spring up and fall away under gravity.
    fountain(from, k) {
      const vx = (Math.random() - 0.5) * innerWidth * 0.9;
      const vy = -(innerHeight * (0.35 + Math.random() * 0.35));
      const spin = (Math.random() - 0.5) * 540;
      return {
        start: from,
        delay: k * 22,
        at: (t) => ({ x: vx * t, y: vy * t + innerHeight * 1.6 * t * t, turn: spin * t }),
      };
    },
    // Lanterns: cards drift up from below the table, swaying, and fade out near the top.
    rise(from, k) {
      const start = { left: Math.random() * (innerWidth - from.width), top: innerHeight + 10 };
      const sway = 18 + Math.random() * 40;
      const phase = Math.random() * Math.PI * 2;
      const tilt = (Math.random() - 0.5) * 50;
      const height = innerHeight * (0.9 + Math.random() * 0.4) + from.height;
      return {
        start,
        delay: k * 26,
        at: (t) => ({ x: Math.sin(phase + t * Math.PI * 2.2) * sway, y: -height * (1 - Math.pow(1 - t, 1.6)), turn: tilt * t + Math.sin(phase + t * 5) * 8 }),
      };
    },
    // A whirl: cards stream out of the foundations and spiral away around the middle of the screen.
    whirl(from, k) {
      const cx = innerWidth / 2 - from.width / 2;
      const cy = innerHeight / 2 - from.height / 2;
      const r0 = Math.hypot(from.left - cx, from.top - cy);
      const a0 = Math.atan2(from.top - cy, from.left - cx);
      const reach = Math.hypot(innerWidth, innerHeight) * 0.75;
      const sweep = (k % 2 ? 1 : -1) * Math.PI * (1.1 + Math.random() * 0.5);
      return {
        start: from,
        delay: k * 20,
        at: (t) => {
          const r = r0 + (reach - r0) * t * t;
          const a = a0 + sweep * t;
          return { x: cx + r * Math.cos(a) - from.left, y: cy + r * Math.sin(a) - from.top, turn: (a - a0) * (180 / Math.PI) };
        },
      };
    },
  };
  let lastCelebration = "";

  // slots: each foundation's rectangle and the suit it holds, { rect, suit }; makeCard(suit, rank) builds a
  // face-up card element. With more than four foundations the cards set off closer together, so the whole
  // takes as long. Returns how long to wait before the dialog.
  function celebrate(slots, speed, makeCard) {
    const ways = Object.keys(CELEBRATIONS).filter((name) => name !== lastCelebration);
    const way = ways[Math.floor(Math.random() * ways.length)];
    lastCelebration = way;
    const layer = document.createElement("div");
    layer.className = "celebration";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
    const duration = 1700 * speed;
    let longest = 0;
    let k = 0;
    for (let rank = 13; rank >= 1; rank--) {
      slots.forEach(({ rect: from, suit }) => {
        const path = CELEBRATIONS[way](from, (k++ * 4) / slots.length);
        const el = makeCard(suit, rank);
        el.style.left = path.start.left + "px";
        el.style.top = path.start.top + "px";
        layer.append(el);
        const frames = [];
        for (let f = 0; f <= 12; f++) {
          const t = f / 12;
          const { x, y, turn: angle } = path.at(t);
          frames.push({ transform: `translate(${x}px, ${y}px) rotate(${angle}deg)`, opacity: t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25 });
        }
        const delay = path.delay * speed;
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

  Solitaire.motion = { measure, glide, deal, gather, celebrate, shake, snapBack };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
