const test = require("node:test");
const assert = require("node:assert/strict");
const { Lessons, Klondike: K, FreeCell: F } = require("./helpers.js");

const games = { klondike: K, freecell: F };
const clone = (state) => JSON.parse(JSON.stringify(state));
const texts = (step) => [step.say, step.ask, step.done, step.right, step.miss, step.stuck, ...Object.values(step.wrong || {}).map((w) => w.say)].filter(Boolean);
const faceUpIds = (state) => [...state.tableau.flat(), ...(state.waste || []), ...state.foundations.flat(), ...(state.cells || []).flat()].filter((c) => c.faceUp).map((c) => c.id);

// The way a plan step's goal is reached: the shortest line, as Show me lights it.
const planLine = (game, state, step, dim) => Lessons.plan(game, state, step.goal, dim);

// Plays a lesson's steps as a player who always finds the move, checking every step along the way.
function walk(lesson, check) {
  const game = games[lesson.game];
  let built = null;
  let state = null;
  let dim = [];
  lesson.steps.forEach((step, i) => {
    const where = `${lesson.id} step ${i + 1}`;
    if (step.table) {
      built = Lessons.build(game, step.table);
      state = built.state;
    }
    assert.ok(state, `${where}: the first step sets out a table`);
    dim = Lessons.stepDim(built, step, dim);
    check({ game, step, state: clone(state), dim, fillers: built.fillers, where });
    const made = step.goal ? planLine(game, state, step, dim) : [step.do || [].concat(step.answer || [])[0]].filter(Boolean);
    for (const name of [...made, ...(made.length && !step.goal ? step.play || [] : [])]) {
      const move = Lessons.findMove(game, state, name);
      assert.ok(move && Lessons.isLegal(game, state, move), `${where}: "${name}" can be played`);
      Lessons.apply(game, state, move);
    }
  });
}

// Plays named moves from a state, each of which must be legal; returns the state after them.
function playOut(game, state, names, where) {
  const after = clone(state);
  for (const name of names) {
    const move = Lessons.findMove(game, after, name);
    assert.ok(move && Lessons.isLegal(game, after, move), `${where}: "${name}" can be played`);
    Lessons.apply(game, after, move);
  }
  return after;
}

test("every lesson is well formed, and listed once", () => {
  const ids = new Set();
  for (const lesson of Lessons.list) {
    assert.ok(!ids.has(lesson.id), `${lesson.id} is listed once`);
    ids.add(lesson.id);
    assert.ok(games[lesson.game], `${lesson.id}: a known game`);
    assert.ok(["basics", "better", "expert"].includes(lesson.track), `${lesson.id}: a known track`);
    // The title heads the lesson's words ("Hold a card back · 1 of 1"), on one line even on a 320px phone.
    assert.ok(lesson.title.length <= 26 && lesson.blurb.length <= 64, `${lesson.id}: a short title and blurb`);
    assert.ok(lesson.end && lesson.end.length <= 150, `${lesson.id}: ends with what to remember, briefly`);
    assert.ok(lesson.steps.length && lesson.steps[0].table, `${lesson.id}: starts with a table`);
    lesson.steps.forEach((step, i) => {
      assert.ok(!!step.ask !== !!step.say, `${lesson.id}: each step either says or asks`);
      if (step.ask && !step.goal) assert.ok(step.answer && step.right, `${lesson.id}: a question has an answer and a reply`);
      if (step.goal) {
        assert.ok(step.ask && step.right && step.stuck, `${lesson.id}: a plan step asks, and has words for the goal reached and for out of reach`);
        assert.ok(!step.answer && !step.do && !step.play, `${lesson.id}: a plan step has a goal, not one answer`);
        assert.ok(Object.values(step.wrong || {}).every((w) => !w.play), `${lesson.id}: a plan step's mistakes aren't played on`);
        const next = lesson.steps[i + 1];
        assert.ok(!next || next.table, `${lesson.id}: after a plan step, the cards could be anywhere, so the next step sets out its own table`);
      }
      if (step.do) assert.ok(step.done, `${lesson.id}: a walked-through move says what happened`);
      for (const text of texts(step)) assert.ok(text.length <= 150, `${lesson.id}: "${text}" (${text.length}) is short enough for a phone`);
    });
  }
  assert.ok(Lessons.list.some((l) => l.game === "klondike" && l.track === "basics"));
  assert.ok(Lessons.list.some((l) => l.game === "freecell" && l.track === "expert"));
  assert.ok(Lessons.list.some((l) => l.game === "freecell" && l.track === "better"));
});

