# Klondike Solitaire

A classic, responsive **draw-one Klondike Solitaire** game built with plain HTML, CSS, and JavaScript. No build tools, package manager, or server are required.

## Play

Open [the game](https://bip-river.github.io/klondike-solitaire/) after GitHub Pages is enabled, or open `index.html` locally in a modern browser.

## Features

- Standard 52-card Klondike deal with seven tableau columns
- Draw-one stock with waste-pile recycling
- Four suit foundations, built from Ace through King
- Alternating-color tableau sequences, built in descending order
- Move cards by clicking a card and then its destination; drag-and-drop is also supported on desktop
- Undo, move hints, elapsed timer, move counter, and score
- Responsive layout for desktop and mobile screens
- Keyboard activation for stock and cards

## Rules

- Build tableau columns downward in alternating colors (for example, a black 8 on a red 9).
- Only a King can start an empty tableau column.
- Build each foundation upward by suit, starting with an Ace.
- Draw one card at a time from the stock. When the stock is empty, recycle the waste pile.
- Move a face-up sequence together when its first card fits the destination column.

## Run locally

No installation is needed. Double-click `index.html` or serve this directory with any static web server.

## Enable GitHub Pages

1. Open the repository's **Settings**.
2. Select **Pages** in the sidebar.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select branch **main** and folder **/(root)**, then save.
5. Wait for GitHub to publish the site. Its URL will be `https://bip-river.github.io/klondike-solitaire/`.

## Project files

- `index.html` — page structure
- `style.css` — table, cards, and responsive styling
- `game.js` — game state, rules, and interactions

## License

MIT. See [LICENSE](LICENSE).