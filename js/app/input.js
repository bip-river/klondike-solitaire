/*
  Taps, clicks, keys and drags, turned into moves. A tap sends a card to its best spot (or chooses it, in
  tap-to-select mode); a drag drops on the legal pile it overlaps most.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { motion: Motion } = Solitaire;
  const { topOf, cardName } = Solitaire.cards;
  const { board, boardWrap, playSound, getPile, getRun, validSource, canMoveTo, canPlaceOnFoundation, sameSource } = App;

  let suppressClick = false;

  function onCardTap(location, index) {
    App.clearHint();
    if (location.startsWith("foundation")) {
      onFoundationTap(Number(location.slice(10)));
      return;
    }
    const pile = getPile(location);
    const card = pile && pile[index];
    if (!card) return;
    if (!card.faceUp) {
      onColumnTap(Number(location.slice(7)));
      return;
    }
    const source = { location, index };
    if (App.selected) {
      if (sameSource(App.selected, source)) {
        // Tapping the chosen card again sends it to the best spot (a double tap does the same).
        const chosen = App.selected;
        App.clearSelection();
        App.autoMove(chosen);
        return;
      }
      if (location.startsWith("tableau") && App.moveToColumn(App.selected, Number(location.slice(7)))) return;
      if (App.preferences.tapMode === "auto") {
        App.clearSelection();
        App.announce("Selection cleared.");
        return;
      }
    }
    // A card with unbuilt cards on top can't be picked up (in Klondike every face-up card can be).
    if (!validSource(source)) {
      App.clearSelection();
      App.rejectMove(source, App.game.describe.noMove(App.state, source));
      return;
    }
    if (App.preferences.tapMode === "auto") {
      App.autoMove(source);
    } else {
      App.select(source);
      playSound("select");
      App.setStatus("Tap a highlighted spot, or tap the card again to move it to the best spot.");
    }
  }

  function onFoundationTap(i) {
    App.clearHint();
    // A card chosen on another foundation (to bring it back down) is let go, and this foundation's card is
    // chosen instead: a foundation card can't go to another foundation, so that's the only thing the tap can mean.
    if (App.selected && App.selected.location.startsWith("foundation") && App.selected.location !== "foundation" + i) App.clearSelection();
    if (App.selected) {
      if (App.selected.location === "foundation" + i) {
        App.clearSelection();
        App.announce("Selection cleared.");
      } else if (!App.moveToFoundation(App.selected)) {
        App.rejectMove(App.selected, App.game.describe.foundationRejection(App.state, App.selected));
      }
      return;
    }
    const pile = App.state.foundations[i];
    if (!pile.length) {
      App.setStatus(App.game.describe.emptyFoundation(i));
      return;
    }
    const source = { location: "foundation" + i, index: pile.length - 1 };
    if (!validSource(source)) {
      App.setStatus(App.game.describe.foundationFixed);
      return;
    }
    if (!App.state.tableau.some((_, col) => canMoveTo(source, col))) {
      App.rejectMove(source, `No column can take the ${cardName(topOf(pile))} right now.`);
      return;
    }
    App.select(source);
    playSound("select");
    App.setStatus(App.game.describe.foundationBack(topOf(pile)));
  }

  function onCellTap(i) {
    App.clearHint();
    if (App.selected) {
      if (App.selected.location === "cell" + i) {
        App.clearSelection();
        App.announce("Selection cleared.");
      } else if (!App.moveToCell(App.selected, i)) {
        App.rejectMove(App.selected, App.game.describe.cellRejection(App.state, App.selected, i));
      }
      return;
    }
    if (App.state.cells[i].length) onCardTap("cell" + i, 0);
    else App.setStatus("This free cell is empty. Any single card can wait here.");
  }

  function onColumnTap(col) {
    App.clearHint();
    if (App.selected) {
      if (App.moveToColumn(App.selected, col)) return;
      if (App.selected.location === "tableau" + col) {
        App.clearSelection();
        App.announce("Selection cleared.");
        return;
      }
      App.rejectMove(App.selected, App.game.describe.columnRejection(App.state, App.selected, col));
      return;
    }
    App.turnOverColumnTop(col);
  }

  function activate(target) {
    const cardEl = target.closest(".card");
    if (cardEl && cardEl.dataset.location && !cardEl.classList.contains("inert")) {
      onCardTap(cardEl.dataset.location, Number(cardEl.dataset.index));
      return;
    }
    if (target.closest("#stock")) {
      App.drawStock();
      return;
    }
    const slot = target.closest(".foundation");
    if (slot) {
      onFoundationTap(Number(slot.dataset.foundation));
      return;
    }
    const cell = target.closest(".cell");
    if (cell) {
      onCellTap(Number(cell.dataset.cell));
      return;
    }
    const column = target.closest(".column");
    if (column) {
      onColumnTap(Number(column.dataset.column));
      return;
    }
    if (App.selected) {
      // Tapping the empty table cancels a selection.
      App.clearSelection();
      App.announce("Selection cleared.");
    }
  }

  // Once a game is won, the table is still while the last cards land and the win plays out.
  const winning = () => !!App.winTimer;

  boardWrap.addEventListener("click", (event) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (winning()) return;
    activate(event.target);
  });

  board.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && App.selected) {
      App.clearSelection();
      App.announce("Selection cleared.");
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!event.target.matches('[role="button"]') || winning()) return;
    event.preventDefault();
    activate(event.target);
  });

  // ---------------------------------------------------------------------------
  // Dragging, with Pointer Events so it works the same for fingers, pens and mice
  // ---------------------------------------------------------------------------

  const touched = () => {
    App.lastTouch = performance.now();
  };
  window.addEventListener("pointerdown", touched, true);
  window.addEventListener("keydown", touched, true);

  board.addEventListener("pointerdown", (event) => {
    if (App.drag || winning() || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const cardEl = event.target.closest(".card[data-card]");
    if (!cardEl || cardEl.classList.contains("inert")) return;
    const source = { location: cardEl.dataset.location, index: Number(cardEl.dataset.index) };
    if (!validSource(source)) return;
    App.drag = {
      source,
      cardEl,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      threshold: event.pointerType === "mouse" ? 4 : 8,
      elements: null,
    };
    window.addEventListener("pointermove", onDragMove, { passive: false });
    window.addEventListener("pointerup", onDragEnd);
    window.addEventListener("pointercancel", onDragCancel);
  });

  function onDragMove(event) {
    if (!App.drag || event.pointerId !== App.drag.pointerId) return;
    const dx = event.clientX - App.drag.startX;
    const dy = event.clientY - App.drag.startY;
    if (!App.drag.elements) {
      if (Math.hypot(dx, dy) < App.drag.threshold) return;
      App.clearHint();
      App.clearSelection();
      App.drag.elements = App.runElements(App.drag.source);
      App.drag.elements.forEach((el, i) => {
        el.dataset.z = el.style.zIndex;
        el.style.zIndex = String(1000 + i);
        el.classList.add("dragging");
      });
      playSound("lift");
      try {
        App.drag.cardEl.setPointerCapture(event.pointerId);
      } catch (error) {
        // Capture is a nicety; window listeners still receive the events.
      }
    }
    event.preventDefault();
    App.drag.elements.forEach((el) => {
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    });
  }

  function stopDragListeners() {
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragEnd);
    window.removeEventListener("pointercancel", onDragCancel);
  }

  // The drop goes to the legal pile the dragged card overlaps most, so near misses still land.
  function dropTarget(current) {
    const rect = current.elements[0].getBoundingClientRect();
    const overlap = (other) =>
      Math.max(0, Math.min(rect.right, other.right) - Math.max(rect.left, other.left)) *
      Math.max(0, Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top));
    const run = getRun(current.source);
    const candidates = [];
    board.querySelectorAll(".column").forEach((column) => {
      const col = Number(column.dataset.column);
      if (current.source.location === "tableau" + col) return;
      candidates.push({ type: "tableau", col, area: overlap(column.getBoundingClientRect()), legal: canMoveTo(current.source, col) });
    });
    if (!current.source.location.startsWith("foundation")) {
      const area = [...board.querySelectorAll(".foundation")].reduce((sum, slot) => sum + overlap(slot.getBoundingClientRect()), 0);
      candidates.push({ type: "foundation", area, legal: run.length === 1 && canPlaceOnFoundation(run[0]) });
    }
    App.cellIndexes().forEach((index) => {
      if (current.source.location === "cell" + index) return;
      candidates.push({ type: "cell", index, area: overlap(App.cellSlot(index).getBoundingClientRect()), legal: App.canMoveToCell(current.source, index) });
    });
    const touched = candidates.filter((candidate) => candidate.area > 0).sort((a, b) => b.area - a.area);
    return touched.find((candidate) => candidate.legal) || (touched.length ? { ...touched[0], rejected: true } : null);
  }

  function onDragEnd(event) {
    if (!App.drag || event.pointerId !== App.drag.pointerId) return;
    const current = App.drag;
    App.drag = null;
    stopDragListeners();
    if (!current.elements) return; // it was a tap; the click handler takes it from here
    suppressClick = true;
    setTimeout(() => {
      suppressClick = false;
    }, 0);
    const target = dropTarget(current);
    if (target && !target.rejected) {
      const moved =
        target.type === "foundation"
          ? App.moveToFoundation(current.source)
          : target.type === "cell"
            ? App.moveToCell(current.source, target.index)
            : App.moveToColumn(current.source, target.col);
      if (moved) return;
    }
    Motion.snapBack(current.elements, 160 * App.preferences.animationSpeed);
    if (target && target.rejected) {
      playSound("invalid");
      App.setStatus(
        target.type === "foundation"
          ? App.game.describe.foundationRejection(App.state, current.source)
          : target.type === "cell"
            ? App.game.describe.cellRejection(App.state, current.source, target.index)
            : App.game.describe.columnRejection(App.state, current.source, target.col),
      );
    }
  }

  function onDragCancel(event) {
    if (!App.drag || event.pointerId !== App.drag.pointerId) return;
    const current = App.drag;
    App.drag = null;
    stopDragListeners();
    if (current.elements) Motion.snapBack(current.elements, 160 * App.preferences.animationSpeed);
  }
})((globalThis.Solitaire = globalThis.Solitaire || {}));
