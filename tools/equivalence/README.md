# Behaviour-equivalence check

A safety net for refactoring: it proves a change leaves the game behaving exactly as before.

`run.js` plays a seeded random walk of real player actions against one copy of the game in headless Chromium. The actions include taps, mouse drags, the keyboard, following hints, undo, pause (or the menu, in versions without Pause), new and restarted deals, Draw Three, settings, five screen sizes, and reloads. The walk starts from fresh deals, near-win positions, old-format saves and damaged saves, in Klondike, FreeCell and Baker's Game, and some scenarios switch between games (in the New game dialog in older versions, from the Games list in later ones; Settings likewise closes with Save or Cancel in older versions, with Done or Escape in later ones). Across a change to how a player gets somewhere, the two versions take different paths, so the check can only prove sameness between versions that share them. The "extras" scenarios also take lessons (choosing one from the list, playing the move Show me lights, and the lesson's own buttons), open Statistics and erase it, take the first visit's offer of a lesson, and use the New game dialog's deal numbers, difficulty levels and options. After every action it records what a player could observe:

- the board's HTML
- the saved game, and the statistics, finished lessons and places in the deal lists kept beside it
- the lesson's words and buttons under the table
- what an open dialog shows, and the values in its fields
- the status line
- open dialogs
- the controls (the toolbar, in older versions)
- keyboard focus
- the card sizes

Timers and `Math.random` are faked and seeded, so the same version always produces the same trace (about 7,300 steps). Two versions that behave identically produce byte-identical traces.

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

Before trusting a comparison after editing the harness itself, run the same version twice and check it matches itself. `TRACE=1` prints each step's action as it is played, to find where a scenario gets stuck.

## Needs

Node 18 or later and Playwright with its Chromium. This is only for development; the game itself needs nothing installed.

```sh
npm install --no-save playwright
npx playwright install chromium
```

## Notes

- A scenario can name a file it `requires` (for example a game's rules module). It is skipped for versions without that file, and `compare.js` lists it as only in one trace. The FreeCell scenarios require `js/games/freecell.js`, and the Baker's Game ones `js/games/bakers.js`.
- Random choices that only make sense with free cells (tapping a cell, dragging to one) are drawn only when the table has cells, so Klondike scenarios play the same walk whichever games a version has.
- Preferences are recorded apart from the saved game, from wherever the version keeps them, and the footer by its visible text. That's so versions from before and after the move to app-wide preferences still compare.
- With animation on, cards move on the browser's own frame clock. Those scenarios ignore the inline `z-index` and `transform` that animation leaves mid-flight.
- A control disabled while it has focus (Undo, say) loses focus on the browser's frame clock too, so focus on a disabled control is recorded as focus on the page.
- In a lesson, a faded column can't take focus, so a key press may land on the control that had it, the Menu button say. A dialog still open at the start of a step is closed with Escape.
