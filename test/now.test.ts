// The board: the dates of the stages, what is going on now, what is to be
// decided, and the figures that lead there.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made, type MadeTask } from "./plans.js";
import { fakeWidth, openViewer, styleOf, type El, type Viewer } from "./viewer-dom.js";

type Any = Record<string, any>;
const read = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, name), "utf8"));
const DAY = "2026-11-16";
const TALL = { width: 1440, height: 6000 };
const LOW = { width: 1440, height: 300 };
const NARROW = { width: 700, height: 700 };
const open = (progress: Any, more: { hash?: string; size?: { width: number; height: number }; day?: string; tasks?: MadeTask[]; parts?: { id: string; name: string }[] } = {}): Viewer => {
  const parts = more.parts ?? [{ id: "a", name: "A" }];
  const made: Made = { parts: parts.map((p) => ({ ...p, lines: 100, files: 1 })), tasks: more.tasks ?? [], progress: { format: 1, ...progress } };
  return openViewer(pageOfData(made), more.hash ?? "#view=board", new Map(), more.size ?? TALL, fakeWidth, more.day ?? DAY);
};
const item = (id: string, status = "todo", more: Any = {}) => ({ id, name: `Item ${id}`, status, ...more });
const stage = (id: string, items: Any[], more: Any = {}) => ({ id, name: `Stage ${id}`, items, ...more });
const clean = (text: string) => text.replaceAll("\u00a0", " ").replace(/\s+/g, " ").trim();
const texts = (e: El, selector: string) => e.querySelectorAll(selector).map((x) => clean(x.textContent));
const row = (v: Viewer, id: string) => v.one(`[data-of-stage="${id}"]`);
const label = (v: Viewer, id: string) => row(v, id).querySelector(".stage")!.getAttribute("aria-label")!;
// In the answers the last group is called ready.
const GROUPS = { doing: "doing", blocked: "blocked", waiting: "waiting", ready: "todo" } as const;
const group = (v: Viewer, key: string) => v.all(`[data-group="${key}"]`)[0];
const idsIn = (e: El | undefined | null) => (e?.querySelectorAll("[data-item]") ?? []).map((b) => b.getAttribute("data-item")!);
const askedIds = (v: Viewer) => v.all(".question b").map((e) => e.textContent);
const figures = (v: Viewer) => clean(v.one(".figures").seenText);

// What the groups, their rows and the questions say, against the answers.
function expectNow(v: Viewer, progress: Any, want: Any) {
  const items: Any[] = progress.stages.flatMap((s: Any) => s.items);
  if (want.now) {
    for (const [key, name] of Object.entries(GROUPS)) {
      const ids: string[] = want.now[key];
      const box = group(v, name);
      // The first five, and no other, before the rest.
      expect(idsIn(box?.querySelector("ul")), key).toEqual(ids.slice(0, 5));
      const rest = box?.querySelector("details");
      const more = want.more?.[key] ?? Math.max(0, ids.length - 5);
      expect(rest ? [rest.getAttribute("data-list"), clean(rest.querySelector("summary")!.textContent), idsIn(rest).length] : null, key).toEqual(more ? [name, `${more} more`, more] : null);
    }
    const there = Object.entries(GROUPS).filter(([key]) => want.now[key].length).map(([, name]) => name);
    expect(v.all("[data-group]").map((e) => e.getAttribute("data-group"))).toEqual(there);
    if (want.columns) expect(want.columns.map((k: keyof typeof GROUPS) => GROUPS[k])).toEqual(there);
    const said = v.all(".now > p").map((e) => e.textContent);
    if ("empty" in want) expect(said).toEqual(want.empty ? [want.empty] : []);
    expect(said.length).toBe(there.length ? 0 : 1);
  }
  for (const [id, line] of Object.entries(want.lines ?? want.nowLines ?? {})) {
    const b = v.all(`[data-group] [data-item="${id}"]`);
    expect(b, id).toHaveLength(1);
    expect(texts(b[0]!, ".why"), id).toEqual(line === "Blocked" ? [] : [line]);
  }
  for (const b of v.all('[data-group="doing"] [data-item], [data-group="todo"] [data-item]')) expect(texts(b, ".why")).toEqual([]);
  if (want.questions) {
    const by = Object.fromEntries((progress.questions ?? []).map((q: Any) => [q.id, q]));
    expect(askedIds(v)).toEqual(want.questions.map((id: string) => by[id].text || id));
    expect(texts(v.one(".board"), ".decide h2")).toEqual(want.questions.length ? [`To decide ${want.questions.length}`] : []);
    if (want.overdue) expect(v.all(".question").map((q, i) => (texts(q, ".tag")[0] ? want.questions[i] : "")).filter((x) => x)).toEqual(want.overdue);
  }
  return items;
}
const tagsOf = (v: Viewer) => Object.fromEntries(v.all("[data-of-stage]").map((r) => [r.getAttribute("data-of-stage")!, texts(r, ".tag")[0] ?? texts(r, ".track .none")[0] ?? null]));

