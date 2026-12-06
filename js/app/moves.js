/*
  Moves: the game module changes the cards; the table counts, animates and sounds them. Also drawing from the
  stock, Undo, playing out what needs no decision, and the win.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { dealNumbers: DealNumbers } = Solitaire;
  const { cardName } = Solitaire.cards;
  const { $, revealed, playSound, getRun, canMoveTo, isWon } = App;

  let autoCompleting = false;

  function record(result, counted = true) {
    if (counted) {
      App.moves++;
      if (!App.lesson) App.countThisGame();
      App.endWelcome();
    }
    result.revealed.forEach((id) => revealed.add(id));
  }

  // The move's sound comes as the card lands, and the flick as a card it uncovered turns over. shape: how the
  // cards move, when it isn't all together (see animateFrom).
  function finishMove(sound, message, rank, shape = {}) {
    const flipped = revealed.size > 0;
    App.clearSelection();
    App.clearHint();
    const timing = App.render(shape);
    playSound(sound, { rank, delay: timing.land });
    if (flipped) playSound("flip", { delay: timing.flip === null ? 0.12 : timing.flip });
    App.announce(message);
    App.startClock();
    checkWin(timing.land);
    autoCompleteIfReady({ after: timing.land });
    App.checkStuck();
  }

  function moveToColumn(source, col) {
    if (!canMoveTo(source, col)) return false;
    if (App.lessonStops({ source, target: { type: "tableau", col } })) return true;
    App.snapshot();
    const result = App.game.moveToColumn(App.state, source, col);
    record(result);
    finishMove("move", App.game.describe.moved(result));
    App.lessonMoved();
    return true;
  }

  function moveToFoundation(source) {
    if (!App.game.canMoveToFoundation(App.state, source)) return false;
    if (App.lessonStops({ source, target: { type: "foundation" } })) return true;
    App.snapshot();
    const result = App.game.moveToFoundation(App.state, source);
    record(result);
    // A run sent home (Spider) goes one card after another.
    finishMove("foundation", App.game.describe.sentHome, result.rank, result.cards.length > 1 ? { order: result.cards.map((card) => card.id), stagger: 60 } : {});
    App.lessonMoved();
    return true;
  }

  function moveToCell(source, i) {
    if (!App.canMoveToCell(source, i)) return false;
    if (App.lessonStops({ source, target: { type: "cell", index: i } })) return true;
    App.snapshot();
    const result = App.game.moveToCell(App.state, source, i);
    record(result);
    finishMove("cell", App.game.describe.moved(result));
    App.lessonMoved();
    return true;
  }

  // One tap: the game decides the best spot. When two columns fit equally well, both are highlighted
  // and the player chooses.
  function autoMove(source) {
    const destination = App.game.tapDestination(App.state, source);
    if (!destination) return false;
    if (destination.type === "foundation") return moveToFoundation(source);
    if (destination.type === "tableau") return moveToColumn(source, destination.col);
    if (destination.type === "cell") return moveToCell(source, destination.index);
    const card = getRun(source)[0];
    if (destination.type === "choose") {
      App.select(source, destination.columns);
      playSound("choose");
      App.setStatus(`The ${cardName(card)} fits in more than one place. Tap the column you want.`);
      return false;
    }
    App.rejectMove(source, App.game.describe.noMove(App.state, source));
    return false;
  }

  function drawStock() {
    App.clearHint();
    App.clearSelection();
    if (!App.game.canDraw(App.state)) {
      // Nothing left to draw or turn over: say so, rather than a tap that seems to do nothing.
      if (App.game.table.stock && !App.lesson) {
        App.setStatus(App.game.describe.stockEmpty);
        playSound("invalid");
        App.shake([$("stock")]);
      }
      return;
    }
    if (App.lessonStops({ draw: true })) return;
    App.snapshot();
    const result = App.game.draw(App.state, App.mode);
    record(result);
    // A stock without a waste deals its cards to the columns: they fly there one after another.
    const toColumns = !App.game.table.waste && result.type === "draw";
    const timing = App.render(toColumns ? { dealt: result.drawn } : {});
    playSound(result.type === "draw" ? "draw" : "recycle", { land: timing.land });
    if (toColumns) {
      // Each card taps down as it lands; the draw's own sound has the last.
      for (const id of result.drawn.slice(0, -1)) if (timing.lands.has(id)) playSound("deal", { delay: timing.lands.get(id) });
    }
    App.announce(App.game.describe.drawn(result));
    App.startClock();
    if (toColumns) autoCompleteIfReady({ after: timing.land }); // a dealt card can finish a run
    App.checkStuck();
    App.lessonMoved();
  }

  function turnOverColumnTop(col) {
    if (App.lesson || !App.game.canTurnOver(App.state, col)) return; // in a lesson, hidden cards turn over as they are uncovered
    App.snapshot();
    record(App.game.turnOver(App.state, col));
    const timing = App.render({ revealAfter: 0 });
    playSound("flip", { delay: timing.flip || 0 });
    App.announce("A hidden card has been turned over.");
    App.startClock();
    autoCompleteIfReady();
    App.checkStuck();
  }

  function undo() {
    if (App.lesson && App.lesson.phase === "wrong" && App.step().goal && App.history.length) {
      // A plan step's mistake is taken back on its own, so the plan can go on from just before it.
      App.lesson.phase = "do";
      App.lesson.marks = [];
      App.showLesson(App.step().ask);
    } else if (App.lesson && App.lesson.phase !== "do") {
      // Once a step has been answered, going back starts it again.
      if (App.lesson.phase !== "watch") App.loadStep(App.lesson.index, true);
      return;
    }
    if (!App.history.length) return;
    const previous = App.history.pop();
    App.state = App.game.decode(previous.state);
    App.moves = previous.moves;
    App.clearSelection();
    App.clearHint();
    playSound("undo", { land: App.render().land });
    App.stuckDismissed = false;
    App.announce("Last move undone.");
    App.startClock();
    App.watchForLoss();
  }

  function showWinDialog() {
    const deal = App.dealNumber ? `Deal ${DealNumbers.format(App.dealNumber)}, won` : "Won";
    $("win-summary").textContent = `${deal} in ${App.formatTime()} with ${App.moves} moves.`;
    const standing = App.winRecordText();
    $("win-record").textContent = standing;
    $("win-record").hidden = !standing;
    $("win-record").classList.toggle("best", !!(App.lastBests && App.lastBests.length)); // a personal best shines in
    const dialog = $("win-dialog");
    if (!dialog.open) dialog.showModal();
  }

  // The win is counted at once; the celebration starts `after` seconds from now, once the last card has landed.
  function checkWin(after = 0) {
    if (App.lesson || !isWon() || App.winTimer) return;
    App.stopClock();
    const bests = App.enterWin();
    if (bests) App.lastBests = bests;
    const best = !!(bests && bests.length);
    App.winTimer = setTimeout(() => {
      App.winTimer = null;
      if (!isWon()) return; // taken back before the last card landed
      playSound("win", { best, delay: 0.12 });
      App.winTimer = setTimeout(() => {
        App.winTimer = null;
        if (isWon()) showWinDialog();
      }, App.celebrate());
    }, after * 1000);
  }

  // Play out what the game says needs no decision: in Klondike a game that is a formality to finish,
  // in FreeCell cards no other card could still need. Games that group these with the move that caused
  // them undo them together with it. The cards go home one after another, starting `after` seconds from now
  // (once the move that freed them has landed), each chiming as it lands.
  function autoCompleteIfReady({ quiet = false, after = 0 } = {}) {
    if (App.lesson || !App.preferences.autoFinish || autoCompleting || !App.game.canAutoFinish(App.state)) return;
    autoCompleting = true;
    const sent = [];
    for (const source of App.game.autoFinishSources(App.state)) {
      if (!App.game.groupAutoMoves) App.snapshot();
      const result = App.game.moveToFoundation(App.state, source);
      record(result, !App.game.groupAutoMoves);
      sent.push(...result.cards); // one card, or a finished run in the order it lands
    }
    autoCompleting = false;
    if (sent.length) {
      const stagger = Math.min(90, 2600 / sent.length);
      const timing = App.render({ order: sent.map((card) => card.id), stagger, start: (after * 1000) / (App.motion() || 1) }); // start is scaled by the speed
      sent.forEach((card, i) => {
        const lands = timing.lands.get(card.id);
        playSound("foundation", { rank: card.rank, delay: lands === undefined ? after + i * 0.07 : lands });
      });
      if (!quiet) App.announce(App.game.describe.autoFinished);
      // A win waits for the last card to land, or with no motion, for the last chime.
      const heard = App.preferences.soundEnabled && App.preferences.soundVolume > 0;
      checkWin(Math.max(timing.land, heard ? after + (sent.length - 1) * 0.07 : 0));
    }
  }

  // The bar's Undo, and the win dialog's Play again.
  $("undo").addEventListener("click", undo);

  $("play-again").addEventListener("click", () => {
    $("win-dialog").close();
    App.newGame();
  });

  Object.assign(App, {
    moveToColumn, moveToFoundation, moveToCell, autoMove, drawStock, turnOverColumnTop, undo, showWinDialog, autoCompleteIfReady,
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
