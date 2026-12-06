/*
  Behaviour-equivalence harness. It plays a seeded random walk of real player actions (taps, mouse drags,
  keys, hints, undo, pause or the menu, new deals, settings, resizes, reloads) against one copy of the game, and records
  everything a player could observe after each action: the board's HTML, the saved game, the status line,
  open dialogs, the toolbar, focus and layout sizes.

  Timers and Math.random are faked and seeded, and every choice is made from what is on screen, so two
  versions of the game that behave identically produce byte-identical traces. Run it on the code before and
  after a change and compare the two with compare.js (check.sh does all three steps).

  Usage: node tools/equivalence/run.js <gameFolder> <out.json> [scenarioNameFilter]
  Needs Playwright with Chromium (see README.md in this folder).
*/
const { chromium } = require("playwright");
const fs = require("fs");
const http = require("http");
const path = require("path");

const [appDir, outFile, filter] = process.argv.slice(2);
if (!appDir || !outFile) {
  console.error("Usage: node run.js <gameFolder> <out.json> [scenarioNameFilter]");
  process.exit(2);
}
let url;
const KEY = "heritage-klondike-save-v1"; // Klondike's saved game
const APP_KEY = "heritage-solitaire-v1"; // app-wide preferences and current game, in versions that have it
const FREECELL_KEY = "heritage-freecell-save-v1";
const FREECELL = "js/games/freecell.js";
const BAKERS_KEY = "heritage-bakers-save-v1";
const BAKERS = "js/games/bakers.js";
const SPIDER_KEY = "heritage-spider-save-v1";
const SPIDER = "js/games/spider.js";
// Kept apart from the games' saves, and recorded in every scenario: statistics, finished lessons, and where each
// list of deals has got to.
const OTHER_KEYS = ["heritage-stats-v1", "heritage-lessons-v1", "heritage-klondike-deal-order-v1", "heritage-freecell-deal-order-v1", "heritage-bakers-deal-order-v1"];

const SUITS = ["♠", "♥", "♦", "♣"];
const CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const RANK = { A: 1, J: 11, Q: 12, K: 13 };
function parse(card) {
  const suit = card.slice(-1);
  const r = card.slice(0, -1);
  return { suit, rank: RANK[r] || Number(r) };
}
const code = (c) => CODES[SUITS.indexOf(c.suit) * 13 + c.rank - 1];
const foundationCodes = (suit, n) => Array.from({ length: n }, (_, i) => code({ suit, rank: i + 1 })).join("");

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quietPrefs = (extra = {}) => ({ textSize: "normal", highContrast: false, animationSpeed: 0, soundEnabled: false, soundVolume: 35, tapMode: "auto", ...extra });

// Near-win: tap the 7♠ on the waste and everything else finishes itself.
const nearWin = [
  "",
  code(parse("7♠")),
  foundationCodes("♠", 6),
  foundationCodes("♥", 7),
  foundationCodes("♦", 7),
  foundationCodes("♣", 7),
  "0" + ["K♠", "Q♥", "J♣", "10♦", "9♠", "8♥"].map((c) => code(parse(c))).join(""),
  "0" + ["K♥", "Q♣", "J♦", "10♠", "9♥", "8♣"].map((c) => code(parse(c))).join(""),
  "0" + ["K♣", "Q♦", "J♠", "10♥", "9♣", "8♦"].map((c) => code(parse(c))).join(""),
  "0" + ["K♦", "Q♠", "J♥", "10♣", "9♦", "8♠"].map((c) => code(parse(c))).join(""),
  "0",
  "0",
  "0",
].join("|");

// FreeCell near the end: every foundation up to the 8 and the twenty cards left scrambled across the columns.
const freecellNearWin = [
  "", "", "", "",
  ...SUITS.map((suit) => foundationCodes(suit, 8)),
  ...[["K♠", "9♥", "Q♦"], ["10♣", "J♥"], ["K♥", "9♠", "Q♣"], ["10♦", "J♠"], ["K♦", "9♣", "Q♥"], ["10♠", "J♣", "9♦"], ["K♣", "10♥", "J♦"], ["Q♠"]].map(
    (column) => column.map((c) => code(parse(c))).join(""),
  ),
].join("|");

// FreeCell one decision from the end: each king sits on a queen; free the queens and the rest goes home.
const freecellFinish = [
  "", "", "", "",
  ...SUITS.map((suit) => foundationCodes(suit, 11)),
  ...[["Q♠", "K♥"], ["Q♥", "K♠"], ["Q♦", "K♣"], ["Q♣", "K♦"], [], [], [], []].map((column) => column.map((c) => code(parse(c))).join("")),
].join("|");

// A FreeCell scenario starts with FreeCell as the game being played, and records FreeCell's save.
const freecell = (prefs, save) => ({
  requires: FREECELL,
  save: null,
  storage: { [APP_KEY]: { version: 1, game: "freecell", preferences: prefs }, ...(save ? { [FREECELL_KEY]: save } : {}) },
  saveKeys: [FREECELL_KEY],
});

