# Solitaire: Klondike, FreeCell, Baker's Game and Spider

Classic, mobile-friendly solitaire with a heritage parlor look: Klondike, FreeCell, Baker's Game and Spider, chosen by tapping the game's name at the top of the table, with short hands-on lessons for Klondike and FreeCell. It is meant to be calm: nothing on the table ticks or counts while you play, the line under the table stays quiet until something needs saying, and every control sits in one bar. Built with plain HTML, CSS, and JavaScript. No build tools, package manager, account, installation, or server are required.

## Play

Open [the game](https://bip-river.github.io/klondike-solitaire/) after GitHub Pages is enabled, or open `index.html` locally in a modern browser.

## Features

- Lessons (in the Menu): eleven short, hands-on lessons on a small table, from how to play, to playing better, to thinking ahead. Wrong answers play out, so you see what the move cost, and a Play better lesson ends with what its rule is worth over 10,000 deals when that's clearly something (see [Lessons](docs/lessons.md)). A Think ahead lesson sets a goal several moves away, and the move that puts it out of reach is answered with what it broke. A first visit offers one, once, and "No moves left" suggests one
- Four games, each with its own saved game in progress: tap the game's name at the top of the table (or Menu → Games) to switch, and pick up another game where you left it. The list is built from the games the code registers, so a new game appears in it on its own
- Rules for the game on the table in Menu → Rules, from the game's own module
- FreeCell: four free cells, eight columns, sequences that move together when the free cells and empty columns allow it (the table shows how many cards can move right now), and cards that go home on their own once no other card could need them, undone together with the move that freed them
- Baker's Game: FreeCell's older relative, on the same table, with columns built down by suit. It shares FreeCell's free cells, sequence moves, Hint that follows a way to win, and numbered deals. Every card its foundation is ready for goes home on its own, since no other card can need it
- Spider: two packs in ten columns, in one, two or four suits. Build down on any suit, move only cards in one suit and in order, and a finished run from King to Ace leaves the table. The stock deals a card to every column, whenever you like. Each version keeps its own statistics, and a deal number gives the same ranks in all three, so the same deal can be tried at each difficulty. New deals come from a list of deals checked winnable for the number of suits chosen (see [Spider deals](docs/deals.md#spider-deals)). Hint sees only what you see and looks a few moves ahead; there's no word when a move loses the deal (see [Hint in Spider](docs/hint-and-lost-deals.md#hint-in-spider))
- Klondike: Draw One and Draw Three game modes, with a three-card waste fan in Draw Three
- Winnable deals only (on by default for Klondike, Baker's Game and Spider): every deal offered has been solved ahead of time by a solver that could see every card, and the solution replayed through the game's own rules. About one Baker's Game deal in four can't be won, and its list leaves exactly those out. Spider has a list for each number of suits; in four suits the solver found no way to win about one deal in six, and those are left out (see [Deals](docs/deals.md))
- Numbered deals: every deal has a number, shown at the top of the table beside the game's name, in the New game dialog and when you win. Type a number into the New game dialog to play that deal. FreeCell's and Baker's Game's numbers are Microsoft's, so FreeCell deal #617 here is deal #617 in Windows FreeCell and in published solutions (see [FreeCell deals and difficulty](docs/deals.md#freecell-deals-and-difficulty))
- FreeCell difficulty levels: Easy, Medium, Hard and Expert, from Microsoft's first 32,000 deals rated by the fewest free cells each needs to be won, or Any of a million deals, leaving out the 8 that can't be won
- No clock, score or move counter on the table while you play: the time and moves are kept and shown when you win, and in Statistics
- Lifetime statistics for each game and each version of it (Klondike's draw modes, Spider's suits): games played and won, win rate, current and best winning streak, fastest win and fewest moves. The win message says how your run is going and names any personal best just set
- Standard 52-card Klondike deal with seven tableau columns
- Four suit foundations, built from Ace through King
- Alternating-color tableau sequences, built in descending order
- Tap a card to send it to the best spot: its foundation if it can go there, otherwise the one column that takes it. When two columns fit equally well, both are highlighted so you can choose
- Drag cards with a finger, pen, or mouse; a near-miss drop still lands on the legal pile it overlaps most
- Optional tap-to-select mode (Settings → Tapping a card): tap a card, then tap where it goes, or tap it again to move it to the best spot
- Clear feedback when a move isn't allowed, explaining what the card needs
- Legal destination highlighting and move hints that skip moves which change nothing, ranked the way a good player would think: turn over hidden cards (the biggest pile first), keep a card out of its foundation while a card that fits on it is still out of sight, empty a column only when a king is ready for it, and, once nothing else helps, bring cards back down from a foundation so that a hidden card, a stock card or a table card can come into play. Hint follows such a way out through over the next presses, and never suggests a move back to a position the game has already had, so following it can't go round in circles. In Klondike it judges only by what you can see. In FreeCell and Baker's Game, where every card shows, it follows a way to win found by the solver (see [Hint in FreeCell](docs/hint-and-lost-deals.md#hint-in-freecell))
- Clear "No moves left" notice when nothing useful can be played, even after cycling the stock (Draw Three accounts for which cards actually come up) or bringing cards back down from a foundation, with Undo, Restart this deal, and New game options. When moves are left but each goes back to a position you've already had, Hint says that instead
- Unlimited undo, and "Restart this deal" to replay the same cards from the start
- A quiet word, in every game, when a move has lost a deal that could have been won: "That move lost this deal. Undo" (see [the move that lost the deal](docs/hint-and-lost-deals.md#the-move-that-lost-the-deal))
- Settings, applied as you change them, in three groups: Play (tapping a card, the Hint button, sending cards home when there's nothing to decide, saying when a move loses the deal), Look (card text, animation, high contrast) and Sound (one slider, all the way down is off, that plays a tap at its level as it moves; and the table's feel, Calm or Lively)
- Local save and restore of the current game, opening deal, move history, time, mode, and preferences
- Larger card text, high-contrast display, and card animation that follow the device's contrast and reduced-motion settings by default
- Optional card sounds synthesized in the browser (no audio files), timed to the cards: a soft tap as a card lands (not as it sets off), paper swishes, a flick as a hidden card turns over, foundation chimes that climb a scale from Ace to King, a gentle bump for a refused move (and for tapping an empty stock), one soft low note with "That move lost this deal", two small notes for a lesson answered well and a gentle one for a miss, and a closing chord on a win that climbs one step higher for a personal best
- Card animation: dealing from the stock, springy moves, cards that turn over showing both sides (in place, out of the stock, and back into it when the waste is turned over or a draw is undone), the card underneath staying in sight as one lands on or leaves a foundation or the waste, a glow as cards reach a foundation, endgame cards going home one after another, a tilt while dragging, and one of three celebrations when you win (all follow the animation setting)
- Two feels for the table. Calm (the default) sounds only for what happens to the cards and for news worth hearing. Lively adds sounds when you pick up or choose a card, ask for a hint, or get a choice of two columns, a crisper click into a free cell, the cards swept up and riffled before each new deal, and windows that ease in
- One control bar: New game, Undo, Hint and Menu (Games, Rules, Lessons, Statistics and Settings), at the bottom of a phone within thumb reach, in a rail on the right of a phone on its side, and under the table on larger screens
- Mobile-first layout: cards are sized to fit the whole table on screen, and phones in landscape put the piles beside the tableau
- Keyboard play: Tab to a card or pile, Enter or Space to act, Escape to cancel a selection

## Documentation

- [Rules](docs/rules.md): Klondike, FreeCell, Baker's Game and Spider, as this game plays them
- [Lessons](docs/lessons.md): the three kinds of step, the Think ahead lessons, and the odds a Play better lesson ends with
- [Deals](docs/deals.md): numbered deals, Klondike's checked-winnable lists, FreeCell's numbering and difficulty levels, Baker's Game's winnable and impossible deals, and Spider's checked-winnable lists in three versions
- [Hint, and the move that lost the deal](docs/hint-and-lost-deals.md): what the solvers do while you play, and what it costs
- [Statistics and saved games](docs/statistics-and-saves.md): what counts as a game, and what's kept on the device
- [Architecture](docs/architecture.md): how the code is split, the contract every game meets, and what adding a game takes
- [Manual release checklist](docs/release-checklist.md)

## Run locally

No installation is needed. Double-click `index.html` or serve this directory with any static web server.

## Tests

The rules are tested with Node's built-in test runner (Node 18 or later; nothing to install):

```sh
node --test
```

After changing `style.css` or any script, run `node tools/stamp.js`. It updates the content stamps in `index.html` (`style.css?v=…`), which stop a returning visitor's browser from pairing the new page with an older cached copy of a file. The tests fail while a stamp is out of date (see [Architecture](docs/architecture.md#updates-and-the-browsers-cache)).

To check that a change meant to leave the game alone changes nothing a player could see, `tools/equivalence/check.sh` plays the same seeded games in a headless browser before and after the change and compares every step (see `tools/equivalence/README.md`).

## Enable GitHub Pages

1. Open the repository's **Settings**.
2. Select **Pages** in the sidebar.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select branch **main** and folder **/(root)**, then save.
5. Wait for GitHub to publish the site. Its URL will be `https://bip-river.github.io/klondike-solitaire/`.

## License

MIT. See [LICENSE](LICENSE). FreeCell's difficulty ratings and list of impossible deals come from two MIT-licensed projects, credited with their notice in `js/data/freecell-deals.js`.
