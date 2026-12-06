/*
  Dealing: a new deal (the number asked for, or the next from the list the options choose), the same deal
  again, showing the game on the table, and switching to another game, which picks up its own saved game.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { dealNumbers: DealNumbers } = Solitaire;
  const { saveKey, dealOrderKey, isWon } = App;

  function startGame(deal, message) {
    const gathering = App.gatherTable(); // copies of the cards being left are swept up while the new deal waits
    App.stopClock();
    App.lastBests = null;
    App.state = deal;
    App.history = [];
    App.hintMemory = {};
    App.moves = 0;
    App.seconds = 0;
    App.clearSelection();
    App.clearHint();
    App.updateTableLabel();
    clearTimeout(App.winTimer);
    App.winTimer = null;
    clearTimeout(App.dealTimer);
    App.render({ animate: false });
    const dealing = App.animateDeal(gathering);
    App.announce(message);
    App.stuckShownFor = "";
    App.stuckDismissed = false;
    // The deal's own safe moves keep the deal's message for screen readers.
    if (App.game.groupAutoMoves) App.dealTimer = setTimeout(() => App.autoCompleteIfReady({ quiet: true }), dealing);
    App.checkStuck(1800 + gathering);
  }

  // A deal as the wording describes it: its number; whether it is on the game's checked-winnable list, for the
  // mode being played where there are modes (a Draw One deal restarted in Draw Three makes no claim);
  // its difficulty level, in a game with levels; and whether it is one of the deals known to be impossible.
  function describeDeal(candidate, number, mode = App.mode) {
    return {
      number,
      label: number ? DealNumbers.format(number) : "",
      winnable: !!number && !candidate.levels && DealNumbers.isListed(candidate.id, DealNumbers.winnableList(candidate, mode), number),
      level: (number && candidate.levels && candidate.levels.find((each) => DealNumbers.isListed(candidate.id, each.id, number))) || null,
      impossible: !!number && DealNumbers.isImpossible(candidate.id, number),
    };
  }
  const dealInfo = () => describeDeal(App.game, App.dealNumber);

  const isLevel = (candidate, value) => value === "any" || (!!candidate.levels && candidate.levels.some((each) => each.id === value));

  // A new numbered deal: the number asked for, if there is one; else from the list the options choose (the
  // checked-winnable list for the mode, or the difficulty level's), taking it in a shuffled order kept on
  // this device so no deal comes round twice until all have; else any number.
  function freshDeal(asked = null) {
    if (asked) {
      App.dealNumber = asked;
      return App.game.numbered(App.dealNumber, App.mode);
    }
    const orders = App.readSaved(dealOrderKey(App.game)) || {};
    const slot = App.game.levels ? App.level : DealNumbers.winnableList(App.game, App.mode);
    const list = App.game.levels ? (App.level === "any" ? null : App.level) : App.winnableOnly ? slot : null;
    const chosen = DealNumbers.choose(App.game.id, list, orders[slot]);
    App.dealNumber = chosen.number;
    if (chosen.order && chosen.order !== orders[slot]) {
      try {
        localStorage.setItem(dealOrderKey(App.game), JSON.stringify({ ...orders, version: 1, [slot]: chosen.order }));
      } catch (error) {
        // Without storage the order starts afresh each visit, so deals can repeat; nothing else is affected.
      }
    }
    return App.game.numbered(App.dealNumber, App.mode);
  }

  function newGame(asked = null) {
    App.enterNotWon();
    const deal = freshDeal(asked);
    App.initialDeal = App.game.encode(deal);
    startGame(deal, App.game.describe.newGame(App.mode, dealInfo()));
  }

  function restartDeal() {
    // Where the mode changes the cards (Spider's suits), the same deal again is that number dealt in the mode
    // now chosen: the same ranks in the same places, in more or fewer suits.
    const again = App.game.modeDeals && App.dealNumber ? App.game.encode(App.game.numbered(App.dealNumber, App.mode)) : App.initialDeal;
    const deal = App.game.read(again);
    if (!deal) {
      newGame();
      return;
    }
    App.initialDeal = again;
    // The same deal again stays the same game, unless that game was won (this is a new one) or the mode
    // changed (a different game, so the one being left ends not won).
    if (App.tally.finished || App.tally.bucket !== App.statsBucket()) App.enterNotWon();
    startGame(deal, "The same deal has been restarted from the beginning.");
  }

  // Lay out and show the current game as it stands, after starting up or switching to a saved game.
  function showTable(restored) {
    App.updateTableLabel();
    App.computeLayout();
    App.render({ animate: false });
    if (isWon()) {
      App.announce("This game is complete. Deal again whenever you like.");
      App.showWinDialog();
    } else {
      App.startClock();
      App.announce(restored ? `Your saved ${App.game.asGame} has been restored.` : App.game.describe.newGame(App.mode, dealInfo()));
      App.checkStuck(400);
    }
  }

  // Put another game on the table. The one being left is saved first, so switching back picks it up again.
  function enterGame(next) {
    if (next === App.game) return;
    App.stopClock();
    App.saveGame();
    App.clearSelection();
    App.clearHint();
    clearTimeout(App.winTimer);
    App.winTimer = null;
    clearTimeout(App.dealTimer);
    App.stuckShownFor = "";
    App.stuckDismissed = false;
    App.game = next;
    document.documentElement.dataset.game = App.game.id;
    // The deal and the board below are replaced right away; this keeps a stray render from mixing the two.
    App.state = App.game.deal();
    App.dealNumber = null;
    App.tally = App.readTally(App.readSaved(saveKey(App.game))); // so dealing afresh here ends this game's saved one fairly
    App.lastBests = null;
    App.history = [];
    App.hintMemory = {};
    App.computeLayout();
  }

  // A game's saved game in progress, if it has one worth continuing.
  function savedGameFor(candidate) {
    const saved = App.readSaved(saveKey(candidate));
    const position = saved && candidate.read(saved.state);
    return position && !candidate.isWon(position) ? position : null;
  }

  // Play another game: its saved game in progress if it has one, otherwise a new deal with the options last
  // used for it. Nothing is lost by switching, since the game being left is saved first. From a lesson, the
  // lesson ends and the game it borrowed the table from comes back first.
  function switchGame(next) {
    if (App.lesson) App.leaveLesson();
    if (next === App.game) return;
    const saved = App.readSaved(saveKey(next)) || {};
    const resume = !!savedGameFor(next);
    enterGame(next);
    if (resume && App.restoreGame()) {
      showTable(true);
      return;
    }
    App.mode = next.modeOf(saved.drawMode);
    App.winnableOnly = saved.winnableOnly !== false;
    if (next.levels) App.level = isLevel(next, saved.level) ? saved.level : "any";
    newGame();
  }

  Object.assign(App, { describeDeal, dealInfo, isLevel, freshDeal, newGame, restartDeal, showTable, enterGame, savedGameFor, switchGame });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
