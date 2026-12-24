// A task is stuck when nothing that is left of it can go on: the mark on the
// map and at its number, the word in the texts, and why, in the info pane.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made, type MadePart, type MadeTask } from "./plans.js";
import { fakeWidth, openViewer, styleOf, type El, type Viewer } from "./viewer-dom.js";

type Any = Record<string, any>;
const read = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, name), "utf8"));
const part = (id: string, more: Partial<MadePart> = {}): MadePart => ({ id, name: id.toUpperCase(), lines: 500, files: 3, zone: "core", ...more });
const item = (id: string, status = "todo", more: Any = {}) => ({ id, name: `Item ${id}`, status, ...more });
const stage = (id: string, task: string | undefined, items: Any[]) => ({ id, name: `Stage ${id}`, ...(task && { task }), items });
const SIZES = [[2400, 1230], [1440, 900], [1366, 768], [700, 900], [320, 900]] as const;
const open = (made: Made, hash = "", [width, height]: readonly [number, number] = [1440, 900]): Viewer => openViewer(pageOfData(made), hash, new Map(), { width, height }, fakeWidth, "2026-11-16");
const marked = (e: El) => e.querySelectorAll(".stop").length > 0;
const pane = (v: Viewer, id: string) => {
  v.navigate(`#task=${id}`);
  const box = v.one(".info");
  const heads = box.querySelectorAll("h4").filter((h) => h.textContent === "Stuck: nothing left can go on");
  const lines = heads[0] ? (heads[0].parentNode!.name === "summary" ? heads[0].parentNode!.parentNode! : box).querySelectorAll("li").filter((li) => li.querySelector(".why")) : [];
  return { heads: heads.length, lines: lines.map((li) => li.textContent), details: box.querySelectorAll('details[data-list="stuck"]').length };
};

describe("the answers worked out apart from the code", () => {
  // The marks and the reasons of all tasks.
  function compare(v: Viewer, tasks: string[], marks: Record<string, boolean>, reasons: Record<string, { item: string; name?: string; line: string }[]>, names: Record<string, string>) {
    for (const id of tasks) {
      if (!(id in marks)) continue;
      const rows = v.all(`button[data-task="${id}"]`).filter((b) => b.querySelector(".badge"));
      expect(rows.length, id).toBeGreaterThan(0);
      for (const b of rows) expect(marked(b), id).toBe(marks[id]);
      const { heads, lines } = pane(v, id);
      expect(heads, id).toBe(marks[id] ? 1 : 0);
      if (reasons[id]) expect(lines, id).toEqual(reasons[id].map((r) => `${r.name ?? names[r.item]} ${r.line}`));
    }
  }
  const CASES = (read("board-cases.json") as { id: string; tasks: string[]; progress: Any; expect: Any }[]).filter((c) => c.expect.marks || c.expect.reasons);
  test("there are 56 of them", () => expect(CASES).toHaveLength(56));
  test.each(CASES)("$id", ({ tasks, progress, expect: want }) => {
    const names = Object.fromEntries(progress.stages.flatMap((s: Any) => s.items.map((x: Any) => [x.id, x.name || x.id])));
    const v = open({ parts: [part("a")], tasks: tasks.map((id) => ({ id, name: id, status: "todo", parts: ["a"] })), progress });
    const marks = want.marks ?? Object.fromEntries(Object.keys(want.reasons).map((id) => [id, want.reasons[id].length > 0]));
    compare(v, tasks, marks, want.reasons ?? {}, names);
  });

  const DATA = read("board-sets.json") as { parts: { id: string; name: string }[]; sets: Record<string, Any> };
  test.each(Object.entries(DATA.sets))("%s", (_name, set) => {
    const progress = structuredClone(set.progress ?? DATA.sets[set.like]!.progress);
    if (set.statuses) {
      const letters: Any = { d: "done", g: "doing", b: "blocked", t: "todo" };
      let i = 0;
      for (const s of progress.stages) for (const x of s.items) x.status = letters[set.statuses[i++]];
    }
    const v = open({ parts: DATA.parts.map((p) => part(p.id, { name: p.name })), tasks: set.tasks, progress });
    const left = (set.tasks as MadeTask[]).filter((t) => t.status !== "done");
    compare(v, left.map((t) => t.id), Object.fromEntries(left.map((t) => [t.id, set.want.marked.includes(t.id)])), set.want.reasons, {});
    // On the map: in the box of each part of the task, and nowhere else.
    const want = left.filter((t) => set.want.marked.includes(t.id)).flatMap((t) => t.parts.map((p) => `${p} ${t.id}`)).sort();
    expect(v.all(".card .stop").map((e) => `${e.parentNode!.getAttribute("data-part")} ${e.getAttribute("data-by")}`).sort()).toEqual(want);
  });
});

