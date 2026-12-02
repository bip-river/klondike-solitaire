# Klondike Solitaire

A classic, mobile-friendly Klondike Solitaire game with a heritage parlor look. Built with plain HTML, CSS, and JavaScript. No build tools, package manager, account, installation, or server are required.

## Play

Open [the game](https://bip-river.github.io/klondike-solitaire/) after GitHub Pages is enabled, or open `index.html` locally in a modern browser.

## Features

- Draw One and Draw Three game modes, with a three-card waste fan in Draw Three
- Standard 52-card Klondike deal with seven tableau columns
- Four suit foundations, built from Ace through King
- Alternating-color tableau sequences, built in descending order
- Tap-to-select and place, desktop drag-and-drop, and double-tap/double-click foundation moves
- Legal destination highlighting and move hints
- Unlimited undo, restart, pause, and resume
- Optional hints, automatic foundation moves, and automatic completion of straightforward endings
- Local save and restore of the current game, move history, score, timer, mode, and assistance preferences
- Larger card text, high-contrast display, and adjustable animation speed
- Optional locally synthesized card sounds with volume control
- Responsive board that scales to fit narrow screens
- Keyboard activation for cards, tableau/foundation targets, and stock recycling

## Rules

- Build tableau columns downward in alternating colors (for example, a black 8 on a red 9).
- Only a King can start an empty tableau column.
- Build each foundation upward by suit, starting with an Ace.
- Draw one or three cards at a time, depending on the selected mode.
- When the stock is empty, recycle the waste pile.
- Move a face-up sequence together when its first card fits the destination column.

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

- [ ] Open the game in a desktop browser and a narrow mobile viewport.
- [ ] Start a Draw One game and verify stock, waste, tableau, and foundations.
- [ ] Start a Draw Three game and verify three-card dealing and waste recycling.
- [ ] Move a single card and a multi-card sequence by tap and drag.
- [ ] Double-click (desktop) and double-tap (touchscreen) an eligible card and verify it moves to its foundation.
- [ ] Verify undo restores the previous board and move count.
- [ ] Pause and resume; verify the timer stops while paused.
- [ ] Reload the page and verify the current game is restored.
- [ ] Change settings, reload, and verify preferences persist.
- [ ] Test hints, automatic foundation moves, and automatic endgame completion.
- [ ] Test keyboard activation and high-contrast/larger-text settings.

## Project files

- `index.html` — page structure and dialogs
- `style.css` — table, cards, responsive layout, and presentation preferences
- `game.js` — game state, rules, interactions, local persistence, and sound

## License

MIT. See [LICENSE](LICENSE).