test("every move a lesson asks for, walks through or expects can be played, and a tap plays it", () => {
  for (const lesson of Lessons.list) {
    walk(lesson, ({ game, step, state, dim, where }) => {
      if (step.goal) return; // checked below, along the way to the goal
      const wanted = step.do ? [step.do] : [].concat(step.answer || []);
      for (const name of wanted) {
        const move = Lessons.findMove(game, state, name);
        assert.ok(move && Lessons.isLegal(game, state, move), `${where}: "${name}" can be played`);
        assert.ok(!Lessons.touches(move, dim), `${where}: "${name}" doesn't use a faded pile`);
        // A card on a foundation is chosen with a tap and sent down with another, on its column.
        if (move.draw || move.source.location.startsWith("foundation")) continue;
        // Tapping the card makes the move (in the table's "moves it to the best spot" tap mode).
        const tap = game.tapDestination(state, move.source);
        assert.equal(tap.type, move.target.type, `${where}: tapping the card for "${name}" sends it there`);
        if (tap.type === "tableau") assert.equal(tap.col, move.target.col, `${where}: tapping the card for "${name}" picks that column`);
      }
      for (const name of Object.keys(step.wrong || {})) {
        assert.ok(!wanted.includes(name), `${where}: "${name}" isn't also an answer`);
        const move = Lessons.findMove(game, state, name);
        assert.ok(move && Lessons.isLegal(game, state, move) && !Lessons.touches(move, dim), `${where}: the wrong move "${name}" can be played`);
      }
    });
  }
});

test("what a lesson plays out after a move is legal, and marks only cards in view", () => {
  for (const lesson of Lessons.list) {
    walk(lesson, ({ game, step, state, where }) => {
      if (step.goal) return; // checked below, along the way to the goal
      if (step.ask) playOut(game, state, [[].concat(step.answer)[0], ...(step.play || [])], where);
      for (const [name, wrong] of Object.entries(step.wrong || {})) {
        const after = playOut(game, state, [name, ...(wrong.play || [])], where);
        for (const mark of wrong.mark || []) {
          const id = Lessons.parseCard(mark);
          assert.ok(faceUpIds(after).includes(id.suit + id.rank), `${where}: the marked ${mark} is face up after "${name}"`);
        }
      }
    });
  }
});

test("no face-down filler card is ever turned over", () => {
  for (const lesson of Lessons.list) {
    walk(lesson, ({ game, step, state, dim, fillers, where }) => {
      const ends = [];
      if (step.do) ends.push(playOut(game, state, [step.do], where));
      if (step.goal) ends.push(playOut(game, state, planLine(game, state, step, dim), where));
      else if (step.ask) ends.push(playOut(game, state, [[].concat(step.answer)[0], ...(step.play || [])], where));
      if (!step.goal) for (const [name, wrong] of Object.entries(step.wrong || {})) ends.push(playOut(game, state, [name, ...(wrong.play || [])], where));
      for (const after of ends) for (const id of faceUpIds(after)) assert.ok(!fillers.has(id), `${where}: filler ${id} stays face down`);
    });
  }
});

test("a puzzle's answers and expected mistakes are the moves that matter on its table", () => {
  for (const lesson of Lessons.list) {
    walk(lesson, ({ game, step, state, dim, where }) => {
      if (!step.ask || step.goal) return;
      const open = Lessons.legalMoves(game, state).filter((m) => !Lessons.touches(m, dim));
      const named = open.map((m) => m.name);
      for (const name of [].concat(step.answer)) assert.ok(named.includes(name), `${where}: "${name}" is among the moves on offer`);
      // With other moves on offer, the step says something when one of them is made.
      const others = named.filter((n) => Lessons.judge(step, n) === "miss");
      if (others.length) assert.ok(step.miss, `${where}: says something for ${others.join(", ")}`);
    });
  }
});

