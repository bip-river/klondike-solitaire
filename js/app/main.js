/*
  Start-up: the preferences and the game last played come back (or a game is dealt), the table is shown, and
  a first visit is offered a lesson. Then the layout follows the screen, the game is saved when the page is
  hidden, and sound is kept ready to play.

  If any of this fails, for instance because the browser has kept an older copy of one file beside newer
  copies of the rest, App.started stays false: the page then says the game didn't load, rather than showing an
  empty table (index.html), and nothing has been saved over the game in progress (App.restored, context.js).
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
  App.restored = true; // the game in memory is whole, so it may be saved from here on
  App.showTable(restored);
  if (firstVisit) App.offerFirstLesson();

  window.addEventListener("resize", App.scheduleLayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(App.scheduleLayout);

  // Phones may close a backgrounded page without warning, so save and stop the clock when it is hidden.
  // A phone can also leave the page's sound stuck when it comes back, so sound starts afresh (js/core/sound.js).
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      App.stopClock();
      App.saveGame();
      App.sound.away();
    } else {
      App.startClock();
    }
  });
  window.addEventListener("pagehide", App.saveGame);

  // A browser lets a page start its sound only from a touch or key press, so each one gets sound ready.
  for (const type of ["touchend", "pointerup", "click", "keydown"]) {
    window.addEventListener(type, App.sound.wake, { capture: true, passive: true });
  }
  App.started = true;
})((globalThis.Solitaire = globalThis.Solitaire || {}));