describe("the answers worked out apart from the code", () => {
  const CASES = read("board-cases.json") as { id: string; today?: string; tasks: string[]; progress: Any; expect: Any }[];
  test.each(CASES)("$id", ({ today, tasks, progress, expect: want }) => {
    const v = open(progress, { day: today, tasks: tasks.map((id) => ({ id, name: id, status: "todo", parts: ["a"] })) });
    expectNow(v, progress, want);
    if (want.stages) expect(tagsOf(v)).toEqual(want.stages);
    if (want.waiting !== undefined) expect(/(\S+) items? waiting/.exec(figures(v))?.[1] ?? "0").toBe(String(want.waiting));
    if (want.stageWaiting) expect(Object.fromEntries(v.all("[data-of-stage]").flatMap((r) => { const m = /(\d+) waiting/.exec(texts(r, ".count")[0]!); return m ? [[r.getAttribute("data-of-stage"), Number(m[1])]] : []; }))).toEqual(want.stageWaiting);
    for (const [k, text] of Object.entries(want.countTexts ?? {})) {
      if (text) expect(` ${figures(v)}`).toContain(` ${text}`);
      else expect(figures(v)).not.toMatch(new RegExp(`items? ${k}`));
    }
    if (want.cards) {
      expect(figures(v)).toContain(`${want.cards.done} of ${want.cards.total} item`);
      const end = want.cards.plannedEnd;
      const [y, m, d] = (end ?? "0-1-1").split("-").map(Number);
      const month = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[m - 1];
      if (end) expect(figures(v)).toContain(`Planned end ${month} ${d}${String(y) === (today ?? DAY).slice(0, 4) ? "" : `, ${y}`}`);
      else expect(figures(v)).not.toContain("Planned end");
    }
    for (const [id, name] of Object.entries(want.shown ?? {})) expect([...v.all(".stage .name b"), ...v.all("[data-item] b"), ...v.all(".question b")].map((e) => e.textContent), id).toContain(name);
  });

  const DATA = read("board-sets.json") as { parts: { id: string; name: string }[]; sets: Record<string, Any> };
  test.each(Object.entries(DATA.sets))("%s", (_name, set) => {
    const progress = structuredClone(set.progress ?? DATA.sets[set.like]!.progress);
    if (set.statuses) {
      const letters: Any = { d: "done", g: "doing", b: "blocked", t: "todo" };
      let i = 0;
      for (const s of progress.stages) for (const x of s.items) x.status = letters[set.statuses[i++]];
    }
    const v = open(progress, { tasks: set.tasks, parts: DATA.parts });
    expectNow(v, progress, set.want);
    if (set.want.tags) expect(tagsOf(v)).toEqual(progress.stages.some((s: Any) => s.end) ? set.want.tags : Object.fromEntries(Object.keys(set.want.tags).map((id) => [id, null])));
  });
});

