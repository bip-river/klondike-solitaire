/*
  The table's shape, from what the game says of itself, and card sizes, so the whole table fits the screen:
  upright, on a phone on its side (piles beside the columns), and on larger screens. Columns overlap their
  cards generously and squeeze only when they must.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { SIDE_LAYOUT_QUERY, board, boardWrap, clamp, mediaMatches } = App;

  // The shape the stylesheet lays the table out by: how many columns, what an empty column shows, and whether
  // there are free cells (style.css names no game).
  function shapeTable() {
    const page = document.documentElement;
    const table = App.game.table;
    page.style.setProperty("--columns", String(table.columns));
    page.style.setProperty("--empty-column", JSON.stringify(table.emptyColumn));
    page.toggleAttribute("data-cells", table.cells > 0);
  }

  function computeLayout() {
    shapeTable();
    if (App.lesson) App.sizeLessonPanel();
    const app = document.querySelector(".app");
    const wrapStyle = getComputedStyle(boardWrap);
    const padX = parseFloat(wrapStyle.paddingLeft) + parseFloat(wrapStyle.paddingRight);
    const padY = parseFloat(wrapStyle.paddingTop) + parseFloat(wrapStyle.paddingBottom);
    const width = boardWrap.clientWidth - padX;
    // Everything on the page apart from the board (header, stats, status line, bottom bar) is "chrome".
    const chrome = app.offsetHeight - boardWrap.offsetHeight + padY;
    const height = Math.max(180, window.innerHeight - chrome);
    const side = mediaMatches(SIDE_LAYOUT_QUERY);
    const gap = side || width < 500 ? 4 : Math.round(clamp(width * 0.014, 6, 14));
    const table = App.game.table;

    // On its side, the foundations stand two wide beside the columns: two rows of them, or four for eight.
    const rows = Math.ceil(table.foundations / 2);
    let cardW = side
      ? Math.min((width - table.sideGaps * gap) / table.sideUnits, (height - (rows - 1) * gap) / (rows * 1.43), height / 3.9)
      : Math.min((width - (table.columns - 1) * gap) / table.columns, height / 6.3);
    cardW = Math.floor(clamp(cardW, 28, 92));
    const cardH = Math.round(cardW * 1.43);
    const rowGap = side ? 0 : Math.round(Math.max(8, cardW * 0.22));
    const tableauH = Math.max(cardH, side ? height : height - cardH - rowGap);
    const indexSize = Math.round(clamp(cardW * 0.3, 10, 22) * (App.preferences.textSize === "large" ? 1.18 : 1) * 10) / 10;

    App.layout = { cardW, cardH, indexSize, stackRoom: tableauH - cardH };
    const root = document.documentElement.style;
    root.setProperty("--card-w", cardW + "px");
    root.setProperty("--card-h", cardH + "px");
    root.setProperty("--gap", gap + "px");
    root.setProperty("--row-gap", rowGap + "px");
    root.setProperty("--tableau-h", tableauH + "px");
    root.setProperty("--index-size", indexSize + "px");
    board.classList.toggle("compact-cards", cardW < 60);
  }

  // Overlap cards generously when there is room and squeeze a column only when it would overflow:
  // first down to a comfortable strip, then the face-down cards, then down to just the rank and suit.
  function stackSteps(pile) {
    const { cardW, indexSize, stackRoom } = App.layout;
    const comfortableUp = indexSize + cardW * 0.1;
    const tightestUp = indexSize * 0.82 + cardW * 0.06; // the rank and suit glyphs stay readable
    let up = Math.max(cardW * 0.5, comfortableUp + cardW * 0.1);
    let down = cardW * 0.2;
    let hidden = 0;
    let shown = 0;
    for (let i = 0; i < pile.length - 1; i++) {
      if (pile[i].faceUp) shown++;
      else hidden++;
    }
    const overflows = () => hidden * down + shown * up > stackRoom;
    if (overflows() && shown) up = Math.max(comfortableUp, (stackRoom - hidden * down) / shown);
    if (overflows() && hidden) down = Math.max(cardW * 0.08, (stackRoom - shown * up) / hidden);
    if (overflows() && shown) up = Math.max(tightestUp, (stackRoom - hidden * down) / shown);
    return { up, down };
  }

  let layoutFrame = 0;
  function scheduleLayout() {
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(() => {
      if (App.drag) return;
      computeLayout();
      App.render({ animate: false });
    });
  }

  Object.assign(App, { computeLayout, stackSteps, scheduleLayout });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
