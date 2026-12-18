import { select } from "../backend/domain/select.js";
import { norm } from "../backend/domain/matching/normalize.js";
import { rank, decide } from "../backend/domain/matching/rank.js";
import {
  plan,
  additions,
  stages,
  remainingWork,
} from "../backend/transfer/plan.js";
import test from "node:test";
import assert from "node:assert/strict";
const a = {
  title: "Группа крови",
  artists: ["Кино"],
  seconds: 285,
  album: "Группа крови",
  id: "1",
  url: "",
};
test("Unicode и транслитерация", () => {
  assert.equal(norm("Beyoncé!"), norm("BEYONCE"));
  assert.equal(
    rank(a, { ...a, title: "Gruppa Krovi", artists: ["KINO"] }).score,
    100,
  );
});
test("feat и featuring", () => {
  assert.equal(
    rank(
      { ...a, title: "Song (feat. Bob)" },
      { ...a, title: "Song", artists: ["Кино", "Bob"] },
    ).score,
    100,
  );
  assert.equal(
    rank({ ...a, title: "Song featuring Bob" }, { ...a, title: "Song ft. Bob" })
      .score,
    100,
  );
});
for (const version of [
  "cover",
  "karaoke",
  "live",
  "remix",
  "remastered",
  "sped up",
  "slowed",
  "instrumental",
  "acoustic",
  "radio edit",
  "кавер",
  "ремикс",
  "караоке",
]) {
  test("Блокировка " + version, () => {
    assert.equal(rank(a, { ...a, version }).blocked, true);
    assert.equal(
      decide({ ...a, version }, [{ ...a, version }]).status,
      "found",
    );
  });
}
test("ISRC и длительность", () => {
  assert.equal(
    rank({ ...a, isrc: "GB-123" }, { ...a, isrc: "GB124" }).blocked,
    true,
  );
  assert.equal(rank(a, { ...a, seconds: 302 }).blocked, true);
  assert.equal(decide(a, [{ ...a, seconds: undefined }]).status, "review");
});
test("Порог, близкие оценки и пустой результат", () => {
  assert.equal(decide(a, [{ ...a, album: "Другое" }]).status, "review");
  assert.equal(decide(a, [a, { ...a, id: "2" }]).status, "review");
  assert.equal(decide(a, []).status, "missing");
});
test("Выборка и порядок после пилота", () => {
  const c = {
    uid: "1",
    tracks: [a, { ...a, id: "2" }],
    lists: [{ key: "p", title: "p", items: [{ id: "2" }, { id: "1" }] }],
    likes: [{ id: "1" }],
    albums: [],
    artists: [],
  };
  const o = { likes: true, lists: true, limit: 0 };
  assert.deepEqual(select(c, { ...o, lists: false }), [a]);
  assert.deepEqual(select(c, { ...o, limit: 1 }), [a]);
  const p = plan(
    c,
    c.tracks,
    { "1": decide(a, [a]), "2": decide(a, [{ ...a, id: "2" }]) },
    o,
  );
  assert.deepEqual(p.lists[1].ids, ["2", "1"]);
  assert.deepEqual(additions(["1"], p.lists[1].ids), [
    { id: "2", position: 0 },
  ]);
  assert.throws(() => additions(["other"], ["1"]));
});
test("Повторы из исходного списка", () =>
  assert.deepEqual(additions(["a", "b"], ["a", "a", "b"]), [
    { id: "a", position: 1 },
  ]));
test("Одноимённая песня другого исполнителя блокируется", () =>
  assert.equal(rank(a, { ...a, artists: ["Cover Band"] }).blocked, true));
test("Вариант транслитерации й направляется на проверку", () =>
  assert.equal(
    decide({ ...a, title: "Коктейль" }, [{ ...a, title: "Koktejl" }]).status,
    "review",
  ));
const stagedPlan = {
  likes: ["a", "b", "c"],
  lists: [
    { key: "backup", title: "backup", ids: ["a", "b", "c", "d"] },
    { key: "one", title: "one", ids: ["b", "c", "c"] },
    { key: "two", title: "two", ids: ["d"] },
  ],
};
test("Сначала лайки, затем подборки и резервная копия", () => {
  const parts = stages(stagedPlan);
  assert.deepEqual(
    parts.map((p) => p.lists[0]?.key ?? "likes"),
    ["likes", "one", "two", "backup"],
  );
  assert.deepEqual(parts[0].likes, stagedPlan.likes);
  assert.deepEqual(parts[1].lists[0].ids, ["b", "c", "c"]);
  assert.deepEqual(stages({ likes: [], lists: [] }), []);
});
test("Учитываем выполненные действия, повторы позиций и дизлайки", () => {
  assert.deepEqual(
    remainingWork(stagedPlan, {
      ratings: { a: "added", b: "dislike", c: "pending" },
      targets: {
        backup: { id: "ours", marker: "m", items: ["a", "d"] },
        one: { id: "one", marker: "x", items: ["b", "c"] },
      },
    }),
    {
      likes: 1,
      creations: 1,
      playlistItems: 2,
      backupItems: 2,
      writeUnits: 300,
    },
  );
});

test("Только лайки без пополнения существующего резервного списка", () => {
  const c = {
    uid: "u",
    tracks: [a],
    likes: [a],
    lists: [],
    albums: [],
    artists: [],
  };
  const p = plan(
    c,
    [a],
    { "1": { status: "found", choices: [], selected: "v" } },
    { likes: true, lists: true, backup: false, limit: 0 },
  );
  assert.deepEqual(p, { likes: ["v"], lists: [] });
  assert.deepEqual(stages(p), [p]);
  assert.deepEqual(
    remainingWork(p, {
      ratings: {},
      targets: { backup: { id: "old", marker: "m", items: ["old"] } },
    }),
    {
      likes: 1,
      creations: 0,
      playlistItems: 0,
      backupItems: 0,
      writeUnits: 50,
    },
  );
});
