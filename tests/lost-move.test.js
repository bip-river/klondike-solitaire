const test = require("node:test");
const assert = require("node:assert/strict");
const { Klondike: K } = require("./helpers.js");
require("../js/core/lost-move.js");
require("../js/solvers/klondike-solver.js");

const { lostMove } = globalThis.Solitaire;
const S = globalThis.Solitaire.solvers.klondike;

// A stand-in solver whose positions say what it finds: "w…" a win, "l…" nothing even searching completely,
// "q…" nothing in the usual search but a win in a complete one, "u…" the effort limit. Each search takes three
// steps, and every search started is logged ("!" for a complete one).
function standIn() {
  const log = [];
  const solver = {
    search(position, { complete }) {
      log.push(position + (complete ? "!" : ""));
      let left = 3;
      return {
        step() {
          if (--left > 0) return null;
          const kind = position[0];
          if (kind === "w" || (kind === "q" && complete)) return { result: "win" };
          if (kind === "u") return { result: "unknown" };
          return { result: "notFound" };
        },
      };
    },
  };
  const game = { decode: (position) => position };
  return { log, watch: (options) => lostMove.watch(game, solver, 1, options) };
}

test("the move from a position that could be won to one that can't is the one named", () => {
  const { log, watch } = standIn();
  assert.equal(watch().think(["w0", "w1", "l2"]), 1);
  assert.deepEqual(log, ["l2", "l2!", "w1"], "the current position first, proved lost, then the one before");
});

test("nothing is said while the current position can still be won", () => {
  const { log, watch } = standIn();
  assert.equal(watch().think(["w0", "l1", "w2"]), -1);
  assert.deepEqual(log, ["w2"]);
  assert.equal(watch().think(["q0"]), -1, "a win only a complete search finds is still a win");
});

test("when moves were made faster than the answers came, it goes back to the last position that could be won", () => {
  const { log, watch } = standIn();
  assert.equal(watch().think(["w0", "w1", "l2", "l3", "l4"]), 1);
  assert.deepEqual(log, ["l4", "l4!", "l3", "l3!", "l2", "l2!", "w1"]);
});

test("nothing is said unless both sides of the move are certain", () => {
  const { watch } = standIn();
  assert.equal(watch().think(["u0", "l1"]), -1, "the position before couldn't be settled");
  assert.equal(watch().think(["w0", "u1"]), -1, "the position after couldn't be settled");
  assert.equal(watch().think(["w0", "u1", "l2"]), -1, "a position in between couldn't be settled");
  assert.equal(watch().think(["l0", "l1"]), -1, "lost from the deal");
  assert.equal(watch().think(["l0"]), -1);
});

test("what is already known isn't searched again", () => {
  const { log, watch } = standIn();
  const watcher = watch();
  assert.equal(watcher.think(["w0", "w1"]), -1);
  assert.equal(watcher.think(["w0", "w1", "l2"]), 1);
  assert.deepEqual(log, ["w1", "l2", "l2!"], "w1 was settled while it was the current position");
  watcher.mark("x9", "win");
  assert.equal(watcher.think(["x9", "l3"]), 0, "a position marked as winnable");
  assert.ok(!log.includes("x9"));
});

test("a position reached from a lost one is lost, with no search", () => {
  const { log, watch } = standIn();
  const watcher = watch();
  assert.equal(watcher.think(["w0", "l1"]), 0);
  assert.equal(watcher.think(["w0", "l1", "w2", "u3"]), 0, "whatever a search would have said");
  assert.deepEqual(log, ["l1", "l1!", "w0"]);
});

test("it works a little at a time, and picks up where it left off", () => {
  const { log, watch } = standIn();
  let clock = 0;
  const watcher = watch({ now: () => clock++ }); // every look at the clock takes a millisecond
  const line = ["w0", "w1", "l2"];
  const answers = [];
  for (let i = 0; i < 20 && answers[answers.length - 1] === undefined; i++) answers.push(watcher.think(line, 2));
  assert.equal(answers[0], undefined, "no answer from the first short turn");
  assert.equal(answers[answers.length - 1], 1);
  assert.deepEqual(log, ["l2", "l2!", "w1"], "a search left unfinished is carried on, not started again");
});

test("on a real deal: the K♥ from the waste took the empty column, and the deal was lost", () => {
  // Deal 12, Draw One, following Hint: its 31st move put the K♥ from the waste into the one empty column.
  const before = "SzjWVI|XtlxFRQCwkZ|A||a|no|0|0D|1uH|3gcYfEdpO|4BmNUseqP|5rTbhvJ|5iLMGyK";
  const after = "SzjWVI|XtlxFRQCwk|A||a|no|0Z|0D|1uH|3gcYfEdpO|4BmNUseqP|5rTbhvJ|5iLMGyK";
  const win = S.solve(K.decode(before), { drawCount: 1 });
  assert.equal(win.result, "win");
  assert.ok(S.replay(K, K.decode(before), win.plan, 1), "the position before could be won");
  assert.equal(S.solve(K.decode(after), { drawCount: 1, complete: true }).result, "notFound");
  const watcher = lostMove.watch(K, S, 1);
  assert.equal(watcher.think([before]), -1);
  assert.equal(watcher.think([before, after]), 0);
});

