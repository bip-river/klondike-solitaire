# Lessons

Lessons (in the Menu) are short and hands-on: a few steps on a small table with only the cards that matter, the rest faded. Your game waits while you take one, and comes back exactly as it was.

| | Klondike | FreeCell |
| --- | --- | --- |
| How to play | Columns · Foundations and the stock · Kings and empty columns | Free cells and runs |
| Play better | Dig where it's deepest · Hold a card back · Borrow from the foundation | Keep a column empty |
| Think ahead | | Big moves first · Empty the right column · Every cell needs a way out |

A step walks you through a move, asks you to find one, or sets a goal to plan for:

- **Walkthrough:** the move glows, and nothing else is allowed until you make it.
- **Puzzle:** any move is allowed. If you're stuck, Show me (in Hint's place in the bar, even with Hint turned off) lights the answer. The answer is met with why it works. A tempting wrong move plays out, and the cards it left stuck are outlined. For example, in "Hold a card back", sending the 5♥ home leaves the 4♠ with nowhere to go, over three hidden cards. Then Try again.
- **Plan:** a goal several moves away, reached by any moves in any order. After each move the lesson works out whether the goal is still in reach, looking at every position the cards could get to, so when it says a move put the goal out of reach, that's a proof. The move is answered with what it broke, and the cards that show it are outlined; Undo takes it back, or Try again starts the step over. Show me lights the next move of the shortest way there from where the cards are now, preferring what a good player would choose (onto a card, then home, then a free cell, and an empty column last).

The Think ahead lessons are plan steps, built so that the obvious first move is the one that can't work:

- **Big moves first.** Two jobs: the A♠ home, and a 4-card run onto the 10♠. Freeing the ace first costs a free cell or makes the run 5 cards long, and either way it can no longer move: "with 2 free cells only 3 cards move together, and the run has 4."
- **Empty the right column.** Empty a column and keep both free cells. The 2-card column has nowhere for either card to go; the 5-card one has a place for every card. Count where each card can go, not how many there are.
- **Every cell needs a way out.** One free cell left, and the clubs to get home. Parking the 9♦ to free the ace locks the table: "the 9♦ can leave only onto the 10♠, under the 3♥. The 3♥ needs the 4♠, under the 8♣. The 8♣ needs the 9♦." The shortest way uses the cell only at the very end.

Every move that puts a goal out of reach on the shortest way there has words of its own (six in "Every cell needs a way out"); a move off that way that does gets a plainer line. The search counts positions that differ only in which free cell holds a card, or the order of the lesson's columns, as one, so the longest it takes on these tables is about 1,000 positions, about a tenth of a second on a desktop computer. It runs once the cards have landed, and claims nothing if it can't finish (20,000 positions).

A Play better lesson ends **by the numbers** when its rule won at least 2 more deals in 100: how often it won when the computer played the same 10,000 deals with it and without it. Today that's Dig where it's deepest and Keep a column empty; Hold a card back and Borrow from the foundation each won about 1 more in 100 (measured with the other rule still in play), so they end without numbers. In Klondike it sees only what you'd see and plays Hint's own suggestions; in FreeCell, where every card shows, it plans ahead. For example: "The computer played 10,000 deals both ways. Using a free cell first won 85 in 100; the empty column first, 83." Keep a column empty clears the bar narrowly: on Microsoft's deals 1 to 10,000 its rule won 8,466 against 8,301, 84.7 in 100 against 83.0, which round to 85 and 83. The numbers come from `tools/odds/run.js` (see `tools/odds/README.md`).

A lesson never counts in Statistics, never saves over your game, and has no clock. The list ticks the lessons you've finished.

Two places offer a lesson without being asked:

- **A first visit**, with nothing saved on the device, shows one line under the table: "New to solitaire? Try a one-minute lesson". It goes with the first move, and never comes back.
- **"No moves left"** suggests the first lesson for that game you haven't finished, how to play before playing better. Leaving it brings back the game as it was.

Lessons are written by hand in `js/data/lessons.js` as tables and named moves ("6♥ > 7♣", "A♠ > home"). `tests/lessons.test.js` checks each one: every move it asks for or expects is legal, a tap plays it, its faded piles play no part, its hidden filler cards never turn over, and its words are short enough for a phone. For a plan step it also checks that the goal takes at least three moves, that every move putting it out of reach along the shortest way has its own words and every one the step expects is such a move, that each of those searches settles within a quarter of the limit, that Show me's way can be played with taps and never fills an empty column first, and that no faded column takes a card on the way.
