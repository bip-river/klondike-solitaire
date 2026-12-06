# Deals

How deals are numbered and chosen: Klondike's checked-winnable lists, FreeCell's numbering and difficulty levels, Baker's Game's winnable and impossible deals, and Spider's checked-winnable lists in three versions.

## Winnable deals

Every deal has a number: deal N is the deck shuffled by a seeded random generator started from N, so the same number always gives the same cards.

With **Winnable deals only** on (the default), Klondike deals come from a list of numbers checked ahead of time, one list for Draw One and one for Draw Three. A deal is on the list only if a solver found a way to win it, and that solution was then played move by move through the game's own rules and ended in a win. The solver sees every card, including the face-down ones, which is how solitaire solvers define "winnable": a player who can't see them can still lose a winnable deal by guessing wrong, and the game says so.

The list makes no claim about deals left off it. Of deals 1 to 10,000:

| | On the list | Solver gave up (effort limit) | Solver ran out of moves to try |
|---|---|---|---|
| Draw One | 8,132 (81%) | 1,608 | 260 |
| Draw Three | 7,194 (72%) | 1,917 | 889 |

Neither kind of miss proves a deal can't be won, so some winnable deals are missing, and they are the ones the solver found hardest. The list probably leans towards deals with a clearer way through, more so in Draw Three, though what a solver finds hard and what a player finds hard won't always match. The option's note in the New game dialog says so.

