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

# FreeCell: difficulty levels and impossible deals

`freecell.js` writes `js/data/freecell-deals.js`, the lists behind FreeCell's Difficulty choice in the New game dialog, and the deals up to 1,000,000 that can't be won.

FreeCell numbers its deals as Microsoft FreeCell does (`numbered` in `js/games/cell-games.js`), so two published lists, both under the MIT License, apply to them:

- [MicrosoftFreeCell32000-minimal-freecells](https://github.com/shlomif/MicrosoftFreeCell32000-minimal-freecells): for each of deals 1 to 32,000, the fewest free cells it needs to be won (file `msfc32k-min-fc`).
- [freecell-pro-impossible-deals](https://github.com/shlomif/freecell-pro-impossible-deals): the deals that can't be won with four free cells (file `data/impossible-with-4freecells-deals.txt`). Eight of them are 1,000,000 or below.

```sh
node tools/deals/freecell.js --ratings msfc32k-min-fc --impossible impossible-with-4freecells-deals.txt --workers 4
```

| Option | Default | Meaning |
|---|---|---|
| `--ratings`, `--impossible` | | the two published files, downloaded from the repositories above |
| `--nodes` | 100000 | the effort limit for solving each rated deal |
| `--retry-nodes` | 1000000 | the effort limit for a second try at the deals the first couldn't settle |
| `--proof-nodes` | 5000000 | the effort limit for proving each impossible deal |
| `--workers` | one per CPU | parallel solver threads |

The levels group the ratings: Easy needs one free cell at most, Medium two, Hard three, Expert all four. Nothing is taken on trust:

1. Every rated deal is solved by `js/solvers/cell-solver.js` and the solution replayed through the game's own rules. Only a deal that wins that way goes on its level. A deal the solver couldn't settle is tried again with more effort, and one still unsettled is left off.
2. Every impossible deal is searched until the solver has tried every move, which proves it can't be won.
3. If the solver proves a rated deal can't be won, or wins a deal listed as impossible, the published lists and the game's rules disagree, and nothing is written.

`freecell-ratings.js` checks the ratings themselves on a sample: a deal rated k should be won with k free cells and proved impossible with k − 1.

```sh
node tools/deals/freecell-ratings.js --ratings msfc32k-min-fc --per 50 --nodes 3000000
```

The last run, 50 deals of each rating:

| Rated | Won with that many cells, and replayed | Proved impossible with one fewer | Not settled |
|---|---|---|---|
| 0 | 49 of 50 | (none fewer) | 5055 |
| 1 | 49 of 50 | 50 of 50 | 6121 |
| 2 | 50 of 50 | 50 of 50 | |
| 3 | 49 of 50 | 49 of 50 | 26389, 29577 |
| 4 | 50 of 50 | 50 of 50 | |

No deal disagreed with its rating.

# Baker's Game: winnable and impossible deals

`bakers.js` writes `js/data/bakers-deals.js`: the list of Baker's Game deals offered by "Winnable deals only", and the list of deals that can't be won.

```sh
node tools/deals/bakers.js --workers 4
```

| Option | Default | Meaning |
|---|---|---|
| `--first`, `--count` | 1, 32000 | the deal numbers to check (the count a multiple of 8) |
| `--nodes` | 100000 | the effort limit for each deal |
| `--retry-nodes` | 2000000 | the effort limit for a second try at the deals the first couldn't settle |
| `--workers` | one per CPU | parallel solver threads |

Baker's Game numbers its deals as FreeCell does, so deal N is the same cards in both. Unlike FreeCell's, its lists rest on no published one: they come from this game's solver alone (`js/solvers/cell-solver.js`, playing by Baker's Game's rule), which settles a deal either way:

1. A way to win is replayed, move by move, through the game's own rules. Only a replay that ends won puts the deal on the winnable list.
2. A search that runs out of moves without a win has tried every move the rules allow, which proves the deal can't be won. That puts it on the impossible list.
3. A deal not settled within the first limit is tried again with the second. One still unsettled goes on neither list, and the output names it (`stats.unsettled`).
4. If a way to win ever fails its replay, the solver and the rules disagree, and nothing is written.

The last run, deals 1 to 32,000 on 4 cores, took 12 minutes and settled every deal within the first limit: 24,040 can be won (75.1%) and 7,960 can't (24.9%). Half the winnable deals were solved within 789 positions and half the impossible ones proved within 4,601; the longest proof took 52,823. Needs Node 18 or later and nothing else.

`tests/bakers-deals.test.js` checks the counts, that no deal is on both lists, and settles a sample of each again. Regenerate if Baker's Game's rules or the numbered deals ever change.

## A second opinion

Both lists rest on one solver, so `bakers-check.js` asks another: a search that shares no code with the game. It deals each number itself, states Baker's Game's rules itself, moves one card at a time, and looks at every position that can be reached, with none of the solver's shortcuts (no sequences moved as one, no cards sent home on their own, no ranking of positions).

```sh
node tools/deals/bakers-check.js --workers 4
```

| Option | Default | Meaning |
|---|---|---|
| `--limit` | 300000 | positions looked at per deal; it also bounds memory, about 1 GB per worker at 1,000,000 |
| `--retry-limit` | 5000000 | for an impossible deal the first limit didn't settle, tried again one at a time |
| `--winnable` | 2000 | how many deals of the winnable list to sample, evenly spread |
| `--workers` | one per CPU | parallel threads |

It should find no win in any position reachable from a deal on the impossible list, and no sampled winnable deal with every position looked at and no win. It isn't built to find wins quickly, so "not settled" on a winnable deal says nothing either way. Any disagreement is an error.

The last run, on 4 cores, took 6 minutes and found no disagreement:

| Listed | Checked | Result |
|---|---|---|
| impossible | all 7,960 | no win in any position that can be reached; the largest took 166,776 positions to exhaust |
| winnable | 2,004, evenly spread | 2,002 won; 2 not settled within 300,000 positions; none proved impossible |

# Spider: winnable deals for each number of suits

`spider.js` writes `js/data/spider-deals.js`: three lists of Spider deals offered by "Winnable deals only", one for each number of suits.

```sh
node tools/deals/spider.js --suits 1 --workers 4
node tools/deals/spider.js --suits 2 --workers 4
node tools/deals/spider.js --suits 4 --workers 4
```

| Option | Default | Meaning |
|---|---|---|
| `--suits` | 1 | one, two or four suits; each run replaces that version's list and keeps the others |
| `--first`, `--count` | 1, 5000 | the deal numbers to check |
| `--tries` | 12 | how many times the solver may try each deal (12 at most) |
| `--workers` | one per CPU | parallel solver threads |
| `--resume` | | a file to keep each deal's result in as it comes, and to pick up from |

Deal N is two packs shuffled with `Solitaire.cards.seededRandom(N)` and read in that many suits, so a number has the same ranks in the same places in all three versions. For each deal:

1. `js/solvers/spider-solver.js` looks for a win with every card known: the face-down cards and the stock too.
2. A win is replayed, move by move, through the game's own rules in `js/games/spider.js`, sending each finished run home as the table does. Only a replay that ends with the game won puts the deal on the list.
3. If any win fails its replay, the tool writes nothing and exits with an error.

Unlike the other games' solvers, this one never proves a deal lost. Spider's positions are far too many to try them all, so it searches where a position looks most promising, and when that finds nothing, nothing is known. A deal left off the list wasn't won by the solver; it may well be winnable.

## Runs that take hours

Four suits takes about six seconds of one processor a deal: two hours for 5,000 deals on four cores. The list is only written once every deal is checked, so a run that is stopped would lose everything. Give it a file to keep its progress in:

```sh
node tools/deals/spider.js --suits 4 --workers 4 --resume /tmp/spider-four-suits.jsonl
```

Each deal's result is added to the file as it comes. Run the same command again and it picks up where the last one stopped; give it a larger `--count` and it checks only the deals that are new. The file is only good for the shuffle, the rules and the solver it was made with: it records a mark of those three files, and a run refuses a file whose mark differs. Delete it once the list is written.

## Several tries

The search is fickle: a small change early on sends it down another road, and the roads differ more than any change to how positions are judged. So a deal is tried up to twelve times, each try with its own small nudge to the judging, the first six giving up early on a stage that isn't getting anywhere and the last six patient. The output records how many deals were first won at each try (`stats.byTry`).

The last run, deals 1 to 5,000 on 4 cores:

| Version | Listed | Won at the first try | Needed all twelve | Time |
|---|---|---|---|---|
| One suit | 5,000 (100%) | 4,964 | 0 | 3 minutes |
| Two suits | 4,974 (99.5%) | 3,775 | 4 | 12 minutes |
| Four suits | 4,207 (84.1%) | 560 | 69 | 1 hour 52 minutes |

The tries are a tradeoff, as Klondike's effort limit is. In four suits each further try still adds deals (the twelfth added 69), so more tries would list more, at a few seconds a try; and the deals the solver wins sooner are, roughly, the ones with more ways to win, so the list leans toward those.

## How far Hint gets

A checked-winnable deal was won with every card known. `spider-hint.js` measures the other end: how many deals are won by pressing Hint and making the move it shows, and nothing else. Hint sees only the face-up cards.

```sh
node tools/deals/spider-hint.js --suits 2 --count 200
```

| Option | Default | Meaning |
|---|---|---|
| `--suits` | 1 | one, two or four suits |
| `--first`, `--count` | 1, 200 | the deal numbers to play |

The last run, deals 1 to 200 of each version: 173 won in one suit, 84 in two and 11 in four, where the solver won 200, 199 and 164. Run it again after changing Hint (`candidateMoves` and what it rests on in `js/games/spider.js`, or `js/core/hints.js`), and update the figures in `docs/hint-and-lost-deals.md`.

`tests/spider-deals.test.js` checks the counts and wins a sample of each list again; `tests/spider-solver.test.js` checks the solver and its replay. Regenerate all three lists whenever Spider's rules, the numbered shuffle, or anything the solver's search depends on changes (`small` in `js/games/spider.js` and the solver itself): a different search wins a different set of deals, and the tests' sampled deals would stop being won at the recorded number of tries. Needs Node 18 or later and nothing else.
