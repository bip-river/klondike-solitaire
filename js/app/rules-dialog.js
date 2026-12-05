/*
  The Rules dialog: the rules of the game on the table, in the game's own words (describe.rules in its module),
  with the way on to its lessons.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { $ } = App;

  function openRules() {
    const game = App.game;
    $("rules-title").textContent = `${game.name} rules`;
    $("rules-list").replaceChildren(
      ...game.describe.rules.map((rule) => {
        const item = document.createElement("li");
        item.textContent = rule;
        return item;
      }),
    );
    $("rules-dialog").showModal();
  }

  $("open-rules").addEventListener("click", () => {
    $("menu-dialog").close();
    openRules();
  });
  $("close-rules").addEventListener("click", () => $("rules-dialog").close());
  $("rules-lessons").addEventListener("click", () => {
    $("rules-dialog").close();
    $("open-lessons").click();
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