// The same for Baker's Game, which is played on FreeCell's table.
const bakers = (prefs, save) => ({
  requires: BAKERS,
  save: null,
  storage: { [APP_KEY]: { version: 1, game: "bakers", preferences: prefs }, ...(save ? { [BAKERS_KEY]: save } : {}) },
  saveKeys: [BAKERS_KEY],
});
// Spider in two suits, two moves from the end: six runs home, the spades' low half to join its high half (which
// finishes that run), then the heart ace. A card is its letter and which of its twins it is; a foundation holds a
// run from its ace up; a column starts with how many of its cards are face down.
const spiderFinish = (() => {
  const twins = {};
  const cards = (list) =>
    list
      .map((card) => {
        const letter = code(parse(card));
        twins[letter] = (twins[letter] || 0) + 1;
        return letter + (twins[letter] - 1);
      })
      .join("");
  const ranks = ["A", 2, 3, 4, 5, 6, 7, 8, 9, 10, "J", "Q", "K"];
  const run = (suit, from = 13, to = 1) => ranks.slice(to - 1, from).reverse().map((rank) => rank + suit);
  const home = ["♠", "♠", "♠", "♥", "♥", "♥"].map((suit) => cards(ranks.map((rank) => rank + suit)));
  const columns = [run("♠", 13, 7), run("♠", 6, 1), run("♥", 13, 2), ["A♥"], [], [], [], [], [], []].map((column) => "0" + cards(column));
  return ["", ...home, "", "", ...columns].join("|");
})();

// The same for Spider, which has a table of its own: ten columns, eight foundations, a stock that deals rows.
const spider = (prefs, save) => ({
  requires: SPIDER,
  save: null,
  storage: { [APP_KEY]: { version: 1, game: "spider", preferences: prefs }, ...(save ? { [SPIDER_KEY]: save } : {}) },
  saveKeys: [SPIDER_KEY],
});
// The games a switching scenario goes round, in order: the two older ones unless the scenario names more.
const RING = ["klondike", "freecell"];
const nextGame = (current, ring = RING) => ring[(ring.indexOf(current) + 1) % ring.length];

// How often an "extras" scenario steps out of plain play, and what it does then (see extraAction).
const LESSONS = { rate: 0.35, actions: ["lessons", "lessons", "show-me", "show-me", "show-me", "show-me", "lesson-button", "lesson-button", "lesson-button", "stats", "deal"] };
const DIALOGS = { rate: 0.3, actions: ["stats", "stats", "deal", "deal", "deal", "lesson-button"] };

// Legacy object-format save: foundations in the wrong slots, history as objects, old autoFoundation flag.
function legacySave() {
  const rng = mulberry(99);
  const deck = [];
  for (const suit of SUITS) for (let rank = 1; rank <= 13; rank++) deck.push({ suit, rank, faceUp: false, id: suit + rank });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const take = (suit, rank) => {
    const i = deck.findIndex((c) => c.suit === suit && c.rank === rank);
    const [c] = deck.splice(i, 1);
    c.faceUp = true;
    return c;
  };
  const foundations = [[take("♣", 1)], [take("♠", 1), take("♠", 2)], [], [take("♥", 1)]];
  const tableau = Array.from({ length: 7 }, () => []);
  for (let col = 0; col < 7; col++)
    for (let row = 0; row <= col; row++) {
      const c = deck.pop();
      c.faceUp = row === col;
      tableau[col].push(c);
    }
  const state = { stock: deck, waste: [], foundations, tableau };
  return { state, history: [{ state: JSON.parse(JSON.stringify(state)), moves: 0, score: 0 }], moves: 4, score: 40, seconds: 33, autoFoundation: false, drawMode: 3 };
}

