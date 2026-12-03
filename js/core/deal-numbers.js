/*
  Deal numbers. Every deal has one: number N is the deck shuffled with Solitaire.cards.seededRandom(N), so a
  deal can be replayed or shared. Some games also ship lists of numbers checked winnable ahead of time
  (js/data/<game>-deals.js, written by tools/deals/solve.js), stored as bitsets: bit i of the base64 string,
  least significant bit first, is deal number first + i.
*/
(function (Solitaire) {
  "use strict";

  const RANGE = 1000000; // numbers for deals not taken from a winnable list
  const cache = new Map();

  function decodeBase64(text) {
    const binary = typeof atob === "function" ? atob(text) : Buffer.from(text, "base64").toString("binary");
    return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  }

  // The checked-winnable deal numbers for a game and draw mode (empty when the game has no list).
  function winnable(gameId, drawCount = 1) {
    const key = gameId + ":" + drawCount;
    if (cache.has(key)) return cache.get(key);
    const entry = Solitaire.deals && Solitaire.deals[gameId] && Solitaire.deals[gameId]["draw" + drawCount];
    let numbers = [];
    try {
      if (entry && typeof entry.winnable === "string" && Number.isInteger(entry.first)) {
        const bytes = decodeBase64(entry.winnable);
        for (let i = 0; i < bytes.length * 8; i++) if (bytes[i >> 3] & (1 << (i & 7))) numbers.push(entry.first + i);
      }
    } catch (error) {
      numbers = []; // a damaged list offers nothing rather than wrong claims
    }
    cache.set(key, numbers);
    return numbers;
  }

  // Binary search: the lists are in increasing order.
  function isWinnable(gameId, drawCount, number) {
    const numbers = winnable(gameId, drawCount);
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

  // A short fingerprint of a list, so an order made for one list is never followed on a regenerated one.
  function fingerprint(gameId, drawCount) {
    const entry = Solitaire.deals && Solitaire.deals[gameId] && Solitaire.deals[gameId]["draw" + drawCount];
    if (!entry) return "";
    const text = entry.first + ":" + entry.winnable;
    let hash = 0x811c9dc5; // FNV-1a
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return hash.toString(16);
  }

  // The list's positions in a shuffled order fixed by the seed (the last one made is kept).
  let lastOrder = { key: "", order: [] };
  function orderFor(gameId, drawCount, seed) {
    const key = gameId + ":" + drawCount + ":" + seed;
    if (lastOrder.key !== key) {
      const random = Solitaire.cards.seededRandom(seed);
      const order = Array.from({ length: winnable(gameId, drawCount).length }, (_, i) => i);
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

  // The next deal to play. With winnableOnly and a list for the game, it works through the list in a shuffled
  // order, so no listed deal comes round twice until every one has been dealt; `order` is where that order
  // stands ({ list, seed, next }, kept by the caller; anything else starts a new one). Otherwise any number.
  // Returns { number, order }, the order moved on by one (or unchanged when no list was used).
  function choose(gameId, drawCount, winnableOnly, order = null, random = Math.random) {
    const numbers = winnableOnly ? winnable(gameId, drawCount) : [];
    if (!numbers.length) return { number: 1 + Math.floor(random() * RANGE), order };
    const list = fingerprint(gameId, drawCount);
    let current = isOrder(order) && order.list === list && order.next < numbers.length ? order : null;
    if (!current) current = { list, seed: 1 + Math.floor(random() * 0xfffffffe), next: 0 };
    const number = numbers[orderFor(gameId, drawCount, current.seed)[current.next]];
    return { number, order: { list, seed: current.seed, next: current.next + 1 } };
  }

  const isDealNumber = (value) => Number.isInteger(value) && value >= 1 && value <= 0xffffffff;
  const format = (number) => "#" + number.toLocaleString("en-US");

  Solitaire.dealNumbers = { winnable, isWinnable, choose, isDealNumber, format };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
