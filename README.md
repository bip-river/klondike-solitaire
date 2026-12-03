# Solitaire: Klondike and FreeCell

Classic, mobile-friendly solitaire with a heritage parlor look: Klondike and FreeCell, chosen from the New game dialog. It is meant to be calm: nothing on the table ticks or counts while you play, the line under the table stays quiet until something needs saying, and every control sits in one bar. Built with plain HTML, CSS, and JavaScript. No build tools, package manager, account, installation, or server are required.

## Play

Open [the game](https://bip-river.github.io/klondike-solitaire/) after GitHub Pages is enabled, or open `index.html` locally in a modern browser.

## Features

- Two games, each with its own saved game in progress: switch in the New game dialog and pick up the other game where you left it
- FreeCell: four free cells, eight columns, sequences that move together when the free cells and empty columns allow it (the table shows how many cards can move right now), and cards that go home on their own once no other card could need them, undone together with the move that freed them
- Klondike: Draw One and Draw Three game modes, with a three-card waste fan in Draw Three
- Winnable deals only (on by default for Klondike): every Klondike deal offered has been solved ahead of time by a solver that could see every card, and the solution replayed through the game's own rules (see below)
- Numbered deals: every deal has a number, shown on the quiet line under the table, in the New game dialog and when you win
- No clock, score or move counter on the table while you play: the time and moves are kept and shown when you win, and in Statistics
- Lifetime statistics for each game and draw mode: games played and won, win rate, current and best winning streak, fastest win and fewest moves. The win message says how your run is going and names any personal best just set
- Standard 52-card Klondike deal with seven tableau columns
- Four suit foundations, built from Ace through King
- Alternating-color tableau sequences, built in descending order
- Tap a card to send it to the best spot: its foundation if it can go there, otherwise the one column that takes it. When two columns fit equally well, both are highlighted so you can choose
- Drag cards with a finger, pen, or mouse; a near-miss drop still lands on the legal pile it overlaps most
- Optional tap-to-select mode (Settings → Tapping a card): tap a card, then tap where it goes, or tap it again to move it to the best spot
- Clear feedback when a move isn't allowed, explaining what the card needs
- Legal destination highlighting and move hints that skip moves which change nothing, ranked the way a good player would think: turn over hidden cards (the biggest pile first), keep cards in play while the other colour still needs them, and empty a column only when a king is ready for it
- The Coach (part of the full version, on by default there): hints say why the move helps; undoing a move that passed up a clearly better one says what it cost and lights the better move; and when no moves are left, "Show where it turned" goes back to the last such move (see below)
- Clear "No moves left" notice when nothing useful can be played, even after cycling the stock (Draw Three accounts for which cards actually come up), with Restart this deal and New game options, and Undo or the Coach's "Show where it turned"
- Unlimited undo, and "Restart this deal" to replay the same cards from the start
- Settings in three groups: Play (tapping a card, the Hint button, the Coach, sending cards home when there's nothing to decide), Look (card text, animation, high contrast) and Sound (one slider; all the way down is off)
- Local save and restore of the current game, opening deal, move history, time, mode, and preferences
- Larger card text, high-contrast display, and card animation that follow the device's contrast and reduced-motion settings by default
- Optional card sounds synthesized in the browser (no audio files): soft taps, paper swishes, a flick when a hidden card turns over, foundation chimes that climb a scale from Ace to King, a gentle bump for a refused move, and a closing chord on a win
- Card animation: dealing from the stock, springy moves, 3D flips for turned and drawn cards, a glow as cards reach a foundation, a tilt while dragging, and a fountain of cards when you win (all follow the animation setting)
- One control bar: New game, Undo, Hint and Menu (Statistics and Settings), at the bottom of a phone within thumb reach, in a rail on the right of a phone on its side, and under the table on larger screens
- Mobile-first layout: cards are sized to fit the whole table on screen, and phones in landscape put the piles beside the tableau
- Keyboard play: Tab to a card or pile, Enter or Space to act, Escape to cancel a selection

## Rules

### Klondike

- Build tableau columns downward in alternating colors (for example, a black 8 on a red 9).
- Only a King can start an empty tableau column.
- Build each foundation upward by suit, starting with an Ace.
- Draw one or three cards at a time, depending on the selected mode.
- When the stock is empty, recycle the waste pile.
- Move a face-up sequence together when its first card fits the destination column.
- Turning the waste pile over keeps the cards in the order they were drawn.

### FreeCell

- All 52 cards are dealt face up into eight columns.
- Build tableau columns downward in alternating colors. Any card can start an empty column.
- Each of the four free cells holds one card.
- Build each foundation upward by suit, starting with an Ace. Cards on the foundations stay there.
- A sequence moves together when there is room to move it one card at a time: one more card than the empty free cells, doubled for each empty column that isn't the destination.
- A card goes to its foundation automatically when no card left in play could still need it (an Ace or 2, or any card once both foundations of the other color reach the rank below it). This can be turned off in Settings (Send cards home when there's nothing to decide).

## Winnable deals

Every deal has a number: deal N is the deck shuffled by a seeded random generator started from N, so the same number always gives the same cards.

With **Winnable deals only** on (the default), Klondike deals come from a list of numbers checked ahead of time, one list for Draw One and one for Draw Three. A deal is on the list only if a solver found a way to win it, and that solution was then played move by move through the game's own rules and ended in a win. The solver sees every card, including the face-down ones, which is how solitaire solvers define "winnable": a player who can't see them can still lose a winnable deal by guessing wrong, and the game says so.

The list makes no claim about deals left off it. Of deals 1 to 10,000:

| | On the list | Solver gave up (effort limit) | Solver ran out of moves to try |
|---|---|---|---|
| Draw One | 8,132 (81%) | 1,608 | 260 |
| Draw Three | 7,194 (72%) | 1,917 | 889 |

Neither kind of miss proves a deal can't be won, so some winnable deals are missing, and they are the ones the solver found hardest. The list probably leans towards deals with a clearer way through, more so in Draw Three, though what a solver finds hard and what a player finds hard won't always match. The option's note in the New game dialog says so.

The list is dealt in a shuffled order kept on the device, one order per draw mode, so no listed deal comes round twice until every one has been dealt: 8,132 Draw One deals, or 7,194 Draw Three. Turn the option off to play any of a million deals, unchecked. FreeCell has no list yet.

The lists are written by `tools/deals/solve.js` (see `tools/deals/README.md`).

## Statistics

Statistics (in the Menu) shows a record for Klondike Draw One, Klondike Draw Three and FreeCell.

- A game counts once you make a move in it. Dealing again before touching the cards doesn't count.
- A game ends won, or not won if you deal new cards before finishing it. The New game dialog says so before you deal over a game that counts.
- Undo and Restart this deal keep the same game going. Restarting in a different draw mode ends it, not won.
- Switching to the other game leaves this one saved and still going.
- A game still in progress isn't in the figures yet, so games played is always games won plus games not won.
- Deals from Winnable deals only and unchecked deals count together, so with that option on, win rates run higher than they would on random deals.

Statistics can be erased from the same dialog (it asks twice).

## The Coach

The Coach teaches a player who knows the rules to play better. It speaks only when you ask: when you tap Hint, when you undo, and when you run out of moves. It never interrupts a move.

### Hints that say why

Tap Hint and the move glows on the table while the line under it gives the reason, for example:

- "It turns over a card in the column hiding the most (6)." (Klondike)
- "It can go home, but a black 4 may still need it." (Klondike: a hint that sends a card home early says what it costs)
- "It empties a column, doubling how many cards can move at once." (FreeCell)
- "It uncovers the 2 of clubs, at the cost of a free cell." (FreeCell)

The glow stays until your next move, so the reason never loses its cards, and a screen reader hears the move as well ("Move the 9 of diamonds onto the 10 of clubs: …").

### Learning from a mistake

You are free to make any move. If you undo one that passed up a clearly better move, the Coach says what it cost and lights the better move:

- "That used a free cell. Better: it uncovers the 9 of spades without using a free cell." (FreeCell)
- "A black 4 may still need that card. Better: it turns over a card in the column hiding the most (2)." (Klondike)
- "That didn't open anything up. Better: …" (a move that changed nothing)

Undoing a move that was as good as the best, or nearly, says nothing, so a slip of the finger isn't treated as a lesson. Draws from the stock, the automatic moves and bringing a card back down from a foundation never get a lesson.

When no moves are left, the dialog offers **Show where it turned**: it takes the game back to the last move that passed up a clearly better one, with the same lesson and the better move lit. If there was no such move, it says so ("With cards hidden, some deals turn on luck" in Klondike).

"Clearly better" means the hints rank the other move at least 20 points higher, on their own scale, and rank it as a good move (40 or more): see `js/core/coach.js`. The ranking only uses what is on the table, so in Klondike the Coach never uses the hidden cards. A lesson fits three lines under the table on a 320-pixel phone (a test checks every combination).

### Free and full version

The rules, both games, the plain hints ("Try moving the 9 of diamonds onto the 10 of clubs.") and Undo are free; the Coach is part of the full version, and can be switched off in Settings. Until the App Store version adds the purchase, everything is unlocked here; open the page with `?free` at the end of its address (for example `index.html?free`) to see the free version, where Settings shows the Coach as part of the full version.

## Saved games and privacy

Each game's game in progress, the preferences, the statistics, and where each draw mode is in its list of winnable deals are stored in the browser's local storage on the device being used. There are no accounts or remote game-progress services. Clearing browser site data will remove the saved game. A saved game is not automatically shared between browsers or devices.

## Run locally

No installation is needed. Double-click `index.html` or serve this directory with any static web server.

## Enable GitHub Pages

1. Open the repository's **Settings**.
2. Select **Pages** in the sidebar.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select branch **main** and folder **/(root)**, then save.
5. Wait for GitHub to publish the site. Its URL will be `https://bip-river.github.io/klondike-solitaire/`.

## Manual release checklist

- [ ] Run `node --test` and verify every test passes.
- [ ] Open the game on a phone (portrait and landscape) and in a desktop browser; the whole table should fit without scrolling.
- [ ] Start a Draw One game and verify stock, waste, tableau, and foundations.
- [ ] Start a Draw Three game and verify three-card dealing, and that recycling the waste keeps the draw order.
- [ ] Tap a card that has one destination and verify it moves there; tap one with two possible columns and verify both are highlighted.
- [ ] Drag a single card and a multi-card sequence with a finger and with a mouse; drop on an illegal pile and verify it springs back with a reason.
- [ ] Tap a foundation card, then a highlighted column, and verify it moves back down.
- [ ] Verify undo restores the previous board.
- [ ] Use New game → Restart this deal and verify the same cards are dealt.
- [ ] Verify the game, draw mode and deal number show on the quiet line under the table, the deal in the New game dialog ("checked winnable" for Klondike with Winnable deals only on), and in the win message with the time and moves.
- [ ] Turn Winnable deals only off, deal, and verify the dialog no longer says "checked winnable"; reload and verify the setting is kept.
- [ ] Play a few moves and verify the line under the table stays quiet; verify it explains a refused move.
- [ ] Reload the page and verify the current game is restored; reload a won game and verify the win message shows the same time.
- [ ] Open Menu → Settings, change settings, reload, and verify preferences persist. Turn off the Hint button and verify it leaves the bar.
- [ ] Test hints, the tap-to-select setting, and automatic endgame completion.
- [ ] Tap Hint and verify the move glows until your next move and the line under the table says why; turn the Coach off in Settings and verify the plain "Try moving…" hint returns. Open the page with `?free` and verify the plain hint, and that Settings shows the Coach as part of the full version.
- [ ] Make a move that changes nothing while a hidden card could be turned over, then Undo: verify the lesson and the lit better move. Play until no moves are left and verify "Show where it turned" goes back to a mistake.
- [ ] Test keyboard play and the high-contrast/larger-text settings.
- [ ] Choose FreeCell in the New game dialog; verify eight columns, four free cells, no stock, "Can move" on the line under the table, and that Aces and 2s go home on their own.
- [ ] In FreeCell, move a card to a free cell by tap and by drag; try a sequence longer than the "Can move" number and verify the reason given.
- [ ] Undo in FreeCell after a move that sent cards home automatically; verify they come back with it.
- [ ] Switch back to Klondike with "Continue saved Klondike game" and verify it is exactly where you left it; reload and verify the last game played opens.
- [ ] Make a move, deal new cards, and verify Statistics shows one game played and not won; win a game and verify the win message gives the record and the Statistics dialog shows the time and moves.
- [ ] Verify Undo and Restart this deal don't add a game, and that switching to FreeCell and back doesn't either.
- [ ] Run `tools/equivalence/check.sh` after any change meant to leave behavior alone (see `tools/equivalence/README.md`).

## Project files

The code is split so each game brings only its own rules; the table, cards, sounds, motion and preferences are shared.

- `index.html` — page structure and dialogs; loads the scripts below in order
- `style.css` — table, cards, mobile-first responsive layout, and presentation preferences
- `js/core/cards.js` — suits, ranks, card names and colours, the shuffled deck (with an optional seeded random source, so a deal can be replayed from a number), and the one-letter card codes used in saves
- `js/core/deal-numbers.js` — deal numbers: reading a game's checked-winnable list and choosing the next deal from it
- `js/core/stats.js` — lifetime statistics: the record for each game and draw mode, wins, games not won, streaks and personal bests, and checking stored figures
- `js/core/preferences.js` — device preferences shared by every game, and checking saved ones
- `js/core/unlock.js` — what the full version unlocks (the Coach); a stand-in that unlocks everything until the purchase is added, except with `?free` in the address
- `js/core/coach.js` — the Coach's lessons from mistakes: whether a move passed up a clearly better one, and the last such move in a game, using the games' own hint ranking and wording
- `js/core/sound.js` — the synthesized card sounds
- `js/ui/motion.js` — card motion: gliding, flipping, dealing, shaking, snapping back, and the win fountain
- `js/games/klondike.js` — Klondike's rules with no page code: dealing, legal moves, the best spot for a tap, automatic finishing, hints and why each one helps, "no moves left", the save format, and the wording of rule explanations
- `js/games/freecell.js` — FreeCell's rules in the same shape: dealing, legal moves and how many cards can move together, free cells, the best spot for a tap, safe automatic moves, hints and why each one helps, "no moves left", the save format, and the wording
- `js/solvers/klondike-solver.js` — a Klondike solver that sees every card, with a replay that checks its solutions through `js/games/klondike.js`; used to build the winnable lists, not loaded by the page
- `js/data/klondike-deals.js` — the checked-winnable Klondike deal numbers, generated by `tools/deals/solve.js`
- `js/app.js` — the table: card sizing, drawing the piles, tap/drag/keyboard input, clock, undo, dialogs, switching games, and saving on this device. Each game describes its table (stock and waste or free cells, the number of columns), and the table asks it every rule question.
- `tests/` — tests for the rules, hints and the Coach's reasons and lessons, preferences, statistics, deal numbers and the solver, including re-solving a sample of the shipped winnable deals
- `tools/deals/` — the tool that pre-solves deals and writes the winnable lists (see its README)
- `tools/equivalence/` — a development check that a change leaves the games behaving exactly as before (needs Playwright; see its README)

The scripts are plain files that share one `Solitaire` global, not ES modules, because browsers refuse to load modules from a page opened straight from disk.

## Tests

The rules are tested with Node's built-in test runner (Node 18 or later; nothing to install):

```sh
node --test
```

To check that a refactor changes nothing a player could see, `tools/equivalence/check.sh` plays the same seeded games in a headless browser before and after the change and compares every step (see `tools/equivalence/README.md`).

## License

MIT. See [LICENSE](LICENSE).