// Each scenario starts from its own saved game (or none) and screen size, with its own seed.
// "loose" scenarios have animation on, which runs on the browser's real frame clock, so they ignore the
// inline z-index and transform values that animation leaves mid-flight.
// "requires" names a file the game folder must have; the scenario is skipped for versions without it.
const scenarios = [
  { name: "fresh-phone", viewport: { width: 390, height: 844 }, seed: 1, steps: 500, save: { preferences: quietPrefs(), state: "x" } },
  { name: "fresh-phone-select", viewport: { width: 390, height: 844 }, seed: 2, steps: 300, save: { preferences: quietPrefs({ tapMode: "select" }), state: "x" } },
  { name: "fresh-desktop", viewport: { width: 1280, height: 800 }, seed: 3, steps: 300, save: { preferences: quietPrefs({ textSize: "large", highContrast: true }), state: "x" } },
  { name: "fresh-landscape", viewport: { width: 844, height: 390 }, seed: 4, steps: 300, save: { preferences: quietPrefs(), state: "x" } },
  { name: "fresh-small", viewport: { width: 320, height: 568 }, seed: 5, steps: 250, save: { preferences: quietPrefs(), state: "x" } },
  { name: "draw3-phone", viewport: { width: 390, height: 844 }, seed: 6, steps: 300, save: { preferences: quietPrefs(), state: "x" }, startDraw3: true },
  { name: "draw3-desktop-select", viewport: { width: 1280, height: 800 }, seed: 7, steps: 300, save: { preferences: quietPrefs({ tapMode: "select" }), state: "x" }, startDraw3: true },
  { name: "near-win", viewport: { width: 390, height: 844 }, seed: 8, steps: 120, save: { version: 2, state: nearWin, initialDeal: nearWin, history: [], moves: 50, score: 300, seconds: 100, drawMode: 1, hintsEnabled: true, autoFinish: true, paused: false, preferences: quietPrefs() } },
  { name: "near-win-noauto", viewport: { width: 390, height: 844 }, seed: 9, steps: 120, save: { version: 2, state: nearWin, initialDeal: nearWin, history: [], moves: 50, score: 300, seconds: 100, drawMode: 1, hintsEnabled: false, autoFinish: false, paused: true, preferences: quietPrefs({ tapMode: "select" }) } },
  { name: "legacy", viewport: { width: 390, height: 844 }, seed: 10, steps: 200, save: legacySave(), loose: true },
  { name: "garbage", viewport: { width: 390, height: 844 }, seed: 11, steps: 60, raw: "{not json", loose: true },
  { name: "fresh-phone-2", viewport: { width: 390, height: 844 }, seed: 12, steps: 400, save: { preferences: quietPrefs(), state: "x" } },
  { name: "fresh-desktop-2", viewport: { width: 1280, height: 800 }, seed: 13, steps: 400, save: { preferences: quietPrefs({ tapMode: "select" }), state: "x" } },
  // Animation and sound on: also checks Math.random is consumed in the same order (sound/celebration use it).
  { name: "animated-phone", viewport: { width: 390, height: 844 }, seed: 14, steps: 200, save: null, loose: true },
  { name: "freecell-phone", viewport: { width: 390, height: 844 }, seed: 21, steps: 300, ...freecell(quietPrefs()) },
  { name: "freecell-desktop-select", viewport: { width: 1280, height: 800 }, seed: 22, steps: 250, ...freecell(quietPrefs({ tapMode: "select" })) },
  { name: "freecell-landscape", viewport: { width: 844, height: 390 }, seed: 23, steps: 200, ...freecell(quietPrefs()) },
  {
    name: "freecell-near-win",
    viewport: { width: 390, height: 844 },
    seed: 24,
    steps: 120,
    ...freecell(quietPrefs(), { version: 2, state: freecellNearWin, initialDeal: freecellNearWin, history: [], moves: 40, score: 0, seconds: 300, hintsEnabled: true, autoFinish: true, paused: false }),
  },
  {
    name: "freecell-finish",
    viewport: { width: 390, height: 844 },
    seed: 26,
    steps: 40,
    ...freecell(quietPrefs(), { version: 2, state: freecellFinish, initialDeal: freecellFinish, history: [], moves: 90, score: 0, seconds: 600, hintsEnabled: true, autoFinish: true, paused: false }),
  },
  // Starts in Klondike, switches between the games through the New game dialog, and records both saves.
  { name: "switch-games", viewport: { width: 390, height: 844 }, seed: 25, steps: 300, requires: FREECELL, games: true, save: { preferences: quietPrefs(), state: "x" }, saveKeys: [KEY, FREECELL_KEY] },
  { name: "animated-near-win", viewport: { width: 390, height: 844 }, seed: 15, steps: 80, loose: true, save: { version: 2, state: nearWin, initialDeal: nearWin, history: [], moves: 50, score: 300, seconds: 100, drawMode: 1, hintsEnabled: true, autoFinish: true, paused: false, preferences: { ...quietPrefs(), animationSpeed: 1, soundEnabled: true } } },
  // "extras" scenarios also take lessons, open Statistics, and deal by number and difficulty level (see extraAction).
  { name: "lessons-phone", viewport: { width: 390, height: 844 }, seed: 31, steps: 400, requires: FREECELL, extras: LESSONS, save: { preferences: quietPrefs(), state: "x" } },
  { name: "lessons-freecell-desktop", viewport: { width: 1280, height: 800 }, seed: 32, steps: 300, extras: LESSONS, ...freecell(quietPrefs({ tapMode: "select" })) },
  { name: "lessons-landscape-switch", viewport: { width: 844, height: 390 }, seed: 33, steps: 300, requires: FREECELL, games: true, extras: LESSONS, save: { preferences: quietPrefs(), state: "x" }, saveKeys: [KEY, FREECELL_KEY] },
  // Nothing saved: the first visit's offer of a lesson. The device asks for less motion, so the table is still.
  { name: "first-visit", viewport: { width: 390, height: 844 }, seed: 34, steps: 250, requires: FREECELL, reducedMotion: true, extras: LESSONS, save: null },
  // "opening": follow Hint to a win before the walk starts.
  { name: "near-win-stats", viewport: { width: 390, height: 844 }, seed: 35, steps: 150, opening: true, extras: DIALOGS, save: { version: 2, state: nearWin, initialDeal: nearWin, history: [], moves: 50, score: 300, seconds: 100, drawMode: 1, preferences: quietPrefs() } },
  { name: "deals-switch", viewport: { width: 1280, height: 800 }, seed: 36, steps: 250, requires: FREECELL, games: true, extras: DIALOGS, save: { preferences: quietPrefs(), state: "x" }, saveKeys: [KEY, FREECELL_KEY] },
  { name: "freecell-deals", viewport: { width: 390, height: 844 }, seed: 37, steps: 200, opening: true, extras: DIALOGS, ...freecell(quietPrefs(), { version: 2, state: freecellFinish, initialDeal: freecellFinish, history: [], moves: 60, seconds: 200 }) },
  // Baker's Game: plain play at three sizes, the end of a game, its New game dialog, and all three games in turn.
  { name: "bakers-phone", viewport: { width: 390, height: 844 }, seed: 41, steps: 300, ...bakers(quietPrefs()) },
  { name: "bakers-desktop-select", viewport: { width: 1280, height: 800 }, seed: 42, steps: 250, ...bakers(quietPrefs({ tapMode: "select" })) },
  { name: "bakers-landscape", viewport: { width: 844, height: 390 }, seed: 43, steps: 200, ...bakers(quietPrefs()) },
  { name: "bakers-finish", viewport: { width: 390, height: 844 }, seed: 44, steps: 40, ...bakers(quietPrefs(), { version: 2, state: freecellFinish, initialDeal: freecellFinish, history: [], moves: 90, seconds: 600 }) },
  { name: "bakers-deals", viewport: { width: 390, height: 844 }, seed: 45, steps: 200, opening: true, extras: DIALOGS, ...bakers(quietPrefs(), { version: 2, state: freecellFinish, initialDeal: freecellFinish, history: [], moves: 60, seconds: 200 }) },
  { name: "switch-three-games", viewport: { width: 1280, height: 800 }, seed: 46, steps: 300, requires: BAKERS, games: true, ring: ["klondike", "freecell", "bakers"], extras: DIALOGS, save: { preferences: quietPrefs(), state: "x" }, saveKeys: [KEY, FREECELL_KEY, BAKERS_KEY] },
  // Spider: plain play at three sizes, the end of a game, its New game dialog (the suits, deal numbers), and all
  // four games in turn.
  { name: "spider-phone", viewport: { width: 390, height: 844 }, seed: 51, steps: 300, ...spider(quietPrefs()) },
  { name: "spider-desktop-select", viewport: { width: 1280, height: 800 }, seed: 52, steps: 250, ...spider(quietPrefs({ tapMode: "select" })) },
  { name: "spider-landscape", viewport: { width: 844, height: 390 }, seed: 53, steps: 200, ...spider(quietPrefs()) },
  { name: "spider-finish", viewport: { width: 390, height: 844 }, seed: 54, steps: 40, ...spider(quietPrefs(), { version: 2, state: spiderFinish, initialDeal: spiderFinish, history: [], moves: 90, seconds: 600, drawMode: 2 }) },
  { name: "spider-deals", viewport: { width: 390, height: 844 }, seed: 55, steps: 200, opening: true, extras: DIALOGS, ...spider(quietPrefs(), { version: 2, state: spiderFinish, initialDeal: spiderFinish, history: [], moves: 60, seconds: 200, drawMode: 2 }) },
  { name: "switch-four-games", viewport: { width: 1280, height: 800 }, seed: 56, steps: 300, requires: SPIDER, games: true, ring: ["klondike", "freecell", "bakers", "spider"], extras: DIALOGS, save: { preferences: quietPrefs(), state: "x" }, saveKeys: [KEY, FREECELL_KEY, BAKERS_KEY, SPIDER_KEY] },
];

