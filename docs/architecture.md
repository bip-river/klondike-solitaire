# Architecture

How the code is split, how the parts of the table share what they share, the contract every game meets, and
what adding a game takes, from a close cousin of Klondike or FreeCell to a game with no columns at all.

## The shape of it

Each game brings only its rules. The table (drawing, input, motion, sounds, dialogs, saving) is shared, and
asks the game every rule question. Rules have no page code, so the tests, the solvers and the tools run them in
Node without a browser.

The scripts are plain files loaded in order. They share one `Solitaire` global, not ES modules, because
browsers refuse to load modules from a page opened straight from disk, and the game is meant to work that way
(see Run locally in the README). There is no build step.

There is one step after changing a stylesheet or script: `node tools/stamp.js` (see Updates and the browser's
cache, below). `node --test` fails until it has been run.

## Files

- `index.html`: page structure and dialogs. It loads the scripts below in order, each stamped with a mark of
  its contents (`js/app/main.js?v=32715f39`), and says so if the game fails to start.
- `style.css`: the table, cards, the mobile-first responsive layout, and presentation preferences.

### Shared parts, with no page code (`js/core/`)

- `cards.js`: suits, ranks, card names and colours, and the shuffled deck. The shuffle can take a seeded random
  source, so a deal can be replayed from a number. Also the one-letter card codes used in saves.
- `deal-numbers.js`: deal numbers. It reads a game's named lists of checked-winnable deals (Klondike's per draw
  mode, FreeCell's per difficulty level, Baker's Game's one list), chooses the next deal, skips deals known to
  be impossible, and reads a typed number.
- `stats.js`: lifetime statistics. It keeps the record for each game and each of its modes (wins, games not won,
  streaks, personal bests) and checks stored figures.
- `preferences.js`: the device preferences every game shares, and checking saved ones.
- `sound.js`: the synthesized card sounds, and which of them the Calm and Lively feels play. It also starts
  sound afresh on the first touch after the page has been in the background, since an iPhone can leave it stuck.
- `lessons.js`: the working parts of the lessons. It sets out a lesson's table, names, finds and checks moves,
  and runs the search behind plan steps (is the goal still in reach, and the shortest way there).
- `lost-move.js`: noticing the move that lost a deal. Working from the game's positions so far, a little at a
  time, it finds the move that turned a winnable position into one that can't be won, if there was one.
- `hints.js`: what Hint suggests next, for any game. In FreeCell and Baker's Game, the next move of a way to
  win found by the solver. Otherwise: the best move by the game's ranking, then the stock, then a line of
  moves the game offers when nothing else helps (in Klondike, a way out through the foundations), never
  returning to a position the game has already had. A ranked move may be the first of a line of its own
  (`move.line`, in Spider), followed through the same way.
  The table and the odds player both use it.

### The games (`js/games/`)

- `registry.js`: the contract (below), `Solitaire.registerGame`, and the defaults it fills in. Loaded before
  any game.
- `klondike.js`: Klondike's rules. Dealing, legal moves, the best spot for a tap, automatic finishing, hints
  ranked by what each move does, "no moves left", the save format, and the wording.
- `cell-games.js`: the rules shared by the games played with free cells, in the same shape:
  `Solitaire.cellGame({ ... })` builds one from its build rule, when a card may go home unasked, and its
  wording. Numbered deals are Microsoft's. It also has how many cards can move together, and safe automatic
  moves.
- `freecell.js`: FreeCell, built that way: alternating colours, and its difficulty levels.
- `bakers.js`: Baker's Game, built that way: by suit, so every card its foundation is ready for goes home.
- `spider.js`: Spider's rules. Two packs, with twins told apart; one, two or four suits as its modes; runs
  in one suit that move together; finished runs that leave for a foundation; a stock that deals a row; a
  position in small for looking many moves ahead, which Hint uses and the deal solver shares; "no moves left"
  when a full search finds nothing; and a save code with room for twins.

### Solvers and generated data

- `js/solvers/klondike-solver.js`: a Klondike solver that sees every card. Its replay checks each solution
  through `js/games/klondike.js`. It builds the winnable lists and, on the page, notices a move that lost the
  deal. Its complete search tries every move that could help, so when it finds nothing, the deal can't be won.