describe("the dates", () => {
  const dates = (start: string, end: string) => ({ start, end });
  test("a row has them, a bar from the first day to the end of the last, and the line of today", () => {
    const v = open({ stages: [
      stage("s1", [item("a", "done")], dates("2026-11-07", "2026-11-08")),
      stage("s2", [item("b", "doing")], dates("2026-11-09", "2026-11-26")),
      stage("s3", [item("c")], dates("2026-11-27", "2026-11-27")),
      stage("s4", [item("d")]),
      stage("s5", [item("e", "blocked")], dates("2026-11-07", "2026-11-13")),
    ] });
    // From Nov 7 to Nov 27: 21 days, so today, Nov 16, is after 9 of them.
    const share = (days: number) => `${((days / 21) * 100).toFixed(2)}%`;
    const bar = (id: string) => row(v, id).querySelectorAll(".bar").map((e) => `${e.className} ${e.getAttribute("style")}`);
    expect(bar("s1")).toEqual([`bar ended left:${share(0)};width:${share(2)}`]);
    expect(bar("s2")).toEqual([`bar begun left:${share(2)};width:${share(18)}`]);
    expect(bar("s3")).toEqual([`bar left:${share(20)};width:${share(1)}`]);
    expect(bar("s4")).toEqual([]);
    expect(row(v, "s5").querySelectorAll(".over").map((e) => e.getAttribute("style"))).toEqual([`left:${share(7)};width:${share(2)}`]);
    expect(v.all(".stage .over")).toHaveLength(1);
    // The line is over the bars.
    expect(row(v, "s2").querySelector(".track")!.children.map((e) => e.className)).toEqual(["bar begun", "today"]);
    expect(v.all(".stage .today").map((e) => e.getAttribute("style"))).toEqual(Array(5).fill(`left:${share(9)}`));
    expect(v.all("[data-of-stage]").map((r) => texts(r, ".dates")[0])).toEqual(["Nov 7 – Nov 8", "Nov 9 – Nov 26", "Nov 27 – Nov 27", "", "Nov 7 – Nov 13 Late"]);
    expect(texts(row(v, "s4"), ".track")).toEqual(["No dates"]);
    expect(["s1", "s4", "s5"].map((id) => clean(label(v, id)!))).toEqual(["Stage s1. Not linked to the map. 1 of 1 done. Nov 7 – Nov 8", "Stage s4. Not linked to the map. 0 of 1 done. No dates", "Stage s5. Not linked to the map. 0 of 1 done. 1 blocked. Nov 7 – Nov 13. Late"]);
    expect(texts(v.one(".scale"), ".months b")).toEqual(["Today, Nov 16"]);
    expect(v.one(".board").className).toContain("dated");
  });

  test("a line breaks after the dash of two dates, and not in a date", () => {
    const v = open({ stages: [stage("s", [item("a", "doing")], dates("2026-11-11", "2027-02-12"))], questions: [{ id: "q", text: "Q", by: "2027-01-05" }] });
    expect(v.one(".dates").textContent).toBe("Nov\u00a011\u00a0– Feb\u00a012,\u00a02027");
    expect(v.one(".figures .rest").textContent).toContain("Planned end Feb\u00a012,\u00a02027");
    expect([v.one(".months b").textContent, v.one(".question .asked").textContent]).toEqual(["Today, Nov\u00a016", "by Jan\u00a05,\u00a02027"]);
  });

  test("today is in the scale when it is before or after all bars", () => {
    for (const [day, start, end, late] of [["2026-11-01", "2026-11-11", "2026-11-20", false], ["2026-12-10", "2026-11-11", "2026-11-20", true]] as const) {
      const v = open({ stages: [stage("s", [item("a", "doing")], dates(start, end))] }, { day });
      const [today, bar] = [styleOf2(v.one(".stage .today")), styleOf2(v.one(".stage .bar"))];
      expect(today[0]! >= 0 && today[0]! < 100).toBe(true);
      expect(bar[0]! >= 0 && bar[0]! + bar[1]! <= 100.02).toBe(true);
      expect(today[0]! > bar[0]!).toBe(late);
    }
  });
  const styleOf2 = (e: El) => [...e.getAttribute("style")!.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));

  test("with every dated stage finished there is no line of today, also when one without dates is open", () => {
    const v = open({ stages: [stage("s", [item("a", "done")], dates("2026-10-01", "2026-10-20")), stage("r", [item("b")])] });
    expect([v.all(".today"), v.all(".months b"), styleOf2(v.one(".bar"))]).toEqual([[], [], [0, 100]]);
  });

  test("with no dates at all there is no place for them", () => {
    const v = open({ stages: [stage("s", [item("a", "done")]), stage("r", [])] });
    expect([v.all(".dates"), v.all(".track"), v.all(".months"), label(v, "r")]).toEqual([[], [], [], "Stage r. Not linked to the map. No items yet"]);
    expect(v.one(".board").className).not.toContain("dated");
  });

  test("another year is said, and the year of today is not", () => {
    const v = open({ stages: [stage("s", [item("a", "doing")], dates("2026-12-20", "2027-01-05"))], questions: [{ id: "q", text: "Q", by: "2027-02-01" }] }, { day: "2026-12-31" });
    expect(texts(row(v, "s"), ".dates")).toEqual(["Dec 20 – Jan 5, 2027"]);
    expect(texts(v.one(".question"), ".asked")).toEqual(["by Feb 1, 2027"]);
  });

  test("the names of the months are in order and do not touch, however long the time is", () => {
    for (const [start, end] of [["2026-11-28", "2026-12-20"], ["2026-01-31", "2026-12-31"], ["2020-02-29", "2032-03-01"], ["2026-11-16", "2026-11-16"], ["1990-01-01", "2990-01-01"]] as const) {
      for (const width of [2400, 1440, 1366, 700, 620, 320]) {
        const v = open({ stages: [stage("s", [item("a", "doing")], dates(start, end))] }, { size: { width, height: 900 } });
        const at = v.all(".months i:not(.today)").map((e) => styleOf2(e)[0]!);
        expect(at.length).toBeGreaterThan(0);
        // The room of the scale in each layout: beside the name in a wide
        // window, beside the cells, and alone.
        const room = width >= 1366 ? ((width - 51 - 120 - 390) * 5) / 9 : width >= 620 ? (width - 51) * 0.56 - 64 : width - 51;
        at.forEach((x, i) => expect(((at[i + 1] ?? 100) - x) * room / 100, `${start} ${width}`).toBeGreaterThan(31.5));
      }
    }
  });
});

