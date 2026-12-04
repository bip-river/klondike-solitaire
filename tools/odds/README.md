# Odds from many shuffles

`run.js` writes `js/data/odds.js`, the numbers a lesson quotes on its "By the numbers" screen: how often its rule won when the computer played the same deals with it and without it.

```sh
node tools/odds/run.js --count 10000 --sample 100 --workers 4
```

| Option | Default | Meaning |
|---|---|---|
| `--first`, `--count` | 1, 10000 | the numbered deals to play |
| `--sample` | 100 | the first deals' counts are also kept on their own, for the tests to play again (FreeCell's planner is slow, so it keeps 20) |
| `--workers` | one per CPU | parallel threads; each rule's deals are split across all of them |

Needs Node 18 or later and nothing else. On 4 cores, 10,000 deals for each of the four rules, played both ways, took about 9 minutes.

## Who plays

`js/solvers/sight-player.js`, a player that **sees only what a person sees**.

- **Klondike:** it never looks at a face-down card, unlike the solver behind "Winnable deals only", which sees every card. Each turn it does what the Hint button would suggest (`js/core/hints.js`, the same code): the best move by the game's own ranking, never one back to a position it has already had; else a draw, if a card in the stock could be played; else a way out that brings cards back down from a foundation so that a hidden card, a stock card or a table card can come into play, followed through; else a card held back from its foundation. When Hint says to draw, it draws, and it stops once a whole pass through the stock brings nothing new. Draw One, unlimited passes.
- **FreeCell:** every card is face up, so a person can plan, and so does this player. Before each stretch of moves it tries up to 1,000 positions, the most promising first, and makes the moves to the best position it found (or to a win), never through one it has already been in. A position looks better with more cards home, the next card each foundation needs nearer the top of its column, fewer cards sitting on lower ones, and more free spaces. Safe cards go home on their own after each move, as they do on the table.
  - Following the most promising line first goes deep fast. Playing the first 600 deals both ways, it won 1,005 games, and 1,002 of them were worked out to the end in the first search, before the first move. So this is closer to a small solver than to someone looking a few moves ahead. Even at 100 positions, 255 of 335 wins (first 300 deals) were found that way.

Each lesson's rule is a switch:

| Lesson | With the rule | Without it |
|---|---|---|
| Dig where it's deepest | turn over the column with the most hidden cards first | any column, chosen at random |
| Hold a card back | keep a card out of its foundation while a card that fits on it is out of sight (neither home nor face up), or while a move onto its column would turn over a hidden card, make room for the waste card or empty a column for a waiting king | every card goes home as soon as it can |
| Borrow from the foundation | when nothing else helps, bring cards back down from a foundation so that a hidden card, a stock card or a table card can come into play | never |
| Keep a column empty (FreeCell) | an empty column counts as two free cells, since it doubles how many cards move together, so a free cell is used first | it counts as half a free cell, so it's used first |

Everything else is the same both ways, and both play the same numbered deals, so the difference is the rule's.

## What it found (10,000 deals)

| Lesson | Won with the rule | Without | Quoted? |
|---|---|---|---|
| Dig where it's deepest | 5,288 | 4,896 | yes: 53 in 100 against 49 |
| Hold a card back | 5,288 | 5,192 | no |
| Borrow from the foundation | 5,288 | 5,166 | no |
| Keep a column empty (FreeCell) | 8,466 | 8,301 | yes: 85 in 100 against 83 |

Each rule won more often. FreeCell's deals are Microsoft's deals 1 to 10,000; on the deals FreeCell dealt before it took Microsoft's numbers, Keep a column empty won 8,462 against 8,178. Its 85 against 83 now clears the 2-in-100 bar only after rounding: 84.7 against 83.0. The three Klondike rules share one "with" count because each is the player's normal way; only the "without" changes.

A lesson quotes its numbers only when its rule won at least 2 more deals in 100 (`oddsLine` in `js/core/lessons.js`). "Hold a card back" and "Borrow from the foundation" each won about 1 more in 100, which rounds to 53 against 52, too close to be worth a screen of its own. Each is measured with the other still in play, and they overlap: a card sent home too soon can come back down. The two lessons still teach the move; they just end without numbers.

How these have moved as the player changed:

| Player | Hold a card back | Borrow |
|---|---|---|
| Never borrowed | 4,830 against 4,264 | — |
| Borrowed only to free a hidden card (#8) | 5,064 against 4,795 | 5,064 against 4,830 |
| Follows Hint: ways out for stock and table cards too, held back only for cards out of sight, never back to a position it has had | 5,288 against 5,192 | 5,288 against 5,166 |

## FreeCell: why the player plans

The first version played FreeCell the way it plays Klondike, by the hint ranking alone. It won about 1 deal in 9, and with the rule it won slightly less (1,085 against 1,147). But it never planned a long move, and planning those is what an empty column is for, so it was no test of the rule.

The planner wins about 85 deals in 100. To check the result isn't an accident of how far it looks or of the weights chosen, the same player was run with those changed, on fewer deals (these, and the measurements in the next section, were made on the deals FreeCell dealt before it took Microsoft's numbers):

| Positions looked at | Deals | Won with the rule | Without |
|---|---|---|---|
| 100 | 500 | 313 | 279 |
| 300 | 500 | 384 | 352 |
| 1,000 (as shipped) | 500 | 434 | 406 |
| 3,000 | 200 | 186 | 175 |

| An empty column counts as | 0 | ½ (without) | 1 | 1½ | 2 (with) | 3 | 4 free cells |
|---|---|---|---|---|---|---|---|
| Won, of 1,000 deals (300 positions) | 705 | 697 | 738 | 748 | 765 | 758 | 755 |

At every depth the rule won more. Counting an empty column as worth more than a free cell won 75 to 77 deals in 100; counting it as worth less, about 70; the same, 74 in between. Beyond twice a free cell it made little further difference.

The direction held everywhere, but the size varies: on the first 500 deals the rule was worth about 6 in 100, and over all 10,000 about 3. On Microsoft's deals 1 to 10,000 it was worth about 2. Those 10,000 are what the lesson quotes.

## FreeCell's Hint and the lesson

Hint used to uncover a card into an empty column before a free cell, the opposite of the lesson. Now a lone card goes to a free cell first when one is open; a run, which can't go to a free cell, still uses the empty column. A player that always makes Hint's first move (the first player above) won 1,211 of 10,000 deals with the new Hint and 1,147 with the old: 266 deals were won only with the new one, 202 only with the old. The broader switch that first player was measured with also held back runs and parked cards, and won fewer (1,085).

## Honest numbers

- The numbers describe this player, not people. In Klondike the line says the computer played "seeing only what you'd see". In FreeCell, where every card shows, it says nothing about how: "planning ahead" would undersell a player that mostly works a deal out before moving. It rounds to "in 100".
- The FreeCell planner is slow on deals it loses (it searches until every line leads back), so the tests replay only its first 20 deals, which takes about 9 seconds.
- `tests/odds.test.js` plays the sample again and checks it gives the recorded counts, so the file can't drift from the player or the rules without a failing test. It also checks:
  - each switch changes the player's move as its lesson says;
  - the Klondike player makes the same move whatever is hidden;
  - a lesson quotes numbers only when its way won more, by at least 2 in 100.
- Regenerate after changing the rules, the hint ranking, Hint (`js/core/hints.js`), the player or the numbered shuffle.
