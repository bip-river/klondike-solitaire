/*
  The lessons, in the order they are listed. Each is a few short steps on a small table (see js/core/lessons.js
  for how tables and moves are written), and every one is checked by tests/lessons.test.js.

  A step either walks the player through one move or asks them to find it:
    - Walkthrough: `say` what to do and `do` the move (it glows; nothing else is allowed), then `done` says
      what happened. A step with `say` and no `do` is read and passed with Next.
    - Puzzle: `ask`, and any move is allowed. The `answer` is met with `right` (after any moves in `play`,
      made by the table to show what the answer leads to). A `wrong` move the step expects is met with its
      own `say`, after its `play` moves, with any `mark`ed cards outlined: the player sees what the move cost,
      then tries again. Any other move is met with `miss`.
  A lesson's `odds` names its rule played both ways, for the line on its last screen that says how often each
  won (measured by tools/odds/run.js, in js/data/odds.js).
  A step without a `table` carries on from where the last one left the cards. `dim` fades piles that play no
  part (columns left out of a Klondike table, and an unused stock, are faded anyway).
*/
(function (Solitaire) {
  "use strict";

  const klondike = [
    {
      id: "klondike-columns",
      game: "klondike",
      track: "basics",
      title: "Columns",
      blurb: "Build down in alternating colours, and turn over hidden cards.",
      steps: [
        {
          table: { tableau: { 0: "# (2♣) 7♣", 1: "(Q♦) (5♠) 6♥", 2: "# (J♠) 8♦" } },
          dim: [2],
          say: "The goal: move all 52 cards up to four foundations, ace to king in each suit. First you dig them out of seven columns.",
        },
        {
          say: "On a column, a card goes on one rank higher in the other colour. Move the 6♥ onto the 7♣: tap it, or drag it.",
          do: "6♥ > 7♣",
          done: "Red 6 on black 7. The card under it turned over: that's how hidden cards come into play.",
        },
        {
          ask: "Your turn. The 5♠ that just turned over fits somewhere. Move it.",
          answer: "5♠ > 6♥",
          right: "Black 5 on red 6. Each column keeps alternating colours as it goes down.",
          miss: "Look for a card one rank higher in the other colour: a red 6.",
        },
        {
          dim: [],
          say: "Cards in order move together. Move the 7♣, with the cards on it, onto the 8♦.",
          do: "7♣ > 8♦",
          done: "The whole run moved, and another hidden card turned over. Digging like this frees the cards you need.",
        },
      ],
      end: "Build down in alternating colours, move runs together, and every card you move off a hidden one turns it over.",
    },
    {
      id: "klondike-foundations",
      game: "klondike",
      track: "basics",
      title: "Foundations and the stock",
      blurb: "Send cards up by suit, and draw from the stock.",
      steps: [
        {
          table: { stock: "J♠ 9♦ 5♣", tableau: { 0: "(9♣) (2♠) A♠", 1: "# # 6♥" } },
          dim: ["stock", 1],
          say: "Aces start the four foundations, top right. Move the A♠ up there: tap it, or drag it.",
          do: "A♠ > home",
          done: "Each foundation builds up in one suit, ace to king. When all four reach their kings, you've won.",
        },
        {
          ask: "The card under the ace has turned over. Can it go up too? Send it.",
          answer: "2♠ > home",
          right: "Ace, then 2, in the same suit. The 3♠ goes next, whenever it turns up.",
          miss: "Look for the next spade.",
        },
        {
          dim: [],
          say: "Cards not on the table wait face down in the stock, top left. Tap it to turn one over.",
          do: "draw",
          done: "It landed on the waste, beside the stock. The top waste card plays like any other.",
        },
        {
          ask: "Play the card you just drew.",
          answer: "5♣ > 6♥",
          right: "When the stock runs out, tap it to turn the waste back over and go through it again.",
          miss: "Play the 5♣ first. It goes on a red 6.",
        },
      ],
      end: "Foundations build up by suit from the ace. The stock holds the rest: draw, play what fits, and go round again.",
    },
    {
      id: "klondike-kings",
      game: "klondike",
      track: "basics",
      title: "Kings and empty columns",
      blurb: "Only a king can start an empty column.",
      steps: [
        {
          table: { tableau: { 0: "# # 10♠", 1: "9♥", 2: "# (3♥) K♣" } },
          dim: [2],
          say: "Move the 9♥ onto the 10♠, and watch its column.",
          do: "9♥ > 10♠",
          done: "Its column is empty now. Only a king, with any cards on it, can start an empty column.",
        },
        {
          dim: [],
          ask: "Fill the empty column.",
          answer: "K♣ > empty",
          right: "The king moved, and the card under it turned over. A king sitting on hidden cards is often the best one to move.",
          miss: "Only a king can go there.",
        },
      ],
      end: "Only kings start empty columns, so an empty column is worth keeping for one.",
    },
    {
      id: "klondike-deepest",
      game: "klondike",
      track: "better",
      title: "Dig where it's deepest",
      blurb: "When two moves help, free the bigger hidden pile.",
      steps: [
        {
          table: { tableau: { 0: "# # # (4♦) 9♠", 1: "(K♦) 9♣", 2: "# # 10♥" } },
          ask: "Both black 9s fit on the 10♥, but only one can go. Which?",
          answer: "9♠ > 10♥",
          right: "The 9♠ sat on 4 hidden cards, the 9♣ on 1. Free the bigger pile first: it's the hardest to dig out later.",
          wrong: {
            "9♣ > 10♥": {
              say: "Now the 9♠ has nowhere to go, and 4 hidden cards are stuck under it. The 9♣ was covering only 1.",
              mark: ["9♠"],
            },
          },
        },
      ],
      end: "When two moves both help, prefer the one that frees the bigger pile of hidden cards.",
      odds: { with: "Digging the biggest pile first", without: "any pile" },
    },
    {
      id: "klondike-hold-back",
      game: "klondike",
      track: "better",
      title: "Hold a card back",
      blurb: "A card can go home too soon.",
      steps: [
        {
          table: { foundations: { "♥": 4, "♦": 2, "♠": 2, "♣": 2 }, tableau: { 0: "# 6♠ 5♥", 1: "# # (Q♣) 4♠" } },
          ask: "The 5♥ can go up to its foundation. Is that the best move? Make the one you think is best.",
          answer: "4♠ > 5♥",
          right: "The 4♠ needed a red 5 to move onto, and a hidden card turned over. The foundation will wait.",
          wrong: {
            "5♥ > home": {
              say: "The 4♠ needed that red 5. Now it has nowhere to go, and the 3 cards under it stay hidden.",
              mark: ["4♠"],
            },
          },
        },
      ],
      end: "Before sending a card home, check whether a card of the other colour still needs it to build on.",
      odds: { with: "Holding cards back", without: "sending each home at once" },
    },
    {
      id: "klondike-borrow",
      game: "klondike",
      track: "better",
      title: "Borrow from the foundation",
      blurb: "A card can come back down to free another.",
      steps: [
        {
          table: { foundations: { "♥": 6, "♦": 3, "♠": 3, "♣": 3 }, tableau: { 0: "# # (9♦) 5♣", 1: "# 7♠" } },
          ask: "The 5♣ needs a red 6, and the only one is on a foundation. Get the 5♣ moving.",
          answer: "6♥ > 7♠",
          right: "In Klondike, a card can come back down from a foundation. Now finish the job.",
          miss: "Look at the foundations: the 6♥ can come back down.",
        },
        {
          say: "Move the 5♣ onto the 6♥.",
          do: "5♣ > 6♥",
          done: "A hidden card turned over. Borrowing costs a move, so do it when it frees something.",
        },
      ],
      end: "Cards can come back down from the foundations in Klondike. Borrow one when it frees a stuck card.",
      odds: { with: "Borrowing when stuck", without: "never borrowing" },
    },
  ];

  const freecell = [
    {
      id: "freecell-cells",
      game: "freecell",
      track: "basics",
      title: "Free cells and runs",
      blurb: "Park cards in the free cells, and move runs.",
      steps: [
        {
          table: { tableau: { 0: "A♣ 9♦", 1: "K♠ 8♥ 5♣", 2: "K♥ 7♠ 4♦", 3: "Q♣ 6♦ 3♠", 4: "Q♥ J♠ 2♦", 5: "J♦ 10♣ 2♠", 6: "10♦ 8♣ 3♥", 7: "9♠ 7♦ 4♣" } },
          dim: [1, 2, 3, 4, 5, 6, 7],
          say: "In FreeCell every card is face up. The four free cells, top left, hold one card each. Move the 9♦ into one.",
          do: "9♦ > cell",
          done: "That uncovered the A♣.",
        },
        {
          ask: "Send the ace up to its foundation.",
          answer: "A♣ > home",
          right: "Foundations build up by suit from the ace, as in Klondike. In FreeCell, cards never come back down.",
          miss: "Aces go to the foundations, top right.",
        },
        {
          table: {
            cells: ["K♦", "K♣", "", ""],
            tableau: { 0: "Q♠ 8♠ 7♥ 6♣", 1: "9♥", 2: "K♠ 8♦ 5♣", 3: "K♥ 7♠ 4♦", 4: "Q♣ 6♦ 3♠", 5: "Q♥ J♠ 2♦", 6: "J♦ 10♣ 2♠", 7: "10♦ 5♥ 3♥" },
          },
          dim: [2, 3, 4, 5, 6, 7],
          say: "A run moves together if it could go one card at a time through the empty free cells. With 2 free, 3 cards can go. Move the 8♠ run onto the 9♥.",
          do: "8♠ > 9♥",
          done: "Empty columns help even more: each doubles how many cards can move. The line under the table shows the count.",
        },
      ],
      end: "Free cells hold one card each, foundations build up by suit, and runs move as far as the empty cells and columns allow.",
    },
    {
      id: "freecell-empty-column",
      game: "freecell",
      track: "better",
      title: "Keep a column empty",
      blurb: "Use a free cell before an empty column.",
      steps: [
        {
          table: {
            cells: ["K♠", "", "", ""],
            tableau: { 0: "Q♦ 9♠ 8♥ 7♣ 6♦ 5♠ 4♥", 1: "J♣ 10♥ 3♦", 2: "", 3: "K♥ 8♦ 5♣", 4: "Q♣ 6♥ 3♠", 5: "Q♥ J♠ 2♦", 6: "J♦ 10♣ 2♠", 7: "10♦ 7♦ 3♥" },
          },
          dim: [3, 4, 5, 6, 7],
          ask: "The 9♠ run should go onto the 10♥, but the 3♦ is in the way. Where should the 3♦ go?",
          answer: "3♦ > cell",
          right: "Good: the empty column is still empty.",
          wrong: {
            "3♦ > empty": {
              say: "Now only 4 cards can move at once, and the run has 6. An empty column doubles what can move; a free cell adds one.",
              mark: ["9♠"],
            },
          },
          miss: "That doesn't clear the 10♥. Move the 3♦ somewhere.",
        },
        {
          ask: "Now move the whole run onto the 10♥.",
          answer: "9♠ > 10♥",
          right: "Six cards in one go: 2 free cells and 1 empty column make room for (2 + 1) × 2 = 6.",
          miss: "Move the run from the 9♠, all of it.",
        },
      ],
      end: "Keep empty columns empty while you can: each one doubles how many cards move together. Use a free cell first.",
      odds: { with: "Using a free cell first", without: "the empty column first" },
    },
  ];

  const lessons = (Solitaire.lessons = Solitaire.lessons || {});
  lessons.list = [...klondike, ...freecell];
})((globalThis.Solitaire = globalThis.Solitaire || {}));
