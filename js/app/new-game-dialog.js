/*
  The New game dialog: the game, its options (draw mode, winnable deals only, difficulty), a deal number
  checked as it's typed, and a warning when dealing would end a game that counts. Restart this deal, or
  continue another game's saved one.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { dealNumbers: DealNumbers, games } = Solitaire;
  const { saveKey, $, isWon } = App;

  // A game's saved game in progress, if it has one worth continuing.
  function savedGameFor(candidate) {
    const saved = App.readSaved(saveKey(candidate));
    const position = saved && candidate.read(saved.state);
    return position && !candidate.isWon(position) ? position : null;
  }

  function readGameOptions() {
    App.drawMode = App.game.drawModes && Number($("draw-mode").value) === 3 ? 3 : 1;
    App.winnableOnly = $("winnable-only").checked;
    if (App.game.levels && App.isLevel(App.game, $("deal-level").value)) App.level = $("deal-level").value;
  }

  const chosenGame = () => games[$("game-choice").value] || App.game;

  // The deal number typed in the New game dialog: null when the field is empty, false when it isn't a number
  // that can be dealt.
  function askedDeal() {
    const typed = $("deal-number").value.trim();
    return typed ? DealNumbers.parse(typed) || false : null;
  }

  // What the chosen level deals from.
  function levelNote(candidate, value) {
    const chosen = candidate.levels && candidate.levels.find((each) => each.id === value);
    if (!chosen) {
      const out = DealNumbers.impossible(candidate.id).length;
      return `Any of Microsoft's ${DealNumbers.RANGE.toLocaleString("en-US")} numbered deals${out ? `, except the ${out} that can't be won` : ""}.`;
    }
    const count = DealNumbers.listed(candidate.id, chosen.id).length;
    return count
      ? `Deals that need ${chosen.needs} to be won: ${count.toLocaleString("en-US")} of Microsoft's first 32,000.`
      : "This level's list is missing, so any deal will be dealt.";
  }

  // The typed deal number, checked as it is typed: what it is, and the button that plays it.
  function updateAskedDeal() {
    const chosen = chosenGame();
    const asked = askedDeal();
    const note = $("deal-number-note");
    const start = $("start-new-game");
    note.classList.toggle("is-error", asked === false);
    start.disabled = asked === false;
    start.textContent = asked ? `Play deal ${DealNumbers.format(asked)}` : "Deal new cards";
    let text = "";
    if (asked === false) text = `Deal numbers run from 1 to ${DealNumbers.RANGE.toLocaleString("en-US")}.`;
    else if (asked) {
      const draw = chosen.drawModes && Number($("draw-mode").value) === 3 ? 3 : 1;
      const deal = App.describeDeal(chosen, asked, draw);
      if (deal.impossible) text = `Deal ${deal.label} can't be won: every way of playing it has been tried.`;
      else if (deal.level) text = `Deal ${deal.label} is rated ${deal.level.name}: it needs ${deal.level.needs}.`;
      else if (chosen.drawModes) text = deal.winnable ? `Deal ${deal.label} is checked winnable in ${chosen.describe.mode(draw).name}.` : `Deal ${deal.label} hasn't been checked winnable in ${chosen.describe.mode(draw).name}.`;
    }
    note.textContent = text;
    note.hidden = !text;
  }

  // The dialog shows the chosen game's own options. Restart applies to the game on the table; for another
  // game the same button continues its saved game, when there is one.
  function updateNewGameDialog() {
    const chosen = chosenGame();
    $("draw-mode-row").hidden = !chosen.drawModes;
    // Offered for games with a checked-winnable list.
    $("winnable-row").hidden = !DealNumbers.winnable(chosen.id, 1).length;
    $("level-row").hidden = !chosen.levels;
    const current = App.dealInfo();
    $("current-deal").hidden = chosen !== App.game || !current.number;
    $("current-deal").textContent = current.number
      ? `This is ${App.game.name} deal ${current.label}${
          current.impossible ? ", which can't be won" : current.level ? `, rated ${current.level.name}` : current.winnable ? ", checked winnable" : ""
        }.`
      : "";
    // Say so when dealing would end a counted game before it is won.
    const ending =
      chosen === App.game
        ? App.unfinished(App.tally) && !isWon() && "this game"
        : App.unfinished(App.readTally(App.readSaved(saveKey(chosen)))) && savedGameFor(chosen) && `your saved ${chosen.name} game`;
    $("deal-ends-game").hidden = !ending;
    $("deal-ends-game").textContent = ending ? `Dealing new cards ends ${ending}, and it counts as not won.` : "";
    const restart = $("restart-deal");
    if (chosen === App.game) {
      restart.hidden = false;
      restart.textContent = "Restart this deal";
    } else {
      restart.hidden = !savedGameFor(chosen);
      restart.textContent = `Continue saved ${chosen.name} game`;
    }
    // Start from the draw mode and level last used for the chosen game.
    const saved = chosen === App.game ? { drawMode: App.drawMode, level: App.level } : App.readSaved(saveKey(chosen)) || {};
    $("draw-mode").value = saved.drawMode === 3 ? "3" : "1";
    if (chosen.levels) {
      $("deal-level").value = App.isLevel(chosen, saved.level) ? saved.level : "any";
      $("level-note").textContent = levelNote(chosen, $("deal-level").value);
    }
    updateAskedDeal();
  }

  // The bar's New game (Leave, during a lesson), and the dialog's fields and buttons.
  $("new-game").addEventListener("click", () => {
    if (App.lesson) {
      App.leaveLesson();
      return;
    }
    $("game-choice").value = App.game.id;
    $("draw-mode").value = String(App.drawMode);
    $("winnable-only").checked = App.winnableOnly;
    $("deal-number").value = ""; // a number asked for is for one deal
    updateNewGameDialog();
    $("new-game-dialog").showModal();
  });

  $("game-choice").addEventListener("change", updateNewGameDialog);
  $("draw-mode").addEventListener("change", updateAskedDeal);
  $("deal-level").addEventListener("change", () => {
    $("level-note").textContent = levelNote(chosenGame(), $("deal-level").value);
  });
  $("deal-number").addEventListener("input", updateAskedDeal);
  $("deal-number").addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (!$("start-new-game").disabled) $("start-new-game").click();
  });

  $("start-new-game").addEventListener("click", () => {
    const asked = askedDeal();
    if (asked === false) return;
    App.enterGame(chosenGame());
    readGameOptions();
    $("new-game-dialog").close();
    App.newGame(asked);
  });

  $("restart-deal").addEventListener("click", () => {
    const chosen = chosenGame();
    $("new-game-dialog").close();
    if (chosen === App.game) {
      readGameOptions();
      App.restartDeal();
      return;
    }
    App.enterGame(chosen);
    const restored = App.restoreGame();
    // A game in progress keeps its draw mode and deal; the options are for the deals after it.
    App.winnableOnly = $("winnable-only").checked;
    if (App.game.levels && App.isLevel(App.game, $("deal-level").value)) App.level = $("deal-level").value;
    if (!restored) {
      readGameOptions();
      App.newGame();
      return;
    }
    App.showTable(true);
  });

  $("cancel-new-game").addEventListener("click", () => $("new-game-dialog").close());
})((globalThis.Solitaire = globalThis.Solitaire || {}));
