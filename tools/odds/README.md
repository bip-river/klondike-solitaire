# Odds from many shuffles

`run.js` writes `js/data/odds.js`, the numbers a lesson quotes on its "By the numbers" screen: how often its rule won when the computer played the same deals with it and without it.

```sh
node tools/odds/run.js --count 10000 --sample 100 --workers 4
```

| Option | Default | Meaning |
|---|---|---|
| `--first`, `--count` | 1, 10000 | the numbered deals to play |
| `--sample` | 100 | the first deals' counts are also kept on their own, for the tests to play again |
| `--workers` | one per CPU | parallel threads |

Needs Node 18 or later and nothing else. On 4 cores, 10,000 deals for each of the four rules, played both ways, took about 4½ minutes.

## Who plays

`js/solvers/sight-player.js`, a player that **sees only what a person sees**. It never looks at a face-down card, unlike the solver behind "Winnable deals only", which sees every card.

Each turn it makes the best move by the game's own hint ranking, the one the Hint button uses. It skips any move that brings back a position it has already seen. With nothing to make, it draws, and it stops once a whole pass through the stock brings nothing new. In FreeCell, safe cards go home on their own after each move, as they do on the table. Klondike is Draw One with unlimited passes.

Each lesson's rule is a switch on that ranking:

| Lesson | With the rule | Without it |
|---|---|---|
| Dig where it's deepest | turn over the column with the most hidden cards first | any column, chosen at random |
| Hold a card back | keep a card out of its foundation while a card of the other colour may need it | every card goes home as soon as it can |
| Borrow from the foundation | when stuck, bring a card down if that lets a hidden card turn over | never |
| Keep a column empty (FreeCell) | uncover a card into a free cell before an empty column | the empty column first |

Everything else is the same both ways, and both play the same numbered deals, so the difference is the rule's.

## What it found (10,000 deals)

| Lesson | Won with the rule | Without |
|---|---|---|
| Dig where it's deepest | 4,830 | 4,523 |
| Hold a card back | 4,830 | 4,264 |
| Borrow from the foundation | 5,064 | 4,830 |
| Keep a column empty (FreeCell) | 1,085 | 1,147 |

The three Klondike rules each won more often, and their lessons quote the numbers. The FreeCell rule didn't, so that lesson quotes nothing. This player wins only about 1 FreeCell deal in 9, because it never plans a long run of moves, and planning those is what an empty column is for. So this is no test of the rule. A stronger FreeCell player would be needed to measure it.

## Honest numbers

- The numbers describe this player, not people. A person who plans ahead wins more often. The line says so: "seeing only what you'd see", rounded to "in 100".
- `tests/odds.test.js` plays the sample again and checks it gives the recorded counts, so the file can't drift from the player or the rules without a failing test. It also checks:
  - each switch changes the player's move on its lesson's own table, as the lesson says;
  - the player makes the same move whatever is hidden;
  - a lesson quotes numbers only when its way won more, by at least 2 in 100.
- Regenerate after changing the rules, the hint ranking, the player or the numbered shuffle.
