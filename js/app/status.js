/*
  The quiet line under the table, which speaks only when something needs saying; the clock, kept but never
  shown during play; the control bar; and the game and deal named at the top of the table.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { $, isWon } = App;

  let clock = null;

  // The line under the table stays quiet, showing only the game and deal, until something needs saying: why a
  // move was refused, a hint, a choice to make. `spoken` is heard by screen readers only, before the message.
  function setStatus(message, spoken = "") {
    if (message) App.endWelcome();
    $("status-row").classList.remove("warning", "warning-in"); // only the warning that a move lost the deal is marked
    const el = $("status");
    el.textContent = message;
    if (spoken) {
      const before = document.createElement("span");
      before.className = "sr-only";
      before.textContent = spoken;
      el.prepend(before);
    }
    $("status-row").classList.toggle("speaking", !!message);
  }

  // What just happened, for screen readers; the line itself stays quiet.
  const announce = (message) => setStatus("", message);

  // "4:05", or "1:02:05" past an hour.
  function formatTime(total = App.seconds) {
    const pad = (n) => String(n).padStart(2, "0");
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
  }

  // Time counts from the first move while the game is on screen, and stops when it is won. It isn't shown
  // during play; the win message and Statistics use it.
  function startClock() {
    if (App.lesson || clock || document.hidden || App.moves === 0 || isWon()) return;
    clock = setInterval(() => {
      App.seconds++;
    }, 1000);
  }

  function stopClock() {
    clearInterval(clock);
    clock = null;
  }

  // The controls, and the one figure that helps during play: how many cards FreeCell can move at once.
  function updateControls() {
    $("undo").disabled = !App.history.length;
    $("hint").hidden = !App.preferences.hints;
    if (App.lesson) App.lessonControls();
    const note = App.game.describe.tableNote(App.state);
    $("can-move").hidden = !note;
    $("can-move").textContent = note;
  }

  // The game at the top of the table (the button that opens the list of games) and the deal beside it:
  // "Klondike", "Draw One · Deal 5,171". A phone on its side has no room at the top, so there the quiet line
  // under the table says both: "Klondike · Draw One · Deal 5,171".
  function updateTableLabel() {
    const parts = [];
    if (App.game.drawModes) parts.push(App.game.describe.mode(App.drawMode).name);
    if (App.lesson) parts.splice(0, parts.length, "Lesson");
    else if (App.dealNumber) {
      const deal = App.dealInfo();
      if (deal.level) parts.push(deal.level.name);
      parts.push("Deal " + deal.label);
    }
    $("game-name").textContent = App.game.name;
    $("open-games").setAttribute("aria-label", `${App.game.name}. Choose a game`);
    $("deal-label").textContent = parts.join(" · ");
    $("table-label").textContent = [App.game.name, ...parts].join(" · ");
    document.title = `${App.game.name} Solitaire`;
    // "Klondike Solitaire game"; a name that already says game ("Baker's Game") needs no second one.
    document.querySelector(".game-panel").setAttribute("aria-label", `${App.game.name} Solitaire${App.game.asGame === App.game.name ? "" : " game"}`);
  }

  Object.assign(App, { setStatus, announce, formatTime, startClock, stopClock, updateControls, updateTableLabel });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
