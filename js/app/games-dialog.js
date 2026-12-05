/*
  The Games list: every registered game, in the order it was registered, with a line about it and whether
  there's a game of it in progress. It opens from the game's name at the top of the table, from the Menu, and
  from the New game dialog. Choosing a game plays it straight away (js/app/dealing.js, switchGame): each game
  keeps its own game in progress, so nothing is lost by switching.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { games } = Solitaire;
  const { $ } = App;

  // The game being played: during a lesson, the one the lesson borrowed the table from.
  const playing = () => (App.lesson ? App.lesson.kept.game : App.game);

  function renderGames() {
    const current = playing();
    const items = Object.values(games).map((game) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "game-item";
      item.dataset.game = game.id;
      const name = document.createElement("span");
      name.className = "game-item-name";
      name.textContent = game.name;
      const summary = document.createElement("span");
      summary.className = "game-item-summary";
      summary.textContent = game.describe.summary;
      item.append(name, summary);
      const status = game === current ? "Playing now" : App.savedGameFor(game) ? "Game in progress" : "";
      if (status) {
        const tag = document.createElement("span");
        tag.className = "game-item-status";
        tag.textContent = status;
        item.append(tag);
      }
      item.classList.toggle("is-current", game === current);
      item.setAttribute("aria-label", `${game.name}. ${game.describe.summary}${status ? ` ${status}.` : ""}`);
      if (game === current) item.setAttribute("aria-current", "true");
      return item;
    });
    $("games-list").replaceChildren(...items);
  }

  function openGames() {
    renderGames();
    $("games-dialog").showModal();
    const current = $("games-list").querySelector(".is-current");
    if (current) current.focus();
  }

  $("open-games").addEventListener("click", openGames);
  $("menu-games").addEventListener("click", () => {
    $("menu-dialog").close();
    openGames();
  });
  $("games-list").addEventListener("click", (event) => {
    const item = event.target.closest(".game-item");
    const next = item && games[item.dataset.game];
    if (!next) return;
    $("games-dialog").close();
    App.switchGame(next);
  });
  $("close-games").addEventListener("click", () => $("games-dialog").close());

  Object.assign(App, { openGames });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
