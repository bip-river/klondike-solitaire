# Rules

The same rules are shown in the game (Menu → Rules), from each game's module (`describe.rules` in
`js/games`). A test checks that this page and the modules agree.

## Klondike

- Goal: move all 52 cards to the four foundations.
- Build each foundation upward by suit, starting with an Ace.
- Build tableau columns downward in alternating colors (for example, a black 8 on a red 9).
- Move a face-up sequence together when its first card fits the destination column.
- Only a King can start an empty tableau column.
- Draw from the stock one card at a time, or three at a time in Draw Three.
- When the stock runs out, turn the waste pile over to go through it again, in the same order.

## FreeCell

- Goal: move all 52 cards to the four foundations.
- All 52 cards are dealt face up into eight columns.
- Build each foundation upward by suit, starting with an Ace. Cards on the foundations stay there.
- Build tableau columns downward in alternating colors. Any card can start an empty column.
- Each of the four free cells holds one card.
- A sequence moves together when there is room to move it one card at a time: one more card than the empty free cells, doubled for each empty column that isn't the destination.
- A card goes to its foundation automatically when no card left in play could still need it (an Ace or 2, or any card once both foundations of the other color reach the rank below it). This can be turned off in Settings (Send cards home when there's nothing to decide).

## Baker's Game

- Goal: move all 52 cards to the four foundations.
- All 52 cards are dealt face up into eight columns.
- Build each foundation upward by suit, starting with an Ace. Cards on the foundations stay there.
- Build tableau columns downward by suit (for example, the 8 of hearts on the 9 of hearts). Any card can start an empty column.
- Each of the four free cells holds one card.
- A sequence moves together when there is room to move it one card at a time: one more card than the empty free cells, doubled for each empty column that isn't the destination.
- A card goes to its foundation automatically as soon as it fits: with columns built by suit, no other card can need it. This can be turned off in Settings (Send cards home when there's nothing to decide).
- About one deal in four can't be won. New games are dealt from deals checked winnable, unless you turn that off in New game.

## Spider

- Goal: build eight runs from King down to Ace, each in one suit. A finished run leaves the table for a foundation.
- Two packs, 104 cards: ten columns with the top card of each face up, and a stock of fifty.
- Build tableau columns downward on any suit (for example, any 8 on any 9).
- Only cards in one suit and in order move together (for example, the 8, 7 and 6 of spades).
- Any card, or any such run, can start an empty column.
- Tap the stock to deal one more card to every column. You can deal at any time, even with an empty column.
- A finished run goes to its foundation automatically. This can be turned off in Settings (Send cards home when there's nothing to decide); then tap the finished run to send it.
- Play with one suit, two suits or four: the more suits, the harder the game.
