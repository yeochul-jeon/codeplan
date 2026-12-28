// What the plan is to achieve: the field `goal`, its findings, and where the
// page shows it. Without it the page is as it was.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { run } from "../src/cli.js";
import { lines, makeRepo } from "./helpers.js";
import { pageOfData, type Made } from "./plans.js";
import { fakeWidth, openViewer, rulesOf, won, type Viewer } from "./viewer-dom.js";

// ---- the field

const FINDING = /^(\S+): ([a-z-]+) \[(error|warning|info)\] (.*)$/;
const BASE = { format: 1, name: "orchard", about: "", parts: [{ id: "shed", name: "Shed", about: "", paths: ["src/shed/**"] }] };
const repoOf = (plan: object) => makeRepo({ "package.json": lines(1), "src/shed/a.ts": lines(3), "docs/codeplan/plan.json": JSON.stringify(plan) });
// What check finds, and its exit code and that of the update before it.
function found(plan: object) {
  const repo = repoOf(plan);
  const update = run(["update"], repo).code;
  const out = run(["check"], repo);
  return { codes: [update, out.code], rows: out.stderr.split("\n").flatMap((l) => (FINDING.test(l) ? [FINDING.exec(l)!.slice(1)] : [])) };
}

describe("the field", () => {
  test.each(["Pick the apples by hand.", "", "  \n ", "For {shed}", "{ shed } {Shed}"])("%j has no finding", (goal) => {
    expect(found({ ...BASE, goal })).toEqual({ codes: [0, 0], rows: [] });
  });
  test.each([[null], [3], [["a"]], [{}], [true]])("%j is no string", (goal) => {
    expect(found({ ...BASE, goal })).toEqual({ codes: [2, 2], rows: [["goal", "bad-shape", "error", "`goal` must be a string"]] });
  });
  test("an id that is no part or external is a warning, once for each", () => {
    expect(found({ ...BASE, goal: "{barn} and {shed}, {gate}, {barn}" })).toEqual({
      codes: [0, 1],
      rows: [["goal", "unknown-reference", "warning", "{barn} names no part or external"], ["goal", "unknown-reference", "warning", "{gate} names no part or external"]],
    });
  });
  test("its findings are after those of about and before those of the parts", () => {
    const plan = { goal: 1, parts: [{ ...BASE.parts[0], name: 1 }], about: 1, name: 1, format: 1 };
    expect(found(plan).rows.map(([at]) => at)).toEqual(["name", "about", "goal", "parts[0].name"]);
  });
});

// ---- the page

const ABOUT = "An orchard. It has a {shed}.";
const GOAL = "Pick by hand. Then sell at the {shed}!";
const SHOWN = "Pick by hand. Then sell at the Tool shed!";
const task = (status: "doing" | "todo") => [{ id: "t", name: "Ladders", status, parts: ["shed"] }];
const MADE: Made = { name: "Orchard", about: ABOUT, goal: GOAL, parts: [{ id: "shed", name: "Tool shed", lines: 500, files: 3 }, { id: "gate", name: "Gate", lines: 90, files: 1 }] };
const TASKS: [string, Made["tasks"]][] = [["doing", task("doing")], ["nothing doing", task("todo")], ["no tasks", []]];
const at = (width: number) => ({ width, height: 900 });
const open = (made: Made, width = 1440, hash = "") => openViewer(pageOfData(made), hash, new Map(), at(width), fakeWidth, "2026-11-16");
const progress = { format: 1, stages: [{ id: "s", name: "S", items: [{ id: "i", name: "I", status: "todo" }] }] };
const said = (v: Viewer) => v.all(".goal").map((e) => [e.textContent, e.getAttribute("title")]);
const times = (v: Viewer, text: string) => v.doc.body.seenText.split(text).length - 1;