- `js/solvers/cell-solver.js`: a solver for the games built by `cell-games.js`, one for each that's on offer.
  It tries the most promising position first, over every move the rules allow (one free cell and one empty
  column stand for all), and sends safe cards home as the table does. When it finds nothing, the deal can't be
  won. On the page, it finds the ways to win that Hint follows in these games, and notices a move that lost the
  deal.
- `js/solvers/spider-solver.js`: a Spider solver that sees every card, for checking deals. It searches in
  stages, one between each row dealt, tries a deal several times, and answers with a way to win or gives up:
  it never proves a deal lost. It judges positions as Spider's Hint does (`small` in `js/games/spider.js`). The
  page doesn't load it.
- `js/solvers/sight-player.js`: a player that sees only what a person sees, with each lesson's rule
  switchable. In Klondike it follows Hint; in FreeCell, where every card shows, it plans ahead. It measures the
  odds and isn't loaded by the page.
- `js/data/lessons.js`: the lessons themselves, in the order they're listed.
- `js/data/klondike-deals.js`, `js/data/freecell-deals.js`, `js/data/bakers-deals.js`,
  `js/data/spider-deals.js`, `js/data/odds.js`: generated by the tools below; don't edit them by hand.

### The table (`js/app/`)

The page code, one file per part of the table, in the order `index.html` loads them:

| File | What it does |
| --- | --- |
| `context.js` | The shared table context (below): the state every part reads, the page's fixed elements, and the small helpers they all use |
| `storage.js` | Saving and restoring the game on this device, per game, with the history Undo walks back through |
| `status.js` | The game and deal at the top of the table, the status line, the clock and move count, and what the table says aloud |
| `layout.js` | The table's shape for the stylesheet (columns, free cells, the empty-column mark), card sizes, so the whole table fits the screen, and how far each column fans its cards |
| `animation.js` | Bridges the rules' results to `js/ui/motion.js`, so each card lands with its sound |
| `render.js` | Drawing the piles: stock and waste, free cells, foundations, and the columns |
| `selection.js` | Picking up a card, and what's shown as picked up |
| `moves.js` | Making a move: playing it, recording it for Undo, playing out what follows, and winning. Undo and Play again |
| `advice.js` | Hint, "no moves left", and the watch that works out whether the deal can still be won |
| `input.js` | Taps, drags and the keyboard |
| `statistics.js` | The Statistics dialog, and recording each game's result |
| `lesson-mode.js` | Lessons: the list, a lesson's panel, its steps, and Show me |
| `dealing.js` | Dealing a new game, by number or from a list, and switching games (a game in progress is picked up again) |
| `new-game-dialog.js` | The New game dialog for the game on the table: its modes or levels, winnable deals, a deal by number |
| `games-dialog.js` | The list of games, built from the registry, and choosing one |
| `rules-dialog.js` | The Rules dialog: the game's own `describe.rules` |
| `settings-dialog.js` | The Settings dialog, and applying preferences to the page |
| `menu.js` | The menu: Games, Rules, Lessons, Statistics, Settings |
| `main.js` | Starting up: restoring the game, the first visit, and listening to the window |

`js/ui/motion.js` is the card motion the table uses: gliding, turning over, dealing, sweeping up, shaking,
snapping back, and the win celebrations. It tells the table when each card lands, so the sounds can land
with it.

### Tests and tools

- `tests/`: tests for the rules, the game contract, hint ranking, preferences, statistics, deal numbers, the
  lessons, the odds and the solvers. They include re-solving a sample of the shipped winnable deals and
  replaying a sample of the odds. Run them with `node --test`.
- `tools/deals/`: pre-solves deals and writes the winnable lists, FreeCell's levels, and Baker's Game's
  winnable and impossible deals, which a second search that shares no code with the game then checks. It
  also measures how many Spider deals are won by following Hint alone (see its README).
- `tools/odds/`: plays deals both ways and writes the lessons' odds (see its README).
- `tools/stamp.js`: brings the stamps in `index.html` up to date (below).
- `tools/equivalence/`: a development check that a change leaves the games behaving exactly as before. It plays
  the same seeded random games, lessons and dialogs on two versions in a real browser and compares every step.
  It needs Playwright; see its README.

