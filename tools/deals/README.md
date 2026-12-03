# Pre-solved deals

`solve.js` writes `js/data/klondike-deals.js`, the lists of Klondike deal numbers offered by "Winnable deals only".

```sh
node tools/deals/solve.js --draw 1 --count 10000 --nodes 100000 --workers 4
node tools/deals/solve.js --draw 3 --count 10000 --nodes 100000 --workers 4
```

| Option | Default | Meaning |
|---|---|---|
| `--draw` | 1 | Draw One or Draw Three; each run replaces that mode's list and keeps the other |
| `--first`, `--count` | 1, 10000 | the deal numbers to check |
| `--nodes` | 100000 | the effort limit: positions the solver may examine per deal before giving up |
| `--workers` | one per CPU | parallel solver threads |

Needs Node 18 or later and nothing else. On 4 cores, 10,000 deals took about 13 minutes for Draw One and 10 for Draw Three. Most deals solve almost at once (the median listed deal needed 48 positions in Draw One and 112 in Draw Three); the time goes on the deals that run to the effort limit, about a second each.

## What goes on the list

Deal N is `Solitaire.cards.seededRandom(N)` shuffling the deck, so a number always gives the same cards. For each deal:

1. `js/solvers/klondike-solver.js` searches for a win with every card known (the face-down ones too).
2. A win is replayed, move by move, through the game's own rules in `js/games/klondike.js`. Only a replay that ends with the game won puts the deal on the list.
3. If any solver win fails its replay, the tool writes nothing and exits with an error: the solver and the rules disagree, and that needs fixing before any list ships.

Deals the solver gave up on, or ran out of moves for, are left off. The list says nothing about them.

The output records each mode's effort limit and counts (`stats`). `tests/deal-numbers.test.js` checks the counts match the list and re-solves a sample of listed deals at the recorded limit.

## When to regenerate

Whenever Klondike's rules or the numbered shuffle change: a list made for different rules or different cards makes false promises. The test above catches most such changes, since the sampled deals would stop solving or replaying.

## The effort limit is a tradeoff

A lower limit is faster, but the deals it drops are the hard-but-winnable ones, so what is left is easier on average. In a trial on deals 1 to 100 (a small sample, so only a rough guide):

| Limit | Draw One listed | Draw Three listed |
|---|---|---|
| 5,000 | 62% | 52% |
| 20,000 | 69% | 58% |
| 100,000 | 76% | 62% |

The full run at 100,000 listed more than that small sample suggested: 81% of deals 1 to 10,000 in Draw One and 72% in Draw Three. Either way, the list leans towards deals the search finds easy, and the lower the limit, the more it leans.