describe("on the map", () => {
  for (const [name, tasks] of TASKS) for (const width of [1440, 700, 320]) {
    test(`${name}, ${width} wide: the whole goal is where the first sentence is without it`, () => {
      const [v, old] = [open({ ...MADE, tasks }, width), open({ ...MADE, tasks, goal: undefined }, width)];
      expect([said(v), said(old)]).toEqual([[[SHOWN, SHOWN]], [["An orchard.", "An orchard."]]]);
      expect(times(v, SHOWN)).toBe(1);
      const place = (x: Viewer) => [x.one(".goal").parentNode!.className, x.one(".goal").closest("aside") !== null, x.one(".goal").parentNode!.children.indexOf(x.one(".goal"))];
      expect(place(v)).toEqual(place(old));
      expect(v.places()).toEqual(old.places());
      // Nothing but the goal and what it does to About is new.
      const others = (x: Viewer) => x.all("*").filter((e) => !e.matches(".goal")).map((e) => e.name + e.className);
      expect(others(v)).toEqual(others(old));
    });

    test(`${name}, ${width} wide: About is there whole, unless it is empty`, () => {
      const about = (text: string, goal: string | undefined) => {
        const v = open({ ...MADE, tasks, about: text, goal }, width);
        return [v.texts(".about-plan"), v.texts("aside h3").filter((h) => h === "About").length];
      };
      const heading = tasks!.length > 0 ? 1 : 0;
      for (const text of [ABOUT, "One sentence.", "The same.", "No full stop"]) expect(about(text, "The same."), text).toEqual([[text.replace("{shed}", "Tool shed")], heading]);
      for (const text of ["", "  "]) expect(about(text, "The same.")).toEqual([[], 0]);
      // A goal that is empty is none.
      for (const goal of [undefined, "", " \n"]) {
        expect(about("One sentence.", goal)).toEqual([[], 0]);
        expect(about(ABOUT, goal)).toEqual([["An orchard. It has a Tool shed."], heading]);
        expect(said(open({ ...MADE, tasks, goal }, width))).toEqual([["An orchard.", "An orchard."]]);
      }
    });
  }

  test("it breaks inside a word, and the first sentence without it does not", () => {
    const wrap = (made: Made) => {
      const file = pageOfData(made);
      return won(rulesOf(readFileSync(file, "utf8")), openViewer(file).one(".goal"), "overflow-wrap");
    };
    for (const [, tasks] of TASKS) expect([wrap({ ...MADE, tasks }), wrap({ ...MADE, tasks, goal: undefined })]).toEqual(["anywhere", undefined]);
  });

  test("it is text, whatever is in it", () => {
    const evil = `</script><b title="x">'"&amp; {nobody}`;
    for (const [, tasks] of TASKS) expect(said(open({ ...MADE, tasks, goal: ` ${evil} ` }))).toEqual([[evil, evil]]);
  });
});

describe("on the board", () => {
  test("in a wide window beside the name in the first line, with the whole of it in its title", () => {
    for (const [, tasks] of TASKS) {
      const v = open({ ...MADE, tasks, progress }, 1440, "#view=board");
      const [line, board] = v.app.children.filter((e) => e.shown);
      expect(line!.children.map((e) => [e.name, e.textContent, e.getAttribute("title")])).toEqual([["h1", "Orchard", "Orchard"], ["p", SHOWN, SHOWN]]);
      expect(board!.className).toMatch(/^board/);
      expect(times(v, SHOWN)).toBe(1);
      const rules = rulesOf(readFileSync(pageOfData({ ...MADE, tasks, progress }), "utf8"));
      for (const e of line!.children) expect(["overflow", "text-overflow", "white-space"].map((k) => won(rules, e, k))).toEqual(["hidden", "ellipsis", "nowrap"]);
    }
  });

  test("in a narrow window whole over the figures, without the name", () => {
    for (const width of [1365, 700, 320]) {
      const v = open({ ...MADE, progress }, width, "#view=board");
      const [line, board] = v.app.children.filter((e) => e.shown);
      expect([line!.seenText.trim(), board!.className, times(v, SHOWN)]).toEqual([SHOWN, "board", 1]);
      const rules = rulesOf(readFileSync(pageOfData({ ...MADE, progress }), "utf8"));
      const goal = line!.children[1]!;
      expect(["overflow", "text-overflow", "white-space"].map((k) => won(rules, goal, k))).toEqual([undefined, undefined, undefined]);
      expect(won(rules, line!, "overflow-wrap")).toBe("anywhere");
    }
  });

  test("one view shows it at a time, and both keep their places when the page is drawn again", () => {
    const v = open({ ...MADE, tasks: task("doing"), progress });
    const go = (view: string) => v.doc.body.querySelector(`#bar [data-view="${view}"]`)!.click();
    v.one("aside").scrollTop = 40;
    go("board");
    expect(times(v, SHOWN)).toBe(1);
    v.one(".board").scrollTop = 70;
    for (const width of [1500, 1440]) {
      v.resize(width, 900);
      v.wait(150);
      expect([v.one(".board").scrollTop, times(v, SHOWN)]).toEqual([70, 1]);
    }
    go("map");
    expect([v.one("aside").scrollTop, times(v, SHOWN)]).toEqual([40, 1]);
  });

  test("without a goal nothing is added", () => {
    for (const goal of [undefined, "", "  "]) for (const width of [1440, 700]) {
      const v = open({ ...MADE, goal, progress }, width, "#view=board");
      expect(v.app.children.map((e) => e.name + "." + e.className)).toEqual(["main.", "aside.", "h1.", "div.board"]);
    }
  });
});
