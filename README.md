# Klondike Solitaire

A classic, mobile-friendly Klondike Solitaire game with a heritage parlor look. Built with plain HTML, CSS, and JavaScript. No build tools, package manager, account, installation, or server are required.

## Play

Open [the game](https://bip-river.github.io/klondike-solitaire/) after GitHub Pages is enabled, or open `index.html` locally in a modern browser.

## Features

- Draw One and Draw Three game modes, with a three-card waste fan in Draw Three
- Standard 52-card Klondike deal with seven tableau columns
- Four suit foundations, built from Ace through King
- Alternating-color tableau sequences, built in descending order
- Tap a card to send it to the best spot: its foundation if it can go there, otherwise the one column that takes it. When two columns fit equally well, both are highlighted so you can choose
- Drag cards with a finger, pen, or mouse; a near-miss drop still lands on the legal pile it overlaps most
- Optional tap-to-select mode (Settings → Tapping a card): tap a card, then tap where it goes, or tap it again to move it to the best spot
- Clear feedback when a move isn't allowed, explaining what the card needs
- Legal destination highlighting and move hints that skip moves which change nothing
- Clear "No moves left" notice when nothing useful can be played, even after cycling the stock (Draw Three accounts for which cards actually come up), with Undo, Restart this deal, and New game options
- Unlimited undo, pause, and "Restart this deal" to replay the same cards from the start
- Optional hints and automatic completion of straightforward endings
- Local save and restore of the current game, opening deal, move history, score, timer, mode, and preferences
- Larger card text, high-contrast display, and card animation that follow the device's contrast and reduced-motion settings by default
- Optional card sounds synthesized in the browser (no audio files): soft taps, paper swishes, a flick when a hidden card turns over, foundation chimes that climb a scale from Ace to King, a gentle bump for a refused move, and a closing chord on a win
- Card animation: dealing from the stock, springy moves, 3D flips for turned and drawn cards, a glow as cards reach a foundation, a tilt while dragging, and a fountain of cards when you win (all follow the animation setting)
- Mobile-first layout: cards are sized to fit the whole table on screen, controls sit in a bottom bar within thumb reach, and phones in landscape get side rails with the piles beside the tableau
- Keyboard play: Tab to a card or pile, Enter or Space to act, Escape to cancel a selection

## Rules

- Build tableau columns downward in alternating colors (for example, a black 8 on a red 9).
- Only a King can start an empty tableau column.
- Build each foundation upward by suit, starting with an Ace.
- Draw one or three cards at a time, depending on the selected mode.
- When the stock is empty, recycle the waste pile.
- Move a face-up sequence together when its first card fits the destination column.
- Turning the waste pile over keeps the cards in the order they were drawn.

## Saved games and privacy

The current game and preferences are stored in the browser's local storage on the device being used. There are no accounts or remote game-progress services. Clearing browser site data will remove the saved game. A saved game is not automatically shared between browsers or devices.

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
- [ ] Tap a foundation card, then a highlighted column, and verify it moves back down for −15 points.
- [ ] Verify undo restores the previous board and move count.
- [ ] Use New game → Restart this deal and verify the same cards are dealt.
- [ ] Pause and resume; verify the timer stops while paused and while the app is in the background.
- [ ] Reload the page and verify the current game is restored; reload a won game and verify the timer stays stopped.
- [ ] Change settings, reload, and verify preferences persist.
- [ ] Test hints, the tap-to-select setting, and automatic endgame completion.
- [ ] Test keyboard play and the high-contrast/larger-text settings.

## Project files

The code is split so more solitaire games can join Klondike later, each bringing only its own rules.

- `index.html` — page structure and dialogs; loads the scripts below in order
- `style.css` — table, cards, mobile-first responsive layout, and presentation preferences
- `js/core/cards.js` — suits, ranks, card names and colours, the shuffled deck (with an optional seeded random source, so a deal can be replayed from a number), and the one-letter card codes used in saves
- `js/core/preferences.js` — device preferences shared by every game, and checking saved ones
- `js/core/sound.js` — the synthesized card sounds
- `js/ui/motion.js` — card motion: gliding, flipping, dealing, shaking, snapping back, and the win fountain
- `js/games/klondike.js` — Klondike's rules with no page code: dealing, legal moves, scoring, the best spot for a tap, automatic finishing, hints, "no moves left", the save format, and the wording of rule explanations
- `js/app.js` — the table: card sizing, drawing the piles, tap/drag/keyboard input, clock, undo, dialogs, and saving on this device. It asks the game module every rule question. Its layout is still Klondike's shape and becomes data-driven when a second game arrives.
- `tests/` — tests for the rules and preferences

The scripts are plain files that share one `Solitaire` global, not ES modules, because browsers refuse to load modules from a page opened straight from disk.

## Tests

The rules are tested with Node's built-in test runner (Node 18 or later; nothing to install):

```sh
node --test
```

## License

MIT. See [LICENSE](LICENSE).