test("after a position it couldn't settle, it only scouts, and tries hard again once 5 positions in a row are settled", () => {
  const efforts = [];
  const solver = {
    search(position, { maxNodes, complete }) {
      efforts.push(`${position}${complete ? "!" : ""}:${maxNodes}`);
      const kind = position[0];
      return { step: () => ({ result: kind === "w" ? "win" : kind === "u" ? "unknown" : "notFound" }) };
    },
  };
  const watcher = lostMove.watch({ decode: (p) => p }, solver, 1, { maxNodes: 100, scoutNodes: 5 });
  const line = ["w0"];
  for (const position of ["u1", "u2", "w3", "w4", "w5", "w6", "w7", "l8"]) {
    line.push(position);
    watcher.think(line);
  }
  assert.deepEqual(efforts, ["u1:100", "u2:5", "w3:5", "w4:5", "w5:5", "w6:5", "w7:5", "l8:100", "l8!:100"]);
  assert.equal(watcher.think(line), 7, "and the loss is named");
});

test("each full search that can't settle doubles the stretch that only scouts", () => {
  const efforts = [];
  const solver = {
    search(position, { maxNodes }) {
      efforts.push(`${position}:${maxNodes}`);
      return { step: () => ({ result: position[0] === "w" ? "win" : "unknown" }) };
    },
  };
  const watcher = lostMove.watch({ decode: (p) => p }, solver, 1, { maxNodes: 100, scoutNodes: 5 });
  const line = ["w0"];
  const positions = ["u1", ...[2, 3, 4, 5, 6].map((n) => "w" + n), "u7", ...Array.from({ length: 10 }, (_, k) => "w" + (8 + k)), "w18"];
  for (const position of positions) {
    line.push(position);
    watcher.think(line);
  }
  const expected = ["u1:100", ...[2, 3, 4, 5, 6].map((n) => `w${n}:5`), "u7:100", ...Array.from({ length: 10 }, (_, k) => `w${8 + k}:5`), "w18:100"];
  assert.deepEqual(efforts, expected, "5 positions after the first miss, 10 after the second");
});

test("the way to win the position before is tried first, and spares a search when it still wins", () => {
  const searched = [];
  const replayed = [];
  const solver = {
    search(position) {
      searched.push(position);
      return { step: () => (position[0] === "w" ? { result: "win", plan: ["a", "b", "c"] } : { result: "notFound" }) };
    },
    // w1 is w0 after its plan's first move; nothing else replays.
    replay(game, position, plan) {
      replayed.push(`${position}:${plan.join("")}`);
      return position === "w1" && plan.join("") === "bc";
    },
  };
  const watcher = lostMove.watch({ decode: (p) => p }, solver, 1);
  watcher.think(["w0"]);
  assert.deepEqual(searched, ["w0"]);
  assert.equal(watcher.think(["w0", "w1"]), -1);
  assert.deepEqual(replayed, ["w1:abc", "w1:bc"], "as it was, then without its first move");
  assert.deepEqual(searched, ["w0"], "w1 needed no search");
  replayed.length = 0;
  assert.equal(watcher.think(["w0", "w2"]), -1);
  assert.deepEqual(replayed, ["w2:abc", "w2:bc", "w2:ac", "w2:ab"]);
  assert.deepEqual(searched, ["w0", "w2"], "w2 doesn't follow from w0's plan, so it's searched");
});

test("a search under way is finished when moves are made before it ends, not dropped for the newest position", () => {
  const { log, watch } = standIn();
  let clock = 0;
  const watcher = watch({ now: () => clock++ });
  assert.equal(watcher.think(["w0", "u1"], 2), undefined, "u1 started, not finished");
  assert.equal(watcher.think(["w0", "u1", "w2", "l3"], 1000), 2);
  assert.deepEqual(log, ["u1", "l3", "l3!", "w2"], "u1 finished first, then the newest, proved lost, then back to the one before it");
});

test("a deal marked won comes with no way to win: where Hint follows these ways one is found, and elsewhere nothing is searched", () => {
  const searched = [];
  const solver = {
    search(position) {
      searched.push(position);
      return { step: () => ({ result: "win", plan: ["a"] }) };
    },
  };
  const game = { decode: (position) => position };
  const plain = lostMove.watch(game, solver, 1);
  plain.mark("w0", "win");
  assert.equal(plain.think(["w0"]), -1);
  assert.equal(plain.planFor("w0"), null);
  assert.deepEqual(searched, [], "Klondike's Hint follows no plan, so the list's word is enough");
  const hinting = lostMove.watch(game, solver, 1, { wantPlans: true });
  hinting.mark("w0", "win");
  assert.equal(hinting.think(["w0"]), -1);
  assert.deepEqual(hinting.planFor("w0"), ["a"], "the way to win Hint's first move comes from");
  assert.equal(hinting.think(["w0"]), -1);
  assert.deepEqual(searched, ["w0"], "found once");
});

test("a marked deal whose way to win isn't found within the effort limit stays won, and is looked for once", () => {
  const efforts = [];
  const solver = {
    complete: true,
    search(position, { maxNodes }) {
      efforts.push(`${position}:${maxNodes}`);
      return { step: () => ({ result: position[0] === "u" ? "unknown" : "notFound" }) };
    },
  };
  const watcher = lostMove.watch({ decode: (position) => position }, solver, 1, { wantPlans: true, maxNodes: 100, scoutNodes: 5 });
  watcher.mark("u0", "win");
  assert.equal(watcher.think(["u0"]), -1);
  assert.equal(watcher.statusOf(["u0"]), "win", "the list tried harder than this search, and its word stands");
  assert.equal(watcher.planFor("u0"), null);
  assert.equal(watcher.think(["u0"]), -1);
  assert.deepEqual(efforts, ["u0:100"], "not looked for again");
  // The deal's own position wasn't one the solver couldn't settle, so the next gets the full effort, and a
  // first move that loses the deal is still named.
  assert.equal(watcher.think(["u0", "l1"]), 0);
  assert.deepEqual(efforts, ["u0:100", "l1:100"]);
});