## Updates and the browser's cache

A browser keeps copies of the files a page loads, by address, for as long as the server says: ten minutes on
GitHub Pages. Someone who comes back just after an update can therefore get the new `index.html` with older
copies of some of its files. That happened when the table was split into `js/app`: the new page ran with the
old `style.css` and game modules, start-up failed, and the table came up empty. Three things now guard against
it:

- **Stamps.** Every file `index.html` loads carries a mark of its contents in its address (`style.css?v=2a59d410`).
  A changed file has a new address, which the browser has no copy of, so it fetches the new file; an unchanged
  file keeps its address and its copy. `node tools/stamp.js` writes the stamps, and `tests/stamps.test.js` fails
  while one is out of date. The same test fails if a script in `js/app` isn't loaded by the page.
- **Nothing is saved before the game is whole.** `App.restored` (set by `js/app/main.js` once the game has been
  restored or dealt) gates `saveGame` and `savePreferences`. A start-up that fails part-way can't write half a
  game over a good save.
- **The page says so.** If `App.started` isn't set once every script has run, an inline script in `index.html`
  shows "The game didn't load properly" with a Reload button, and makes the table inert, so nothing can be
  changed from a broken page. It's inline, with its own styles, so it works whatever else failed to load.

The stamps are a manual step in a project that otherwise has none; the test is what makes forgetting it
visible. Stamping at deploy time (a GitHub Actions workflow publishing the site) would remove the step, at the
cost of a build that the page opened from disk doesn't go through.

## How the table's parts share

Every file is wrapped the same way, so nothing leaks into the page's global scope:

```js
(function (Solitaire) {
  "use strict";
  const App = Solitaire.app;
  // ...
})((globalThis.Solitaire = globalThis.Solitaire || {}));
```

`Solitaire.app` (called `App` in each file) is the one thing the table's parts share. Three kinds of things
live on it:

1. **The table's state**, set up in `context.js`: the game on the table (`App.game`), its position
   (`App.state`), the history, the mode, the deal number, the lesson in progress, and so on. Each part
   reads and writes it as `App.state`, never as a copy, so every part always sees the current value.
2. **Fixed things and helpers** from `context.js`: storage keys, the page's fixed elements (`$`, `board`), and
   small helpers that ask the game on the table (`getPile`, `canMoveTo`, `isWon`). A part copies the ones it
   uses at load (`const { $, getRun, canMoveTo } = App;`), because they never change.
3. **What a part offers the others.** Each file ends with `Object.assign(App, { ... })`, listing the functions
   other parts call, and they call them as `App.render()`, `App.makeMove()`. A function a file doesn't list is
   private to it.

Load order matters only for the copies in (2) and for `main.js`, which starts everything once every part has
loaded. A part may call another part's function at any time after loading, whatever the order.

The tradeoff is deliberate. Modules would make each file's dependencies explicit and checkable. They'd also
need a build step or a local server, and would break opening `index.html` from disk. The tests and tools rely
on loading these files into Node as they are. One object everyone writes to is a weaker boundary, so the
convention carries the weight: a part changes only the state it owns, and calls another part's functions
rather than reaching into its work.

## The game contract

A game module ends with `Solitaire.registerGame({ ... })`. `js/games/registry.js` checks the game against the
contract, and refuses it with a message naming everything that's missing. Then it fills in the defaults and
stores the game in `Solitaire.games[id]`. Games are offered in the order they're registered, which is the
order `index.html` loads them.

### What every game describes about itself

