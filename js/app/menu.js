/*
  The Menu button's small panel of Games, Rules, Lessons, Statistics and Settings, placed beside the button.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { SIDE_LAYOUT_QUERY, $, clamp, mediaMatches } = App;

  // The menu: Games, Rules, Lessons, Statistics and Settings, in a small panel beside its button.
  function openMenu() {
    const menu = $("menu-dialog");
    menu.showModal();
    const button = $("open-menu").getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    const margin = 8;
    let left;
    let top;
    if (mediaMatches(SIDE_LAYOUT_QUERY)) {
      // Phones on their side: to the left of the control rail.
      left = button.left - box.width - margin;
      top = clamp(button.bottom - box.height, margin, window.innerHeight - box.height - margin);
    } else {
      left = clamp(button.right - box.width, margin, window.innerWidth - box.width - margin);
      top = button.top - box.height - margin;
      if (top < margin) top = Math.min(button.bottom + margin, window.innerHeight - box.height - margin);
    }
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  }

  $("open-menu").addEventListener("click", openMenu);
  // A tap outside the menu closes it.
  $("menu-dialog").addEventListener("click", (event) => {
    if (event.target === $("menu-dialog")) $("menu-dialog").close();
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