The list is dealt in a shuffled order kept on the device, one order per draw mode, so no listed deal comes round twice until every one has been dealt: 8,132 Draw One deals, or 7,194 Draw Three. Turn the option off to play any of a million deals, unchecked. A deal number typed into the New game dialog is dealt whether it's on the list or not, and the dialog says which. FreeCell's deals work differently: see [FreeCell deals and difficulty](#freecell-deals-and-difficulty). Baker's Game has a list of its own, and a second one of deals proved impossible: see [Baker's Game deals](#bakers-game-deals).

The lists are written by `tools/deals/solve.js` (see `tools/deals/README.md`).

## FreeCell deals and difficulty

FreeCell numbers its deals as Microsoft FreeCell does, so deal #617 here is deal #617 in Windows FreeCell, FreeCell Pro and PySol, and in the solutions and ratings published for them. `tests/freecell-deals.test.js` checks deals 1 and 617 against their published layouts.

**Difficulty** (in the New game dialog) deals from Microsoft's first 32,000 deals, rated by the fewest free cells each needs to be won:

| Level | Needs | Rated | On the level |
|---|---|---|---|
| Easy | one free cell at most (69 need none) | 6,289 | 6,273 |
| Medium | two free cells | 19,092 | 19,026 |
| Hard | three free cells | 6,420 | 6,379 |
| Expert | all four free cells | 198 | 197 |

- **Any** deals from 1 to 1,000,000, leaving out the 8 that can't be won: 11982 (the only one of the first 32,000), 146692, 186216, 455889, 495505, 512118, 517776 and 781948.
- **Each level is dealt in a shuffled order** kept on the device, as the Klondike list is, so no deal on it comes round twice until every one has been dealt.
- **Nothing is taken on trust.** The ratings and the impossible deals come from published lists (below). Every rated deal was also solved by this game's solver and its solution replayed to a win through the rules, and a deal goes on its level only then. The solver settled 31,535 of the 31,999 rated deals within 100,000 positions and 340 more on a second try with up to 1,000,000. The 124 it still didn't settle are left off ("On the level" counts what's left), so, like the Klondike list, each level leans a little towards the deals the solver finds easier. Each of the 8 impossible deals was searched until every move had been tried, which proves it can't be won (0.2 to 2.9 s each). Had the solver and a list disagreed about any deal, nothing would have shipped; they agreed on every deal the solver settled.
- **The ratings themselves were checked** on a sample of 50 deals of each rating, 250 in all: 247 were won here with that many free cells and replayed, and 199 of the 200 rated one or more were proved impossible with one fewer. The other 4 checks weren't settled within 3,000,000 positions, and none disagreed with a rating (`tools/deals/freecell-ratings.js`; see `tools/deals/README.md`).
- **What a rating measures:** how much room a deal needs, as the fewest free cells a solver could win it with. That isn't how hard a person finds it, and a deal at any level can be lost. Deal 1, for one, needs three.
- **A deal by number:** type any number from 1 to 1,000,000 into the New game dialog, in either game, and that deal is dealt whatever the options say, 11982 included. The dialog first says what it is: "Deal #617 is rated Expert: it needs all four free cells", "Deal #11,982 can't be won: every way of playing it has been tried", or, in Klondike, whether it's on the checked-winnable list for the draw mode chosen.
- **Games saved before** FreeCell took Microsoft's numbers keep their cards, but not their number, which named different cards.

The ratings are from [MicrosoftFreeCell32000-minimal-freecells](https://github.com/shlomif/MicrosoftFreeCell32000-minimal-freecells) (Theodore Pringle and Shlomi Fish) and the impossible deals from [freecell-pro-impossible-deals](https://github.com/shlomif/freecell-pro-impossible-deals) (Shlomi Fish and Theodore Pringle), both under the MIT License; their notice is kept in `js/data/freecell-deals.js`, which `tools/deals/freecell.js` writes.

## Baker's Game deals

Baker's Game numbers its deals as FreeCell does, so deal #617 is the same 52 cards in both games, played by a different rule.

Under Baker's Game's rule far fewer deals can be won than in FreeCell: of deals 1 to 32,000, **24,040 can be won (75.1%) and 7,960 can't (24.9%)**. Deal #22 is one of those: it can be won as FreeCell and not as Baker's Game.

- **Winnable deals only** (on by default) deals from the 24,040. Each was solved by this game's solver and its solution replayed to a win through the rules, as for the other games' lists. The list is dealt in a shuffled order kept on the device, so no deal on it comes round twice until every one has been dealt.
- **The other 7,960 are proved impossible.** For each, the solver tried every move the rules allow and found no way to win. Every card is face up in this game, so that is the whole story: no luck or hidden card could change it.
- **No deal was left out as too hard.** All 32,000 were settled one way or the other within 100,000 positions each (half the winnable ones within 789), so, unlike the Klondike lists, this one doesn't lean towards the deals a solver finds easy. It is every winnable deal of the 32,000.
- **With the option off,** deals come from 1 to 1,000,000, leaving out the 7,960. Deals above 32,000 haven't been checked, so about one in four of those can't be won. Hint will say so when asked ("There's no way to win from here"), once its search has tried every move.
- **A deal by number** is dealt whatever the option says, and the New game dialog first says what it is: "Deal #1 is checked winnable", "Deal #22 can't be won: every way of playing it has been tried", or "Deal #40,000 hasn't been checked winnable".
- **A second opinion.** FreeCell's impossible deals are checked against published lists; for Baker's Game the game's solver is the only source, so a second search was written that shares no code with the game: its own dealing, its own statement of the rules, one card at a time, every position that can be reached (`tools/deals/bakers-check.js`). It agrees on all 7,960: from none of them is there any position that is a win (the largest took 166,776 positions to exhaust). Of 2,004 deals sampled evenly from the winnable list it won 2,002 and gave up on 2 at its limit of 300,000 positions; it proved none impossible.

The lists are written by `tools/deals/bakers.js` (see `tools/deals/README.md`) and checked by `tests/bakers-deals.test.js`.

## Spider deals

A Spider deal number shuffles two packs, 104 cards, with the same seeded generator Klondike uses. The shuffle is of the four-suit game; the two-suit game reads every black card as a spade and every red card as a heart, and the one-suit game reads every card as a spade. So **deal N has the same ranks in the same places in all three versions**, and only the suits differ: a deal can be learned in one suit and tried again in two or four. New game → Restart this deal with another number of suits chosen does exactly that (and ends the game in progress, not won, since it belongs to the other version's record).

- **A list of checked-winnable deals for each number of suits,** over deals 1 to 5,000. Each listed deal was won by a solver that sees every card (`js/solvers/spider-solver.js`), and its way to win was replayed through the game's own rules. With Winnable deals only on, as it is to begin with, New game deals from the list for the suits chosen, and a typed number says whether it's on that list.

  | Version | Listed, of 5,000 | Won at the solver's first try |
  |---|---|---|
  | One suit | 5,000 (100%) | 4,964 |
  | Two suits | 4,974 (99.5%) | 3,775 |
  | Four suits | 4,207 (84.1%) | 560 |

- **Off the list means "not won by the solver", never "can't be won".** Spider's positions are far too many to try them all, so its solver wins a deal or gives up; it proves nothing lost. It tries each deal up to twelve times, and in four suits that still leaves about one deal in six unwon. Some of those can surely be won, and nothing here says which. A deal's three versions are judged apart: the same number can be on the one-suit list and off the four-suit one.
- **Checked winnable isn't the same as easy.** The solver saw the face-down cards and the stock; a player doesn't, and can lose a winnable deal by a reasonable guess. Following Hint and nothing else wins about 87 one-suit deals in 100, 42 two-suit and 6 four-suit (see [Hint in Spider](hint-and-lost-deals.md#hint-in-spider)).
- **The stock deals whenever you ask.** Many versions of Spider refuse to deal a row while a column is empty. This one doesn't, which is the easier rule: an empty column can be kept through a deal (it gets a card like the others).

The lists are written by `tools/deals/spider.js` (see `tools/deals/README.md`) and checked by `tests/spider-deals.test.js`.
