# Behaviour-equivalence check

A safety net for refactoring: it proves a change leaves the game behaving exactly as before.

`run.js` plays a seeded random walk of real player actions against one copy of the game in headless Chromium. The actions include taps, mouse drags, the keyboard, following hints, undo, pause (or the menu, in versions without Pause), new and restarted deals, each game's modes (Draw Three, Spider's suits), settings, five screen sizes, and reloads. The walk starts from fresh deals, near-win positions, old-format saves and damaged saves, in Klondike, FreeCell, Baker's Game and Spider, and some scenarios switch between games (in the New game dialog in older versions, from the Games list in later ones; Settings likewise closes with Save or Cancel in older versions, with Done or Escape in later ones). Across a change to how a player gets somewhere, the two versions take different paths, so the check can only prove sameness between versions that share them. The "extras" scenarios also take lessons (choosing one from the list, playing the move Show me lights, and the lesson's own buttons), open Statistics and erase it, take the first visit's offer of a lesson, and use the New game dialog's deal numbers, difficulty levels and options. After every action it records what a player could observe:

- the board's HTML
- the saved game, and the statistics, finished lessons and places in the deal lists kept beside it
- the lesson's words and buttons under the table
- what an open dialog shows, and the values in its fields
- the status line
- open dialogs
- the controls (the toolbar, in older versions)
- keyboard focus
- the card sizes

Timers and `Math.random` are faked and seeded, so the same version always produces the same trace (about 10,200 steps over 40 scenarios). Two versions that behave identically produce byte-identical traces.

## Use

```sh
tools/equivalence/check.sh            # compare origin/main with your working folder
tools/equivalence/check.sh HEAD~1     # or any git revision
tools/equivalence/check.sh origin/main near    # only scenarios whose name contains "near"
AFTER=HEAD tools/equivalence/check.sh origin/main   # compare two revisions
```

It plays every scenario twice, from 4 to 20 minutes each time, by the machine. It ends with "All scenarios identical", or names the first step where each scenario differs, shows both versions of what changed, and counts the steps that differ.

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

- Run one copy at a time, on a machine doing little else. One action still depends on real time: Undo is given 200 ms to become clickable and skipped if it doesn't (it may be disabled, or under a dialog). On a heavily loaded machine a click that should have landed can be skipped, and the two traces part ways from that step. Two copies run side by side with other heavy work did exactly that, once in 7,304 steps; played again one after the other, the scenario matched.
- `compare.js` shows the first difference in each scenario and counts the steps that differ. When a change is meant to alter something recorded, every later step shows up as differing too, and a second, unmeant difference could hide behind the first. `--ignore <pattern>` takes text matching a regular expression out of both traces before comparing, so the rest can still be proved the same. Adding Baker's Game, for example, put a third game in the Statistics dialog and changed a note in a hidden row of FreeCell's New game dialog:

  ```sh
  node tools/equivalence/compare.js before.json after.json \
    --ignore '<section class="stats-group"><h3>Baker.s Game</h3>.*?</section>' \
    --ignore '<p class="menu-note">[^<]*</p>'
  ```

  Adding Spider put three more sections there, one for each number of suits, and nothing else differed:

  ```sh
  node tools/equivalence/compare.js before.json after.json \
    --ignore '<section class="stats-group"><h3>Spider [^<]*</h3>.*?</section>'
  ```

  Ignore as little as will do, and say what was ignored.
- A scenario can name a file it `requires` (for example a game's rules module). It is skipped for versions without that file, and `compare.js` lists it as only in one trace. The FreeCell scenarios require `js/games/freecell.js`, the Baker's Game ones `js/games/bakers.js`, and the Spider ones `js/games/spider.js`.
- Random choices that only make sense with free cells (tapping a cell, dragging to one) are drawn only when the table has cells, so Klondike scenarios play the same walk whichever games a version has. A mode is picked from the ones the New game dialog offers for the game on the table, so the same walk suits Klondike's draw counts and Spider's suits.
- Preferences are recorded apart from the saved game, from wherever the version keeps them, and the footer by its visible text. That's so versions from before and after the move to app-wide preferences still compare.
- With animation on, cards move on the browser's own frame clock. Those scenarios ignore the inline `z-index` and `transform` that animation leaves mid-flight.
- A control disabled while it has focus (Undo, say) loses focus on the browser's frame clock too, so focus on a disabled control is recorded as focus on the page.
- In a lesson, a faded column can't take focus, so a key press may land on the control that had it, the Menu button say. A dialog still open at the start of a step is closed with Escape.
