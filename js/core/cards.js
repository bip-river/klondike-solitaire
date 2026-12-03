/*
  Cards shared by every game in the collection: suits, ranks, names and colours, a shuffled deck,
  and a one-letter code per card that keeps saved games and undo history small.
  Plain scripts attach to one global, Solitaire, so the game still opens straight from disk with no build step.
*/
(function (Solitaire) {
  "use strict";

  const SUITS = ["♠", "♥", "♦", "♣"];
  const SUIT_NAMES = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
  const RED = new Set(["♥", "♦"]);
  const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const RANK_NAMES = ["", "ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "jack", "queen", "king"];
  // U+FE0E asks for the plain-text form of a suit symbol, so phones don't swap in a colour emoji.
  const TEXT_STYLE = "︎";
  // One letter per card (♠A..♠K, ♥A..♥K, ♦A..♦K, ♣A..♣K).
  const CARD_CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  const topOf = (pile) => pile[pile.length - 1];
  const suitIndex = (suit) => SUITS.indexOf(suit);
  const cardColor = (card) => (RED.has(card.suit) ? "red" : "black");
  const suitText = (suit) => suit + TEXT_STYLE;
  const cardName = (card) => `${RANK_NAMES[card.rank]} of ${SUIT_NAMES[card.suit]}`;
  const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const makeCard = (suit, rank, faceUp = false) => ({ suit, rank, faceUp, id: suit + rank });

  // A well-formed card object, as found in a saved game.
  function isCard(card) {
    return (
      !!card &&
      SUITS.includes(card.suit) &&
      Number.isInteger(card.rank) &&
      card.rank >= 1 &&
      card.rank <= 13 &&
      typeof card.faceUp === "boolean" &&
      card.id === card.suit + card.rank
    );
  }

  // A fresh 52-card deck, face down, shuffled with Fisher–Yates. The random source can be swapped for a
  // seeded one, so a deal can be replayed from a number (shareable deals, daily deals, solver checks).
  function shuffledDeck(random = Math.random) {
    const deck = [];
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) deck.push(makeCard(suit, rank));
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function encodeCard(card) {
    return CARD_CODES[suitIndex(card.suit) * 13 + card.rank - 1];
  }

  function decodeCard(code, faceUp) {
    const n = CARD_CODES.indexOf(code);
    if (n < 0) throw new Error("Unknown card code");
    return makeCard(SUITS[Math.floor(n / 13)], (n % 13) + 1, faceUp);
  }

  // A repeatable random source: the same seed always gives the same sequence (Mulberry32). Deal number N
  // is the deck shuffled with seededRandom(N), on every device and in every version, so a deal can be
  // shared, replayed, and checked once by the solver ahead of time.
  function seededRandom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const numberedDeck = (dealNumber) => shuffledDeck(seededRandom(dealNumber));

  Solitaire.cards = {
    SUITS,
    SUIT_NAMES,
    RED,
    RANKS,
    RANK_NAMES,
    TEXT_STYLE,
    topOf,
    suitIndex,
    cardColor,
    suitText,
    cardName,
    capitalize,
    makeCard,
    isCard,
    shuffledDeck,
    seededRandom,
    numberedDeck,
    encodeCard,
    decodeCard,
  };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
