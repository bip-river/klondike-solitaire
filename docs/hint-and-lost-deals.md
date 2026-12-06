# Hint, and the move that lost the deal

What the solvers do while you play: the way to win that Hint follows in FreeCell and Baker's Game, and noticing the move that turned a deal that could be won into one that can't. And what Hint does in Spider, which has no solver.

## Hint in FreeCell

Every card shows in FreeCell, so Hint can follow a way to win without giving away anything you couldn't see. The solver (`js/solvers/cell-solver.js`) looks for one in the background as you play, and Hint suggests its next move.

- **Following Hint wins.** On 200 deals (1 to 200 as FreeCell numbered them before it took Microsoft's numbers), pressing Hint and making the move it shows won all 200. On deals 1 to 100 it also won all 100 with Settings → Send cards home when there's nothing to decide turned off; Hint then suggests sending those cards home itself. The Hint before this one won 28 of the 200.
- **While the solver is still looking,** Hint says "Looking for a way to win…" and shows the move as soon as there is one. Most positions take a few milliseconds. Following Hint through those 200 deals, with a second between moves, 2 of 12,306 presses waited more than a tenth of a second, the longest 0.4 s, on a desktop computer. A phone is slower, and the first press of a hard deal can take a second or two.
- **If the solver gives up** on a position (after 100,000 positions), Hint uses its own ranking until the solver finds a way again. From the deal, that happens on about 1 in 70 of Microsoft's deals: 464 of the first 32,000 (and 12 of deals 1 to 600). It happened on 1 of the earlier numbering's deals 1 to 600, which the solver's weights were tuned on, and 2 of the next 600, so Microsoft's deals are harder for it; why isn't known.
- **Once the deal can't be won,** Hint names the move that lost it and offers to go back, as the warning does, even with the warning turned off: "That move lost this deal. Undo".
- **Cheap while you keep to a way to win.** The way to win found for one position is checked on the next one first, through the rules, so a move that keeps to it costs a replay rather than a search.
- Turning Hint off in Settings stops the solver too, unless the warning is on.
- **Baker's Game works the same way,** with the same solver playing by its rule. There a deal may have no way to win from the start (about one in four, though new deals come from the winnable ones unless you turn that off): Hint then says "There's no way to win from here."
- **A deal from Baker's Game's winnable list** is known to be winnable, but the list keeps no way to win it, so the solver finds one as the cards are dealt, and Hint follows it from the first move. It matters there: a natural first move can lose the deal. On deal #1, putting the 9 of clubs on the 10 of clubs does, and that's the move Hint's own ranking would have suggested (`tests/bakers.test.js`). Finding the way costs little: on 1,002 deals spread across the list, half took 14 ms or less, 9 in 10 under 0.12 s, and the longest 1.1 s, on a desktop computer; a phone is slower. It happens in the pauses of play, like the rest of the solver's thinking, or at once when you press Hint.

## Hint in Spider

Spider has no solver here, and half its cards start face down, so Hint judges by what's in front of it, as it does in Klondike.

- **What it prefers,** in order: sending a finished run home; a move that turns over a hidden card (the shortest pile of hidden cards first, since that's the nearest empty column); emptying a column; joining cards of one suit; a longer run of one suit. A move that does none of these isn't suggested.
- **A few moves ahead.** When nothing in front of it does any of that, Hint looks for a short line of moves that ends with a card turned over or a run finished, and plays it through over the next presses: up to three moves ahead while the stock has cards, and as far as it takes once the stock is empty, within a limit on effort. It tries this before suggesting the stock, because a row dealt on top of ten columns buries whatever was nearly free.
- **Then the stock,** while it has cards.
- **When it finds nothing,** it says so: "Hint can't see a move that helps from here. Keep looking, undo, or restart this deal." That isn't "No moves left": moves may remain that Hint doesn't value.
- **"No moves left"** is said only when it's certain: the stock is empty, no finished run is waiting, and a search of every line of play from the position finds no card to turn over and no run to finish. A search that runs out of effort before it runs out of positions says nothing.
- **How good is it?** Following Hint and nothing else, on deals 1 to 100 of each version: **74 won in one suit, 2 in two suits, none in four.** One-suit Spider is generally held to be winnable nearly every time with careful play (that isn't measured here), so even there Hint is a guide and not a way to win; in two and four suits it shows a sensible next move and little more. The slowest Hint took 34 ms on a desktop computer.
- **No word when a move loses the deal.** That needs a solver that can prove a position lost, and Spider's positions are too many for the kind of search the other games use. Settings → Say when a move loses the deal does nothing in Spider.

## The move that lost the deal

After each move, the solver works out whether the deal can still be won. When a move has turned a deal that could be won into one that can't, the line under the table says so:

> That move lost this deal. Undo

- **Only when it's sure.** The position before must be one the solver found a way to win, and the position after one where a complete search found none. That search tries every move that could help, including splitting runs and bringing cards back down from the foundations, so finding nothing is a proof. A position it can't settle within its effort limit (100,000 positions) stops the question, and nothing is said.
- **It sees the face-down cards.** So it can say a move lost the deal when you couldn't have known: a king put into the only empty column while another king was still hidden, for example. That's what it's for, and it does give away something about the hidden cards.
- **A late answer** names the move by how far back it was and offers to go back to before it: "The move 3 moves back lost this deal. Go back 3 moves". Each move is named once. Undo past it and make it again, and it's named again.
- **Once a deal is lost,** every position after it is too, so nothing more is searched for the rest of that game. Most moves keep a won deal won, and the way to win found for the last position is tried on the new one first, so most moves cost a replay of a few milliseconds rather than a search. In a hard stretch, after a position it couldn't settle, it makes only small searches (5,000 positions) until 5 positions in a row are settled, so a hard deal doesn't cost a full search every other move. Each time that happens again in the same game, the stretch doubles (10 positions, then 20, …).
- **How often, and at what cost:** following Hint on the checked-winnable deals among 1 to 80, with a second of thinking after each move on a desktop computer:

  | | Draw One | Draw Three |
  |---|---|---|
  | Deals lost | 32 of 61 | 41 of 49 |
  | Named right after the losing move | 14 | 29 |
  | Named 1 or 2 moves later | 3 | 2 |
  | Nothing said (couldn't be settled) | 15 | 10 |
  | Thinking per game: half the games under, 9 in 10 under, the most | 0.1 s, 7.5 s, 16 s | 0.1 s, 3.6 s, 7 s |

  Waiting for a pause in play (below) changes when the thinking happens, not how much there is. A phone is slower, so answers come later and thinking takes longer there.
- **FreeCell and Baker's Game too,** with the solver that their Hint follows. Its search always tries every move, so when it finds nothing that's already a proof, with no second search. Following today's Hint never loses a FreeCell deal, so it was measured on games played by the Hint before it, on deals 1 to 100 (as FreeCell numbered them then, before it took Microsoft's numbers), with a second of thinking after each move: 92 deals lost; 81 named right after the losing move, 1 two moves later, 10 with nothing said. Thinking per game: half the games under 0.3 s, 9 in 10 under 4.4 s, the most 33 s. The two costliest: a game that wandered for 400 moves through a deal the solver often couldn't settle quickly (about 30 s), and a hard deal on which every move left the solver's way to win, so each move needed a fresh search (26 s over 83 moves).
- **Only while play is still.** It starts 0.6 s after your last touch or key press, once no card is being dragged or moving, and works a few milliseconds at a time. A touch stops it after the few milliseconds it's in, until the next pause. So play never shares the phone with it, and answers come a little later: after the pause, plus the thinking. FreeCell's Hint, when you press it and it says "Looking for a way to win…", thinks right away, as you asked.
- **Not in lessons.** Settings → Say when a move loses the deal turns it off.