describe("an end that is open", () => {
  const D = { start: "2026-11-02", end: "2026-11-20" };
  const OPEN = { ...D, openEnd: true };
  const END = "Planned end Nov 20";
  const s = (id: string, status: string | null, more: object = {}) => stage(id, status ? [item(`${id}-i`, status)] : [], more);
  test.each<[string, Any[], string | null, string[]]>([
    ["dates everywhere", [s("a", "doing", D), s("b", "todo", D)], END, []],
    ["openEnd false", [s("a", "doing", { ...D, openEnd: false })], END, []],
    ["openEnd alone", [s("a", "doing", OPEN), s("b", "todo", D)], `${END} or later`, ["a"]],
    ["openEnd of a stage that does not have the latest end", [s("a", "todo", { start: "2026-11-17", end: "2026-11-18", openEnd: true }), s("b", "doing", D)], `${END} or later`, ["a"]],
    ["a stage without dates alone", [s("a", "doing", D), s("b", "todo")], `${END} or later`, []],
    ["both", [s("a", "doing", OPEN), s("b", "blocked")], `${END} or later`, ["a"]],
    ["a stage without dates and items", [s("a", "doing", D), s("b", null)], `${END} or later`, []],
    ["openEnd of a stage without items", [s("a", null, OPEN)], `${END} or later`, ["a"]],
    ["openEnd of a stage that is done", [s("a", "done", OPEN), s("b", "doing", D)], END, []],
    ["a stage without dates that is done", [s("a", "done"), s("b", "doing", D)], END, []],
    ["openEnd of a stage without dates", [s("a", "todo", { openEnd: true }), s("b", "doing", D)], `${END} or later`, []],
    ["no dates at all", [s("a", "todo", { openEnd: true }), s("b", "doing")], null, []],
    ["the only dates are of a stage that is done", [s("a", "done", OPEN), s("b", "todo")], null, []],
    ["all done", [s("a", "done", OPEN), s("b", "done", D)], null, []],
    ["blocked and waiting say nothing of the end", [stage("a", [item("x", "blocked"), item("y", "todo", { waits: "Rain" })], D)], END, []],
  ])("%s", (_, stages, end, striped) => {
    const v = open({ stages });
    for (const text of [figures(v), clean(v.doc.body.querySelector("#bar .glance")!.textContent)]) expect(/Planned end.*|or later/.exec(text)?.[0] ?? null).toBe(end);
    const has = (test: (r: El, id: string) => boolean) => v.all("[data-of-stage]").filter((r) => test(r, r.getAttribute("data-of-stage")!)).map((r) => r.getAttribute("data-of-stage"));
    expect(has((r) => r.querySelectorAll(".bar.open").length > 0)).toEqual(striped);
    expect(has((r) => /or later/.test(clean(r.querySelector(".dates")?.textContent ?? "")))).toEqual(striped);
    expect(has((_r, id) => clean(label(v, id)!).includes("or later"))).toEqual(striped);
  });

  test("the marks stay as they are and follow it, and the bar has the same place and width", () => {
    const stages = (more: object) => [
      stage("s", [item("a", "doing")], { ...D, ...more }),
      stage("late", [item("b", "doing")], { start: "2026-11-02", end: "2026-11-10", ...more }),
      stage("start", [item("c")], { start: "2026-11-12", end: "2027-01-05", ...more }),
    ];
    const [v, w] = [open({ stages: stages({ openEnd: true }) }), open({ stages: stages({}) })];
    expect(v.all(".dates").map((e) => clean(e.textContent))).toEqual(["Nov 2 – Nov 20 or later", "Nov 2 – Nov 10 or later Late", "Nov 12 – Jan 5, 2027 or later Late start"]);
    expect(["s", "late", "start"].map((id) => clean(label(v, id)!).split("doing. ").pop()!.split("0 of 1 done. ").pop())).toEqual(["Nov 2 – Nov 20 or later", "Nov 2 – Nov 10 or later. Late", "Nov 12 – Jan 5, 2027 or later. Late start"]);
    expect(tagsOf(v)).toEqual(tagsOf(w));
    const places = (x: Viewer) => x.all(".stage .track i").map((e) => e.getAttribute("style"));
    expect(places(v)).toEqual(places(w));
    // The two words stay together, outside the bold day.
    expect(v.one(".figures .rest").textContent).toContain("2027 or\u00a0later");
    expect(v.all(".figures .rest b").map((e) => clean(e.textContent))).toContain("Jan 5, 2027");
    expect(v.one(".dates").textContent).toContain("20 or\u00a0later");
  });
});

