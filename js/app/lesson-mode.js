/*
  Lessons (js/core/lessons.js, written in js/data/lessons.js). A lesson borrows the table: the game in
  progress is kept aside, untouched and uncounted, and comes back when the lesson is left. Each step either
  walks the player through one move or asks them to find it; a wrong move is allowed, then shown for what it
  cost, and the step can be tried again. A plan step sets a goal instead, and any moves may reach it: after
  each, the lesson works out whether the goal is still in reach, and says why once it isn't.

  Also the Lessons list, the record of lessons finished, and a first visit's offer of one.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { lessons: Lessons, games } = Solitaire;
  const { APP_KEY, saveKey, STATS_KEY, LESSONS_KEY, $, board, playSound } = App;

  const step = () => App.lesson.def.steps[App.lesson.index];
  const lessonFades = (pile) => !!App.lesson && App.lesson.dim.includes(pile);
  const pace = () => 520 * Math.max(0.6, App.preferences.animationSpeed || 0.6);

  // The words for a move named the lessons' way: "Move the 6 of hearts onto the 7 of clubs", "Tap the stock".
  function lessonMoveName(name) {
    const move = Lessons.findMove(App.game, App.state, name);
    if (!move) return "";
    return move.draw ? "Tap the stock" : App.moveName(move);
  }

  function glowName(name) {
    const move = Lessons.findMove(App.game, App.state, name);
    if (!move) return;
    if (move.draw) $("stock").classList.add("hinted");
    else App.glow(move);
  }

  // Before a move is made: a lesson may refuse it (saying why), and names it so it can be answered once made.
  function lessonStops(move) {
    if (!App.lesson || App.lesson.auto) return false;
    const refuse = (message) => {
      App.render({ animate: false }); // puts a dragged card back
      App.setStatus(message);
      if (message) playSound("invalid");
      return true;
    };
    const current = step();
    if (App.lesson.phase === "watch") return refuse("");
    if (App.lesson.phase === "end") return refuse("This lesson is done. Choose what's next below.");
    if (App.lesson.phase === "wrong") return refuse(current.goal ? "Undo that move, or tap Try again." : "Tap Try again to have another go.");
    if (App.lesson.phase !== "do") return refuse(`Tap ${$("lesson-next").textContent} to go on.`);
    if (Lessons.touches(move, App.lesson.dim)) return refuse("The faded cards sit this step out.");
    if (current.say && !current.do) return refuse("Read on, then tap Next.");
    const name = Lessons.nameMove(App.game, App.state, move);
    if (current.do && name !== current.do) return refuse(`${lessonMoveName(current.do)}, as the glowing cards show.`);
    App.lesson.pending = name;
    return false;
  }

  // After a move: the lesson answers it.
  function lessonMoved() {
    if (!App.lesson || App.lesson.auto || !App.lesson.pending) return;
    const name = App.lesson.pending;
    const current = step();
    App.lesson.pending = null;
    App.clearHint();
    if (current.goal) {
      planMoved(current, name);
      return;
    }
    if (current.do) {
      App.lesson.phase = "after";
      showLesson(current.done, "next");
      return;
    }
    const verdict = Lessons.judge(current, name);
    const wrong = verdict === "wrong" ? current.wrong[name] : null;
    if (verdict === "miss") {
      App.lesson.phase = "wrong";
      showLesson(current.miss || "Not this time.", "again");
      playSound("wrong", { delay: 0.3 });
      return;
    }
    App.lesson.phase = "watch";
    App.updateControls();
    playLesson(wrong ? wrong.play || [] : current.play || [], () => {
      if (wrong) {
        App.lesson.phase = "wrong";
        App.lesson.marks = markIds(wrong.mark);
        App.render({ animate: false });
        showLesson(wrong.say, "again");
        playSound("wrong", { delay: 0.3 });
      } else {
        App.lesson.phase = "right";
        showLesson(current.right, "next");
        playSound("right", { delay: 0.3 });
      }
    });
  }

  const markIds = (marks) =>
    (marks || []).map((text) => {
      const card = Lessons.parseCard(text);
      return card.suit + card.rank;
    });

  // A plan step, after each move: the goal reached; or out of reach, with the step's own words for a mistake it
  // expects; or still ahead, and nothing is said. Whether the goal is still in reach is worked out once the
  // cards have landed, so the search (js/core/lessons.js) never shares the phone with the cards' motion; a
  // search that gives up claims nothing either way.
  function planMoved(current, name) {
    if (Lessons.reached(App.game, App.state, current.goal)) {
      App.lesson.phase = "right";
      showLesson(current.right, "next");
      playSound("right", { delay: 0.3 });
      return;
    }
    App.lesson.phase = "watch";
    App.updateControls();
    App.lesson.timer = setTimeout(() => {
      if (!App.lesson) return;
      if (Lessons.plan(App.game, App.state, current.goal, App.lesson.dim) !== null) {
        App.lesson.phase = "do";
        App.updateControls();
        return;
      }
      const wrong = Object.prototype.hasOwnProperty.call(current.wrong || {}, name) ? current.wrong[name] : null;
      App.lesson.phase = "wrong";
      App.lesson.marks = markIds(wrong && wrong.mark);
      App.render({ animate: false });
      showLesson(wrong ? wrong.say : current.stuck, "again");
      playSound("wrong", { delay: 0.1 });
    }, pace());
  }

  // Moves the lesson makes itself, one at a time, to show where a move leads.
  function playLesson(names, done) {
    const queue = [...names];
    const next = () => {
      if (!App.lesson) return;
      const name = queue.shift();
      if (!name) {
        done();
        return;
      }
      const move = Lessons.findMove(App.game, App.state, name);
      App.lesson.auto = true;
      if (move && move.draw) App.drawStock();
      else if (move && move.target.type === "foundation") App.moveToFoundation(move.source);
      else if (move && move.target.type === "cell") App.moveToCell(move.source, move.target.index);
      else if (move) App.moveToColumn(move.source, move.target.col);
      App.lesson.auto = false;
      App.lesson.timer = setTimeout(next, pace());
    };
    if (queue.length) App.lesson.timer = setTimeout(next, pace());
    else done();
  }

  // Room under the table for the lesson's longest words and buttons, so the cards keep one size all lesson.
  // Measured on a hidden copy of the panel, so nothing is read out.
  function sizeLessonPanel() {
    const panel = $("lesson-panel");
    const { def } = App.lesson;
    panel.style.minHeight = "";
    const probe = panel.cloneNode(true);
    probe.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    probe.removeAttribute("id");
    probe.setAttribute("aria-hidden", "true");
    Object.assign(probe.style, { position: "absolute", visibility: "hidden", left: "0", top: "0", width: panel.offsetWidth + "px" });
    probe.querySelectorAll("[aria-live]").forEach((el) => el.removeAttribute("aria-live"));
    const [meta, text] = probe.querySelectorAll("p");
    const buttons = [...probe.querySelectorAll("button")];
    panel.parentNode.appendChild(probe);
    meta.textContent = `${def.title} · ${def.steps.length} of ${def.steps.length}`;
    let tallest = 0;
    const measure = (words, shown) => {
      text.textContent = words;
      buttons.forEach((button) => (button.hidden = !shown.includes(button)));
      tallest = Math.max(tallest, probe.offsetHeight);
    };
    // Each line with the button it's shown with (Next and Try again are the same size).
    for (const s of def.steps) {
      measure(s.say || s.ask, s.say && !s.do ? [buttons[0]] : []);
      const replies = [s.done, s.right, s.miss, s.stuck, ...Object.values(s.wrong || {}).map((w) => w.say)];
      for (const line of replies.filter(Boolean)) measure(line, [buttons[0]]);
    }
    if (lessonNumbers(def)) measure(lessonNumbers(def), [buttons[0]]);
    measure(def.end, buttons.slice(2));
    probe.remove();
    panel.style.minHeight = tallest + "px";
  }

  // The lesson's words under the table, and the one button that goes with them.
  function showLesson(text, action = "") {
    const { def, index } = App.lesson;
    const last = index === def.steps.length - 1;
    const where = { end: "Done", numbers: "By the numbers" }[action] || `${index + 1} of ${def.steps.length}`;
    $("lesson-meta").textContent = `${def.title} · ${where}`;
    $("lesson-text").textContent = text;
    $("lesson-next").hidden = action !== "next" && action !== "numbers";
    // The last step goes on to the numbers, when the lesson has them; they end with Finish.
    $("lesson-next").textContent = action === "numbers" || (last && !lessonNumbers()) ? "Finish" : "Next";
    $("lesson-again").hidden = action !== "again";
    const following = nextLesson();
    $("lesson-next-lesson").hidden = action !== "end" || !following;
    $("lesson-leave").hidden = action !== "end";
    App.updateControls();
  }

  // Sets out a step: a fresh table, the cards as the last step left them, or (trying again) as this one began.
  function loadStep(index, again = false) {
    clearTimeout(App.lesson.timer);
    const current = App.lesson.def.steps[index];
    if (again) {
      App.state = App.game.decode(App.lesson.start);
    } else {
      if (current.table) {
        App.lesson.built = Lessons.build(App.game, current.table);
        App.state = App.lesson.built.state;
      }
      App.lesson.dim = Lessons.stepDim(App.lesson.built, current, App.lesson.dim);
    }
    App.lesson.index = index;
    App.lesson.start = App.game.encode(App.state);
    App.lesson.phase = "do";
    App.lesson.pending = null;
    App.lesson.marks = [];
    App.history = [];
    App.hintMemory = {};
    App.moves = 0;
    App.clearSelection();
    App.clearHint();
    App.setStatus("");
    App.render({ animate: false });
    showLesson(current.say || current.ask, current.say && !current.do ? "next" : "");
  }

  function decorateLesson() {
    $("stock-waste").classList.toggle("lesson-dim", App.lesson.dim.includes("stock"));
    $("stock-waste").inert = App.lesson.dim.includes("stock");
    board.querySelectorAll(".column").forEach((column) => {
      const faded = App.lesson.dim.includes(Number(column.dataset.column));
      column.classList.toggle("lesson-dim", faded);
      column.inert = faded;
    });
    App.lesson.marks.forEach((id) => {
      const card = board.querySelector(`.card[data-card="${id}"]`);
      if (card) card.classList.add("lesson-mark");
    });
    // The move a walkthrough step asks for stays lit until it is made.
    if (App.lesson.phase === "do" && step().do) glowName(step().do);
  }

  // "Show me": lights the move the step wants, and names it. In a plan step, the next move of the shortest way
  // to the goal from where the cards are now.
  function lessonShowMe() {
    const current = step();
    if (App.lesson.phase !== "do") return;
    const name = current.goal ? (Lessons.plan(App.game, App.state, current.goal, App.lesson.dim) || [])[0] : current.do || [].concat(current.answer || [])[0];
    if (!name) {
      if (current.goal) App.setStatus("Undo a move or two, then try Show me again.");
      return;
    }
    App.clearSelection();
    App.clearHint();
    glowName(name);
    App.setStatus(`${lessonMoveName(name)}.`);
    playSound("hint");
  }

  function lessonControls() {
    const current = step();
    $("undo").disabled = App.lesson.phase === "watch" || App.lesson.phase === "end" || (App.lesson.phase === "do" && !App.history.length);
    $("hint").hidden = false;
    $("hint").disabled = App.lesson.phase !== "do" || !(current.do || current.answer || current.goal);
    // In a plan step, Undo takes back the move that put the goal out of reach.
    if (current.goal && App.lesson.phase === "wrong") $("undo").disabled = !App.history.length;
  }

  // The bar's first and third buttons mean "Leave" and "Show me" during a lesson.
  function lessonLabels(on) {
    $("new-game").querySelector(".btn-icon").textContent = on ? "✕" : "↻";
    $("new-game").querySelector(".btn-label").textContent = on ? "Leave" : "New game";
    $("new-game").setAttribute("aria-label", on ? "Leave the lesson" : "New game");
    $("hint").querySelector(".btn-label").textContent = on ? "Show me" : "Hint";
    if (!on) $("hint").disabled = false;
  }

  function startLesson(def) {
    endWelcome();
    if (App.lesson) clearTimeout(App.lesson.timer);
    else {
      App.stopClock();
      App.saveGame();
      clearTimeout(App.winTimer);
      App.winTimer = null;
      clearTimeout(App.dealTimer);
      clearTimeout(App.stuckTimer);
    }
    const kept = App.lesson
      ? App.lesson.kept
      : { game: App.game, state: App.game.encode(App.state), history: App.history, initialDeal: App.initialDeal, dealNumber: App.dealNumber, winnableOnly: App.winnableOnly, level: App.level, tally: App.tally, moves: App.moves, seconds: App.seconds, drawMode: App.drawMode, lastBests: App.lastBests };
    App.lesson = { def, kept, index: 0, phase: "do", dim: [], marks: [], built: null, start: "", pending: null, auto: false, timer: null };
    App.game = games[def.game];
    document.documentElement.dataset.game = App.game.id;
    App.drawMode = 1;
    document.body.classList.add("in-lesson");
    $("lesson-panel").hidden = false;
    lessonLabels(true);
    App.updateTableLabel();
    App.computeLayout();
    loadStep(0);
    App.announce(`Lesson: ${def.title}.`);
  }

  // Back to the game that was on the table, exactly as it was.
  function leaveLesson() {
    if (!App.lesson) return;
    clearTimeout(App.lesson.timer);
    const kept = App.lesson.kept;
    App.lesson = null;
    document.body.classList.remove("in-lesson");
    $("lesson-panel").hidden = true;
    $("stock-waste").classList.remove("lesson-dim");
    $("stock-waste").inert = false;
    lessonLabels(false);
    ({ game: App.game, history: App.history, initialDeal: App.initialDeal, dealNumber: App.dealNumber, winnableOnly: App.winnableOnly, level: App.level, tally: App.tally, moves: App.moves, seconds: App.seconds, drawMode: App.drawMode, lastBests: App.lastBests } = kept);
    App.state = App.game.decode(kept.state);
    document.documentElement.dataset.game = App.game.id;
    App.clearSelection();
    App.clearHint();
    App.setStatus("");
    App.updateTableLabel();
    App.computeLayout();
    App.render({ animate: false });
    App.announce(`Back to your ${App.game.name} game.`);
    App.startClock();
    App.checkStuck(400);
  }

  // How often the lesson's rule won, played both ways by the computer (js/data/odds.js), or "".
  const lessonNumbers = (def = App.lesson.def) => Lessons.oddsLine(def, window.Solitaire.odds);

  // Between the last step and the end: the lesson's rule, by the numbers.
  function showNumbers() {
    App.lesson.phase = "numbers";
    App.clearHint();
    showLesson(lessonNumbers(), "numbers");
  }

  function finishLesson() {
    markLessonDone(App.lesson.def.id);
    App.lesson.phase = "end";
    App.clearHint();
    showLesson(App.lesson.def.end, "end");
    playSound("foundation", { rank: 13 });
  }

  const nextLesson = () => Lessons.list[Lessons.list.indexOf(App.lesson.def) + 1] || null;

  // What's kept about lessons: the ones finished, and whether a first visit was offered one.
  function lessonRecord() {
    const saved = App.readSaved(LESSONS_KEY) || {};
    return {
      done: new Set(Array.isArray(saved.done) ? saved.done.filter((id) => typeof id === "string") : []),
      offered: saved.offered === true,
    };
  }

  function keepLessonRecord(change) {
    const record = { ...lessonRecord(), ...change };
    try {
      localStorage.setItem(LESSONS_KEY, JSON.stringify({ version: 1, done: [...record.done], offered: record.offered }));
    } catch (error) {
      // Without storage the record is forgotten; the lessons themselves still work.
    }
  }

  const lessonsDone = () => lessonRecord().done;

  function markLessonDone(id) {
    const done = lessonsDone();
    done.add(id);
    keepLessonRecord({ done });
  }

  // The lesson to suggest for a game: the first one not yet finished, how to play before playing better.
  const suggestedLesson = () => {
    const done = lessonsDone();
    return Lessons.list.find((l) => l.game === App.game.id && !done.has(l.id)) || null;
  };

  // A first visit, with nothing yet saved on this device: one quiet offer of a lesson on the line under the
  // table, in place of the game's name. It goes with the first move or message, and is never made again.
  function isFirstVisit() {
    try {
      return [APP_KEY, STATS_KEY, LESSONS_KEY, ...Object.values(games).map(saveKey)].every((key) => localStorage.getItem(key) === null);
    } catch (error) {
      return false; // with no storage the offer couldn't be remembered as made, so it isn't made
    }
  }

  function offerFirstLesson() {
    const def = suggestedLesson();
    if (!def) return;
    keepLessonRecord({ offered: true });
    const button = document.createElement("button");
    button.type = "button";
    button.className = "link-button";
    button.id = "welcome-lesson";
    button.textContent = "Try a one-minute lesson";
    button.addEventListener("click", () => startLesson(def));
    $("welcome").replaceChildren("New to solitaire? ", button);
    $("welcome").hidden = false;
    $("status-row").classList.add("welcoming");
  }

  function endWelcome() {
    if ($("welcome").hidden) return;
    $("welcome").hidden = true;
    $("welcome").replaceChildren();
    $("status-row").classList.remove("welcoming");
  }

  // The list in the Lessons dialog: each game's "How to play", then "Play better", then "Think ahead".
  function renderLessons() {
    const done = lessonsDone();
    const groups = [];
    for (const g of Object.values(games)) {
      for (const [track, name] of [["basics", "How to play"], ["better", "Play better"], ["expert", "Think ahead"]]) {
        const items = Lessons.list.filter((l) => l.game === g.id && l.track === track);
        if (!items.length) continue;
        const section = document.createElement("section");
        section.className = "lesson-group";
        const heading = document.createElement("h3");
        heading.textContent = `${g.name} · ${name}`;
        section.append(heading);
        for (const l of items) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = "lesson-item";
          item.dataset.lesson = l.id;
          const title = document.createElement("span");
          title.className = "lesson-item-title";
          title.textContent = l.title;
          const blurb = document.createElement("span");
          blurb.className = "lesson-item-blurb";
          blurb.textContent = l.blurb;
          item.append(title, blurb);
          if (done.has(l.id)) {
            const tick = document.createElement("span");
            tick.className = "lesson-item-done";
            tick.textContent = "✓";
            item.append(tick);
            item.setAttribute("aria-label", `${l.title}: ${l.blurb} Done.`);
          }
          section.append(item);
        }
        groups.push(section);
      }
    }
    $("lessons-list").replaceChildren(...groups);
  }

  // The Lessons list, and the lesson's buttons under the table.
  $("open-lessons").addEventListener("click", () => {
    $("menu-dialog").close();
    renderLessons();
    $("lessons-dialog").showModal();
  });
  $("close-lessons").addEventListener("click", () => $("lessons-dialog").close());
  $("lessons-list").addEventListener("click", (event) => {
    const item = event.target.closest(".lesson-item");
    const def = item && Lessons.list.find((l) => l.id === item.dataset.lesson);
    if (!def) return;
    $("lessons-dialog").close();
    startLesson(def);
  });
  $("lesson-next").addEventListener("click", () => {
    if (!App.lesson) return;
    if (App.lesson.index + 1 < App.lesson.def.steps.length) loadStep(App.lesson.index + 1);
    else if (App.lesson.phase !== "numbers" && lessonNumbers()) showNumbers();
    else finishLesson();
  });
  $("lesson-again").addEventListener("click", () => App.lesson && loadStep(App.lesson.index, true));
  $("lesson-next-lesson").addEventListener("click", () => {
    const following = App.lesson && nextLesson();
    if (following) startLesson(following);
  });
  $("lesson-leave").addEventListener("click", leaveLesson);

  Object.assign(App, {
    step, lessonFades, lessonStops, lessonMoved, sizeLessonPanel, showLesson, loadStep, decorateLesson, lessonShowMe, lessonControls, startLesson,
    leaveLesson, suggestedLesson, isFirstVisit, offerFirstLesson, endWelcome,
  });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
