# Solitaire: Klondike and FreeCell

Classic, mobile-friendly solitaire with a heritage parlor look: Klondike and FreeCell, chosen from the New game dialog, with short hands-on lessons for both. It is meant to be calm: nothing on the table ticks or counts while you play, the line under the table stays quiet until something needs saying, and every control sits in one bar. Built with plain HTML, CSS, and JavaScript. No build tools, package manager, account, installation, or server are required.

## Play

Open [the game](https://bip-river.github.io/klondike-solitaire/) after GitHub Pages is enabled, or open `index.html` locally in a modern browser.

## Features

- Lessons (in the Menu): eleven short, hands-on lessons on a small table, from how to play, to playing better, to thinking ahead. Wrong answers play out, so you see what the move cost, and a Play better lesson ends with what its rule is worth over 10,000 deals when that's clearly something (see below). A Think ahead lesson sets a goal several moves away, and the move that puts it out of reach is answered with what it broke. A first visit offers one, once, and "No moves left" suggests one
- Two games, each with its own saved game in progress: switch in the New game dialog and pick up the other game where you left it
- FreeCell: four free cells, eight columns, sequences that move together when the free cells and empty columns allow it (the table shows how many cards can move right now), and cards that go home on their own once no other card could need them, undone together with the move that freed them
- Klondike: Draw One and Draw Three game modes, with a three-card waste fan in Draw Three
- Winnable deals only (on by default for Klondike): every Klondike deal offered has been solved ahead of time by a solver that could see every card, and the solution replayed through the game's own rules (see below)
- Numbered deals: every deal has a number, shown on the quiet line under the table, in the New game dialog and when you win. Type a number into the New game dialog to play that deal. FreeCell's numbers are Microsoft's, so FreeCell deal #617 here is deal #617 in Windows FreeCell and in published solutions (see [FreeCell deals and difficulty](#freecell-deals-and-difficulty))
- FreeCell difficulty levels: Easy, Medium, Hard and Expert, from Microsoft's first 32,000 deals rated by the fewest free cells each needs to be won, or Any of a million deals, leaving out the 8 that can't be won
- No clock, score or move counter on the table while you play: the time and moves are kept and shown when you win, and in Statistics
- Lifetime statistics for each game and draw mode: games played and won, win rate, current and best winning streak, fastest win and fewest moves. The win message says how your run is going and names any personal best just set
- Standard 52-card Klondike deal with seven tableau columns
- Four suit foundations, built from Ace through King
- Alternating-color tableau sequences, built in descending order
- Tap a card to send it to the best spot: its foundation if it can go there, otherwise the one column that takes it. When two columns fit equally well, both are highlighted so you can choose
- Drag cards with a finger, pen, or mouse; a near-miss drop still lands on the legal pile it overlaps most
- Optional tap-to-select mode (Settings → Tapping a card): tap a card, then tap where it goes, or tap it again to move it to the best spot
- Clear feedback when a move isn't allowed, explaining what the card needs
- Legal destination highlighting and move hints that skip moves which change nothing, ranked the way a good player would think: turn over hidden cards (the biggest pile first), keep a card out of its foundation while a card that fits on it is still out of sight, empty a column only when a king is ready for it, and, once nothing else helps, bring cards back down from a foundation so that a hidden card, a stock card or a table card can come into play. Hint follows such a way out through over the next presses, and never suggests a move back to a position the game has already had, so following it can't go round in circles. In Klondike it judges only by what you can see. In FreeCell, where every card shows, it follows a way to win found by the solver (see [Hint in FreeCell](#hint-in-freecell))
- Clear "No moves left" notice when nothing useful can be played, even after cycling the stock (Draw Three accounts for which cards actually come up) or bringing cards back down from a foundation, with Undo, Restart this deal, and New game options. When moves are left but each goes back to a position you've already had, Hint says that instead
- Unlimited undo, and "Restart this deal" to replay the same cards from the start
- In Klondike, a quiet word when a move has lost a deal that could have been won: "That move lost this deal. Undo" (see below)
- Settings in three groups: Play (tapping a card, the Hint button, sending cards home when there's nothing to decide, saying when a move loses the deal), Look (card text, animation, high contrast) and Sound (one slider, all the way down is off, that plays a tap at its level as it moves; and the table's feel, Calm or Lively)
- Local save and restore of the current game, opening deal, move history, time, mode, and preferences
- Larger card text, high-contrast display, and card animation that follow the device's contrast and reduced-motion settings by default
- Optional card sounds synthesized in the browser (no audio files), timed to the cards: a soft tap as a card lands (not as it sets off), paper swishes, a flick as a hidden card turns over, foundation chimes that climb a scale from Ace to King, a gentle bump for a refused move (and for tapping an empty stock), one soft low note with "That move lost this deal", two small notes for a lesson answered well and a gentle one for a miss, and a closing chord on a win that climbs one step higher for a personal best
- Card animation: dealing from the stock, springy moves, cards that turn over showing both sides (in place, out of the stock, and back into it when the waste is turned over or a draw is undone), the card underneath staying in sight as one lands on or leaves a foundation or the waste, a glow as cards reach a foundation, endgame cards going home one after another, a tilt while dragging, and one of three celebrations when you win (all follow the animation setting)
- Two feels for the table. Calm (the default) sounds only for what happens to the cards and for news worth hearing. Lively adds sounds when you pick up or choose a card, ask for a hint, or get a choice of two columns, a crisper click into a free cell, the cards swept up and riffled before each new deal, and windows that ease in
- One control bar: New game, Undo, Hint and Menu (Lessons, Statistics and Settings), at the bottom of a phone within thumb reach, in a rail on the right of a phone on its side, and under the table on larger screens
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

## Lessons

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

## Hint in FreeCell

Every card shows in FreeCell, so Hint can follow a way to win without giving away anything you couldn't see. The solver (`js/solvers/freecell-solver.js`) looks for one in the background as you play, and Hint suggests its next move.

- **Following Hint wins.** On 200 deals (1 to 200 as FreeCell numbered them before it took Microsoft's numbers), pressing Hint and making the move it shows won all 200. On deals 1 to 100 it also won all 100 with Settings → Send cards home when there's nothing to decide turned off; Hint then suggests sending those cards home itself. The Hint before this one won 28 of the 200.
- **While the solver is still looking,** Hint says "Looking for a way to win…" and shows the move as soon as there is one. Most positions take a few milliseconds. Following Hint through those 200 deals, with a second between moves, 2 of 12,306 presses waited more than a tenth of a second, the longest 0.4 s, on a desktop computer. A phone is slower, and the first press of a hard deal can take a second or two.
- **If the solver gives up** on a position (after 100,000 positions), Hint uses its own ranking until the solver finds a way again. From the deal, that happens on about 1 in 70 of Microsoft's deals: 464 of the first 32,000 (and 12 of deals 1 to 600). It happened on 1 of the earlier numbering's deals 1 to 600, which the solver's weights were tuned on, and 2 of the next 600, so Microsoft's deals are harder for it; why isn't known.
- **Once the deal can't be won,** Hint names the move that lost it and offers to go back, as the warning does, even with the warning turned off: "That move lost this deal. Undo".
- **Cheap while you keep to a way to win.** The way to win found for one position is checked on the next one first, through the rules, so a move that keeps to it costs a replay rather than a search.
- Turning Hint off in Settings stops the solver too, unless the warning is on.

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
- **FreeCell too,** with the solver that FreeCell's Hint follows. Its search always tries every move, so when it finds nothing that's already a proof, with no second search. Following today's Hint never loses a FreeCell deal, so it was measured on games played by the Hint before it, on deals 1 to 100 (as FreeCell numbered them then, before it took Microsoft's numbers), with a second of thinking after each move: 92 deals lost; 81 named right after the losing move, 1 two moves later, 10 with nothing said. Thinking per game: half the games under 0.3 s, 9 in 10 under 4.4 s, the most 33 s. The two costliest: a game that wandered for 400 moves through a deal the solver often couldn't settle quickly (about 30 s), and a hard deal on which every move left the solver's way to win, so each move needed a fresh search (26 s over 83 moves).
- **Only while play is still.** It starts 0.6 s after your last touch or key press, once no card is being dragged or moving, and works a few milliseconds at a time. A touch stops it after the few milliseconds it's in, until the next pause. So play never shares the phone with it, and answers come a little later: after the pause, plus the thinking. FreeCell's Hint, when you press it and it says "Looking for a way to win…", thinks right away, as you asked.
- **Not in lessons.** Settings → Say when a move loses the deal turns it off.

## Statistics

Statistics (in the Menu) shows a record for Klondike Draw One, Klondike Draw Three and FreeCell.

- A game counts once you make a move in it. Dealing again before touching the cards doesn't count.
- A game ends won, or not won if you deal new cards before finishing it. The New game dialog says so before you deal over a game that counts.
- Undo and Restart this deal keep the same game going. Restarting in a different draw mode ends it, not won.
- Switching to the other game leaves this one saved and still going.
- A game still in progress isn't in the figures yet, so games played is always games won plus games not won.
- Deals from Winnable deals only and unchecked deals count together, so with that option on, win rates run higher than they would on random deals. FreeCell's difficulty levels count together too.

Statistics can be erased from the same dialog (it asks twice).

## Saved games and privacy

Each game's game in progress, the preferences, the statistics, the lessons you've finished (and whether a first visit was offered one), and where each draw mode is in its list of winnable deals are stored in the browser's local storage on the device being used. There are no accounts or remote game-progress services. Clearing browser site data will remove the saved game. A saved game is not automatically shared between browsers or devices.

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
- [ ] In the New game dialog, type 617 for FreeCell and verify it says Expert and deals 7♦ A♦ 5♣ 3♠ 5♠ 8♣ 2♦ A♥ across the top row; choose Difficulty Expert and verify the line under the table names the level; type 6.5 and verify it's refused.
- [ ] Tap a card that has one destination and verify it moves there; tap one with two possible columns and verify both are highlighted.
- [ ] Drag a single card and a multi-card sequence with a finger and with a mouse; drop on an illegal pile and verify it springs back with a reason.
- [ ] Tap a foundation card, then a highlighted column, and verify it moves back down. Tap a foundation card, then another foundation, and verify that one's card is chosen instead.
- [ ] Verify undo restores the previous board.
- [ ] Use New game → Restart this deal and verify the same cards are dealt.
- [ ] Verify the game, draw mode and deal number show on the quiet line under the table, the deal in the New game dialog ("checked winnable" for Klondike with Winnable deals only on), and in the win message with the time and moves.
- [ ] Turn Winnable deals only off, deal, and verify the dialog no longer says "checked winnable"; reload and verify the setting is kept.
- [ ] Play a few moves and verify the line under the table stays quiet; verify it explains a refused move.
- [ ] Reload the page and verify the current game is restored; reload a won game and verify the win message shows the same time.
- [ ] Open Menu → Settings, change settings, reload, and verify preferences persist. Turn off the Hint button and verify it leaves the bar.
- [ ] Test hints, the tap-to-select setting, and automatic endgame completion: the cards should go home one after another, each chiming as it lands, and the celebration start once the last has landed.
- [ ] With sound on, tap a card to a column and to a foundation and verify the tap and chime come as the card lands, and the flick as the card under it turns over (both sides show). Draw, undo the draw, and turn the waste over: the cards turn as they travel, and the waste and foundations never show a gap under a moving card. Tap an empty stock with an empty waste and verify the bump and the reason. Move the volume slider and hear a tap at each level.
- [ ] Choose Settings → Table feel → Lively: verify sounds for picking up and choosing a card and for Hint, that dealing new cards (same game) sweeps the table up first, and that windows ease in. Back on Calm, none of these play, and the table deals as before.
- [ ] Open Menu → Lessons and take one of each kind: in a walkthrough, verify only the glowing move is allowed; in a puzzle, verify Show me lights the answer, then make the tempting wrong move and verify it plays out with the stuck card outlined, then Try again.
- [ ] Leave a lesson part-way (New game becomes Leave in the bar) and verify your game, its time and Statistics are untouched; reload during a lesson and verify your game comes back. Verify finished lessons are ticked in the list.
- [ ] Finish "Dig where it's deepest" and "Keep a column empty" and verify the By the numbers screen comes before the end, then Finish. Finish "Hold a card back" and verify it ends without one.
- [ ] Take "Every cell needs a way out": tap the 9♦ so it goes to the free cell, and verify that once it lands the lesson says "Locked: …" with the 3♥ and 8♣ outlined. Undo, and verify the question comes back and play goes on. Follow Show me to the goal and verify the free cell is used only by the last move but one, for the J♦.
- [ ] In Klondike, put a king from the waste into the only empty column while another king is still hidden, or make another move that can lose a deal: verify that when the deal can no longer be won the line under the table says "That move lost this deal. Undo", that Undo takes the move back, and that turning off Settings → Say when a move loses the deal stops it.
- [ ] On a phone, play a hard FreeCell deal quickly, a move every second or so: verify the cards drag and land as smoothly as with Settings → Say when a move loses the deal turned off, and that a warning or Hint answer still comes once you pause.
- [ ] In FreeCell, press Hint and make the move it shows, again and again, and verify it wins the deal. On a deal the solver needs a moment for, the first press says "Looking for a way to win…" and the move appears by itself.
- [ ] In Klondike, reach a point where nothing on the table or in the stock helps but a foundation card could come back down onto a column and free a hidden card, or make room for a stock card: verify there's no "No moves left", and that pressing Hint again and again plays that way out through (the card back down, then the card it lets in).
- [ ] Clear the site's data and reload: verify the one-line lesson offer under the table, that a move ends it, and that it doesn't come back after a reload. Play until no moves are left and verify the dialog suggests a lesson you haven't finished.
- [ ] Take a lesson on a small phone (320 px wide) and in landscape: the table and the lesson's words should fit without scrolling, and the cards keep one size from step to step.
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
- `js/core/deal-numbers.js` — deal numbers: reading a game's named lists of checked-winnable deals (Klondike's per draw mode, FreeCell's per difficulty level), choosing the next deal, skipping deals known to be impossible, and reading a typed number
- `js/core/stats.js` — lifetime statistics: the record for each game and draw mode, wins, games not won, streaks and personal bests, and checking stored figures
- `js/core/preferences.js` — device preferences shared by every game, and checking saved ones
- `js/core/sound.js` — the synthesized card sounds, and which of them the Calm and Lively feels play
- `js/core/lessons.js` — the lessons' working parts with no page code: setting out a lesson's table, naming, finding and checking moves, and the search behind plan steps (is the goal still in reach, and the shortest way there)
- `js/data/lessons.js` — the lessons themselves, in the order they are listed
- `js/core/lost-move.js` — noticing the move that lost a deal: from the game's positions so far, a little at a time, which move turned a position that could be won into one that can't, if one did
- `js/core/hints.js` — what Hint suggests next, for any game: in FreeCell, the next move of a way to win found by the solver; otherwise the best move by the game's ranking, then the stock, then (in Klondike) a way out through the foundations, never back to a position the game has had. The table and the odds player both ask it
- `js/data/odds.js` — how often each Play better lesson's rule won, played both ways over 10,000 deals; generated by `tools/odds/run.js`
- `js/ui/motion.js` — card motion: gliding, turning over (with copies of cards for the moments the table no longer holds them), dealing, sweeping up, shaking, snapping back, and the win celebrations. It tells the table when each card lands, so the sounds can land with it
- `js/games/klondike.js` — Klondike's rules with no page code: dealing, legal moves, the best spot for a tap, automatic finishing, hints ranked by what each move does, "no moves left", the save format, and the wording of rule explanations
- `js/games/freecell.js` — FreeCell's rules in the same shape: dealing (numbered deals are Microsoft's), its difficulty levels, legal moves and how many cards can move together, free cells, the best spot for a tap, safe automatic moves, ranked hints, "no moves left", the save format, and the wording
- `js/solvers/klondike-solver.js` — a Klondike solver that sees every card, with a replay that checks its solutions through `js/games/klondike.js`; used to build the winnable lists and, on the page, to notice a move that lost the deal. Its complete search tries every move that could help, so when it finds nothing, the deal can't be won
- `js/solvers/freecell-solver.js` — a FreeCell solver: the most promising position first, over every move the rules allow (one free cell and one empty column standing for all), sending safe cards home as the table does. When it finds nothing, the deal can't be won. On the page, it finds the ways to win that FreeCell's Hint follows, and notices a move that lost the deal
- `js/solvers/sight-player.js` — a player that sees only what a person sees, with each lesson's rule switchable: in Klondike it follows Hint, in FreeCell (where every card shows) it plans ahead; used to measure the odds, not loaded by the page
- `js/data/klondike-deals.js` — the checked-winnable Klondike deal numbers, generated by `tools/deals/solve.js`
- `js/data/freecell-deals.js` — FreeCell's difficulty levels and the deals that can't be won, generated by `tools/deals/freecell.js` from published lists, each deal solved and replayed here
- `js/app.js` — the table: card sizing, drawing the piles, tap/drag/keyboard input, clock, undo, dialogs, switching games, lessons, and saving on this device. Each game describes its table (stock and waste or free cells, the number of columns), and the table asks it every rule question.
- `tests/` — tests for the rules, hint ranking, preferences, statistics, deal numbers, the lessons, the odds and the solvers, including re-solving a sample of the shipped winnable deals and playing a sample of the odds again
- `tools/deals/` — the tools that pre-solve deals and write the winnable lists and FreeCell's levels (see its README)
- `tools/odds/` — the tool that plays deals both ways and writes the lessons' odds (see its README)
- `tools/equivalence/` — a development check that a change leaves the games behaving exactly as before (needs Playwright; see its README)

The scripts are plain files that share one `Solitaire` global, not ES modules, because browsers refuse to load modules from a page opened straight from disk.

## Tests

The rules are tested with Node's built-in test runner (Node 18 or later; nothing to install):

```sh
node --test
```

To check that a refactor changes nothing a player could see, `tools/equivalence/check.sh` plays the same seeded games in a headless browser before and after the change and compares every step (see `tools/equivalence/README.md`).

## License

MIT. See [LICENSE](LICENSE). FreeCell's difficulty ratings and list of impossible deals come from two MIT-licensed projects, credited with their notice in `js/data/freecell-deals.js`.