test("a lesson's table is set out as written", () => {
  const { state, dim, fillers } = Lessons.build(K, { stock: "J♠ 9♦ 5♣", foundations: { "♥": 2 }, tableau: { 0: "# (2♠) A♠", 3: "6♠ 5♥" } });
  assert.deepEqual(state.stock.map(Lessons.label), ["J♠", "9♦", "5♣"]);
  assert.ok(state.stock.every((c) => !c.faceUp));
  assert.deepEqual(state.foundations[1].map(Lessons.label), ["A♥", "2♥"]);
  assert.deepEqual(state.tableau[0].map((c) => [Lessons.label(c), c.faceUp]).slice(1), [["2♠", false], ["A♠", true]]);
  assert.ok(fillers.has(state.tableau[0][0].id) && !state.tableau[0][0].faceUp);
  assert.deepEqual(dim, [1, 2, 4, 5, 6], "the columns left out are faded");
  assert.throws(() => Lessons.build(K, { tableau: { 0: "A♠ A♠" } }), /twice/);
  assert.throws(() => Lessons.build(K, { tableau: { 0: "A♠ (2♠)" } }), /under the face-up/);
  assert.throws(() => Lessons.build(F, { tableau: { 0: "(A♠)" } }), /face up/);
});

test("moves are named the same way they are written", () => {
  const { state } = Lessons.build(K, { foundations: { "♥": 4 }, tableau: { 0: "# 6♠ 5♥", 1: "# # (Q♣) 4♠", 2: "" } });
  const names = Lessons.legalMoves(K, state).map((m) => m.name).sort();
  assert.deepEqual(names, ["4♠ > 5♥", "5♥ > home"]);
  const back = Lessons.findMove(K, state, "4♠ > 5♥");
  assert.equal(Lessons.nameMove(K, state, back), "4♠ > 5♥");
  assert.equal(Lessons.findMove(K, state, "4♠ > 9♥"), null, "a card that isn't on top of a column");
  assert.equal(Lessons.judge({ answer: "a", wrong: { b: {} } }, "a"), "answer");
  assert.equal(Lessons.judge({ answer: "a", wrong: { b: {} } }, "b"), "wrong");
  assert.equal(Lessons.judge({ answer: "a", wrong: { b: {} } }, "c"), "miss");
});

// ---------------------------------------------------------------------------
// Plan steps: a goal, any moves to it, and words for each mistake that puts it out of reach.
// ---------------------------------------------------------------------------

// Each plan step, with the positions along the shortest way to its goal (the start first, the goal last).
function planSteps(each) {
  for (const lesson of Lessons.list) {
    walk(lesson, ({ game, step, state, dim, where }) => {
      if (!step.goal) return;
      const line = planLine(game, state, step, dim);
      assert.ok(Array.isArray(line), `${where}: the goal can be reached`);
      const positions = [clone(state)];
      for (const name of line) positions.push(playOut(game, positions[positions.length - 1], [name], where));
      each({ game, step, dim, where, line, positions });
    });
  }
}

const open = (game, state, dim) => Lessons.legalMoves(game, state).filter((m) => !Lessons.touches(m, dim));

test("a plan step's goal takes planning: not met at the start, and more than one move away", () => {
  planSteps(({ game, step, line, positions, where }) => {
    assert.ok(!Lessons.reached(game, positions[0], step.goal), `${where}: the goal isn't met before a move is made`);
    assert.ok(line.length >= 3, `${where}: the shortest way to the goal takes ${line.length} moves`);
    assert.ok(Lessons.reached(game, positions[positions.length - 1], step.goal), `${where}: the line ends at the goal`);
  });
});

test("every mistake on the way to a plan step's goal has its own words, and each one it expects is a mistake", () => {
  planSteps(({ game, step, dim, where, positions }) => {
    const expected = new Set(Object.keys(step.wrong || {}));
    const met = new Set();
    // Every position on the way, but not the goal itself: there is no move left to make.
    for (const state of positions.slice(0, -1)) {
      for (const move of open(game, state, dim)) {
        const after = clone(state);
        Lessons.apply(game, after, move);
        // The search must settle the question, and well inside its limit, so the table never has to guess.
        const answer = Lessons.plan(game, after, step.goal, dim, Lessons.PLAN_LIMIT / 4);
        assert.notEqual(answer, undefined, `${where}: after "${move.name}", the search settles whether the goal is in reach`);
        if (answer !== null) continue;
        assert.ok(expected.has(move.name), `${where}: "${move.name}" puts the goal out of reach, so the step says why`);
        met.add(move.name);
      }
    }
    for (const name of expected) assert.ok(met.has(name), `${where}: "${name}" is a mistake somewhere on the way`);
  });
});

