/*
  The New game dialog, for the game on the table: its options (its mode, winnable deals only, difficulty),
  built from what the game has; a deal number checked as it's typed; a warning when dealing would end a game
  that counts; and Restart this deal. Another game is chosen from the Games list (js/app/games-dialog.js).
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { dealNumbers: DealNumbers } = Solitaire;
  const { $, isWon } = App;

  function readGameOptions() {
    App.mode = App.game.modeOf(Number($("draw-mode").value));
    App.winnableOnly = $("winnable-only").checked;
    if (App.game.levels && App.isLevel(App.game, $("deal-level").value)) App.level = $("deal-level").value;
  }

  // The deal number typed in the New game dialog: null when the field is empty, false when it isn't a number
  // that can be dealt.
  function askedDeal() {
    const typed = $("deal-number").value.trim();
    return typed ? DealNumbers.parse(typed) || false : null;
  }

  // What the chosen level deals from, in the game's own words: how many deals are on its list, or for Any, how
  // many there are and how many of them can't be won.
  function levelNote(value) {
    const game = App.game;
    const level = (game.levels && game.levels.find((each) => each.id === value)) || null;
    return game.describe.levelNote({
      level,
      listed: level ? DealNumbers.listed(game.id, level.id).length : 0,
      range: DealNumbers.RANGE,
      impossible: DealNumbers.impossible(game.id).length,
    });
  }

  // Does the game ship a list of deals checked winnable (one per mode, where it has modes)? A game with levels
  // deals from those instead.
  const hasWinnableList = (game) => !game.levels && DealNumbers.listed(game.id, DealNumbers.winnableList(game, game.modeOf())).length > 0;

  // The typed deal number, checked as it is typed: what it is, and the button that plays it.
  function updateAskedDeal() {
    const game = App.game;
    const asked = askedDeal();
    const note = $("deal-number-note");
    const start = $("start-new-game");
    note.classList.toggle("is-error", asked === false);
    start.disabled = asked === false;
    start.textContent = asked ? `Play deal ${DealNumbers.format(asked)}` : "Deal new cards";
    let text = "";
    if (asked === false) text = `Deal numbers run from 1 to ${DealNumbers.RANGE.toLocaleString("en-US")}.`;
    else if (asked) {
      const chosen = game.modeOf(Number($("draw-mode").value));
      const deal = App.describeDeal(game, asked, chosen);
      if (deal.impossible) text = `Deal ${deal.label} can't be won: every way of playing it has been tried.`;
      else if (deal.level) text = `Deal ${deal.label} is rated ${deal.level.name}: it needs ${deal.level.needs}.`;
      else if (hasWinnableList(game)) {
        const mode = game.modes ? ` in ${game.describe.mode(chosen).name}` : "";
        text = deal.winnable ? `Deal ${deal.label} is checked winnable${mode}.` : `Deal ${deal.label} hasn't been checked winnable${mode}.`;
      }
    }
    note.textContent = text;
    note.hidden = !text;
  }

  const option = (value, text) => {
    const el = document.createElement("option");
    el.value = value;
    el.textContent = text;
    return el;
  };

  // The dialog shows the game's own options, set to the ones it is playing with.
  function openNewGameDialog() {
    const game = App.game;
    $("new-game-title").textContent = `New ${game.asGame}`;
    $("draw-mode-row").hidden = !game.modes;
    $("draw-mode-row").querySelector("label").textContent = game.describe.modeLabel;
    $("draw-mode").replaceChildren(...(game.modes || []).map((n) => option(String(n), game.describe.mode(n).name)));
    if (game.modes) $("draw-mode").value = String(App.mode);
    // Offered for games with a checked-winnable list, with what the list promises in the game's own words.
    $("winnable-row").hidden = !hasWinnableList(game);
    $("winnable-row").querySelector(".menu-note").textContent = game.describe.winnableNote;
    $("winnable-only").checked = App.winnableOnly;
    $("level-row").hidden = !game.levels;
    $("deal-level").replaceChildren(option("any", "Any"), ...(game.levels || []).map((level) => option(level.id, level.name)));
    if (game.levels) {
      $("deal-level").value = App.isLevel(game, App.level) ? App.level : "any";
      $("level-note").textContent = levelNote($("deal-level").value);
    }
    $("deal-number").value = ""; // a number asked for is for one deal
    const current = App.dealInfo();
    $("current-deal").hidden = !current.number;
    $("current-deal").textContent = current.number
      ? `This is ${game.name} deal ${current.label}${
          current.impossible ? ", which can't be won" : current.level ? `, rated ${current.level.name}` : current.winnable ? ", checked winnable" : ""
        }.`
      : "";
    // Say so when dealing would end a counted game before it is won.
    const ending = App.unfinished(App.tally) && !isWon();
    $("deal-ends-game").hidden = !ending;
    $("deal-ends-game").textContent = ending ? "Dealing new cards ends this game, and it counts as not won." : "";
    updateAskedDeal();
    $("new-game-dialog").showModal();
  }

  // The bar's New game (Leave, during a lesson), and the dialog's fields and buttons.
  $("new-game").addEventListener("click", () => {
    if (App.lesson) {
      App.leaveLesson();
      return;
    }
    openNewGameDialog();
  });

  $("draw-mode").addEventListener("change", updateAskedDeal);
  $("deal-level").addEventListener("change", () => {
    $("level-note").textContent = levelNote($("deal-level").value);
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
    readGameOptions();
    $("new-game-dialog").close();
    App.newGame(asked);
  });

  $("restart-deal").addEventListener("click", () => {
    $("new-game-dialog").close();
    readGameOptions();
    App.restartDeal();
  });

  $("other-game").addEventListener("click", () => {
    $("new-game-dialog").close();
    App.openGames();
  });

  $("cancel-new-game").addEventListener("click", () => $("new-game-dialog").close());
})((globalThis.Solitaire = globalThis.Solitaire || {}));