async function signature(page, loose, saveKeys) {
  return page.evaluate(
    ({ KEY, APP_KEY, OTHER_KEYS, loose, saveKeys }) => {
      const board = document.getElementById("board").cloneNode(true);
      if (loose) {
        board.querySelectorAll("[style]").forEach((el) => {
          el.style.removeProperty("z-index");
          el.style.removeProperty("transform");
          el.removeAttribute("data-z");
        });
        board.querySelectorAll(".shake, .dragging").forEach((el) => el.classList.remove("shake", "dragging"));
      }
      // A control disabled while it had focus loses it on the browser's own frame clock, which the faked timers
      // don't drive, so it is recorded as the body it ends up on.
      const a = document.activeElement && document.activeElement.disabled ? document.body : document.activeElement;
      const focus = a ? [a.tagName, a.id, a.className, a.dataset && JSON.stringify(a.dataset)].join("/") : "";
      const root = document.documentElement.style;
      const vars = ["--card-w", "--card-h", "--gap", "--row-gap", "--tableau-h", "--index-size", "--motion-scale"].map((v) => root.getPropertyValue(v)).join(",");
      // Preferences moved from Klondike's save to an app-wide save when the collection began; record them
      // separately, from wherever this version keeps them, so versions before and after compare.
      let prefs = null;
      const saves = saveKeys.map((key) => {
        let save = localStorage.getItem(key);
        try {
          const parsed = JSON.parse(save);
          if (key === KEY && parsed && typeof parsed === "object" && "preferences" in parsed) {
            prefs = parsed.preferences;
            delete parsed.preferences;
            save = JSON.stringify(parsed);
          }
        } catch (error) {
          // not JSON: record as it is
        }
        return save;
      });
      const save = saves.length === 1 ? saves[0] : JSON.stringify(saves);
      try {
        const app = JSON.parse(localStorage.getItem(APP_KEY));
        if (app && app.preferences) prefs = app.preferences;
      } catch (error) {
        // no app-wide save in this version
      }
      return {
        save,
        prefs: JSON.stringify(prefs),
        status: document.getElementById("status").textContent,
        dialogs: [...document.querySelectorAll("dialog[open]")].map((d) => d.id).join(","),
        // Older versions may lack an element; record null rather than fail.
        winSummary: (document.getElementById("win-summary") || {}).textContent || null,
        stuckUndo: (document.getElementById("stuck-undo") || {}).disabled ?? null,
        // The controls: a toolbar with the clock and score in older versions, one control bar since.
        toolbar: (document.querySelector(".toolbar") || document.querySelector(".controls")).innerHTML,
        // The game and deal: in the footer in older versions, on the quiet line under the table since.
        footer: (document.querySelector("footer") || document.getElementById("status-row")).textContent.replace(/\s+/g, " ").trim(),
        board: board.outerHTML,
        body: document.body.className,
        focus,
        vars,
        // Statistics, finished lessons and the deal lists' places, from versions that keep them.
        stored: JSON.stringify(OTHER_KEYS.map((key) => localStorage.getItem(key))),
        // A lesson's words and buttons under the table.
        lesson: ["lesson-panel", "lesson-meta", "lesson-text", "lesson-next", "lesson-again", "lesson-next-lesson", "lesson-leave", "welcome"]
          .map((id) => {
            const el = document.getElementById(id);
            return el ? `${el.hidden ? "-" : "+"}${el.textContent.replace(/\s+/g, " ").trim()}` : "";
          })
          .join("|"),
        // What an open dialog shows: its markup, and the values its fields hold (which the markup doesn't).
        dialogText: [...document.querySelectorAll("dialog[open]")]
          .map((d) => d.innerHTML + [...d.querySelectorAll("input, select")].map((e) => `${e.id}=${e.type === "checkbox" ? e.checked : e.value}`).join(","))
          .join("\n"),
      };
    },
    { KEY, APP_KEY, OTHER_KEYS, loose, saveKeys },
  );
}