describe("now", () => {
  const TASKS: MadeTask[] = [{ id: "rota", name: "Rota", status: "doing", parts: ["a"] }, { id: "pump", name: "Pump", status: "todo", parts: [] }];
  const FILE = {
    stages: [
      stage("s1", [item("d1", "doing", { waits: "left over" }), item("b1", "blocked", { waits: "Rain" }), item("p", "todo", { after: ["d1"] })], { task: "rota" }),
      stage("s2", [item("d2", "doing"), item("w1", "todo", { after: ["d1"] })]),
      stage("s3", [item("r1", "todo", { after: ["f"] }), item("f", "done")], { task: "pump" }),
    ],
    questions: [{ id: "q1", text: "Which row?", who: "Head grower", by: "2026-11-12", blocks: ["w1", "r1", "w1"] }, { id: "q2", text: "", blocks: ["p"] }, { id: "q3", text: "Now?", who: "", by: "2026-11-16" }, { id: "q4", text: "Who?", who: "Anna" }],
  };

  test("a row has the number of the stage, the name, why it waits and the stage", () => {
    const v = open(FILE, { tasks: TASKS });
    const rows = (key: string) => group(v, key)!.querySelectorAll("li").map((li) => clean(li.textContent));
    expect(rows("doing")).toEqual(["Item d1 Stage s1", "Item d2 Stage s2"]);
    expect(rows("blocked")).toEqual(["Item b1 Waits for: Rain Stage s1"]);
    expect(rows("waiting")).toEqual(["Item p Waits for an answer: q2 Stage s1", "Item w1 Waits for an answer: Head grower Stage s2", "Item r1 Waits for an answer: Head grower Stage s3"]);
    expect(group(v, "todo")).toBeUndefined();
    expect(v.all("[data-group] h3").map((e) => clean(e.textContent))).toEqual(["Doing", "Blocked", "Waiting"]);
    expect(v.all('[data-group="doing"] li').map((li) => li.querySelector(".badge, .mark")!.className)).toEqual(["badge now", "mark"]);
    expect(texts(v.one(".board"), "h2")).toEqual(["3 stages", "Now", "To decide 4"]);
    expect(v.all(".board section").map((e) => e.getAttribute("aria-label"))).toEqual(["Stages", "Now", "To decide"]);
    const w = open({ stages: [stage("s", Array.from({ length: 1200 }, (_, i) => item(`i${i}`)))] });
    expect([texts(w.one(".board"), "h3"), texts(w.one(".board"), "[data-group] summary")]).toEqual([["Can start 1,200"], ["1,195 more"]]);
  });

  test("an id may be a word that every object knows", () => {
    const v = open({ stages: [stage("constructor", [item("valueof"), item("tostring", "done")])], questions: [{ id: "q", text: "Q", blocks: ["tostring"] }] });
    expect([figures(v), v.all("[data-group]").map((e) => e.getAttribute("data-group"))]).toEqual(["1 of 2 items done", ["todo"]]);
    const w = open({ stages: [stage("s", [item("constructor")])] });
    expect(w.all("[data-group]").map((e) => e.getAttribute("data-group"))).toEqual(["todo"]);
  });

  test("a question has who and by, a mark when it is late, and what it holds up once", () => {
    const v = open(FILE, { tasks: TASKS });
    expect(v.all(".question").map((e) => clean(e.textContent))).toEqual([
      "Which row? Head grower, by Nov 12 Overdue Holds up: Item w1; Item r1",
      "Now? by Nov 16",
      "q2 Holds up: Item p",
      "Who? Anna",
    ]);
    const many = open({ stages: [], questions: Array.from({ length: 6 }, (_, i) => ({ id: `q${i}`, text: `Q${i}` })) });
    expect([askedIds(many), texts(many.one(".decide"), "summary"), many.one(".decide details").getAttribute("data-list")]).toEqual([["Q0", "Q1", "Q2", "Q3", "Q4", "Q5"], ["1 more"], "questions"]);
    for (const questions of [undefined, []]) expect(open({ stages: [], ...(questions && { questions }) }).all(".decide")).toEqual([]);
  });

  test("an item chooses the task or the stage of its stage, brings the row in sight and gives it the focus", () => {
    const v = open(FILE, { tasks: TASKS });
    v.doc.scrolls.length = 0;
    v.click('[data-group="doing"] [data-item="d1"]');
    expect([v.location.hash, v.doc.activeElement]).toEqual(["#task=rota&view=board", row(v, "s1").querySelector(".stage")]);
    expect([...new Set(v.doc.scrolls.map((s) => s.stage))]).toEqual(["s1"]);
    // The items of others are pale. None is a button that is pressed.
    expect(v.all("[data-group] [data-item]").map((b) => [b.getAttribute("data-item"), b.hasAttribute("data-off")])).toEqual([["d1", false], ["d2", true], ["b1", false], ["p", false], ["w1", true], ["r1", true]]);
    expect(v.all(".board [data-item]").some((b) => b.hasAttribute("aria-pressed"))).toBe(false);
    // Another item of the same task, and the same one again, go to the row too.
    for (const id of ["b1", "b1"]) {
      v.doc.scrolls.length = 0;
      v.click(`[data-group="blocked"] [data-item="${id}"]`);
      expect([v.location.hash, v.doc.activeElement, [...new Set(v.doc.scrolls.map((s) => s.stage))]]).toEqual(["#task=rota&view=board", row(v, "s1").querySelector(".stage"), ["s1"]]);
    }
    v.click('[data-group="waiting"] [data-item="w1"]');
    expect([v.location.hash, v.doc.activeElement]).toEqual(["#stage=s2&view=board", row(v, "s2").querySelector(".stage")]);
    v.click('[data-group="doing"] [data-item="d2"]');
    expect([v.location.hash, v.doc.activeElement]).toEqual(["#stage=s2&view=board", row(v, "s2").querySelector(".stage")]);
    v.click('[data-group="waiting"] [data-item="r1"]');
    v.press("Escape");
    expect(v.doc.activeElement).toBe(row(v, "s3").querySelector(".stage"));
    // A part leaves the stages and items of its tasks.
    const w = open(FILE, { tasks: TASKS, hash: "#part=a&view=board" });
    expect(w.all("[data-group] [data-item]").filter((b) => !b.hasAttribute("data-off")).map((b) => b.getAttribute("data-item"))).toEqual(["d1", "b1", "p"]);
  });

  test("the row of the item opens in sight when its task has more than one", () => {
    const file = { stages: [stage("x", [item("x1", "done")], { task: "rota" }), stage("y", [item("y1", "doing")], { task: "rota" })] };
    const v = open(file, { tasks: TASKS });
    v.doc.scrolls.length = 0;
    v.click('[data-group="doing"] [data-item="y1"]');
    expect([[...new Set(v.doc.scrolls.map((s) => s.stage))], v.doc.activeElement]).toEqual([["y"], row(v, "y").querySelector(".stage")]);
  });

  test("a figure leads to its group, and the focus to the first button there", () => {
    const v = open(FILE, { tasks: TASKS, size: LOW });
    for (const [key, first] of [["doing", "d1"], ["blocked", "b1"], ["waiting", "p"]] as const) {
      v.doc.scrolls.length = 0;
      const b = v.one(`button[data-jump="${key}"]`);
      expect(b.getAttribute("title")).toBe("Go to the list");
      b.click();
      expect(v.doc.scrolls).toEqual([{ part: null, group: key, options: { block: "nearest" } }]);
      expect(v.doc.activeElement).toBe(group(v, key)!.querySelector(`[data-item="${first}"]`));
      expect(v.location.hash).toBe("#view=board");
    }
    v.doc.scrolls.length = 0;
    v.click('[data-jump="decide"]');
    expect([v.doc.scrolls.map((s) => s.group), v.doc.activeElement]).toEqual([["decide"], v.one(".decide")]);
    // The three small ones are together, so they can have a line of their own.
    expect(v.one(".figures .rest").children.map((e) => clean(e.textContent))).toEqual(["3 items waiting", "1 of 7 items done"]);
    // The rest of the figures leads nowhere, and so does the short summary.
    expect(v.all("[data-jump]").map((e) => e.getAttribute("data-jump"))).toEqual(["doing", "blocked", "waiting", "decide"]);
    expect(v.doc.body.querySelectorAll(".views button, .glance button")).toHaveLength(2);
  });

  test("what was unfolded and the focus stay when the page is drawn again", () => {
    const v = open({ stages: [stage("s", Array.from({ length: 8 }, (_, i) => item(`i${i}`, "doing")))], questions: Array.from({ length: 7 }, (_, i) => ({ id: `q${i}`, text: "" })) });
    const lists = () => v.all(".board details").map((d) => [d.getAttribute("data-list"), d.hasAttribute("open")]);
    expect(lists()).toEqual([["doing", false], ["questions", false]]);
    v.one('details[data-list="doing"]').setAttribute("open", "");
    v.one('[data-group="doing"] [data-item="i6"]').focus();
    v.resize(700, 6000);
    v.wait(150);
    expect([lists(), v.doc.activeElement]).toEqual([[["doing", true], ["questions", false]], v.one('[data-group="doing"] [data-item="i6"]')]);
    v.one('[data-jump="doing"]').focus();
    v.resize(1500, 6000);
    v.wait(150);
    expect(v.doc.activeElement).toBe(v.one('[data-jump="doing"]'));
    v.one('details[data-list="questions"] > summary').focus();
    v.resize(1600, 6000);
    v.wait(150);
    expect(v.doc.activeElement).toBe(v.one('details[data-list="questions"] > summary'));
  });
});

