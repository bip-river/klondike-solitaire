const test = require("node:test");
const assert = require("node:assert/strict");
const { Lessons, Klondike: K, FreeCell: F } = require("./helpers.js");

const games = { klondike: K, freecell: F };
const clone = (state) => JSON.parse(JSON.stringify(state));
const texts = (step) => [step.say, step.ask, step.done, step.right, step.miss, ...Object.values(step.wrong || {}).map((w) => w.say)].filter(Boolean);
const faceUpIds = (state) => [...state.tableau.flat(), ...(state.waste || []), ...state.foundations.flat(), ...(state.cells || []).flat()].filter((c) => c.faceUp).map((c) => c.id);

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
    const made = step.do || [].concat(step.answer || [])[0];
    for (const name of made ? [made, ...(step.play || [])] : []) {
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
    assert.ok(["basics", "better"].includes(lesson.track), `${lesson.id}: a known track`);
    // The title heads the lesson's words ("Hold a card back · 1 of 1"), on one line even on a 320px phone.
    assert.ok(lesson.title.length <= 26 && lesson.blurb.length <= 64, `${lesson.id}: a short title and blurb`);
    assert.ok(lesson.end && lesson.end.length <= 150, `${lesson.id}: ends with what to remember, briefly`);
    assert.ok(lesson.steps.length && lesson.steps[0].table, `${lesson.id}: starts with a table`);
    for (const step of lesson.steps) {
      assert.ok(!!step.ask !== !!step.say, `${lesson.id}: each step either says or asks`);
      if (step.ask) assert.ok(step.answer && step.right, `${lesson.id}: a question has an answer and a reply`);
      if (step.do) assert.ok(step.done, `${lesson.id}: a walked-through move says what happened`);
      for (const text of texts(step)) assert.ok(text.length <= 150, `${lesson.id}: "${text}" (${text.length}) is short enough for a phone`);
    }
  }
  assert.ok(Lessons.list.some((l) => l.game === "klondike" && l.track === "basics"));
  assert.ok(Lessons.list.some((l) => l.game === "freecell" && l.track === "better"));
});

test("every move a lesson asks for, walks through or expects can be played, and a tap plays it", () => {
  for (const lesson of Lessons.list) {
    walk(lesson, ({ game, step, state, dim, where }) => {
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
    walk(lesson, ({ game, step, state, fillers, where }) => {
      const ends = [];
      if (step.do) ends.push(playOut(game, state, [step.do], where));
      if (step.ask) ends.push(playOut(game, state, [[].concat(step.answer)[0], ...(step.play || [])], where));
      for (const [name, wrong] of Object.entries(step.wrong || {})) ends.push(playOut(game, state, [name, ...(wrong.play || [])], where));
      for (const after of ends) for (const id of faceUpIds(after)) assert.ok(!fillers.has(id), `${where}: filler ${id} stays face down`);
    });
  }
});

test("a puzzle's answers and expected mistakes are the moves that matter on its table", () => {
  for (const lesson of Lessons.list) {
    walk(lesson, ({ game, step, state, dim, where }) => {
      if (!step.ask) return;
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