// Hint's words for a move, and a lesson's Show me's ("Move the 5 of hearts back down onto the 6 of clubs.").
const HINT_WORDS = "^Try moving the (.+?) (to its foundation|into the empty column|to a free cell|onto the .+)\\.$";
const SHOW_ME_WORDS = "^Move the (.+?)(?: back down)? (to its foundation|into the empty column|to a free cell|onto the .+)\\.$";

// Play like a person following the hints: ask, then drag the card where the hint points, or tap the stock.
// Returns what was done, to add to the step's label.
async function followHint(page, words) {
  await page.click("#hint");
  const h = await page.evaluate((words) => {
    const status = document.getElementById("status").textContent;
    const m = new RegExp(words).exec(status);
    const els = [...document.querySelectorAll("#board .hinted")];
    const box = (el, top) => {
      const r = el.getBoundingClientRect();
      return top ? { x: r.left + Math.min(10, r.width / 2), y: r.top + Math.min(7, r.height / 2) } : { x: r.left + r.width / 2, y: r.top + Math.min(20, r.height / 2) };
    };
    if (!m) return { stock: els.some((el) => el.id === "stock") };
    const name = m[1].charAt(0).toUpperCase() + m[1].slice(1);
    const source = els.find((el) => el.getAttribute("aria-label") === name);
    const target = els.find((el) => el !== source);
    return source && target ? { from: box(source, true), to: box(target, false) } : {};
  }, words);
  if (h.stock) {
    const p = await centre(page, "#stock");
    await page.mouse.click(p.x, p.y);
    return ":stock";
  }
  if (h.from) {
    await page.mouse.move(h.from.x, h.from.y);
    await page.mouse.down();
    await page.mouse.move(h.from.x + 3, h.from.y + 3);
    await page.mouse.move(h.to.x, h.to.y, { steps: 4 });
    await page.mouse.up();
    return ":drag";
  }
  return "";
}

// One step out of plain play, for "extras" scenarios: the lessons, Statistics, and the New game dialog's deal
// numbers, difficulty levels and options. Dialogs opened here are closed again before the step ends.
// Put the other game on the table. Older versions choose it in the New game dialog, then deal it or continue its
// saved game; later ones choose it from the Games list (reached from the same dialog), which continues a game in
// progress, and "fresh" then deals new cards in it. Expects the New game dialog open; returns the game chosen.
async function chooseOtherGame(page, fresh, ring) {
  if (await page.$("#game-choice")) {
    const other = (await page.$eval("#game-choice", (e) => e.value)) === "klondike" ? "freecell" : "klondike";
    await page.selectOption("#game-choice", other);
    const resume = !fresh && (await page.isVisible("#restart-deal"));
    await page.click(resume ? "#restart-deal" : "#start-new-game");
    return other + (resume ? ":continue" : ":new");
  }
  const other = nextGame(await page.evaluate(() => document.documentElement.dataset.game), ring);
  await page.click("#other-game");
  const resume = !fresh && (await page.isVisible(`.game-item[data-game="${other}"] .game-item-status`));
  await page.click(`.game-item[data-game="${other}"]`);
  if (!resume) {
    await page.click("#new-game");
    await page.click("#start-new-game");
  }
  return other + (resume ? ":continue" : ":new");
}