test("a plan step's marked cards are on the table after the mistake", () => {
  planSteps(({ game, step, dim, where, positions }) => {
    for (const [name, wrong] of Object.entries(step.wrong || {})) {
      const from = positions.find((state) => open(game, state, dim).some((m) => m.name === name));
      const after = playOut(game, from, [name], where);
      for (const mark of wrong.mark || []) {
        const card = Lessons.parseCard(mark);
        assert.ok(faceUpIds(after).includes(card.suit + card.rank), `${where}: the marked ${mark} is in view after "${name}"`);
      }
    }
  });
});

test("Show me's way to a plan step's goal can be played with taps, and never fills an empty column first", () => {
  planSteps(({ game, line, positions, where }) => {
    line.forEach((name, i) => {
      const state = positions[i];
      const move = Lessons.findMove(game, state, name);
      assert.ok(!name.endsWith("> empty"), `${where}: Show me keeps the empty column for later, as "Keep a column empty" teaches`);
      const tap = game.tapDestination(state, move.source);
      assert.equal(tap.type, move.target.type, `${where}: tapping the card for "${name}" sends it there`);
      if (tap.type === "tableau") assert.equal(tap.col, move.target.col, `${where}: tapping the card for "${name}" picks that column`);
    });
  });
});

test("a faded column never takes a card on the way to a plan step's goal", () => {
  planSteps(({ game, dim, where, positions }) => {
    for (const state of positions.slice(0, -1)) {
      const into = Lessons.legalMoves(game, state).filter((m) => !m.draw && m.target.type === "tableau" && dim.includes(m.target.col) && !Lessons.touches({ ...m, target: { type: "cell" } }, dim));
      assert.deepEqual(into.map((m) => m.name), [], `${where}: no card of the step's own goes onto a faded column`);
    }
  });
});

test("a goal is met only when all of it holds", () => {
  const { state } = Lessons.build(F, {
    foundations: { "♠": 1 },
    cells: ["K♣", "", "", ""],
    tableau: { 0: "10♠ 9♥", 1: "", 2: "Q♦", 3: "J♣", 4: "J♥", 5: "Q♠", 6: "K♦", 7: "K♥" },
  });
  assert.ok(Lessons.reached(F, state, { home: ["A♠"], on: { "9♥": "10♠" }, empty: 1, freeCells: 3 }));
  assert.ok(!Lessons.reached(F, state, { home: ["2♠"] }), "the 2♠ isn't home");
  assert.ok(!Lessons.reached(F, state, { on: { "10♠": "9♥" } }), "the 9♥ sits on the 10♠, not the other way round");
  assert.ok(!Lessons.reached(F, state, { empty: 2 }), "only one column is empty");
  assert.ok(!Lessons.reached(F, state, { freeCells: 4 }), "a free cell holds the K♣");
});

test("a plan's search finds the shortest way, proves when there is none, and gives up past its limit", () => {
  const { state } = Lessons.build(F, {
    cells: ["K♣", "K♦", "K♥", ""],
    tableau: { 0: "Q♥ A♠ 5♥", 1: "Q♠ 6♣", 2: "J♠ 9♦", 3: "J♣ 7♥", 4: "10♥ 9♠", 5: "10♦ 4♠", 6: "J♦ 3♣", 7: "Q♣ 2♥" },
  });
  const dim = [2, 3, 4, 5, 6, 7];
  assert.deepEqual(Lessons.plan(F, state, { home: ["A♠"] }, dim), ["5♥ > 6♣", "A♠ > home"], "onto a card before a free cell");
  assert.equal(Lessons.plan(F, state, { home: ["2♠"] }, dim), null, "there's no 2♠ to send home");
  assert.equal(Lessons.plan(F, state, { home: ["2♠"] }, dim, 3), undefined, "past its limit, it claims nothing");
  // The 5♥ can come back out of a free cell onto the 6♣; parked, the 6♣ leaves the 5♥ nowhere but the last cell.
  assert.deepEqual(Lessons.deadEnds(F, state, { home: ["A♠"], freeCells: 1 }, dim), ["6♣ > cell"]);
});
