/*
  Baker's Game: the game FreeCell came from, in which columns build down by suit. Everything else it shares
  with the other games played with free cells (js/games/cell-games.js, which says what a game of the family is
  given here).

  Building by suit leaves far fewer places for a card to go than FreeCell's alternating colours, so about one
  deal in four can't be won however it's played. New deals come from a list checked winnable ahead of time
  unless the player turns that off (js/data/bakers-deals.js, docs/deals.md).
*/
(function (Solitaire) {
  "use strict";

  const { cardName } = Solitaire.cards;

  Solitaire.registerGame(
    Solitaire.cellGame({
      id: "bakers",
      name: "Baker's Game",

      // Build down by suit.
      follows: (below, card) => below.rank === card.rank + 1 && below.suit === card.suit,
      goesOn: (card) => `the ${cardName({ suit: card.suit, rank: card.rank + 1 })}`,
      // A card its foundation is ready for can always go: the only card that builds on it is the next lower of
      // its own suit, which is home already.
      safeHome: () => true,

      describe: {
        // For the list of games, and the Rules dialog (docs/rules.md says the same; a test keeps them in step).
        summary: "FreeCell's older relative: columns build down by suit, not by color. Harder to win, with far fewer places for each card.",
        rules: [
          "Goal: move all 52 cards to the four foundations.",
          "All 52 cards are dealt face up into eight columns.",
          "Build each foundation upward by suit, starting with an Ace. Cards on the foundations stay there.",
          "Build tableau columns downward by suit (for example, the 8 of hearts on the 9 of hearts). Any card can start an empty column.",
          "Each of the four free cells holds one card.",
          "A sequence moves together when there is room to move it one card at a time: one more card than the empty free cells, doubled for each empty column that isn't the destination.",
          "A card goes to its foundation automatically as soon as it fits: with columns built by suit, no other card can need it. This can be turned off in Settings (Send cards home when there's nothing to decide).",
          "About one deal in four can't be won. New games are dealt from deals checked winnable, unless you turn that off in New game.",
        ],
        newGame: (drawCount, deal = {}) =>
          deal.impossible
            ? `Baker's Game deal ${deal.label}: this one can't be won. Every card is face up, so see how far you get.`
            : deal.winnable
              ? `Baker's Game deal ${deal.label}: checked winnable. Every card is face up, so plan ahead.`
              : `New Baker's Game dealt${deal.label ? `: deal ${deal.label}` : ""}. Every card is face up, so plan ahead.`,
        // Under "Winnable deals only": what the checked list promises, and what it leaves out.
        winnableNote: "Each deal can be won. The deals that can't, about one in four, are left out.",
      },
    }),
  );
})((globalThis.Solitaire = globalThis.Solitaire || {}));