async function extraAction(page, sc, rng, pick, record, step) {
  const pickVisible = async (selectors) => {
    const shown = [];
    for (const s of selectors) if (await page.isVisible(s)) shown.push(s);
    return shown.length ? pick(shown) : null;
  };
  const action = pick(sc.extras.actions);
  if (action === "show-me") {
    // In a lesson, Hint is Show me: play the move it lights, so lessons get past their first steps.
    const ready = await page.evaluate(() => document.body.classList.contains("in-lesson") && !document.getElementById("hint").disabled);
    return ready ? "show-me" + (await followHint(page, SHOW_ME_WORDS)) : "show-me:none";
  }
  if (action === "lessons") {
    await page.click("#open-menu");
    await page.click("#open-lessons");
    await record(step + ":lessons:list");
    const count = await page.$$eval("#lessons-list .lesson-item", (items) => items.length);
    if (!count || rng() < 0.15) {
      await page.click("#close-lessons");
      return "lessons:close";
    }
    const i = Math.floor(rng() * count);
    await page.click(`#lessons-list .lesson-item >> nth=${i}`);
    return "lessons:start:" + i;
  }
  if (action === "lesson-button") {
    const button = await pickVisible(["#lesson-next", "#lesson-again", "#lesson-next-lesson", "#lesson-leave", "#welcome-lesson", "#loss-back"]);
    if (!button) return "lesson-button:none";
    await page.click(button);
    return "lesson-button:" + button.slice(1);
  }
  if (action === "stats") {
    await page.click("#open-menu");
    await page.click("#open-stats");
    await record(step + ":stats:open");
    const erase = Math.floor(rng() * 3); // close, arm erasing and close, or erase
    for (let i = 0; i < erase; i++) await page.click("#erase-stats");
    if (erase) await record(step + ":stats:erase" + erase);
    await page.click("#close-stats");
    return "stats:" + erase;
  }
  // "deal": the New game dialog, its options and a typed deal number. In a lesson, New game is Leave.
  await page.click("#new-game");
  if (!(await page.isVisible("#new-game-dialog"))) return "deal:leave-lesson";
  if (sc.games && rng() < 0.4) {
    if (await page.$("#game-choice")) {
      const other = (await page.$eval("#game-choice", (e) => e.value)) === "klondike" ? "freecell" : "klondike";
      await page.selectOption("#game-choice", other);
    } else {
      // Later versions: the other game from the Games list, then its New game dialog.
      const other = nextGame(await page.evaluate(() => document.documentElement.dataset.game), sc.ring);
      await page.click("#other-game");
      await page.click(`.game-item[data-game="${other}"]`);
      await page.clock.runFor(2500);
      await page.click("#new-game");
    }
  }
  if ((await page.isVisible("#deal-level")) && rng() < 0.6) await page.selectOption("#deal-level", pick(["any", "easy", "medium", "hard", "expert"]));
  // The game's own modes: Draw One or Three in Klondike, the suits in Spider.
  if ((await page.isVisible("#draw-mode")) && rng() < 0.4) await page.selectOption("#draw-mode", pick(await modeOptions(page)));
  if ((await page.isVisible("#winnable-only")) && rng() < 0.3) await page.click("#winnable-only");
  const typed = pick(["", "", "617", "11982", "1", "5171", "6.5", "abc", "1000001", "1,000,000", " 42 ", "0", String(1 + Math.floor(rng() * 1000000))]);
  await page.fill("#deal-number", typed);
  await record(step + ":deal:dialog:" + JSON.stringify(typed));
  const finish = pick(["enter", "start", "start", "restart", "cancel"]);
  if (finish === "enter") await page.press("#deal-number", "Enter");
  else if (finish === "start" && !(await page.$eval("#start-new-game", (e) => e.disabled))) await page.click("#start-new-game");
  else if (finish === "restart" && (await page.isVisible("#restart-deal"))) await page.click("#restart-deal");
  if (await page.isVisible("#new-game-dialog")) {
    await page.click("#cancel-new-game");
    return "deal:" + finish + ":cancelled";
  }
  return "deal:" + finish;
}

// The modes the New game dialog offers for the game on the table ("1" and "3" in Klondike).
const modeOptions = (page) => page.$$eval("#draw-mode option", (options) => options.map((option) => option.value));

