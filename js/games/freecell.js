/*
  FreeCell: columns build down in alternating colours. Everything else it shares with the other games played
  with free cells (js/games/cell-games.js, which says what a game of the family is given here).
*/
(function (Solitaire) {
  "use strict";

  const { SUITS, RANK_NAMES, cardColor } = Solitaire.cards;

  Solitaire.registerGame(
    Solitaire.cellGame({
      id: "freecell",
      name: "FreeCell",
      // Difficulty levels for new deals: lists of Microsoft's first 32,000 deals by the fewest free cells each
      // needs to be won (js/data/freecell-deals.js).
      levels: [
        { id: "easy", name: "Easy", needs: "one free cell at most" },
        { id: "medium", name: "Medium", needs: "two free cells" },
        { id: "hard", name: "Hard", needs: "three free cells" },
        { id: "expert", name: "Expert", needs: "all four free cells" },
      ],

      // Build down in alternating colours.
      follows: (below, card) => below.rank === card.rank + 1 && cardColor(below) !== cardColor(card),
      goesOn: (card) => `a ${cardColor(card) === "red" ? "black" : "red"} ${RANK_NAMES[card.rank + 1]}`,
      // No card left in play could still need this one: aces and twos always; any other card once both
      // foundations of the other colour hold the rank below it.
      safeHome: (state, card) => card.rank <= 2 || SUITS.every((suit, i) => cardColor({ suit }) === cardColor(card) || state.foundations[i].length >= card.rank - 1),

      describe: {
        // For the list of games, and the Rules dialog (docs/rules.md says the same; a test keeps them in step).
        summary: "Every card face up from the start, and four free cells to work with. Nearly every deal can be won.",
        rules: [
          "Goal: move all 52 cards to the four foundations.",
          "All 52 cards are dealt face up into eight columns.",
          "Build each foundation upward by suit, starting with an Ace. Cards on the foundations stay there.",
          "Build tableau columns downward in alternating colors. Any card can start an empty column.",
          "Each of the four free cells holds one card.",
          "A sequence moves together when there is room to move it one card at a time: one more card than the empty free cells, doubled for each empty column that isn't the destination.",
          "A card goes to its foundation automatically when no card left in play could still need it (an Ace or 2, or any card once both foundations of the other color reach the rank below it). This can be turned off in Settings (Send cards home when there's nothing to decide).",
        ],
        newGame: (drawCount, deal = {}) =>
          deal.impossible
            ? `FreeCell deal ${deal.label}: this one can't be won. Every card is face up, so see how far you get.`
            : `New FreeCell game dealt${deal.label ? `: deal ${deal.label}${deal.level ? `, ${deal.level.name}` : ""}` : ""}. Every card is face up, so plan ahead.`,
        // What a difficulty level deals from (level null for Any), for the New game dialog.
        levelNote: ({ level, listed, range, impossible }) =>
          !level
            ? `Any of Microsoft's ${range.toLocaleString("en-US")} numbered deals${impossible ? `, except the ${impossible} that can't be won` : ""}.`
            : listed
              ? `Deals that need ${level.needs} to be won: ${listed.toLocaleString("en-US")} of Microsoft's first 32,000.`
              : "This level's list is missing, so any deal will be dealt.",
      },
    }),
  );
})((globalThis.Solitaire = globalThis.Solitaire || {}));
