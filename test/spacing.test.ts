// What keeps the groups of the page apart: the strip over the map, the lines
// in the side pane, the faces of the board, and the unit beside a number.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made, type MadeTask } from "./plans.js";
import { fakeWidth, openViewer, rulesOf, won, type El } from "./viewer-dom.js";

const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 700, height: 900 };
const PARTS = [{ id: "a", name: "A", lines: 500, files: 3 }, { id: "b", name: "B", lines: 200, files: 1 }];
const tasks = (...statuses: MadeTask["status"][]) => statuses.map((status, i) => ({ id: `t${i}`, name: `Task ${i}`, status, parts: ["a"] }));
const items = ["doing", "blocked", "todo"].map((status, i) => ({ id: `i${i}`, name: `Item ${i}`, status }));
const PROGRESS = { format: 1, stages: [{ id: "s", name: "Stage", items, start: "2026-11-02", end: "2026-11-20" }], questions: [{ id: "q", text: "Which one?" }] };

function open(made: Made, hash = "", size = WIDE) {
  const file = pageOfData(made);
  const v = openViewer(file, hash, new Map(), size, fakeWidth, "2026-11-16");
  const rules = rulesOf(readFileSync(file, "utf8"));
  return { v, look: (e: El, ...names: string[]) => names.map((name) => won(rules, e, name)) };
}
const LINE = "1px solid var(--cp-line)";

describe("over the map", () => {
  test("with tasks the summary is a strip from side to side, 12px from the headline and from the map", () => {
    for (const [size, side] of [[WIDE, "-18px"], [NARROW, undefined]] as const) {
      const { v, look } = open({ parts: PARTS, tasks: tasks("doing") }, "", size);
      const own = look(v.one(".summary"), "margin", "margin-left", "padding", "box-sizing", "background");
      expect(own).toEqual(["12px -16px", side, "4px 16px", "content-box", "var(--cp-panel)"]);
    }
    const { v, look } = open({ parts: PARTS });
    expect(look(v.one(".summary"), "margin", "background")).toEqual(["7px 0 9px", undefined]);
  });

  // The stand-in lays nothing out: these are the rules that let the states of
  // a narrow window go to a line of their own when the line is too short, with
  // the height of what is there, and keep the wide window at one line.
  test("in a narrow window the summary is as high as its lines, and the states break; in a wide one it is one line", () => {
    const stuck = { ...PROGRESS, stages: [{ id: "s", name: "Stage", task: "t0", items: [{ id: "i", name: "Item", status: "blocked" }] }] };
    for (const progress of [undefined, stuck]) {
      const made = { parts: PARTS, tasks: tasks("todo"), ...(progress && { progress }) };
      const narrow = open(made, "", NARROW);
      const [line, first, states] = [".summary", ".tasks", ".states"].map((s) => narrow.v.one(s)) as [El, El, El];
      expect(narrow.look(line, "display", "flex-wrap", "height", "gap", "padding-right")).toEqual(["flex", "wrap", "auto", "0 16px", "0"]);
      expect(narrow.look(first, "flex", "height")).toEqual(["1 1 100%", "28px"]);
      expect(narrow.look(states, "flex-wrap", "gap", "min-height")).toEqual(["wrap", "0 16px", "26px"]);
      const wide = open(made);
      expect(wide.look(wide.v.one(".summary"), "flex-wrap", "height", "padding-right")).toEqual(["nowrap", "24px", undefined]);
      expect(wide.look(wide.v.one(".states"), "flex-wrap", "min-height")).toEqual([undefined, undefined]);
      // The word stuck asks for no room, so it makes no line; what is left is its.
      for (const { v, look } of [narrow, wide]) {
        expect(v.all(".key")).toHaveLength(progress ? 1 : 0);
        if (progress) expect(look(v.one(".key"), "width", "flex", "height", "overflow")).toEqual(["0", "1 1 auto", "24px", "hidden"]);
      }
      const css = readFileSync(pageOfData(made), "utf8");
      expect(css).toContain("grid-template: 28px 24px auto / 1fr; padding-right: 16px; }");
      expect(css).toContain("  .narrow .states { gap: 0 14px; min-height: 52px; margin-bottom: -2px; }");
      expect(css.includes(".states:has(.key) { flex: 1 1 auto; ")).toBe(!!progress);
      expect(css.includes("@media (max-width: 481px) {\n  .states:has(.key) { overflow: hidden; }\n  .key { flex: 0 1 auto; width: auto; margin-bottom: -24px; }\n")).toBe(!!progress);
    }
  });

  test("the summary stays as it is while something is chosen, a step is walked, or the theme changes", () => {
    const made: Made = { parts: PARTS, tasks: tasks("doing", "todo"), scenarios: [{ id: "go", name: "Go", steps: [{ at: "a", does: "asks" }, { at: "b", does: "writes" }] }] };
    for (const width of [1440, 700, 545, 482, 481, 320]) {
      const { v } = open(made, "", { width, height: 900 });
      const print = (e: El): unknown => [e.name, [...e.attrs], e.children.map(print), e.textContent];
      const seen = () => JSON.stringify([v.app.className, print(v.one(".summary"))]);
      const first = seen();
      for (const hash of ["#part=a", "#task=t1", "#scenario=go&step=1", "#scenario=go&step=2", ""]) {
        v.navigate(hash);
        expect(seen(), `${width} ${hash}`).toBe(first);
      }
      v.one("#tools button").click();
      expect(seen(), `${width} theme`).toBe(first);
    }
  });

  test("two tasks or more: their number and `tasks doing`, in one line only when all is in one column", () => {
    for (const [width, wide, high] of [[1440, "min-content", "center"], [320, "auto", "baseline"]] as const) {
      const { v, look } = open({ parts: PARTS, tasks: tasks("doing", "doing") }, "", { width, height: 900 });
      expect(v.texts(".heads p > *")).toEqual(["2", "tasks doing"]);
      expect([...look(v.one(".heads p span"), "width"), ...look(v.one(".heads p"), "align-items")]).toEqual([wide, high]);
    }
    expect(open({ parts: PARTS, tasks: tasks("doing") }).v.all(".heads p")).toEqual([]);
  });
});

