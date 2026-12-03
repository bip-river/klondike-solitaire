# Behaviour-equivalence check

A safety net for refactoring: it proves a change leaves the game behaving exactly as before.

`run.js` plays a seeded random walk of real player actions against one copy of the game in headless Chromium. The actions include taps, mouse drags, the keyboard, following hints, undo, pause (or the menu, in versions without Pause), new and restarted deals, Draw Three, settings, five screen sizes, and reloads. The walk starts from fresh deals, near-win positions, old-format saves and damaged saves, in Klondike and FreeCell, and one scenario switches between the two games. After every action it records what a player could observe:

- the board's HTML
- the saved game
- the status line
- open dialogs
- the controls (the toolbar, in older versions)
- keyboard focus
- the card sizes

Timers and `Math.random` are faked and seeded, so the same version always produces the same trace (about 5,000 steps). Two versions that behave identically produce byte-identical traces.

## Use

```sh
tools/equivalence/check.sh            # compare origin/main with your working folder
tools/equivalence/check.sh HEAD~1     # or any git revision
tools/equivalence/check.sh origin/main near    # only scenarios whose name contains "near"
AFTER=HEAD tools/equivalence/check.sh origin/main   # compare two revisions
```

It takes a few minutes. It ends with "All scenarios identical", or names the first step where each scenario differs and shows both versions of what changed.

To run the pieces yourself:

```sh
node tools/equivalence/run.js <game folder> before.json
node tools/equivalence/run.js <other game folder> after.json
node tools/equivalence/compare.js before.json after.json
```

Before trusting a comparison after editing the harness itself, run the same version twice and check it matches itself.

## Needs

Node 18 or later and Playwright with its Chromium. This is only for development; the game itself needs nothing installed.

```sh
npm install --no-save playwright
npx playwright install chromium
```

## Notes

- A scenario can name a file it `requires` (for example a game's rules module). It is skipped for versions without that file, and `compare.js` lists it as only in one trace. The FreeCell scenarios require `js/games/freecell.js`.
- Random choices that only make sense with free cells (tapping a cell, dragging to one) are drawn only when the table has cells, so Klondike scenarios play the same walk whichever games a version has.
- Preferences are recorded apart from the saved game, from wherever the version keeps them, and the footer by its visible text. That's so versions from before and after the move to app-wide preferences still compare.
- With animation on, cards move on the browser's own frame clock. Those scenarios ignore the inline `z-index` and `transform` that animation leaves mid-flight.
