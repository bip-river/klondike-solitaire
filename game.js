/*
  Klondike Solitaire: game state, rules, layout, input, animation, local saves and sound.
  A plain script with no build step, so index.html still works when opened directly from disk.
*/
(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants and small helpers
  // ---------------------------------------------------------------------------

  const SUITS = ["♠", "♥", "♦", "♣"];
  const SUIT_NAMES = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
  const RED = new Set(["♥", "♦"]);
  const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const RANK_NAMES = ["", "ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "jack", "queen", "king"];
  // U+FE0E asks for the plain-text form of a suit symbol, so phones don't swap in a colour emoji.
  const TEXT_STYLE = "︎";
  const STORAGE_KEY = "heritage-klondike-save-v1";
  const SAVE_VERSION = 2;
  // One letter per card (♠A..♠K, ♥A..♥K, ♦A..♦K, ♣A..♣K) keeps saved undo history small.
  const CARD_CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const SIDE_LAYOUT_QUERY = "(orientation: landscape) and (max-height: 520px)";

  const $ = (id) => document.getElementById(id);
  const board = $("board");
  const boardWrap = $("board-wrap");
  const topOf = (pile) => pile[pile.length - 1];
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const mediaMatches = (query) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const cardColor = (card) => (RED.has(card.suit) ? "red" : "black");
  const suitText = (suit) => suit + TEXT_STYLE;
  const cardName = (card) => `${RANK_NAMES[card.rank]} of ${SUIT_NAMES[card.suit]}`;
  const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const isCount = (value) => value !== null && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------

  let state;
  let history = []; // snapshots taken before each move: { state: encoded string, moves, score }
  let initialDeal = ""; // encoded opening deal, used by "Restart this deal"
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
  let preferences = defaultPreferences();
  let audioContext = null;
  let drag = null;
  let suppressClick = false;
  let autoCompleting = false;
  let storageWarningShown = false;
  let layout = { cardW: 44, cardH: 63, indexSize: 13, stackRoom: Infinity };
  const revealed = new Set(); // ids of cards turned face up by the latest move, animated with a flip
  let winTimer = null;
  let stuckTimer = null;
  let stuckShownFor = ""; // the board the "no moves left" notice was last shown for
  let stuckDismissed = false; // "Keep looking" silences the dialog until an undo or a new deal

  function defaultPreferences() {
    return {
      textSize: "normal",
      highContrast: mediaMatches("(prefers-contrast: more)"),
      animationSpeed: mediaMatches("(prefers-reduced-motion: reduce)") ? 0 : 1,
      soundEnabled: true,
      soundVolume: 35,
      tapMode: "auto",
    };
  }

  function makeDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) deck.push({ suit, rank, faceUp: false, id: suit + rank });
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function freshState() {
    const deck = makeDeck();
    const tableau = Array.from({ length: 7 }, () => []);
    for (let col = 0; col < 7; col++) {
      for (let row = 0; row <= col; row++) {
        const card = deck.pop();
        card.faceUp = row === col;
        tableau[col].push(card);
      }
    }
    return { stock: deck, waste: [], foundations: [[], [], [], []], tableau };
  }

  // ---------------------------------------------------------------------------
  // Rules
  // ---------------------------------------------------------------------------

  // Each foundation belongs to one suit, in SUITS order, so any foundation tap or drop can find the right pile.
  const foundationIndex = (card) => SUITS.indexOf(card.suit);
  const canPlaceOnFoundation = (card) => state.foundations[foundationIndex(card)].length === card.rank - 1;
  const isWon = () => state.foundations.every((pile) => pile.length === 13);

  function canPlaceOnTableau(card, pile) {
    if (!pile.length) return card.rank === 13;
    const top = topOf(pile);
    return top.faceUp && top.rank === card.rank + 1 && cardColor(top) !== cardColor(card);
  }

  function getPile(location) {
    if (location === "waste") return state.waste;
    if (location.startsWith("tableau")) return state.tableau[Number(location.slice(7))] || null;
    if (location.startsWith("foundation")) return state.foundations[Number(location.slice(10))] || null;
    return null;
  }

  function getRun(source) {
    const pile = getPile(source.location);
    return pile ? pile.slice(source.index) : [];
  }

  const sameSource = (a, b) => !!a && !!b && a.location === b.location && a.index === b.index;

  function validSource(source) {
    if (!source || typeof source.location !== "string" || !Number.isInteger(source.index)) return false;
    const pile = getPile(source.location);
    if (!pile || source.index < 0 || source.index >= pile.length) return false;
    if (source.location === "waste" && source.index !== pile.length - 1) return false;
    if (source.location.startsWith("foundation") && source.index !== pile.length - 1) return false;
    if (source.location.startsWith("tableau")) {
      for (let i = source.index; i < pile.length; i++) {
        if (!pile[i].faceUp) return false;
        if (i > source.index && (pile[i - 1].rank !== pile[i].rank + 1 || cardColor(pile[i - 1]) === cardColor(pile[i]))) return false;
      }
    }
    return true;
  }

  function canMoveTo(source, col) {
    if (paused || !Number.isInteger(col) || col < 0 || col >= state.tableau.length || !validSource(source)) return false;
    if (source.location === "tableau" + col) return false;
    const run = getRun(source);
    return run.length > 0 && canPlaceOnTableau(run[0], state.tableau[col]);
  }

  function removeSource(source) {
    const pile = getPile(source.location);
    const removed = pile.splice(source.index);
    if (source.location.startsWith("tableau") && pile.length && !topOf(pile).faceUp) {
      topOf(pile).faceUp = true;
      revealed.add(topOf(pile).id);
      score += 5;
    }
    return removed;
  }

  // ---------------------------------------------------------------------------
  // Saving and restoring
  // ---------------------------------------------------------------------------

  function encodeCard(card) {
    return CARD_CODES[foundationIndex(card) * 13 + card.rank - 1];
  }

  function decodeCard(code, faceUp) {
    const n = CARD_CODES.indexOf(code);
    if (n < 0) throw new Error("Unknown card code");
    const suit = SUITS[Math.floor(n / 13)];
    const rank = (n % 13) + 1;
    return { suit, rank, faceUp, id: suit + rank };
  }

  // "stock|waste|f♠|f♥|f♦|f♣|t1|…|t7", where each tableau pile starts with its count of face-down cards.
  function encodeState(source) {
    const plain = [source.stock, source.waste, ...source.foundations].map((pile) => pile.map(encodeCard).join(""));
    const tableau = source.tableau.map((pile) => pile.filter((card) => !card.faceUp).length + pile.map(encodeCard).join(""));
    return plain.concat(tableau).join("|");
  }

  function decodeState(text) {
    if (typeof text !== "string") return null;
    const parts = text.split("|");
    if (parts.length !== 13) return null;
    try {
      const cards = (codes, faceUp) => [...codes].map((code) => decodeCard(code, faceUp));
      const tableau = parts.slice(6).map((part) => {
        const match = /^(\d+)([A-Za-z]*)$/.exec(part);
        if (!match) throw new Error("Malformed tableau pile");
        const hidden = Number(match[1]);
        return [...match[2]].map((code, i) => decodeCard(code, i >= hidden));
      });
      return {
        stock: cards(parts[0], false),
        waste: cards(parts[1], true),
        foundations: parts.slice(2, 6).map((codes) => cards(codes, true)),
        tableau,
      };
    } catch (error) {
      return null;
    }
  }

  function validGameState(candidate) {
    if (!candidate || typeof candidate !== "object") return false;
    if (!Array.isArray(candidate.stock) || !Array.isArray(candidate.waste)) return false;
    if (!Array.isArray(candidate.foundations) || candidate.foundations.length !== 4 || !candidate.foundations.every(Array.isArray)) return false;
    if (!Array.isArray(candidate.tableau) || candidate.tableau.length !== 7 || !candidate.tableau.every(Array.isArray)) return false;
    const cards = [...candidate.stock, ...candidate.waste, ...candidate.foundations.flat(), ...candidate.tableau.flat()];
    if (cards.length !== 52) return false;
    const seen = new Set();
    for (const card of cards) {
      if (!card || !SUITS.includes(card.suit) || !Number.isInteger(card.rank) || card.rank < 1 || card.rank > 13) return false;
      if (typeof card.faceUp !== "boolean" || card.id !== card.suit + card.rank || seen.has(card.id)) return false;
      seen.add(card.id);
    }
    if (candidate.stock.some((card) => card.faceUp) || candidate.waste.some((card) => !card.faceUp)) return false;
    for (const pile of candidate.foundations) {
      for (let i = 0; i < pile.length; i++) {
        if (!pile[i].faceUp || pile[i].rank !== i + 1 || pile[i].suit !== pile[0].suit) return false;
      }
    }
    for (const pile of candidate.tableau) {
      let faceUpStarted = false;
      for (let i = 0; i < pile.length; i++) {
        const card = pile[i];
        if (card.faceUp) faceUpStarted = true;
        else if (faceUpStarted) return false;
        const below = pile[i - 1];
        if (below && below.faceUp && card.faceUp && (below.rank !== card.rank + 1 || cardColor(below) === cardColor(card))) return false;
      }
    }
    return true;
  }

  // Older saves could put any suit in any foundation; reorder them to match the suit labels.
  function normalizeFoundations(candidate) {
    candidate.foundations = SUITS.map((suit) => candidate.foundations.find((pile) => pile.length && pile[0].suit === suit) || []);
    return candidate;
  }

  // Accepts both the compact string format and the object format written by earlier versions.
  function readState(raw) {
    const candidate = typeof raw === "string" ? decodeState(raw) : raw;
    return validGameState(candidate) ? normalizeFoundations(candidate) : null;
  }

  function readHistoryEntry(entry) {
    const [raw, entryMoves, entryScore] = Array.isArray(entry) ? entry : [entry && entry.state, entry && entry.moves, entry && entry.score];
    const snapshotState = readState(raw);
    if (!snapshotState || !isCount(entryMoves) || !Number.isFinite(Number(entryScore))) return null;
    return { state: encodeState(snapshotState), moves: Number(entryMoves), score: Number(entryScore) };
  }

  function sanitizePreferences(prefs, legacyAutoFoundation) {
    const defaults = defaultPreferences();
    // Players who switched off the old double-tap "automatic foundation moves" keep the deliberate tap mode.
    const legacyTapMode = legacyAutoFoundation === false ? "select" : "auto";
    if (!prefs || typeof prefs !== "object") return { ...defaults, tapMode: legacyTapMode };
    const speed = Number(prefs.animationSpeed);
    const volume = Number(prefs.soundVolume);
    return {
      textSize: prefs.textSize === "large" ? "large" : "normal",
      highContrast: typeof prefs.highContrast === "boolean" ? prefs.highContrast : defaults.highContrast,
      animationSpeed: prefs.animationSpeed != null && [0, 1, 1.5].includes(speed) ? speed : defaults.animationSpeed,
      soundEnabled: prefs.soundEnabled !== false,
      soundVolume: prefs.soundVolume != null && Number.isFinite(volume) ? clamp(volume, 0, 100) : defaults.soundVolume,
      tapMode: prefs.tapMode === "auto" || prefs.tapMode === "select" ? prefs.tapMode : legacyTapMode,
    };
  }

  function saveGame() {
    if (!state) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: SAVE_VERSION,
          state: encodeState(state),
          initialDeal,
          history: history.map((entry) => [entry.state, entry.moves, entry.score]),
          moves,
          score,
          seconds,
          drawMode,
          hintsEnabled,
          autoFinish,
          paused,
          preferences,
        }),
      );
      storageWarningShown = false;
    } catch (error) {
      if (!storageWarningShown) {
        storageWarningShown = true;
        setTimeout(() => setStatus("Browser storage is unavailable, so this game may not be saved."), 0);
      }
    }
  }

  function restoreGame() {
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    } catch (error) {
      return false;
    }
    if (!saved || typeof saved !== "object") return false;
    preferences = sanitizePreferences(saved.preferences, saved.autoFoundation);
    const restoredState = readState(saved.state);
    if (!restoredState) return false;
    state = restoredState;
    history = (Array.isArray(saved.history) ? saved.history : []).map(readHistoryEntry).filter(Boolean);
    const deal = readState(saved.initialDeal);
    // Earlier versions kept every snapshot, so the oldest one is the opening deal.
    initialDeal = deal ? encodeState(deal) : history.length ? history[0].state : encodeState(state);
    moves = isCount(saved.moves) ? Number(saved.moves) : 0;
    score = Number.isFinite(Number(saved.score)) ? Number(saved.score) : 0;
    seconds = isCount(saved.seconds) ? Math.floor(Number(saved.seconds)) : 0;
    drawMode = saved.drawMode === 3 ? 3 : 1;
    hintsEnabled = saved.hintsEnabled !== false;
    autoFinish = saved.autoFinish !== false;
    paused = saved.paused === true;
    return true;
  }

  function snapshot() {
    history.push({ state: encodeState(state), moves, score });
  }

  // ---------------------------------------------------------------------------
  // Sound
  // ---------------------------------------------------------------------------

  // Every sound is synthesized here (no audio files): soft filtered noise for paper and felt,
  // and gentle sine/triangle tones for chimes. A compressor keeps overlapping sounds smooth.
  let audioOutput = null;
  let noiseBuffer = null;
  const PENTATONIC = [0, 2, 4, 7, 9];

  function getAudio() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioContext) {
      audioContext = new AudioCtor();
      const compressor = audioContext.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.ratio.value = 4;
      const warmth = audioContext.createBiquadFilter();
      warmth.type = "lowpass";
      warmth.frequency.value = 6500;
      audioOutput = audioContext.createGain();
      audioOutput.connect(warmth);
      warmth.connect(compressor);
      compressor.connect(audioContext.destination);
      noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    audioOutput.gain.value = preferences.soundVolume / 100;
    return audioContext;
  }

  function envelope(ctx, start, peak, attack, duration) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    gain.connect(audioOutput);
    return gain;
  }

  function tone(ctx, { freq, endFreq, type = "sine", start, duration, peak, attack = 0.006 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    osc.connect(envelope(ctx, start, peak, attack, duration));
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function hiss(ctx, { start, duration, peak, type = "lowpass", freq, endFreq, q = 0.8, attack = 0.004 }) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, start);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    source.connect(filter);
    filter.connect(envelope(ctx, start, peak, attack, duration));
    source.start(start, Math.random() * 0.5);
    source.stop(start + duration + 0.05);
  }

  // A soft card landing on felt: a short warm tap plus a faint low thump.
  function cardTap(ctx, start, loudness = 1) {
    hiss(ctx, { start, duration: 0.07, peak: 0.32 * loudness, freq: 2400, endFreq: 900 });
    tone(ctx, { freq: 170, endFreq: 110, start, duration: 0.08, peak: 0.18 * loudness });
  }

  // Foundation chimes climb a pentatonic scale from Ace to King, so building a suit sounds like a melody.
  function chime(ctx, start, rank, peak = 0.16) {
    const step = rank - 1;
    const semitones = 12 * Math.floor(step / 5) + PENTATONIC[step % 5];
    const freq = 392 * Math.pow(2, semitones / 12); // starts on G4
    tone(ctx, { freq, start, duration: 0.9, peak });
    tone(ctx, { freq: freq * 2, type: "triangle", start, duration: 0.45, peak: peak * 0.18 });
  }

  function playSound(kind = "move", { rank = 1, delay = 0 } = {}) {
    if (!preferences.soundEnabled || preferences.soundVolume <= 0) return;
    try {
      const ctx = getAudio();
      if (!ctx) return;
      const t = ctx.currentTime + 0.01 + delay;
      switch (kind) {
        case "move":
          cardTap(ctx, t);
          break;
        case "draw": // a paper swish off the stock
          hiss(ctx, { start: t, duration: 0.11, peak: 0.22, type: "bandpass", freq: 3200, endFreq: 1300, q: 1.1, attack: 0.02 });
          cardTap(ctx, t + 0.06, 0.6);
          break;
        case "flip": // a small flick as a hidden card turns over
          hiss(ctx, { start: t, duration: 0.06, peak: 0.2, type: "bandpass", freq: 1800, endFreq: 3400, q: 1.4, attack: 0.01 });
          tone(ctx, { freq: 660, endFreq: 880, type: "triangle", start: t + 0.02, duration: 0.08, peak: 0.04 });
          break;
        case "foundation":
          cardTap(ctx, t, 0.7);
          chime(ctx, t + 0.02, rank);
          break;
        case "shuffle": // a riffle of tiny ticks
          for (let i = 0; i < 14; i++) {
            hiss(ctx, { start: t + i * 0.026 + Math.random() * 0.008, duration: 0.035, peak: 0.12, type: "bandpass", freq: 2600 + Math.random() * 900, q: 1.2 });
          }
          cardTap(ctx, t + 0.4, 0.8);
          break;
        case "deal":
          cardTap(ctx, t, 0.45);
          break;
        case "undo": // the swish played backwards
          hiss(ctx, { start: t, duration: 0.1, peak: 0.16, type: "bandpass", freq: 1200, endFreq: 2800, q: 1.1, attack: 0.05 });
          break;
        case "invalid": // a soft, low "not there" bump
          tone(ctx, { freq: 196, endFreq: 147, start: t, duration: 0.16, peak: 0.16, attack: 0.01 });
          tone(ctx, { freq: 147, endFreq: 123, start: t + 0.09, duration: 0.18, peak: 0.1, attack: 0.01 });
          break;
        case "stuck": // two soft falling notes: "that's all"
          tone(ctx, { freq: 392, start: t, duration: 0.5, peak: 0.1, attack: 0.02 });
          tone(ctx, { freq: 311, start: t + 0.22, duration: 0.8, peak: 0.1, attack: 0.02 });
          break;
        case "win": // a rising arpeggio that settles on a warm chord
          [0, 4, 7, 12, 16].forEach((semi, i) => {
            const freq = 392 * Math.pow(2, semi / 12);
            tone(ctx, { freq, start: t + i * 0.11, duration: 1.6, peak: 0.12 });
            tone(ctx, { freq: freq * 2, type: "triangle", start: t + i * 0.11, duration: 0.8, peak: 0.02 });
          });
          break;
        default:
          cardTap(ctx, t);
      }
    } catch (error) {
      // Sound is optional; ignore devices that refuse audio.
    }
  }

  // ---------------------------------------------------------------------------
  // Clock and status
  // ---------------------------------------------------------------------------

  function setStatus(message) {
    $("status").textContent = message;
  }

  function formatTime() {
    return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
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
    $("timer").textContent = formatTime();
    $("undo").disabled = !history.length || paused;
    $("hint").disabled = !hintsEnabled || paused;
    const pause = $("pause");
    pause.querySelector(".btn-icon").textContent = paused ? "▶" + TEXT_STYLE : "Ⅱ";
    pause.querySelector(".btn-label").textContent = paused ? "Resume" : "Pause";
    pause.setAttribute("aria-pressed", String(paused));
  }

  function updateModeLabels() {
    document.querySelectorAll(".mode-label").forEach((el) => {
      el.textContent = drawMode === 1 ? "DRAW ONE" : "DRAW THREE";
    });
    $("mode-stat").textContent = drawMode === 1 ? "One" : "Three";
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

    let cardW = side
      ? Math.min((width - 13 * gap) / 10.44, (height - gap) / 2.86, height / 3.9)
      : Math.min((width - 6 * gap) / 7, height / 6.3);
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
    const before = animate && preferences.animationSpeed > 0 ? measureCards() : null;
    const focus = captureFocus();
    renderStock();
    renderWaste();
    renderFoundations();
    renderTableau();
    board.classList.toggle("is-paused", paused);
    if (selected) {
      if (validSource(selected)) showSelection();
      else selected = null;
    }
    updateStats();
    restoreFocus(focus);
    if (before) animateFrom(before, drawn);
    saveGame();
  }

  // ---------------------------------------------------------------------------
  // Animation: cards glide from where they were to where they are now
  // ---------------------------------------------------------------------------

  function measureCards() {
    const rects = new Map();
    board.querySelectorAll(".card[data-card]").forEach((el) => rects.set(el.dataset.card, el.getBoundingClientRect()));
    rects.set("__stock", $("stock").getBoundingClientRect());
    return rects;
  }

  const motion = () => (typeof Element.prototype.animate === "function" ? preferences.animationSpeed : 0);
  const SPRING = "cubic-bezier(.22, 1.25, .36, 1)"; // a gentle overshoot, like a card settling onto felt

  function animateFrom(before, drawn) {
    const speed = motion();
    if (!speed) {
      revealed.clear();
      return;
    }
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
    revealed.clear();
  }

  // New game: cards fly from the stock one at a time, row by row as in a real deal.
  function animateDeal() {
    const speed = motion();
    const cards = [...board.querySelectorAll(".column .card")];
    if (!speed) {
      playSound("deal");
      return;
    }
    const stock = $("stock").getBoundingClientRect();
    cards
      .map((el) => ({ el, row: Number(el.dataset.index), col: Number(el.dataset.location.slice(7)) }))
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .forEach(({ el }, order) => {
        const to = el.getBoundingClientRect();
        const delay = order * 32 * speed;
        el.animate(
          [{ transform: `translate(${stock.left - to.left}px, ${stock.top - to.top}px) rotate(-6deg)` }, { transform: "translate(0, 0) rotate(0deg)" }],
          { duration: 300 * speed, delay, easing: "cubic-bezier(.2, .8, .3, 1)", fill: "backwards" },
        );
        if (order % 2 === 0) playSound("deal", { delay: (delay + 220 * speed) / 1000 });
      });
  }

  // Win: a fountain of cards springs from the foundations, then the dialog appears.
  function celebrate() {
    const speed = motion();
    if (!speed) return 0;
    const layer = document.createElement("div");
    layer.className = "celebration";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
    const slots = [...board.querySelectorAll(".foundation")].map((slot) => slot.getBoundingClientRect());
    const duration = 1700 * speed;
    let longest = 0;
    for (let rank = 13; rank >= 1; rank--) {
      SUITS.forEach((suit, i) => {
        const from = slots[i];
        const el = createCardElement({ suit, rank, faceUp: true, id: suit + rank }, "celebration", 0);
        el.removeAttribute("role");
        el.tabIndex = -1;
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
    if (!preferences.animationSpeed) return;
    elements.forEach((el) => {
      el.classList.remove("shake");
      void el.offsetWidth; // restart the animation if it is already running
      el.classList.add("shake");
      el.addEventListener("animationend", () => el.classList.remove("shake"), { once: true });
    });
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

  const foundationSlot = (card) => board.querySelector(`.foundation[data-foundation="${foundationIndex(card)}"]`);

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

  function columnRejectMessage(source, col) {
    const card = getRun(source)[0];
    if (!card) return "That move isn't allowed.";
    if (card.rank === 13) return "A king can only go in an empty column.";
    if (!state.tableau[col].length) return "Only a king can go in an empty column.";
    return `The ${cardName(card)} goes on a ${cardColor(card) === "red" ? "black" : "red"} ${RANK_NAMES[card.rank + 1]}.`;
  }

  function foundationRejectMessage(source) {
    const run = getRun(source);
    if (run.length !== 1) return "Cards go up to a foundation one at a time.";
    const card = run[0];
    const pile = state.foundations[foundationIndex(card)];
    return pile.length
      ? `The ${SUIT_NAMES[card.suit]} foundation needs the ${RANK_NAMES[pile.length + 1]} next.`
      : `The ${SUIT_NAMES[card.suit]} foundation starts with the ace.`;
  }

  // ---------------------------------------------------------------------------
  // Moves
  // ---------------------------------------------------------------------------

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
    const fromFoundation = source.location.startsWith("foundation");
    state.tableau[col].push(...removeSource(source));
    moves++;
    if (fromFoundation) score = Math.max(0, score - 15);
    finishMove("move", fromFoundation ? "Card moved back to the tableau." : "Good move. Keep alternating colors as you build down.");
    return true;
  }

  function moveToFoundation(source) {
    if (paused || !validSource(source) || source.location.startsWith("foundation")) return false;
    const run = getRun(source);
    if (run.length !== 1 || !canPlaceOnFoundation(run[0])) return false;
    snapshot();
    removeSource(source);
    state.foundations[foundationIndex(run[0])].push(run[0]);
    moves++;
    score += 10;
    finishMove("foundation", "Card moved to its foundation.", run[0].rank);
    return true;
  }

  // One tap: a single card goes to its foundation when it can; otherwise to the only column that takes it.
  // When two columns fit equally well, both are highlighted and the player chooses.
  function autoMove(source) {
    const run = getRun(source);
    if (!run.length) return false;
    if (run.length === 1 && canPlaceOnFoundation(run[0])) return moveToFoundation(source);
    const columns = state.tableau.map((_, col) => col).filter((col) => canMoveTo(source, col));
    const occupied = columns.filter((col) => state.tableau[col].length);
    if (occupied.length === 1) return moveToColumn(source, occupied[0]);
    if (occupied.length > 1) {
      select(source, occupied);
      setStatus(`The ${cardName(run[0])} fits in more than one place. Tap the column you want.`);
      return false;
    }
    const wholeColumn = source.location.startsWith("tableau") && source.index === 0;
    if (columns.length && !wholeColumn) return moveToColumn(source, columns[0]);
    rejectMove(source, `No move for the ${cardName(run[0])} right now.`);
    return false;
  }

  function drawStock() {
    if (paused) return;
    clearHint();
    clearSelection();
    if (state.stock.length) {
      snapshot();
      const count = Math.min(drawMode, state.stock.length);
      const drawn = [];
      for (let i = 0; i < count; i++) {
        const card = state.stock.pop();
        card.faceUp = true;
        state.waste.push(card);
        drawn.push(card.id);
      }
      moves++;
      render({ drawn });
      playSound("draw");
      setStatus(count === 1 ? "One card drawn. Play it to a column or foundation." : `${count} cards drawn. Play the top waste card.`);
      startClock();
      checkStuck();
    } else if (state.waste.length) {
      snapshot();
      // Turning the waste pile over keeps the draw order: the first card drawn comes up first again.
      state.stock = state.waste.reverse().map((card) => ({ ...card, faceUp: false }));
      state.waste = [];
      moves++;
      render();
      playSound("shuffle");
      setStatus("Stock recycled. Draw again when ready.");
      startClock();
      checkStuck();
    }
  }

  function turnOverColumnTop(col) {
    const pile = state.tableau[col];
    if (!pile.length || topOf(pile).faceUp) return;
    snapshot();
    topOf(pile).faceUp = true;
    revealed.add(topOf(pile).id);
    moves++;
    score += 5;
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
    state = decodeState(previous.state);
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
    $("win-summary").textContent = `Completed in ${formatTime()} with ${moves} moves and a score of ${score}.`;
    const dialog = $("win-dialog");
    if (!dialog.open) dialog.showModal();
  }

  function checkWin() {
    if (!isWon() || winTimer) return;
    stopClock();
    playSound("win");
    const duration = celebrate();
    winTimer = setTimeout(() => {
      winTimer = null;
      if (isWon()) showWinDialog();
    }, duration);
  }

  // With the stock empty and every card face up, the game can always be finished on the foundations.
  function autoCompleteIfReady() {
    if (!autoFinish || autoCompleting || paused || state.stock.length || state.waste.length) return;
    if (state.tableau.some((pile) => pile.some((card) => !card.faceUp))) return;
    autoCompleting = true;
    let moved = 0;
    const ranks = [];
    let progress = true;
    while (progress) {
      progress = false;
      for (const pile of state.tableau) {
        if (!pile.length || !canPlaceOnFoundation(topOf(pile))) continue;
        snapshot();
        const card = pile.pop();
        state.foundations[foundationIndex(card)].push(card);
        moves++;
        score += 10;
        moved++;
        ranks.push(card.rank);
        progress = true;
      }
    }
    autoCompleting = false;
    if (moved) {
      render();
      ranks.slice(0, 24).forEach((rank, i) => playSound("foundation", { rank, delay: i * 0.07 }));
      setStatus("The remaining foundation moves were completed automatically.");
      checkWin();
    }
  }

  // ---------------------------------------------------------------------------
  // Hints: prefer moves that make progress, and never suggest a move that changes nothing
  // ---------------------------------------------------------------------------

  function tableauMovePriority(source, col, wasteTop) {
    const destination = state.tableau[col];
    if (source.location === "waste") return destination.length ? 60 : 40;
    const pile = getPile(source.location);
    const below = pile[source.index - 1];
    if (!below) return destination.length ? 45 : 0; // a whole column into an empty one changes nothing
    if (!below.faceUp) return 80; // turns over a hidden card
    if (canPlaceOnFoundation(below)) return 30; // frees the card underneath for its foundation
    if (wasteTop && canPlaceOnTableau(wasteTop, [below])) return 25; // makes room for the waste card
    return 0; // a sideways shuffle between two equivalent cards
  }

  function candidateMoves() {
    const found = [];
    const wasteTop = topOf(state.waste);
    const sources = [];
    if (wasteTop) sources.push({ location: "waste", index: state.waste.length - 1 });
    state.tableau.forEach((pile, col) => {
      pile.forEach((card, index) => {
        if (card.faceUp) sources.push({ location: "tableau" + col, index });
      });
    });
    for (const source of sources) {
      if (!validSource(source)) continue;
      const run = getRun(source);
      if (run.length === 1 && canPlaceOnFoundation(run[0])) found.push({ source, target: { type: "foundation" }, priority: 100 });
      for (let col = 0; col < state.tableau.length; col++) {
        if (!canMoveTo(source, col)) continue;
        const priority = tableauMovePriority(source, col, wasteTop);
        if (priority > 0) found.push({ source, target: { type: "tableau", col }, priority });
      }
    }
    return found.sort((a, b) => b.priority - a.priority);
  }

  // Cards that can become the top of the waste by drawing (and recycling) without playing anything.
  // In Draw One that is every card; in Draw Three only every third card comes up, so simulate the passes.
  function reachableWasteCards() {
    if (drawMode === 1) return [...state.stock, ...state.waste];
    let stock = [...state.stock];
    let waste = [...state.waste];
    const tops = new Set(waste.length ? [topOf(waste)] : []);
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const key = stock.length + ":" + waste.length;
      if (seen.has(key)) break;
      seen.add(key);
      if (stock.length) {
        for (let k = 0; k < 3 && stock.length; k++) waste.push(stock.pop());
        tops.add(topOf(waste));
      } else if (waste.length) {
        stock = waste.reverse();
        waste = [];
      } else {
        break;
      }
    }
    return [...tops];
  }

  function isStuck() {
    return !isWon() && candidateMoves().length === 0 && !stockCouldHelp();
  }

  // When nothing useful can be played, say so plainly and offer a way forward.
  function checkStuck(delay = 650) {
    clearTimeout(stuckTimer);
    stuckTimer = setTimeout(() => {
      stuckTimer = null;
      if (paused || !isStuck()) return;
      const key = encodeState(state);
      setStatus("No moves left. Undo, restart this deal, or start a new game.");
      if (stuckDismissed || key === stuckShownFor || document.querySelector("dialog[open]")) return;
      stuckShownFor = key;
      $("stuck-undo").disabled = !history.length;
      playSound("stuck");
      $("stuck-dialog").showModal();
    }, delay * Math.max(0.5, preferences.animationSpeed || 0.5));
  }

  function stockCouldHelp() {
    const waiting = reachableWasteCards();
    return waiting.some((card) => canPlaceOnFoundation(card) || state.tableau.some((pile) => canPlaceOnTableau(card, pile)));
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
    const [best] = candidateMoves();
    if (best) {
      const card = getRun(best.source)[0];
      const destination = best.target.type === "tableau" ? state.tableau[best.target.col] : null;
      const targetEl = best.target.type === "foundation" ? foundationSlot(card) : columnTargetElement(best.target.col);
      [runElements(best.source)[0], targetEl].forEach((el) => el && el.classList.add("hinted"));
      if (!destination) setStatus(`Try moving the ${cardName(card)} to its foundation.`);
      else if (!destination.length) setStatus(`Try moving the ${cardName(card)} into the empty column.`);
      else setStatus(`Try moving the ${cardName(card)} onto the ${cardName(topOf(destination))}.`);
    } else if (stockCouldHelp()) {
      $("stock").classList.add("hinted");
      setStatus(state.stock.length ? "Try drawing from the stock." : "Try turning the waste pile over and drawing again.");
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
        rejectMove(selected, foundationRejectMessage(selected));
      }
      return;
    }
    const pile = state.foundations[i];
    if (!pile.length) {
      setStatus(`The ace of ${SUIT_NAMES[SUITS[i]]} starts this foundation.`);
      return;
    }
    const source = { location: "foundation" + i, index: pile.length - 1 };
    if (!state.tableau.some((_, col) => canMoveTo(source, col))) {
      rejectMove(source, `No column can take the ${cardName(topOf(pile))} right now.`);
      return;
    }
    select(source);
    setStatus(`Tap a highlighted column to move the ${cardName(topOf(pile))} back down (−15 points).`);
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
      rejectMove(selected, columnRejectMessage(selected, col));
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

  function snapBack(elements) {
    const duration = 160 * preferences.animationSpeed;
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
      const moved = target.type === "foundation" ? moveToFoundation(current.source) : moveToColumn(current.source, target.col);
      if (moved) return;
    }
    snapBack(current.elements);
    if (target && target.rejected) {
      playSound("invalid");
      setStatus(target.type === "foundation" ? foundationRejectMessage(current.source) : columnRejectMessage(current.source, target.col));
    }
  }

  function onDragCancel(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag;
    drag = null;
    stopDragListeners();
    if (current.elements) snapBack(current.elements);
  }

  // ---------------------------------------------------------------------------
  // Game lifecycle
  // ---------------------------------------------------------------------------

  function startGame(deal, message) {
    stopClock();
    paused = false;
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
    render({ animate: false });
    animateDeal();
    setStatus(message);
    stuckShownFor = "";
    stuckDismissed = false;
    checkStuck(1800);
  }

  function newGame() {
    const deal = freshState();
    initialDeal = encodeState(deal);
    startGame(deal, `New ${drawMode === 1 ? "Draw One" : "Draw Three"} game dealt. Tap the stock to draw.`);
  }

  function restartDeal() {
    const deal = readState(initialDeal);
    if (!deal) {
      newGame();
      return;
    }
    startGame(deal, "The same deal has been restarted from the beginning.");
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
    drawMode = Number($("draw-mode").value) === 3 ? 3 : 1;
    hintsEnabled = $("hints-enabled").checked;
    autoFinish = $("auto-finish").checked;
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
    $("settings-dialog").showModal();
  });

  $("save-settings").addEventListener("click", () => {
    preferences = sanitizePreferences({
      tapMode: $("tap-mode").value,
      textSize: $("text-size").value,
      highContrast: $("high-contrast").checked,
      animationSpeed: Number($("animation-speed").value),
      soundEnabled: $("sound-enabled").checked,
      soundVolume: Number($("sound-volume").value),
    });
    applyPreferences();
    $("settings-dialog").close();
    computeLayout();
    clearSelection();
    render({ animate: false });
    setStatus("Settings saved on this device.");
  });

  $("cancel-settings").addEventListener("click", () => $("settings-dialog").close());

  $("new-game").addEventListener("click", () => {
    $("draw-mode").value = String(drawMode);
    $("hints-enabled").checked = hintsEnabled;
    $("auto-finish").checked = autoFinish;
    $("new-game-dialog").showModal();
  });

  $("start-new-game").addEventListener("click", () => {
    readGameOptions();
    $("new-game-dialog").close();
    newGame();
  });

  $("restart-deal").addEventListener("click", () => {
    readGameOptions();
    $("new-game-dialog").close();
    restartDeal();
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

  const restored = restoreGame();
  applyPreferences();
  if (!restored) {
    state = freshState();
    initialDeal = encodeState(state);
  }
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