| Member | Meaning |
| --- | --- |
| `id` | Lower-case letters only. It names the game's saves and its statistics records, and `Stats.isBucket` takes only letters |
| `name` | As players see it: "Klondike", "FreeCell", "Baker's Game", "Spider" |
| `table.columns` | How many columns |
| `table.sideUnits`, `table.sideGaps` | Card widths and gaps across a phone on its side, where the piles sit beside the columns |
| `table.stock` | Has a stock (default `false`) |
| `table.waste` | The stock draws to a waste beside it (default: as `table.stock`). Without one, the stock deals a card to each column (Spider), and the table shows one back for each deal left |
| `table.foundations` | How many foundations (default `4`) |
| `table.suitFoundations` | Is each foundation one suit's, marked with it, in the order of `SUITS`? (default `true`). Otherwise they fill in turn with whatever is sent, as Spider's do with finished runs |
| `table.decks` | Packs of 52 in play (default `1`) |
| `table.depth` | For a game whose columns grow long: how many overlapped cards a column should hold without squeezing. The cards are sized so that many fit (default `0`: about ten, as suits Klondike and FreeCell; Spider asks for `18`) |
| `table.hiddenCards` | Deals cards face down (default `false`) |
| `table.cells` | How many free cells (default `0`) |
| `table.emptyColumn` | The mark an empty column shows, where not every card may start one: Klondike's `"K"` (default `""`) |
| `numbering` | How a deal number becomes cards: `"shuffle"` (the default, the seeded shuffle) or a game's own, such as FreeCell's `"microsoft"` |
| `modes` | The modes the game is played in: a list of whole numbers, the first the default, or `null`. Klondike's are draw counts (`[1, 3]`), Spider's are suits (`[1, 2, 4]`) |
| `modeKey` | What the modes count, in a word (`"draw"`, `"suits"`). It names each mode's statistics record and deal list (`klondike-draw3`) |
| `modeDeals` | `true` if the mode changes the cards a deal number deals (Spider's suits). The game's `deal` and `numbered` then take the mode |
| `levels` | Difficulty levels for new deals, each `{ id, name, needs }`, or `null` |
| `groupAutoMoves` | Do the cards it plays out undo together with the move that freed them? (default `false`) |
| `hintFollowsSolver` | May Hint follow the solver's way to win? Only right where every card shows (default `false`) |

### What every game does

Places on the table are named `"tableau0"`.., `"foundation0"`.., `"cell0"`.., `"stock"` and `"waste"`. A
*source* is `{ location, index }`: one card and everything lying on top of it. A move's result says what
happened, with `revealed` listing the ids of cards it turned face up. The game's state is plain data. The
table never looks inside it beyond the piles named here.

- **Dealing:** `deal(random?, mode?)`, `numbered(n, mode?)`. The mode matters only to a game with `modeDeals`.
- **Rules:** `getPile`, `getRun`, `validSource`, `canMoveToColumn`, `canMoveToFoundation`,
  `canPlaceOnFoundation`, `foundationIndex`, `isWon`.
- **Moves:** `moveToColumn`, `moveToFoundation`, each returning a result. A result's `cards` are the cards that
  moved, in the order they land: one, or many when a run moves or a finished run goes home.
- **A tap:** `tapDestination(state, source)` gives the best spot for a card:
  `{ type: "foundation" }`, `{ type: "tableau", col }`, `{ type: "cell", index }`, `{ type: "choose", columns }`
  when several columns fit equally well, `{ type: "none" }` when nothing takes it, or `null` when there is
  nothing to move.
- **Playing out:** `canAutoFinish`, `autoFinishSources`, and `isSafeHome(state, card)`: could any card still
  in play need this one?
- **Advice:** `candidateMoves(state, options)` lists the moves worth considering, best first, for Hint and the
  lessons. `isStuck(state, drawCount)` decides "no moves left".
- **Saving:** `encode(state)` to a short string, `decode(string)`, and `read(saved)`, which also accepts older
  save formats and returns `null` for anything unsound.

### What only some games do

| A game with | Must also provide | Gets by default otherwise |
| --- | --- | --- |
| `table.stock` | `canDraw`, `draw`, `stockCouldHelp` | Never draws; draw returns nothing drawn |
| `table.waste` | `reachableWasteCards` | No waste cards to reach |
| `table.hiddenCards` | `canTurnOver`, `turnOver` | Never turns a card |
| `table.cells` | `canMoveToCell`, `moveToCell` | No cell takes a card |

The registry also adds `modeOf(value)`. It returns the mode given if the game has it, and the game's
first otherwise (`1` for games without modes). Saved settings and dialog values pass through it, so a
game never gets a mode it doesn't have. And it adds `asGame`, the game named as a game of it ("Klondike
game", "FreeCell game"), which leaves a name that already ends in "game" as it is.

A game may also offer `escapeLine(state, mode, seen)`: a line of moves for Hint to play through when nothing
in front of it helps and the stock has no more to give. Klondike's is a way out through the foundations;
Spider's is any moves, however many, that end with a card turned over or a run finished. A move from
`candidateMoves` may carry `line`, the moves it is the first of, and Hint follows those through too:
Spider ranks each move by where a few moves from it lead. And `joins(card, onto)`: do these two cards, one
lying on the other, belong to one run? Where a long column would overflow, the table then shows only an edge
of the cards inside a run (Spider).

`foundationIndex(card, state)` says which foundation a card goes to: its suit's, or for Spider the next
empty one, which is why it takes the state.

### The wording (`describe`)

Everything the table says about the game comes from the game, as strings or functions returning strings:
`summary` (its line in the list of games), `newGame`, `moved`, `autoFinished`, `stuckSummary`, `emptyFoundation`, `foundationBack`, `noMove`,
`columnRejection`, `foundationRejection`. Games with a stock add `drawn`, `stockHint`, `stockLabel(state, mode)`
(what the stock is and what a tap does, for screen readers) and `stockEmpty`; with cells,
`cellRejection`; with modes, `mode(n)` and `modeLabel`; with levels, `levelNote({ level, listed, range, impossible })`.
`tableNote` (something kept in view during play), `foundationFixed`, `sentHome` (a card, or a run, sent to
its foundation by hand), `noHint` (Hint found nothing it would suggest, and the game isn't known to be stuck),
and `winnableNote` (what "Winnable deals only" promises, under that option in the New game dialog) have quiet
defaults. `rules` is a list of
sentences, the first the goal, shown in Menu → Rules; `docs/rules.md` repeats them, and a test keeps the two
the same.

### Beside the game: solvers, deal lists, lessons

These are optional. A game without them still plays; it just goes without what they give.

- **A solver**, `Solitaire.solvers[id] = { solve, search, replay, complete? }`, lets the table notice a move
  that lost the deal, and lets the deal tools check a deal is winnable. Set `complete: true` only if a search
  that finds nothing proves the deal can't be won. With `hintFollowsSolver`, Hint follows the solver's way to
  win.
- **A deal solver**, `Solitaire.dealSolvers[id] = { solve, replay }`, is for a game whose solver can check a
  deal but can't watch a game: Spider's sees every card, takes seconds, and gives up without proving anything
  lost. The table never looks there; the deal tool and the tests load it.
- **Deal lists**, `Solitaire.deals[id]`, are generated by a tool. They're named per mode (`"draw1"`),
  per level (`"easy"`), or `"winnable"` for a game with neither, and may include the `impossible` deals, as a
  few numbers or as a list like the others. They power "Winnable deals only" and levels.
- **Lessons** in `js/data/lessons.js` name their game. They need the game's `candidateMoves` and the table
  notation in `js/core/lessons.js`.

`tests/games.test.js` checks every registered game against the contract: a deal fills the table it
describes, numbered deals repeat and survive saving, Hint has moves to rank, and the words are words. A new
game is covered by registering it.

## Adding a game

1. Write `js/games/<id>.js` in the shape of `klondike.js`: rules with no page code, ending with
   `Solitaire.registerGame({ ... })`. A game played with free cells is a few lines: `freecell.js` passes
   `Solitaire.cellGame` its build rule and wording.
2. Load it in `index.html` after the other games (the order games are offered), and in
   `tests/helpers.js`. It then appears in the list of games, and its New game dialog offers its own modes
   or levels: both are built from the registry.
3. Add its rules to `docs/rules.md`, under a heading with its name.
4. The stylesheet names no game. It lays the table out from the shape the game describes (`table.columns`,
   `table.cells`, `table.emptyColumn`), which `layout.js` puts on the page as `--columns`, `data-cells` and
   `--empty-column`. The foundations lay themselves out for any number of them: a row above the columns, or
   two wide beside them on a phone on its side. A table of another shape needs its rules keyed the same way,
   by shape.
5. Write rule tests beside `tests/freecell.test.js`. The contract test covers the rest.
6. Run `node tools/stamp.js`, then `node --test`. Then play it.

That covers a game that fits the table as it is. The next section says where each family of games doesn't.

## What the next games need

The table was built around Klondike and FreeCell, and some of their shape is still built in. These are the
places a new family would meet it, checked against the code, roughly from least to most work.

### Close cousins (Seahaven Towers, Eight Off, Yukon, Russian)

These fit the contract as it is: columns, foundations, optional cells, optional face-down cards. Baker's Game
was the first: FreeCell's table with another build rule, so it took a build rule, wording, and a list of its
winnable deals. The others need:

- **The top row's width.** On a wide screen the board is as wide as its columns, and the cells and
  foundations share the row above them. FreeCell's 4 + 4 fit over 8 columns, and Seahaven's 4 + 4 over 10.
  Eight Off's 8 cells + 4 foundations don't fit over 8 columns: it needs a second row or smaller cells.
- **A phone on its side.** `table.sideUnits` and `sideGaps` size the cards, and a table with free cells puts
  them in a 2×2 block on the left, mirroring the foundations. That suits four cells; more need another
  arrangement.
- **The rules themselves.** `cell-games.js` deals eight columns and four cells, and lets any card start an
  empty column. Seahaven's ten columns and kings-only spaces, or Eight Off's eight cells, would be more
  options for `Solitaire.cellGame`; Yukon and Russian have no cells, and are nearer Klondike.
- **Lessons and odds.** Baker's Game has no lessons yet. `sight-player.js` and `tools/odds/run.js` check for
  Klondike and FreeCell by id, so measuring a lesson's odds in a new game needs its own player.

### The Spider family (Spiderette, Scorpion, and what Spider still lacks)

Spider is in, and what it needed is now part of the table: twins told apart (a card's `copy`, and a save code
of a letter and a digit for each card), any number of foundations that needn't belong to a suit, a stock that
deals a row with no waste, many cards going home in one move, modes that aren't draw counts (its suits, with
their own statistics records), and cards sized for long columns. Its relatives need less:

- **Spiderette** is Spider with one pack on Klondike's layout: seven columns, four foundations. It would be
  `spider.js` with its sizes passed in, as `cell-games.js` builds FreeCell and Baker's Game from one set of
  rules.
- **Scorpion** moves any face-up card with everything on it, in order or not, and builds by suit. `getRun`
  and `validSource` already leave "what moves together" to the game; its three face-down cards in four
  columns and its three-card stock are the game's own business.

What Spider itself still lacks:

- **A word when a move loses the deal, and a Hint that wins.** Its solver checks deals with every card
  known, and gives up on what it can't win: it can't say a position is lost, and Hint mustn't follow it while
  half the cards are face down. So Hint looks ahead by sight alone, and wins about 87% of one-suit deals,
  42% of two-suit and 6% of four-suit when followed and nothing else (`docs/hint-and-lost-deals.md`).
  Better would mean weighing what the face-down cards might be, which nothing here does.
- **Lessons.** Spider has none, and the lessons' small tables (`js/core/lessons.js`) write cards as one pack.
- **Small cards on an upright phone.** Ten columns across 390 px leave cards 32 px wide. They can be read and
  tapped, but FreeCell's eight columns are roomier. A phone on its side has room.

### Games without columns (Pyramid, Golf, TriPeaks, Clock)

These need more than the contract describes:

- **Where cards are.** Every place on the table today is a pile in a row: columns, cells, foundations, stock,
  waste. In Pyramid each card is covered by two in the row below; TriPeaks' cards sit in peaks; Clock's in a circle. The table
  needs each card's position from the game, and drawing, tapping and motion would work from those positions.
- **Moves that aren't "a run onto a column".** Pairing two cards to 13 and removing them (Pyramid), or
  playing a card one rank above or below the waste (Golf, TriPeaks), don't fit `moveToColumn` and
  `moveToFoundation`. They need a general move (from, to, what happened) the table plays and undoes without
  knowing what it means.
- **Card sizes.** `layout.js` sizes cards so the columns fill the width and fan downward. A pyramid needs its
  rows to fit both ways.

### Picking games

The list of games (`js/app/games-dialog.js`) is one row per game: its name, its `summary`, and whether
there's a game of it in progress. That reads well up to perhaps eight games. Past that, it would want grouping
by family (the cousins, Spider's, the games without columns), and a sketch of each table's shape would help
tell similar games apart.