// one is alone in a; b has one, two and three; none has no place.
const TASKS: MadeTask[] = [
  { id: "one", name: "First", status: "doing", parts: ["a", "b"] },
  { id: "two", name: "Second", status: "doing", parts: ["b"] },
  { id: "three", name: "Third", status: "todo", parts: ["b", "c"] },
  { id: "none", name: "Homeless", status: "todo", parts: [] },
  { id: "old", name: "Old", status: "done", parts: ["a"] },
];
const file = (...stuck: string[]) => ({ format: 1, stages: TASKS.map((t) => stage(`s-${t.id}`, t.id, [item(`i-${t.id}`, t.status === "done" ? "done" : stuck.includes(t.id) ? "blocked" : "todo")])) });
const made = (...stuck: string[]): Made => ({ parts: [part("a"), part("b", { lines: 9000 }), part("c", { zone: "web" }), part("d", { zone: "web" })], tasks: TASKS, scenarios: [{ id: "go", name: "Go", steps: [{ at: "a", does: "" }, { at: "b", does: "" }] }], progress: file(...stuck) });

describe("the mark", () => {
  // The rectangle of a task on the map, in the map's own coordinates.
  const area = (v: Viewer, p: string, t: string) => {
    const of = v.all(`main .map > svg .o[data-of="${p}"]`);
    const r = of.find((e) => e.getAttribute("data-by") === t)!;
    const n = (k: string) => Number(r.getAttribute(k));
    return { x: n("x"), y: n("y"), right: n("x") + n("width") };
  };

  test("is over the upper right corner of the box, or of the rectangle of its task", () => {
    for (const size of SIZES) {
      const v = open(made("one", "two", "three", "none"), "", size);
      for (const e of v.all(".card .stop")) {
        const card = e.parentNode!;
        const [p, t] = [card.getAttribute("data-part")!, e.getAttribute("data-by")!];
        const alone = p !== "b";
        const { y, right } = area(v, p, t);
        const wide = alone ? 14 : 12;
        expect([styleOf(e, "width"), styleOf(e, "height")]).toEqual([wide, wide]);
        expect(styleOf(card, "left") + styleOf(e, "left") + wide - right).toBeCloseTo(alone ? 4 : 1, 0);
        const first = Math.min(...["one", "two", "three"].map((id) => (alone ? y : area(v, "b", id).y)));
        expect(y - styleOf(card, "top") - styleOf(e, "top")).toBeCloseTo(alone ? 4 : y === first ? 5 : 1, 0);
      }
      expect(v.all(".card .stop")).toHaveLength(5);
    }
  });

  test("goes up by 1 from the second line of rectangles on", () => {
    const ids = Array.from({ length: 7 }, (_, i) => `t${i}`);
    const many: Made = { parts: [part("a", { lines: 9000 }), part("b", { lines: 60 }), ...Array.from({ length: 8 }, (_, i) => part(`c${i}`, { lines: 3000 }))], tasks: ids.map((id) => ({ id, name: id, status: "doing", parts: ["b"] })), progress: { format: 1, stages: ids.map((id) => stage(`s-${id}`, id, [item(`i-${id}`, "blocked")])) } };
    const ups = new Set<number>();
    for (const size of SIZES) {
      const v = open(many, "", size);
      const top = styleOf(v.card("b"), "top");
      const ys = ids.map((id) => area(v, "b", id).y);
      ids.forEach((id, i) => {
        const up = Math.round(ys[i]! - top - styleOf(v.one(`.card .stop[data-by="${id}"]`), "top"));
        expect(up).toBe(ys[i] === Math.min(...ys) ? 5 : 1);
        ups.add(up);
      });
    }
    expect([...ups].sort()).toEqual([1, 5]);
  });

  test("moves nothing: the boxes, numbers and texts are where they are without it", () => {
    const look = (v: Viewer) => {
      const all = (e: El): unknown => (e.matches(".stop, .key") ? null : [e.name, [...e.attrs].filter(([k]) => k !== "aria-label"), e.children.map(all).filter((x) => x)]);
      return JSON.stringify(["main", "aside"].map((s) => all(v.one(s))));
    };
    for (const size of SIZES) expect(look(open(made("one", "two", "three", "none"), "", size))).toBe(look(open(made(), "", size)));
  });

  test("is at every number of the task: over the map, in the list, under the map and on the board", () => {
    const v = open(made("two", "none"));
    const at = (selector: string) => v.all(selector).filter(marked).map((e) => e.getAttribute("data-task") ?? e.getAttribute("data-item"));
    expect([at(".head"), at("aside .row"), at(".under button"), at(".stage"), at("[data-group] [data-item]")]).toEqual([["two"], ["none"], ["none"], ["two", "none"], ["i-two", "i-none"]]);
    expect(v.all(".stop").every((e) => e.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(v.all(".badge .stop").every((e) => !e.hasAttribute("style"))).toBe(true);
  });

  test("loses its colour with its box or rectangle", () => {
    const v = open(made("one", "two", "three"));
    const off = () => v.all(".card .stop").filter((e) => e.hasAttribute("data-off")).map((e) => `${e.parentNode!.getAttribute("data-part")} ${e.getAttribute("data-by")}`);
    expect(off()).toEqual([]);
    v.navigate("#task=two");
    expect(off().sort()).toEqual(["a one", "b one", "b three", "c three"]);
    v.navigate("#part=c");
    expect(off().sort()).toEqual(["a one", "b one", "b three", "b two"].sort());
    v.navigate("");
    expect(off()).toEqual([]);
  });

  test("the summary explains it when a box has one", () => {
    const key = (v: Viewer) => v.all(".summary .key").map((e) => e.textContent);
    expect(key(open(made("one")))).toEqual(["stuck"]);
    expect(key(open(made("none")))).toEqual([]);
    expect(key(open(made()))).toEqual([]);
  });

  test("a page without a progress file has none", () => {
    const { progress: _, ...before } = made();
    const v = open(before);
    expect([v.all(".stop"), v.all(".key")]).toEqual([[], []]);
    expect(readFileSync(pageOfData(before), "utf8")).not.toMatch(/stuck|\bstop\(/);
  });
});

describe("the word", () => {
  test("is in what a screen reader says of a box, a row, a headline and a number under the map", () => {
    const v = open(made("one", "three", "none"));
    expect(v.card("b").getAttribute("aria-label")).toContain("Task 1, First, stuck. Task 2, Second. Task 3, Third, stuck. ");
    const labels = (selector: string) => v.all(selector).map((e) => e.getAttribute("aria-label"));
    expect(labels(".head")).toEqual(["Task 1, doing, stuck: First. A, B", "Task 2, doing: Second. B"]);
    expect(labels("aside .row")).toEqual(["Task 3, todo, stuck: Third. B, C", "Task 4, todo, stuck: Homeless. no place on the map", "Task done: Old. A"]);
    expect(labels(".under button")).toEqual(["Task 4: Homeless, stuck, no place on the map"]);
  });

  test("is after the status in the tasks of a part", () => {
    const v = open(made("one", "three"), "#part=b");
    expect(v.all(".info [data-go-task]").map((e) => e.parentNode!.textContent)).toEqual(["1. First doing, stuck", "2. Second doing", "3. Third todo, stuck"]);
  });
});

describe("why", () => {
  const TWO: MadeTask[] = [{ id: "p", name: "P", status: "todo", parts: ["a"] }, { id: "q", name: "Q", status: "todo", parts: [] }];
  const why = (stages: Any[], id: string, questions?: Any[]) => pane(open({ parts: [part("a")], tasks: TWO, progress: { format: 1, stages, ...(questions && { questions }) } }), id);

  test("stands after the status and before the files that are not there", () => {
    const v = open({ parts: [part("a")], tasks: [{ ...TWO[0]!, makes: ["x.ts"], missing: ["x.ts"] }], progress: { format: 1, stages: [stage("s", "p", [item("a", "blocked")])] } }, "#task=p");
    expect(v.texts(".info > p, .info h4").slice(0, 3)).toEqual(["to do, 0 of 1 file", "Stuck: nothing left can go on", "1 file not there yet"]);
  });

  test("goes back through other tasks to the first items with a reason of their own, each once, in the order of the file", () => {
    const stages = [
      stage("sq", "q", [item("q1", "todo", { after: ["m", "p2"] }), item("q2", "todo", { after: ["m"] }), item("q3", "todo", { waits: "Q" })]),
      stage("so", undefined, [item("m", "todo", { after: ["p1", "done"] }), item("done", "done")]),
      stage("sp", "p", [item("p2", "todo", { after: ["p1"], waits: "Sun" }), item("p1", "blocked", { after: ["p0"] }), item("p0", "blocked", { waits: "never said" })]),
    ];
    expect(why(stages, "q").lines).toEqual(["Item q3 Waits for: Q", "Item p2 Comes first, in Stage sp. Waits for: Sun", "Item p1 Comes first, in Stage sp. Blocked"]);
    expect(why(stages, "p").lines).toEqual(["Item p2 Waits for: Sun", "Item p1 Blocked", "Item p0 Waits for: never said"]);
  });

  test("a circle ends, and so does a long chain", () => {
    expect(why([stage("s", "p", [item("a", "todo", { after: ["b"] }), item("b", "todo", { after: ["a"], waits: "x" })])], "p").lines).toEqual(["Item b Waits for: x"]);
    const chain = Array.from({ length: 3000 }, (_, i) => item(`i${i}`, i ? "todo" : "blocked", i ? { after: [`i${i - 1}`] } : {})).reverse();
    expect(why([stage("s", "p", chain)], "p").lines).toEqual(["Item i0 Blocked"]);
  });

  test("seven or more are folded, and stay open when the page is drawn again", () => {
    const some = (n: number) => [stage("s", "p", Array.from({ length: n }, (_, i) => item(`i${i}`, "blocked")))];
    expect(why(some(6), "p")).toMatchObject({ details: 0, heads: 1 });
    expect(why(some(7), "p")).toMatchObject({ details: 1, heads: 1 });
    const v = open({ parts: [part("a")], tasks: TWO, progress: { format: 1, stages: some(7) } }, "#task=p");
    v.one('details[data-list="stuck"]').setAttribute("open", "");
    v.resize(1500, 900);
    v.wait(150);
    expect(v.one('details[data-list="stuck"]').hasAttribute("open")).toBe(true);
  });
});