describe("the side pane of a wide window", () => {
  // The lines in it, from the top, and the space over the info pane.
  const lines = (made: Made, hash: string) => {
    const { v, look } = open(made, hash);
    const at = [".top", ".pane", ".info"].flatMap((name) => {
      const e = v.all(`aside ${name}`)[0];
      if (!e) return [];
      const [over, under] = look(e, "border-top", "border-bottom");
      return [...(over ? [`over ${name}`] : []), ...(under ? [`under ${name}`] : [])].map((s) => [s, over ?? under]);
    });
    expect(at.every(([, line]) => line === LINE)).toBe(true);
    const info = v.all(".info")[0];
    return [at.map(([s]) => s), info && look(info, "padding-top")[0]];
  };

  test("a line between the name, what is chosen, and the list; two groups with nothing chosen", () => {
    const busy = { parts: PARTS, tasks: tasks("doing") };
    expect(lines(busy, "#part=a")).toEqual([["under .top", "under .info"], undefined]);
    expect(lines(busy, "")).toEqual([["under .top"], undefined]);
    // The name is over the map, so nothing is over the info pane.
    expect(lines({ parts: PARTS, tasks: tasks("todo") }, "#part=a")).toEqual([["under .info"], "0"]);
    // With a progress file the buttons are there.
    for (const made of [{ parts: PARTS }, { parts: PARTS, tasks: tasks("todo") }]) {
      expect(lines({ ...made, progress: PROGRESS }, "#part=a")).toEqual([["over .pane", "under .info"], "14px"]);
      expect(lines({ ...made, progress: PROGRESS }, "")).toEqual([["over .pane"], undefined]);
    }
    expect(lines({ ...busy, progress: PROGRESS }, "#part=a")).toEqual([["under .top", "under .info"], undefined]);
  });

  test("in a narrow window the info pane is as it was", () => {
    const { v, look } = open({ parts: PARTS, tasks: tasks("doing") }, "#part=a", NARROW);
    expect(look(v.one(".info"), "border-top", "border-bottom", "padding", "margin", "position")).toEqual(["3px solid var(--cp-ink)", undefined, "14px 16px", undefined, "fixed"]);
  });
});

test("the board: faces on the ground, a column for each group, a card for each item, no card for a stage", () => {
  const { v, look } = open({ parts: PARTS, progress: PROGRESS }, "#view=board");
  const ground = (selector: string) => v.all(selector).map((e) => look(e, "background")[0]);
  const same = (n: number, colour: string) => Array<string>(n).fill(`var(--cp-${colour})`);
  expect(ground(".board")).toEqual(same(1, "page"));
  expect(v.all(".board section").map((e) => e.getAttribute("aria-label"))).toEqual(["Stages", "Now", "To decide"]);
  expect(ground(".figures, .board section")).toEqual(same(4, "panel"));
  expect(ground("[data-group]")).toEqual(same(3, "page"));
  expect(ground(".entry")).toEqual(same(3, "panel"));
  expect(ground(".stage")).toEqual(["none"]);
  // Drawn as in the mock-up: 7, 10 and 8, and 17 where Today is over the table.
  expect(v.all(".figures, .board section").map((e) => look(e, "padding", "padding-top"))).toEqual([["7px 10px 8px", undefined], ["7px 10px 8px", "17px"], ["7px 10px 8px", undefined], ["7px 10px 8px", undefined]]);
  expect([".now h2", ".decide h2"].map((s) => look(v.one(s), "border-bottom")[0])).toEqual([undefined, "2px solid var(--cp-ink)"]);
});
