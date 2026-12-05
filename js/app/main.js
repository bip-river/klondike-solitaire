/*
  Start-up: the preferences and the game last played come back (or a game is dealt), the table is shown, and
  a first visit is offered a lesson. Then the layout follows the screen, and the game is saved when the page
  is hidden.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;

  const firstVisit = App.isFirstVisit();
  App.restoreApp();
  document.documentElement.dataset.game = App.game.id;
  const restored = App.restoreGame();
  App.applyPreferences();
  if (!restored) {
    App.state = App.freshDeal();
    App.initialDeal = App.game.encode(App.state);
  }
  App.showTable(restored);
  if (firstVisit) App.offerFirstLesson();

  window.addEventListener("resize", App.scheduleLayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(App.scheduleLayout);

  // Phones may close a backgrounded page without warning, so save and stop the clock when it is hidden.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      App.stopClock();
      App.saveGame();
    } else {
      App.startClock();
    }
  });
  window.addEventListener("pagehide", App.saveGame);
})((globalThis.Solitaire = globalThis.Solitaire || {}));
