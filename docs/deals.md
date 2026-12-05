# Deals

How deals are numbered and chosen: Klondike's checked-winnable lists, and FreeCell's numbering and difficulty levels.

## Winnable deals

Every deal has a number: deal N is the deck shuffled by a seeded random generator started from N, so the same number always gives the same cards.

With **Winnable deals only** on (the default), Klondike deals come from a list of numbers checked ahead of time, one list for Draw One and one for Draw Three. A deal is on the list only if a solver found a way to win it, and that solution was then played move by move through the game's own rules and ended in a win. The solver sees every card, including the face-down ones, which is how solitaire solvers define "winnable": a player who can't see them can still lose a winnable deal by guessing wrong, and the game says so.

The list makes no claim about deals left off it. Of deals 1 to 10,000:

| | On the list | Solver gave up (effort limit) | Solver ran out of moves to try |
|---|---|---|---|
| Draw One | 8,132 (81%) | 1,608 | 260 |
| Draw Three | 7,194 (72%) | 1,917 | 889 |

Neither kind of miss proves a deal can't be won, so some winnable deals are missing, and they are the ones the solver found hardest. The list probably leans towards deals with a clearer way through, more so in Draw Three, though what a solver finds hard and what a player finds hard won't always match. The option's note in the New game dialog says so.

The list is dealt in a shuffled order kept on the device, one order per draw mode, so no listed deal comes round twice until every one has been dealt: 8,132 Draw One deals, or 7,194 Draw Three. Turn the option off to play any of a million deals, unchecked. A deal number typed into the New game dialog is dealt whether it's on the list or not, and the dialog says which. FreeCell's deals work differently: see [FreeCell deals and difficulty](#freecell-deals-and-difficulty).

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
