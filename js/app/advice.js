/*
  The table speaking up about the position: Hint, "No moves left", and "That move lost this deal". The loss
  watch, which works out whether the deal can still be won, also finds the ways to win that FreeCell's Hint
  follows.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { lessons: Lessons, hints: Hints } = Solitaire;
  const { topOf, cardName } = Solitaire.cards;
  const { $, STILL, playSound, getRun, isWon } = App;

  let hintTimer = null;
  let hintWaiting = null; // FreeCell: the position Hint was pressed on while the solver was still looking for a way to win
  let lossWatch = null; // looking for the move that lost the deal: { owner, watcher, told } (see watchForLoss)
  let lossTimer = null;

  // When nothing useful can be played, say so plainly and offer a way forward. Called after every move and
  // whenever a game comes on the table, so it also starts looking for a move that lost the deal.
  function checkStuck(delay = 650) {
    watchForLoss();
    clearTimeout(App.stuckTimer);
    if (App.lesson) return;
    App.stuckTimer = setTimeout(() => {
      App.stuckTimer = null;
      if (!App.game.isStuck(App.state, App.mode)) return;
      const key = App.game.encode(App.state);
      App.setStatus("No moves left. Undo, restart this deal, or start a new game.");
      if (App.stuckDismissed || key === App.stuckShownFor || document.querySelector("dialog[open]")) return;
      App.stuckShownFor = key;
      $("stuck-summary").textContent = App.game.describe.stuckSummary;
      $("stuck-undo").disabled = !App.history.length;
      const offer = App.suggestedLesson();
      $("stuck-lesson").hidden = !offer;
      if (offer) {
        $("stuck-lesson").textContent = `Take a lesson: ${offer.title}`;
        $("stuck-lesson").dataset.lesson = offer.id;
      }
      playSound("stuck");
      $("stuck-dialog").showModal();
    }, delay * Math.max(0.5, App.preferences.animationSpeed || 0.5));
  }

  function clearHint() {
    clearTimeout(hintTimer);
    hintTimer = null;
    hintWaiting = null;
    document.querySelectorAll(".hinted").forEach((el) => el.classList.remove("hinted"));
  }

  // Light up a move on the table: the card that moves and where it goes.
  function glow(move) {
    const card = getRun(move.source)[0];
    const targetEl =
      move.target.type === "foundation" ? App.foundationSlot(card) : move.target.type === "cell" ? App.cellSlot(move.target.index) : App.columnTargetElement(move.target.col);
    [App.runElements(move.source)[0], targetEl].forEach((el) => el && el.classList.add("hinted"));
  }

  // "Move the 9 of clubs onto the 10 of hearts"
  function moveName(move) {
    const card = getRun(move.source)[0];
    const destination = move.target.type === "tableau" ? App.state.tableau[move.target.col] : null;
    const where =
      move.target.type === "cell"
        ? "to a free cell"
        : !destination
          ? "to its foundation"
          : !destination.length
            ? "into the empty column"
            : `onto the ${cardName(topOf(destination))}`;
    const back = move.source.location.startsWith("foundation") ? " back down" : "";
    return `Move the ${cardName(card)}${back} ${where}`;
  }

  function hint() {
    if (App.lesson) {
      App.lessonShowMe();
      return;
    }
    if (!App.preferences.hints) return;
    clearHint();
    App.clearSelection();
    // In FreeCell, the next move of the solver's way to win (winningPlan). Otherwise the best move on the table,
    // then the stock, then (Klondike) a line that starts by bringing cards back down from a foundation, which
    // later presses follow through; never back to a position this game has had (js/core/hints.js).
    const line = [...App.history.map((entry) => entry.state), App.game.encode(App.state)];
    App.hintMemory.seen = new Set(line);
    const solved = solverHints() ? winningPlan(line) : { plan: null };
    if (solved.thinking) {
      App.setStatus("Looking for a way to win…");
      hintWaiting = line[line.length - 1]; // the hint comes when the answer does (thinkAboutLoss)
      clearTimeout(lossTimer);
      lossTimer = setTimeout(thinkAboutLoss, 0); // asked for, so no waiting for the table to be still
      return;
    }
    // A game can be stuck with moves still to make that lead nowhere (Spider): Hint says so, and suggests none.
    const stuck = !solved.lost && !solved.plan && App.game.isStuck(App.state, App.mode);
    const move = solved.lost || stuck ? null : Hints.next(App.game, App.state, App.mode, App.hintMemory, { plan: solved.plan });
    if (solved.lost && solved.lostAt >= 0) {
      lossWatch.told = line[solved.lostAt + 1];
      tellLoss(solved.lostAt, line.length - 1 - solved.lostAt);
    } else if (solved.lost) {
      App.setStatus("There's no way to win from here. Undo, restart this deal, or start a new game.");
    } else if (move && move.draw) {
      $("stock").classList.add("hinted");
      App.setStatus(App.game.describe.stockHint(App.state));
      playSound("hint");
    } else if (move) {
      glow(move);
      App.setStatus(`Try ${moveName(move).replace(/^Move/, "moving")}.`);
      playSound("hint");
    } else if (App.game.isStuck(App.state, App.mode)) {
      App.setStatus("No moves left. Undo, restart this deal, or start a new game.");
    } else {
      App.setStatus("Every move left goes back to a position you've already had. Undo, restart this deal, or start a new game.");
    }
    hintTimer = setTimeout(clearHint, 2200 + 800 * App.preferences.animationSpeed);
  }

  // In FreeCell, what the solver knows of the position on the table, given a little more time if it's still
  // looking (js/core/lost-move.js):
  // - { plan }: a way to win; or plan null when the solver gave up (too hard to settle), and Hint uses its own
  //   ranking;
  // - { thinking: true }: it hasn't finished yet;
  // - { lost: true, lostAt }: it has shown there is no way to win, lostAt being the index of the position the
  //   losing move was made from, or -1 when that isn't known (say, a deal that couldn't be won from the start).
  function winningPlan(line) {
    watchForLoss();
    if (!lossWatch) return { plan: null };
    const answer = lossWatch.watcher.think(line, 150);
    const plan = lossWatch.watcher.planFor(line[line.length - 1]);
    if (plan) return { plan };
    const status = lossWatch.watcher.statusOf(line);
    if (status === "lost") return { lost: true, lostAt: answer === undefined ? -1 : answer };
    if (answer === undefined) return { thinking: true };
    return { plan: null };
  }

  // ---------------------------------------------------------------------------
  // The move that lost the deal
  // ---------------------------------------------------------------------------

  // After each move, in the pauses of play (untilStill), the game's solver, which sees every card, works out a
  // little at a time whether the deal can still be won (js/core/lost-move.js). When a move has turned a deal that could be won into one that
  // can't, the line under the table says so and offers to go back to before it. It says nothing it isn't sure
  // of: a position too hard to settle stops the question. In FreeCell the ways to win it finds are also what
  // Hint follows, so it runs for Hint even when the warning is turned off. Lessons are left alone. `told` is
  // the first lost position of the move already named, so it's named once.
  function solverHints() {
    return !!App.game.hintFollowsSolver && App.preferences.hints;
  }

  function watchForLoss() {
    clearTimeout(lossTimer);
    lossTimer = null;
    const solver = window.Solitaire.solvers && window.Solitaire.solvers[App.game.id];
    if (App.lesson || !(App.preferences.warnLost || solverHints()) || !solver || !window.Solitaire.lostMove || isWon()) return;
    const owner = `${App.game.id}|${App.mode}|${App.initialDeal}`;
    if (!lossWatch || lossWatch.owner !== owner) {
      lossWatch = { owner, watcher: window.Solitaire.lostMove.watch(App.game, solver, App.mode, { wantPlans: !!App.game.hintFollowsSolver }), told: null };
      // Checked when the list was made. Where Hint follows the solver, the watch then finds the way to win
      // itself (wantPlans), so that Hint's first move is one that keeps the deal winnable.
      if (App.dealInfo().winnable) lossWatch.watcher.mark(App.initialDeal, "win");
    }
    // The move named has been taken back (Undo, the way back, a restart): made again, it's named again.
    const told = lossWatch.told;
    if (told && App.game.encode(App.state) !== told && !App.history.some((entry) => entry.state === told)) lossWatch.told = null;
    lossTimer = setTimeout(thinkAboutLoss, STILL);
  }

  // The watch thinks only while play is still: no finger or key on the table for a moment, no card being dragged,
  // no card moving. A touch stops it after the slice it is in (a few milliseconds), and it starts again in the
  // next pause, so play never shares the phone with it. Hint, when it waits for the answer, is the exception: the
  // player asked and is waiting. Returns how long to wait before thinking; 0 when the table is still.
  function untilStill() {
    if (App.drag) return STILL;
    const running = (animation) => {
      const timing = animation.playState === "running" && animation.effect && animation.effect.getComputedTiming();
      return !!timing && timing.endTime !== Infinity;
    };
    if (typeof document.getAnimations === "function" && document.getAnimations().some(running)) return 100;
    return Math.max(0, Math.ceil(STILL - (performance.now() - App.lastTouch)));
  }

  function thinkAboutLoss() {
    lossTimer = null;
    if (App.lesson || !(App.preferences.warnLost || solverHints()) || !lossWatch || lossWatch.owner !== `${App.game.id}|${App.mode}|${App.initialDeal}`) return;
    if (document.hidden) {
      lossTimer = setTimeout(thinkAboutLoss, 1000);
      return;
    }
    const wait = hintWaiting ? 0 : untilStill();
    if (wait > 0) {
      lossTimer = setTimeout(thinkAboutLoss, wait);
      return;
    }
    const line = [...App.history.map((entry) => entry.state), App.game.encode(App.state)];
    const answer = lossWatch.watcher.think(line, 8); // a few milliseconds at a time, so the cards keep moving smoothly
    if (answer === undefined) {
      lossTimer = setTimeout(thinkAboutLoss, 0);
      return;
    }
    if (hintWaiting === line[line.length - 1]) {
      if (answer < 0) lossWatch.told = null;
      hint(); // the answer Hint was waiting for; it names a losing move itself
      return;
    }
    if (answer < 0) {
      lossWatch.told = null; // back where the deal can be won: the same move made again is named again
      return;
    }
    const firstLost = line[answer + 1];
    if (lossWatch.told === firstLost || !App.preferences.warnLost) return;
    lossWatch.told = firstLost;
    tellLoss(answer, line.length - 1 - answer);
  }

  // "That move lost this deal. Undo", or, when the answer took a few moves to come, which move and a way back.
  function tellLoss(index, back) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "link-button";
    button.id = "loss-back";
    button.textContent = back === 1 ? "Undo" : `Go back ${back} moves`;
    button.addEventListener("click", () => goBackTo(index));
    const which = back === 1 ? "That move" : back === 2 ? "The move before last" : `The move ${back} moves back`;
    App.setStatus(`${which} lost this deal. `);
    $("status").append(button);
    // The one message worth noticing unasked: it slides in, marked, with a single soft note.
    const row = $("status-row");
    row.classList.add("warning");
    void row.offsetWidth; // start the slide again for a second warning
    row.classList.add("warning-in");
    playSound("lost");
  }

  // Back to the position before the move that lost the deal, as if undoing every move since.
  function goBackTo(index) {
    const entry = App.history[index];
    if (App.lesson || !entry) return;
    App.state = App.game.decode(entry.state);
    App.moves = entry.moves;
    App.history.length = index;
    App.clearSelection();
    clearHint();
    playSound("undo", { land: App.render().land });
    App.stuckDismissed = false;
    App.announce("Back to before the move that lost the deal.");
    App.startClock();
    watchForLoss();
  }

  // The bar's Hint (Show me, in a lesson), and the ways forward from "No moves left".
  $("hint").addEventListener("click", hint);

  $("stuck-undo").addEventListener("click", () => {
    $("stuck-dialog").close();
    App.undo();
  });
  $("stuck-restart").addEventListener("click", () => {
    $("stuck-dialog").close();
    App.restartDeal();
  });
  $("stuck-new").addEventListener("click", () => {
    $("stuck-dialog").close();
    App.newGame();
  });
  $("stuck-lesson").addEventListener("click", (event) => {
    const def = Lessons.list.find((l) => l.id === event.currentTarget.dataset.lesson);
    $("stuck-dialog").close();
    if (def) App.startLesson(def);
  });
  $("stuck-close").addEventListener("click", () => {
    App.stuckDismissed = true;
    $("stuck-dialog").close();
  });

  Object.assign(App, { checkStuck, clearHint, glow, moveName, watchForLoss });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
