/*
  A chosen card and where it can go: the card (with the run on top of it) is lit, and so is every legal place
  for it. Also finds a run's or a pile's elements on the table, for hints and drags.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { board, playSound, getRun, validSource, canMoveTo, canPlaceOnFoundation } = App;

  function runElements(source) {
    if (source.location.startsWith("tableau")) {
      return [...board.querySelectorAll(`.card[data-location="${source.location}"]`)].filter((el) => Number(el.dataset.index) >= source.index);
    }
    return [...board.querySelectorAll(`.card[data-location="${source.location}"][data-index="${source.index}"]`)];
  }

  function columnTargetElement(col) {
    const column = board.querySelector(`.column[data-column="${col}"]`);
    return column && (column.querySelector(".card:last-child") || column);
  }

  const foundationSlot = (card) => board.querySelector(`.foundation[data-foundation="${App.game.foundationIndex(card)}"]`);
  const cellSlot = (i) => board.querySelector(`.cell[data-cell="${i}"]`);
  const cellIndexes = () => (App.game.table.cells ? App.state.cells.map((_, i) => i) : []);
  const canMoveToCell = (source, i) => App.game.canMoveToCell(App.state, source, i);

  function clearSelection() {
    App.selected = null;
    board.querySelectorAll(".selected, .legal-target").forEach((el) => el.classList.remove("selected", "legal-target"));
  }

  function showSelection(onlyColumns) {
    runElements(App.selected).forEach((el) => el.classList.add("selected"));
    const columns = (onlyColumns || App.state.tableau.map((_, col) => col).filter((col) => canMoveTo(App.selected, col))).filter((col) => !App.lessonFades(col));
    columns.forEach((col) => {
      const target = columnTargetElement(col);
      if (target) target.classList.add("legal-target");
    });
    const run = getRun(App.selected);
    if (!onlyColumns && run.length === 1 && !App.selected.location.startsWith("foundation") && canPlaceOnFoundation(run[0])) {
      const slot = foundationSlot(run[0]);
      if (slot) slot.classList.add("legal-target");
    }
    if (!onlyColumns) {
      cellIndexes()
        .filter((i) => canMoveToCell(App.selected, i))
        .forEach((i) => cellSlot(i).classList.add("legal-target"));
    }
  }

  function select(source, onlyColumns) {
    clearSelection();
    App.selected = source;
    showSelection(onlyColumns);
  }

  function rejectMove(source, message) {
    App.setStatus(message);
    playSound("invalid");
    if (source && validSource(source)) App.shake(runElements(source));
  }

  Object.assign(App, {
    runElements, columnTargetElement, foundationSlot, cellSlot, cellIndexes, canMoveToCell, clearSelection, showSelection, select, rejectMove,
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
