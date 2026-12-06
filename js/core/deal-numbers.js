/*
  Deal numbers. Every deal has one, so a deal can be replayed or shared: game.numbered(N) deals number N. In
  Klondike that is the deck shuffled with Solitaire.cards.seededRandom(N); FreeCell numbers its deals as
  Microsoft FreeCell does, so its numbers mean the same cards as in Windows and in published lists.

  Some games also ship named lists of deal numbers checked winnable ahead of time (js/data/<game>-deals.js):
  Klondike one per mode ("draw1", "draw3"), FreeCell one per difficulty level ("easy", "medium", "hard",
  "expert"); a game with neither has one list, "winnable" (Baker's Game). Each is a bitset: bit i of the
  base64 string ("winnable", or "deals" for a list of another kind), least significant bit first, is deal
  number first + i. A game's data may also say which deals are known to be impossible ("impossible"): a few
  numbers (FreeCell's eight) or a bitset like the others (Baker's Game's, one deal in four). Those are never
  dealt unless asked for by number.
*/
(function (Solitaire) {
  "use strict";

  const RANGE = 1000000; // numbers for deals not taken from a list, and for deals asked for by number
  const cache = new Map();

  function decodeBase64(text) {
    const binary = typeof atob === "function" ? atob(text) : Buffer.from(text, "base64").toString("binary");
    return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  }

  const entryFor = (gameId, name) => Solitaire.deals && Solitaire.deals[gameId] && Solitaire.deals[gameId][name];

  // The deal numbers on a game's named list, in increasing order (empty when there is no such list).
  function listed(gameId, name) {
    const key = gameId + ":" + name;
    if (cache.has(key)) return cache.get(key);
    const entry = entryFor(gameId, name);
    let numbers = [];
    try {
      const bits = entry && (typeof entry.deals === "string" ? entry.deals : entry.winnable);
      if (typeof bits === "string" && Number.isInteger(entry.first)) {
        const bytes = decodeBase64(bits);
        for (let i = 0; i < bytes.length * 8; i++) if (bytes[i >> 3] & (1 << (i & 7))) numbers.push(entry.first + i);
      }
    } catch (error) {
      numbers = []; // a damaged list offers nothing rather than wrong claims
    }
    cache.set(key, numbers);
    return numbers;
  }

  // Binary search: the lists are in increasing order.
  function isListed(gameId, name, number) {
    const numbers = listed(gameId, name);
    let lo = 0;
    let hi = numbers.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (numbers[mid] === number) return true;
      if (numbers[mid] < number) lo = mid + 1;
      else hi = mid - 1;
    }
    return false;
  }

  // The name of the list a game's deals are checked winnable against, for a game without levels: one per mode
  // where the game has modes ("draw3" for Klondike's Draw Three), otherwise its one list.
  const winnableList = (game, mode) => (game.modes ? (game.modeKey || "draw") + mode : "winnable");

  // The deals a game's data says can't be won, in increasing order: a list of numbers (only the well-formed
  // ones count) or a bitset.
  function impossible(gameId) {
    const list = entryFor(gameId, "impossible");
    return Array.isArray(list) ? list.filter(isDealNumber).sort((a, b) => a - b) : listed(gameId, "impossible");
  }
  const isImpossible = (gameId, number) => (Array.isArray(entryFor(gameId, "impossible")) ? impossible(gameId).includes(number) : isListed(gameId, "impossible", number));

  // The first of `names` whose list holds the deal, or null.
  const listOf = (gameId, names, number) => names.find((name) => isListed(gameId, name, number)) || null;

  // A short fingerprint of a list, so an order made for one list is never followed on a regenerated one.
  function fingerprint(gameId, name) {
    const entry = entryFor(gameId, name);
    if (!entry) return "";
    const text = entry.first + ":" + (typeof entry.deals === "string" ? entry.deals : entry.winnable);
    let hash = 0x811c9dc5; // FNV-1a
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return hash.toString(16);
  }

  // The list's positions in a shuffled order fixed by the seed (the last one made is kept).
  let lastOrder = { key: "", order: [] };
  function orderFor(gameId, name, seed) {
    const key = gameId + ":" + name + ":" + seed;
    if (lastOrder.key !== key) {
      const random = Solitaire.cards.seededRandom(seed);
      const order = Array.from({ length: listed(gameId, name).length }, (_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      lastOrder = { key, order };
    }
    return lastOrder.order;
  }

  const isOrder = (cycle) =>
    !!cycle && typeof cycle.list === "string" && isDealNumber(cycle.seed) && Number.isInteger(cycle.next) && cycle.next >= 0;

  // The next deal to play. From a named list (when `name` is given and the game has that list), it works
  // through the list in a shuffled order, so no listed deal comes round twice until every one has been dealt;
  // `order` is where that order stands ({ list, seed, next }, kept by the caller; anything else starts a new
  // one). Otherwise any number up to a million, other than a deal known to be impossible.
  // Returns { number, order }, the order moved on by one (or unchanged when no list was used).
  function choose(gameId, name, order = null, random = Math.random) {
    const numbers = name ? listed(gameId, name) : [];
    if (!numbers.length) {
      let number;
      do number = 1 + Math.floor(random() * RANGE);
      while (isImpossible(gameId, number));
      return { number, order };
    }
    const list = fingerprint(gameId, name);
    let current = isOrder(order) && order.list === list && order.next < numbers.length ? order : null;
    if (!current) current = { list, seed: 1 + Math.floor(random() * 0xfffffffe), next: 0 };
    const number = numbers[orderFor(gameId, name, current.seed)[current.next]];
    return { number, order: { list, seed: current.seed, next: current.next + 1 } };
  }

  // A deal number as a person might type it ("617", "#617", "11,982", "deal 617"), or null if it isn't one
  // that can be dealt (1 to a million).
  function parse(text) {
    const typed = String(text == null ? "" : text)
      .trim()
      .replace(/^(deal|game)\s*/i, "")
      .replace(/^(#|no\.?)\s*/i, "");
    // Plain digits, or digits grouped in thousands ("11,982", "11.982", "11 982").
    const digits = /^\d+$/.test(typed) ? typed : /^\d{1,3}([,.\s]\d{3})+$/.test(typed) ? typed.replace(/[,.\s]/g, "") : "";
    if (!digits || digits.length > 7) return null;
    const number = Number(digits);
    return number >= 1 && number <= RANGE ? number : null;
  }

  function isDealNumber(value) {
    return Number.isInteger(value) && value >= 1 && value <= 0xffffffff;
  }
  const format = (number) => "#" + number.toLocaleString("en-US");

  Solitaire.dealNumbers = { RANGE, listed, isListed, winnableList, impossible, isImpossible, listOf, choose, parse, isDealNumber, format };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
