// Loads the game's own browser scripts into Node and offers a short way to write card positions.
// Run every test with: node --test
globalThis.window = globalThis; // the preferences module asks the "window" about device settings
require("../js/core/cards.js");
require("../js/core/preferences.js");
require("../js/games/registry.js");
require("../js/games/klondike.js");
require("../js/games/cell-games.js");
require("../js/games/freecell.js");
require("../js/games/bakers.js");
require("../js/games/spider.js");
require("../js/core/hints.js");
require("../js/core/lessons.js");
require("../js/data/lessons.js");

const { cards: Cards, preferences: Preferences, lessons: Lessons, games } = globalThis.Solitaire;
const Klondike = games.klondike;
const FreeCell = games.freecell;
const Bakers = games.bakers;
const Spider = games.spider;

const RANK_LETTERS = { A: 1, J: 11, Q: 12, K: 13 };

// "10♦" -> the card's one-letter code
function code(text) {
  const suit = text.slice(-1);
  const rank = RANK_LETTERS[text.slice(0, -1)] || Number(text.slice(0, -1));
  if (!Cards.SUITS.includes(suit) || !(rank >= 1 && rank <= 13)) throw new Error("Bad card " + text);
  return Cards.encodeCard({ suit, rank });
}

const codes = (list) => (list.trim() ? list.trim().split(/\s+/).map(code).join("") : "");

// A Klondike position from readable lists, bottom card first:
//   position({ stock: "A♠ 2♠", waste: "3♥", foundations: { "♣": 4 }, tableau: ["K♠ Q♥", [2, "5♣ 9♦ 8♠"]] })
// A tableau entry is either a list of face-up cards, or [number face down, list] for a pile with hidden cards.
// Positions need not hold all 52 cards; that is only checked when a save is read.
function position({ stock = "", waste = "", foundations = {}, tableau = [] } = {}) {
  const f = Cards.SUITS.map((suit) => Array.from({ length: foundations[suit] || 0 }, (_, i) => Cards.encodeCard({ suit, rank: i + 1 })).join(""));
  const t = Array.from({ length: 7 }, (_, i) => {
    const entry = tableau[i] || "";
    const [hidden, list] = Array.isArray(entry) ? entry : [0, entry];
    return hidden + codes(list);
  });
  const state = Klondike.decode([codes(stock), codes(waste), ...f, ...t].join("|"));
  if (!state) throw new Error("Bad position");
  return state;
}

// A FreeCell position the same way, with up to four free cells and eight columns, every card face up:
//   freecellPosition({ cells: ["K♠", "", "7♦"], foundations: { "♥": 2 }, tableau: ["9♣ 8♦", "Q♥"] })
// Baker's Game is played on the same table, so its positions are written the same way.
function freecellPosition({ cells = [], foundations = {}, tableau = [] } = {}) {
  const c = Array.from({ length: 4 }, (_, i) => codes(cells[i] || ""));
  const f = Cards.SUITS.map((suit) => Array.from({ length: foundations[suit] || 0 }, (_, i) => Cards.encodeCard({ suit, rank: i + 1 })).join(""));
  const t = Array.from({ length: 8 }, (_, i) => codes(tableau[i] || ""));
  const state = FreeCell.decode([...c, ...f, ...t].join("|"));
  if (!state) throw new Error("Bad position");
  return state;
}

// A Spider position from readable lists, bottom card first. Twins are told apart in the order they appear.
//   spiderPosition({ stock: "A♠ 2♠", foundations: ["♠"], tableau: ["K♠ Q♥", [2, "5♣ 9♦ 8♠"]] })
// A foundation is the suit of the finished run it holds. A tableau entry is a list of face-up cards, or
// [number face down, list] for a pile with hidden cards. Positions need not hold all 104 cards; that is only
// checked when a save is read.
function spiderPosition({ stock = "", foundations = [], tableau = [] } = {}) {
  const copies = {};
  const card = (text, faceUp) => {
    const { suit, rank } = Cards.decodeCard(code(text), faceUp);
    const copy = (copies[suit + rank] = (copies[suit + rank] || 0) + 1) - 1;
    return { suit, rank, faceUp, copy, id: `${suit}${rank}.${copy}` };
  };
  const list = (text, faceUp) => (text.trim() ? text.trim().split(/\s+/).map((each, i) => card(each, typeof faceUp === "function" ? faceUp(i) : faceUp)) : []);
  const ranks = ["A", 2, 3, 4, 5, 6, 7, 8, 9, 10, "J", "Q", "K"];
  return {
    stock: list(stock, false),
    foundations: Array.from({ length: 8 }, (_, i) => (foundations[i] ? list(ranks.map((rank) => rank + foundations[i]).join(" "), true) : [])),
    tableau: Array.from({ length: 10 }, (_, i) => {
      const [hidden, cards] = Array.isArray(tableau[i]) ? tableau[i] : [0, tableau[i] || ""];
      return list(cards, (at) => at >= hidden);
    }),
  };
}

// The same small seeded random source the tests use for repeatable deals.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const names = (pile) => pile.map((card) => Cards.RANKS[card.rank] + card.suit).join(" ");

module.exports = { Cards, Preferences, Lessons, Klondike, FreeCell, Bakers, Spider, position, freecellPosition, spiderPosition, seeded, names, code };