describe("rows that are not like the others", () => {
  const many = (n: number, status: string) => Array.from({ length: n }, (_, i) => item(`${status}${i}`, status));

  test("a bar of numbers has room for its four in one line", () => {
    const long = stage("long", ["done", "doing", "blocked", "todo"].flatMap((s) => many(25, s)), { start: "2026-11-02", end: "2026-11-20" });
    const short = stage("short", [item("a"), item("b"), item("c")], { start: "2026-11-02", end: "2026-11-20" });
    const room = (stages: Any[], width: number) => Number(/--cells:(\d+)px/.exec(open({ stages }, { size: { width, height: 900 } }).one(".board").getAttribute("style")!)![1]);
    for (const width of [1440, 1366]) expect([room([long, short], width), room([short], width)]).toEqual([169, 120]);
    expect(open({ stages: [long, short] }).all(".ratio")).toHaveLength(1);
  });

  test("the room and the least width of a bar follow the digits of its numbers", () => {
    const day = { start: "2026-11-02", end: "2026-11-20" };
    for (const [n, want] of [[100, 175], [999, 175], [1200, 239]] as const) {
      const v = open({ stages: [stage("long", ["done", "doing", "blocked", "todo"].flatMap((s) => many(n, s)), day), stage("short", many(3, "blocked"), day)] });
      expect(v.one(".board").getAttribute("style")).toContain(`--cells:${want}px`);
      expect(texts(row(v, "long"), ".ratio .cell")).toEqual(Array(4).fill(n.toLocaleString("en")));
    }
    // A number is not broken, and its cell is never narrower than it.
    const rule = /\n\.ratio \.cell \{([^}]*)\}/.exec(readFileSync(pageOfData({ parts: [], progress: { format: 1, stages: [] } }), "utf8"))![1]!;
    expect(rule).toContain("min-width: max-content;");
    expect(rule).toContain("white-space: nowrap;");
  });

  test("a finished stage of a task that is still open has the whole number", () => {
    const v = open({ stages: [stage("x", [item("x1", "done")], { task: "rota" }), stage("y", [item("y1", "doing")], { task: "rota" })] }, { tasks: [{ id: "rota", name: "Rota", status: "todo", parts: ["a"] }] });
    expect(row(v, "x").className).toBe("ended");
    const size = (id: string) => row(v, id).querySelector(".badge")!.getAttribute("style");
    expect([size("x"), size("y")]).toEqual(["width:40px;height:28px", "width:40px;height:28px"]);
  });
});