async function centre(page, selector, index = 0, offset) {
  return page.evaluate(
    ({ selector, index, offset }) => {
      const el = document.querySelectorAll(selector)[index];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return offset ? { x: r.left + Math.min(offset.x, r.width / 2), y: r.top + Math.min(offset.y, r.height / 2) } : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    { selector, index, offset },
  );
}

// Web Animations run on the browser's own frame clock, not the faked timers, so wait for them to finish.
async function settle(page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
}

async function runScenario(browser, sc) {
  const value = sc.raw != null ? sc.raw : sc.save ? JSON.stringify(sc.save) : null;
  const origin = new URL(url).origin;
  const entries = [...(value == null ? [] : [{ name: KEY, value }]), ...Object.entries(sc.storage || {}).map(([name, v]) => ({ name, value: JSON.stringify(v) }))];
  const context = await browser.newContext({
    viewport: sc.viewport,
    ...(sc.reducedMotion ? { reducedMotion: "reduce" } : {}),
    storageState: { cookies: [], origins: entries.length ? [{ origin, localStorage: entries }] : [] },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e && e.message)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/fonts\.googleapis|fonts\.gstatic|ERR_|net::/.test(m.text())) errors.push("console: " + m.text());
  });
  await page.addInitScript(
    ({ seed }) => {
      window.__resizes = 0;
      window.addEventListener("resize", () => window.__resizes++);
      // Seeded Math.random for the page (deck shuffles, sound, celebration).
      let a = seed >>> 0;
      Math.random = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    { seed: sc.seed * 7919 },
  );
  // Web fonts can't load in the sandbox; fail them at once so a late relayout can't move cards mid-click.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(2500);
  if (sc.loose) await settle(page);
  const rng = mulberry(sc.seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const trace = [];
  const record = async (label) => trace.push({ label, ...(await signature(page, sc.loose, sc.saveKeys || [KEY])), errors: errors.splice(0) });
  await record("load");

  if (sc.startDraw3) {
    await page.click("#new-game");
    await page.selectOption("#draw-mode", "3");
    await page.click("#start-new-game");
    await page.clock.runFor(2500);
    await record("draw3");
  }

  // Follow Hint until the game is won (a few moves at most from these positions), so the walk starts with a win.
  for (let i = 0; sc.opening && i < 8 && !(await page.isVisible("#win-dialog")); i++) {
    const how = await followHint(page, HINT_WORDS);
    await page.clock.runFor(2500);
    if (sc.loose) await settle(page);
    await record("opening:" + i + ":follow-hint" + how);
  }

  const sizes = [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }, { width: 360, height: 640 }, { width: 768, height: 1024 }];

  for (let step = 0; step < sc.steps; step++) {
    const info = await page.evaluate(() => ({
      dialogs: [...document.querySelectorAll("dialog[open]")].map((d) => d.id),
      cards: document.querySelectorAll("#board .card[data-card]:not(.inert)").length,
      allCards: document.querySelectorAll("#board .card").length,
      columns: document.querySelectorAll("#board .column").length,
      hinted: document.querySelectorAll("#board .hinted").length,
      focusables: document.querySelectorAll('#board [tabindex="0"]').length,
      cells: document.querySelectorAll("#board .cell").length,
    }));
    let label;
    if (info.dialogs.includes("stuck-dialog")) {
      const b = pick(["stuck-undo", "stuck-restart", "stuck-new", "stuck-close", "stuck-undo", ...(sc.extras ? ["stuck-lesson"] : [])]);
      label = "stuck:" + b;
      if ((await page.$eval("#" + b, (el) => el.disabled)) || !(await page.isVisible("#" + b))) await page.click("#stuck-close");
      else await page.click("#" + b);
    } else if (info.dialogs.includes("win-dialog")) {
      label = "win:play-again";
      await page.click("#play-again");
    } else if (info.dialogs.length) {
      // Another dialog left open, say the menu opened by Enter on its button after focus couldn't move to a
      // lesson's faded (inert) column. Plain play never leaves one open.
      label = "escape:" + info.dialogs.join(",");
      await page.keyboard.press("Escape");
    } else if (sc.extras && rng() < sc.extras.rate) {
      label = await extraAction(page, sc, rng, pick, record, step);
    } else {
      const r = rng() * 100;
      const hintsOn = await page.$eval("#hint", (el) => !el.disabled && !el.hidden); // disabled in older versions, hidden since
      if (r < 30 && hintsOn) {
        label = "follow-hint" + (await followHint(page, HINT_WORDS));
      } else if (r < 52 && info.cards) {
        const i = Math.floor(rng() * info.cards);
        const p = await centre(page, "#board .card[data-card]:not(.inert)", i, { x: 10, y: 7 });
        label = "tap-card:" + i;
        await page.mouse.click(p.x, p.y);
      } else if (r < 54) {
        if (info.hinted) {
          const p = await centre(page, "#board .hinted", 0, { x: 10, y: 7 });
          label = "tap-hinted";
          await page.mouse.click(p.x, p.y);
        } else {
          label = "hint";
          await page.click("#hint", { force: true, trial: false }).catch(() => {});
        }
      } else if (r < 66 && info.cells) {
        const i = Math.floor(rng() * info.cells);
        label = "cell:" + i;
        const p = await centre(page, "#board .cell", i);
        await page.mouse.click(p.x, p.y);
      } else if (r < 66) {
        label = "stock";
        const p = await centre(page, "#stock");
        await page.mouse.click(p.x, p.y);
      } else if (r < 69) {
        const i = Math.floor(rng() * info.columns);
        label = "column-dispatch:" + i;
        await page.evaluate((i) => document.querySelectorAll("#board .column")[i].click(), i);
      } else if (r < 72) {
        const i = Math.floor(rng() * 4);
        label = "foundation:" + i;
        const p = await centre(page, "#board .foundation", i);
        await page.mouse.click(p.x, p.y);
      } else if (r < 79 && info.cards) {
        const i = Math.floor(rng() * info.cards);
        const from = await centre(page, "#board .card[data-card]:not(.inert)", i, { x: 10, y: 7 });
        const toCell = info.cells > 0 && rng() < 0.2;
        const toFoundation = !toCell && rng() < 0.25;
        const j = toCell ? Math.floor(rng() * info.cells) : toFoundation ? Math.floor(rng() * 4) : Math.floor(rng() * info.columns);
        const to = toCell
          ? await centre(page, "#board .cell", j)
          : toFoundation
          ? await centre(page, "#board .foundation", j)
          : await page.evaluate((j) => {
              const col = document.querySelectorAll("#board .column")[j];
              const last = col.querySelector(".card:last-child") || col;
              const r = last.getBoundingClientRect();
              return { x: r.left + r.width / 2, y: r.top + Math.min(20, r.height / 2) };
            }, j);
        const jitter = (rng() - 0.5) * 30;
        label = `drag:${i}->${toCell ? "cell" : toFoundation ? "f" : "c"}${j}`;
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(from.x + 3, from.y + 3);
        await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 });
        await page.mouse.move(to.x + jitter, to.y + jitter, { steps: 3 });
        await page.mouse.up();
      } else if (r < 84) {
        label = "undo";
        await page.click("#undo", { timeout: 200 }).catch(() => {});
      } else if (r < 89 && info.focusables) {
        const i = Math.floor(rng() * info.focusables);
        const key = pick(["Enter", "Enter", " ", "Escape"]);
        label = `key:${i}:${key}`;
        await page.evaluate((i) => document.querySelectorAll('#board [tabindex="0"]')[i].focus(), i);
        await page.keyboard.press(key === " " ? "Space" : key);
      } else if (r < 90) {
        // Older versions have a Pause button; since, the same slot opens the menu and closes it again.
        if (await page.$("#pause")) {
          label = "pause";
          await page.click("#pause");
        } else {
          label = "menu";
          await page.click("#open-menu");
          await page.keyboard.press("Escape");
        }
      } else if (r < 92 && (await page.evaluate(() => document.body.classList.contains("in-lesson")))) {
        // During a lesson the same button leaves it (only "extras" scenarios take lessons).
        label = "newgame:leave-lesson";
        await page.click("#new-game");
      } else if (r < 92) {
        const choice = pick(["start", "restart", "cancel", "start3", "start-nohints", "start-noauto", ...(sc.games ? ["switch", "switch", "switch-continue"] : [])]);
        label = "newgame:" + choice;
        await page.click("#new-game");
        if (choice.startsWith("switch")) {
          const chosen = await chooseOtherGame(page, choice !== "switch-continue", sc.ring);
          await page.clock.runFor(2500);
          if (sc.loose) await settle(page);
          await record(step + ":" + label + ":" + chosen);
          continue;
        }
        // A mode is only offered for games that have them: the last of them (Draw Three) or the first.
        if (choice === "start3" && (await page.isVisible("#draw-mode"))) {
          const modes = await modeOptions(page);
          await page.selectOption("#draw-mode", rng() < 0.5 ? modes[modes.length - 1] : modes[0]);
        }
        // Older versions set hints and automatic moves per game here; since, they are in Settings.
        if (choice === "start-nohints" && (await page.isVisible("#hints-enabled"))) await page.uncheck("#hints-enabled");
        if (choice === "start-noauto" && (await page.isVisible("#auto-finish"))) await page.uncheck("#auto-finish");
        await page.click(choice === "restart" ? "#restart-deal" : choice === "cancel" ? "#cancel-new-game" : "#start-new-game");
      } else if (r < 94) {
        const choice = pick(["tap", "text", "contrast", "cancel", "anim", "hints", "auto"]);
        label = "settings:" + choice;
        // Settings is in the menu in later versions.
        if (!(await page.isVisible("#open-settings"))) await page.click("#open-menu");
        await page.click("#open-settings");
        if (choice === "hints" && (await page.isVisible("#hints-enabled"))) await page.click("#hints-enabled");
        if (choice === "auto" && (await page.isVisible("#auto-finish"))) await page.click("#auto-finish");
        if (choice === "tap") await page.selectOption("#tap-mode", (await page.$eval("#tap-mode", (e) => e.value)) === "auto" ? "select" : "auto");
        if (choice === "text") await page.selectOption("#text-size", (await page.$eval("#text-size", (e) => e.value)) === "normal" ? "large" : "normal");
        if (choice === "contrast") await page.click("#high-contrast");
        if (choice === "anim" && sc.loose) await page.selectOption("#animation-speed", pick(["0", "1", "1.5"]));
        // Later versions apply each change as it's made, and close with Done (or Escape, which keeps them too).
        if (await page.$("#close-settings")) {
          if (choice === "cancel") await page.keyboard.press("Escape");
          else await page.click("#close-settings");
        } else await page.click(choice === "cancel" ? "#cancel-settings" : "#save-settings");
      } else if (r < 96.5) {
        const size = pick(sizes);
        label = `resize:${size.width}x${size.height}`;
        const before = page.viewportSize();
        const seen = await page.evaluate(() => window.__resizes);
        await page.setViewportSize(size);
        // The resize event arrives on the browser's frame clock; wait for it before advancing the fake timers.
        if (before.width !== size.width || before.height !== size.height) {
          for (let tries = 0; tries < 200 && (await page.evaluate(() => window.__resizes)) === seen; tries++) await new Promise((r) => setTimeout(r, 5));
        }
      } else if (r < 98) {
        label = "reload";
        await page.reload();
        await page.evaluate(() => document.fonts.ready);
      } else {
        label = "tap-empty-table";
        const box = await page.evaluate(() => {
          const r = document.getElementById("board-wrap").getBoundingClientRect();
          return { x: r.right - 3, y: r.bottom - 3 };
        });
        await page.mouse.click(box.x, box.y);
      }
    }
    // Long enough for the "no moves left" check, short enough that a hint is still showing next step.
    await page.clock.runFor(1200);
    if (sc.loose) await settle(page);
    if (process.env.TRACE) console.log(sc.name, step, label);
    await record(step + ":" + label);
  }
  await context.close();
  return trace;
}

(async () => {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const root = path.resolve(appDir);
  const server = http.createServer((req, res) => {
    const requested = decodeURIComponent(req.url.split("?")[0]);
    const file = path.join(root, requested === "/" ? "index.html" : requested);
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": (types[path.extname(file)] || "application/octet-stream") + "; charset=utf-8" });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch();
  const chosen = scenarios.filter((s) => (!filter || s.name.includes(filter)) && (!s.requires || fs.existsSync(path.join(root, s.requires))));
  const results = {};
  console.log(`Playing ${chosen.length} scenarios against ${root}`);
  // Run a few scenarios at once; each has its own isolated browser context.
  const queue = [...chosen];
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const sc = queue.shift();
      const t0 = Date.now();
      results[sc.name] = await runScenario(browser, sc);
      const errs = results[sc.name].flatMap((s) => s.errors);
      console.log(`${sc.name}: ${results[sc.name].length} steps in ${((Date.now() - t0) / 1000).toFixed(1)}s, ${errs.length} page errors`);
    }
  });
  await Promise.all(workers);
  await browser.close();
  server.close();
  fs.writeFileSync(outFile, JSON.stringify(results));
})();