describe("the names beside the figures", () => {
  const FILE = {
    stages: [stage("s", [...Array.from({ length: 4 }, (_, i) => item(`d${i}`, "doing")), item("b", "blocked", { waits: "Rain" }), item("w", "todo", { waits: "Sun" })])],
    questions: [{ id: "q2", text: "Later?" }, { id: "q1", text: "Which row?", who: "Anna", by: "2026-11-12" }],
  };
  const lifted = (v: Viewer) => v.all(".figures [data-item]").filter((e) => e.shown).map((e) => e.getAttribute("data-item"));
  const asked = (v: Viewer) => v.all(".figures .ask").filter((e) => e.shown).map((e) => clean(e.textContent));

  test("are there when the groups and the questions are out of the window, and not when they are in it", () => {
    for (const [size, names, ask] of [
      [TALL, false, false], [LOW, true, true],
      // In a narrow window the questions are lower than the groups.
      [NARROW, false, true], [{ width: 700, height: 2000 }, false, false], [{ width: 320, height: 320 }, true, true],
    ] as const) {
      const v = open(FILE, { size });
      expect([lifted(v), asked(v)], JSON.stringify(size)).toEqual([names ? ["d0", "d1", "d2", "b"] : [], ask ? ["2 to decide Which row? Anna, by Nov 12 Overdue"] : []]);
      // The same when the board opens later, and after a change of size.
      const w = open(FILE, { size, hash: "" });
      // A wide window does not scroll as a whole.
      if (size.width < 1366) w.scroll.y = 500;
      w.doc.body.querySelector('[data-view="board"]')!.click();
      expect([lifted(w).length, asked(w).length]).toEqual([names ? 4 : 0, ask ? 1 : 0]);
      w.resize(TALL.width, TALL.height);
      w.wait(150);
      expect([lifted(w), asked(w)]).toEqual([[], []]);
    }
  });

  test("are worked out again in a narrow window when its height changes by more than 120", () => {
    for (const width of [700, 320]) {
      const v = open(FILE, { size: { width, height: 320 } });
      const to = (height: number) => {
        v.resize(width, height);
        v.wait(150);
        return [lifted(v).length, asked(v).length];
      };
      const sheet = v.one(".board");
      const box = v.one("main .map");
      v.scroll.y = 90;
      // The bar of a browser on a phone that goes away moves nothing.
      expect(to(440)).toEqual([4, 1]);
      v.one('.figures [data-item="d1"]').focus();
      expect(to(3000)).toEqual([0, 0]);
      expect(v.doc.activeElement).toBe(v.one('[data-group="doing"] [data-item="d1"]'));
      // The page is not drawn again: the map would get another height.
      expect([v.one(".board") === sheet, v.one("main .map") === box, v.scroll.y]).toEqual([true, true, 90]);
      expect(to(320)).toEqual([4, 1]);
      v.one('.figures [data-jump="decide"]').focus();
      to(3000);
      expect(v.doc.activeElement).toBe(v.one(".decide"));
      // While the map is seen, the names wait for the board.
      v.doc.body.querySelector('[data-view="map"]')!.click();
      to(320);
      v.doc.body.querySelector('[data-view="board"]')!.click();
      expect([lifted(v).length, asked(v).length]).toEqual([4, 1]);
    }
  });

  test("leave the rows where they are in the window when they come or go while the map is seen", () => {
    const v = open(FILE, { size: { width: 700, height: 320 } });
    const press = (view: string) => v.doc.body.querySelector(`[data-view="${view}"]`)!.click();
    const top = () => v.one(".scale").getBoundingClientRect().top;
    for (const height of [3000, 320]) {
      v.scroll.y = 400;
      const before = top();
      press("map");
      v.resize(700, height);
      v.wait(150);
      press("board");
      expect([lifted(v).length, top()]).toEqual([height === 320 ? 4 : 0, before]);
    }
    // At the top of the board it opens at the top.
    v.scroll.y = 0;
    press("map");
    v.resize(700, 3000);
    v.wait(150);
    press("board");
    expect(v.scroll.y).toBe(0);
  });

  test("have the whole name in the title, say no reason, and choose as the group does", () => {
    const v = open(FILE, { size: LOW });
    const b = v.one('.figures [data-item="b"]');
    expect([b.getAttribute("title"), clean(b.textContent)]).toEqual(["Item b", "Item b"]);
    for (let i = 0; i < 2; i++) {
      b.click();
      expect([v.location.hash, v.doc.activeElement, b.hasAttribute("aria-pressed")]).toEqual(["#stage=s&view=board", row(v, "s").querySelector(".stage"), false]);
    }
    const none = open({ stages: [stage("s", [item("w", "todo", { waits: "Sun" })])] }, { size: LOW });
    expect([lifted(none), asked(none)]).toEqual([[], []]);
  });
});

test("the page has no word of the day it was made", () => {
  const page = readFileSync(pageOfData({ parts: [], progress: { format: 1, stages: [stage("s", [item("a")], { start: "2026-01-02", end: "2026-01-03" })] } }), "utf8");
  const now = new Date();
  expect(page).not.toContain(now.toISOString().slice(0, 10));
  expect(page).not.toContain(String(now.getTime()).slice(0, 7));
});
