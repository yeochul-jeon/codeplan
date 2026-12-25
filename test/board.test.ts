// A page with a progress file: its two views, the row of buttons, the
// address, the focus, and the map that stays where it is without the file.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { run } from "../src/cli.js";
import { lines, makeRepo } from "./helpers.js";
import { pageOfData, type Made, type MadePart } from "./plans.js";
import { fakeWidth, openViewer, type El, type Viewer } from "./viewer-dom.js";

const part = (id: string, more: Partial<MadePart> = {}): MadePart => ({ id, name: id.toUpperCase(), lines: 500, files: 3, zone: "core", ...more });
const item = (id: string, status: string) => ({ id, name: `Item ${id}`, status });
const stage = (id: string, statuses: string[], more: object = {}) => ({ id, name: `Stage ${id}`, items: statuses.map((s, i) => item(`${id}-${i}`, s)), ...more });
const progressOf = (stages: object[], more: object = {}) => ({ format: 1, stages, ...more });
const PROGRESS = progressOf(
  [
    stage("s1", ["done", "doing", "doing", "blocked"], { task: "one", start: "2026-11-02", end: "2026-11-20" }),
    stage("s2", ["done"], { start: "2026-11-02", end: "2026-12-04" }),
    stage("s3", ["todo", "todo"]),
  ],
  { source: "tools/plan.toml" },
);
// For a plan without tasks: a stage that names one would be an error.
const UNLINKED = { ...PROGRESS, stages: PROGRESS.stages.map((s) => ({ ...s, task: undefined })) };
const MADE: Made = {
  name: "Garden",
  parts: [part("a", { uses: ["b"] }), part("b"), part("c", { lines: 9000 }), part("d", { zone: "web" })],
  tasks: [
    { id: "one", name: "First", status: "doing", parts: ["a", "b"] },
    { id: "two", name: "Second", status: "todo", parts: ["a"] },
  ],
  scenarios: [{ id: "go", name: "Go", steps: [{ at: "a", does: "" }, { at: "b", does: "" }, { at: "c", does: "" }] }],
  progress: PROGRESS,
};
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 700, height: 900 };
const open = (hash = "", size = WIDE, made = MADE) => openViewer(pageOfData(made), hash, new Map(), size, fakeWidth, "2026-11-16");
const bar = (v: Viewer) => v.doc.body.querySelector("#bar")!;
const button = (v: Viewer, view: string) => bar(v).querySelector(`[data-view="${view}"]`)!;
const said = (v: Viewer) => bar(v).querySelector(".glance")!.textContent;
const shown = (v: Viewer, selector: string) => v.all(selector).some((e) => e.shown);
// The view on the screen, asked in each of the places that show it.
function viewOf(v: Viewer): string {
  const pressed = ["map", "board"].filter((x) => button(v, x).getAttribute("aria-pressed") === "true");
  const seen = [...(shown(v, "main") && shown(v, "aside") ? ["map"] : []), ...(shown(v, ".board") ? ["board"] : [])];
  expect(seen).toEqual(pressed);
  expect(pressed).toHaveLength(1);
  return pressed[0]!;
}
const now = (v: Viewer) => [viewOf(v), ...v.state().pressed];

describe("the row of buttons", () => {
  test("Map and Board are the first two buttons, there once and never made again", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open("", size);
      const all = v.doc.body.querySelectorAll("button");
      const first = all.slice(0, 2);
      expect(first.map((b) => [b.getAttribute("data-view"), b.textContent, b.type || b.getAttribute("type")])).toEqual([["map", "Map", "button"], ["board", "Board", "button"]]);
      expect(v.doc.body.querySelectorAll("[data-view]")).toEqual(first);
      const group = first[0]!.parentNode!;
      expect([group.getAttribute("role"), group.getAttribute("aria-label"), group.children]).toEqual(["group", "View", first]);
      expect(viewOf(v)).toBe("map");
      first[1]!.click();
      expect(viewOf(v)).toBe("board");
      v.resize(1000, 700);
      v.wait(150);
      expect(viewOf(v)).toBe("board");
      first[0]!.click();
      expect(viewOf(v)).toBe("map");
      expect(v.doc.body.querySelectorAll("[data-view]")).toEqual(first);
      expect(v.doc.body.querySelectorAll("button").slice(0, 2)).toEqual(first);
    }
  });

  test.each<[string, object, string]>([
    ["everything", PROGRESS, "2 items doing 1 item blocked 2 of 7 items done Planned end Nov 20 or later"],
    ["one of each", progressOf([stage("s", ["doing", "blocked", "blocked", "done"])]), "1 item doing 2 items blocked 1 of 4 items done"],
    ["one item", progressOf([stage("s", ["done"], { start: "2026-11-02", end: "2026-11-20" })]), "1 of 1 item done"],
    ["no stages", progressOf([]), "0 of 0 items done"],
    ["an empty stage is not finished", progressOf([stage("s", [], { start: "2026-11-02", end: "2026-11-09" })]), "0 of 0 items done Planned end Nov 9"],
    ["the latest end, in another year", progressOf([stage("s", ["todo"], { start: "2026-11-02", end: "2027-01-05" }), stage("r", ["blocked"], { start: "2026-11-02", end: "2026-12-31" })]), "1 item blocked 0 of 2 items done Planned end Jan 5, 2027"],
    ["thousands", progressOf([stage("s", Array.from({ length: 2400 }, (_, i) => (i < 1200 ? "done" : "doing")))]), "1,200 items doing 1,200 of 2,400 items done"],
  ])("the short summary: %s", (_name, progress, want) => {
    expect(said(open("", WIDE, { ...MADE, progress })).replaceAll("\u00a0", " ")).toBe(want);
  });

  test("the summary is the same whatever is chosen, and is not on the board", () => {
    const v = open();
    const [glance, text] = [bar(v).querySelector(".glance")!, said(v)];
    for (const hash of ["#part=a", "#task=one", "#scenario=go", ""]) {
      v.navigate(hash);
      expect([glance.shown, said(v), bar(v).offsetHeight]).toEqual([true, text, 88]);
    }
    button(v, "board").click();
    expect([glance.shown, bar(v).shown]).toEqual([false, true]);
    button(v, "map").click();
    expect(glance.shown).toBe(true);
  });

  test("the list beside the map starts under the row, also when the page is drawn on the board", () => {
    const top = (v: Viewer) => v.one("aside").style.marginTop ?? "";
    for (const hash of ["", "#view=board"]) {
      const v = open(hash);
      expect(top(v)).toBe("88px");
      v.resize(1500, 900);
      v.wait(150);
      expect(top(v)).toBe("88px");
      // In a narrow window the row is over the page, so a step stops under it.
      v.resize(700, 900);
      v.wait(150);
      expect([top(v), v.doc.documentElement.style.scrollPaddingTop]).toEqual(["", "88px"]);
      v.resize(1440, 900);
      v.wait(150);
      expect(v.doc.documentElement.style.scrollPaddingTop).toBe("");
    }
  });
});

describe("the views", () => {
  test("the board has the name of the plan in a wide window, and the source where there is one", () => {
    const board = (v: Viewer) => v.app.children.filter((e) => e.shown).map((e) => (e.matches(".board") ? (e.querySelector(".source")?.textContent ?? "") : e.textContent));
    expect(board(open("#view=board"))).toEqual(["Garden", "Progress data: tools/plan.toml"]);
    expect(board(open("#view=board", NARROW))).toEqual(["Progress data: tools/plan.toml"]);
    expect(board(open("#view=board", WIDE, { ...MADE, name: "", progress: progressOf([]) }))).toEqual(["codeplan", ""]);
    expect(board(open("#view=board", WIDE, { ...MADE, progress: progressOf([], { source: "</script><b>" }) }))).toEqual(["Garden", "Progress data: </script><b>"]);
  });

  test("a plan without tasks has both", () => {
    const v = open("", WIDE, { ...MADE, tasks: [], progress: UNLINKED });
    expect(v.all("[data-part]").every((e) => !e.hasAttribute("data-state"))).toBe(true);
    button(v, "board").click();
    expect(viewOf(v)).toBe("board");
  });

  test("what is chosen stays, and its step; Esc ends the choice and not the view", () => {
    const v = open("#task=one");
    button(v, "board").click();
    expect([now(v), v.location.hash]).toEqual([["board", "task one"], "#task=one&view=board"]);
    button(v, "map").click();
    expect([now(v), v.location.hash]).toEqual([["map", "task one"], "#task=one"]);
    v.click('[data-scenario="go"]');
    v.press("ArrowRight");
    button(v, "board").click();
    expect(v.location.hash).toBe("#scenario=go&step=2&view=board");
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowLeft"]) v.press(key);
    expect(v.location.hash).toBe("#scenario=go&step=2&view=board");
    button(v, "map").click();
    expect([v.location.hash, v.state().step]).toEqual(["#scenario=go&step=2", "2/3 B: "]);
    v.press("ArrowRight");
    expect(v.location.hash).toBe("#scenario=go&step=3");
    button(v, "board").click();
    v.press("Escape");
    expect([now(v), v.location.hash, v.doc.activeElement]).toEqual([["board"], "#view=board", button(v, "board")]);
    v.press("Escape");
    expect([now(v), v.location.hash]).toEqual([["board"], "#view=board"]);
    button(v, "map").click();
    expect([now(v), v.location.hash, v.history.length]).toEqual([["map"], "", 1]);
  });

  test("the button of the present view changes nothing", () => {
    const v = open("#other=1");
    button(v, "map").click();
    expect([now(v), v.location.hash]).toEqual([["map"], "#other=1"]);
  });

  test("each view stays where it was scrolled; one that opens first is at its top", () => {
    const v = open();
    const [main, aside] = [v.one("main"), v.one("aside")];
    [main.scrollTop, aside.scrollTop] = [120, 340];
    button(v, "board").click();
    const board = v.one(".board");
    expect(board.scrollTop).toBe(0);
    board.scrollTop = 77;
    // A browser forgets the place of what it does not show.
    [main.scrollTop, aside.scrollTop] = [0, 0];
    button(v, "map").click();
    expect([main.scrollTop, aside.scrollTop]).toEqual([120, 340]);
    board.scrollTop = 0;
    v.navigate("#view=board");
    expect(board.scrollTop).toBe(77);

    const w = open("", NARROW);
    w.scroll.y = 560;
    button(w, "board").click();
    expect(w.scroll.y).toBe(0);
    w.scroll.y = 90;
    button(w, "map").click();
    expect(w.scroll.y).toBe(560);
    button(w, "board").click();
    expect(w.scroll.y).toBe(90);
    w.resize(800, 900);
    w.wait(150);
    expect([viewOf(w), w.scroll.y]).toEqual(["board", 90]);
  });

  test("a step that came while the board was open is scrolled to when the map is back, once", () => {
    const v = open("#scenario=go&step=2");
    const seen = () => v.doc.scrolls.splice(0).map((s) => s.part);
    expect(seen()).toEqual(["b"]);
    button(v, "board").click();
    button(v, "map").click();
    expect(seen()).toEqual([]);
    v.navigate("#scenario=go&step=3&view=board");
    expect(seen()).toEqual([]);
    button(v, "map").click();
    expect(seen()).toEqual(["c"]);
    button(v, "board").click();
    button(v, "map").click();
    expect(seen()).toEqual([]);
    const w = open("#scenario=go&step=3&view=board");
    expect(w.doc.scrolls).toEqual([]);
    button(w, "map").click();
    expect(w.doc.scrolls.map((s) => s.part)).toEqual(["c"]);
  });

  test("the numbers of the steps and the place of the pane are those of a map that was never hidden", () => {
    const look = (v: Viewer) => [v.all(".steps").map((e) => [e.getAttribute("style"), e.textContent]), v.app.style.paddingBottom];
    for (const size of [WIDE, NARROW]) {
      const want = look(open("#scenario=go&step=2", size));
      const v = open("#view=board", size);
      v.navigate("#scenario=go&step=2&view=board");
      button(v, "map").click();
      expect(look(v)).toEqual(want);
      const w = open("#scenario=go&step=2&view=board", size);
      // The board has no pane at its foot, so nothing is kept free.
      if (size === NARROW) expect(w.app.style.paddingBottom).toBe("min(46vh, 0px)");
      button(w, "map").click();
      expect(look(w)).toEqual(want);
    }
  });
});

describe("the address", () => {
  const D = "part d";
  // The view and the choice: when the page opens, and after #part=d on the
  // map and on the board.
  const TABLE: [hash: string, first: string[], fromMap: string[], fromBoard: string[]][] = [
    ["", ["map"], ["map"], ["map"]],
    ["#", ["map"], ["map"], ["map"]],
    // The links of before open the map.
    ...["part a", "task one", "scenario go"].flatMap((x): [string, string[], string[], string[]][] => {
      const id = x.replace(" ", "=");
      return [
        [`#${id}`, ["map", x], ["map", x], ["map", x]],
        [`#${id}&view=`, ["map", x], ["map", x], ["map", x]],
        [`#${id}&view=map`, ["map", x], ["map", x], ["map", x]],
        [`#${id}&view=other`, ["map", x], ["map", x], ["map", x]],
        [`#${id}&view=board`, ["board", x], ["board", x], ["board", x]],
        [`#view=board&${id}`, ["board", x], ["board", x], ["board", x]],
      ];
    }),
    ["#scenario=go&step=3", ["map", "scenario go"], ["map", "scenario go"], ["map", "scenario go"]],
    ["#part=d&view=board", ["board", D], ["board", D], ["board", D]],
    ["#part=d", ["map", D], ["map", D], ["map", D]],
    // No thing with that id, or no key that chooses.
    ...["view=board", "part=nope&view=board", "scenario=nope&task=one&view=board", "picture=raised&view=board", "stage=s1&view=board", "view=map&view=board", "%76iew=boar%64"].map((h): [string, string[], string[], string[]] => [`#${h}`, ["board"], ["board", D], ["board", D]]),
    ...["view=map", "view=Board", "part=nope&view=map", "picture=raised&view=x", "view=board&view=map"].map((h): [string, string[], string[], string[]] => [`#${h}`, ["map"], ["map", D], ["map", D]]),
    ...["part=nope", "task=nope", "scenario=nope", "picture=raised", "view=", "view", "stage=s1", "view=board&view="].map((h): [string, string[], string[], string[]] => [`#${h}`, ["map"], ["map", D], ["board", D]]),
  ];
  test.each(TABLE)("%s", (hash, first, fromMap, fromBoard) => {
    const v = open(hash);
    expect([now(v), v.location.hash]).toEqual([first, hash]);
    expect(v.doc.activeElement).toBe(v.doc.body);
    for (const [start, want] of [["#part=d", fromMap], ["#part=d&view=board", fromBoard]] as const) {
      const w = open(start);
      w.navigate(hash);
      expect([now(w), w.location.hash], start).toEqual([want, hash]);
    }
  });

  test("without a progress file view is a key that the page does not know", () => {
    const { progress: _, ...made } = MADE;
    const v = open("#view=board", WIDE, made);
    expect([v.doc.body.querySelector("#bar"), v.state().pressed, v.location.hash]).toEqual([null, [], "#view=board"]);
    v.navigate("#part=a&view=board");
    v.click('[data-part="b"]');
    expect(v.location.hash).toBe("#part=b");
  });
});

describe("the focus", () => {
  const focused = (v: Viewer) => v.doc.activeElement;

  test("a button of the row keeps it", () => {
    const v = open("#task=one");
    for (const view of ["board", "map", "board"]) {
      button(v, view).click();
      expect(focused(v)).toBe(button(v, view));
    }
    v.navigate("#task=one");
    expect([viewOf(v), focused(v)]).toEqual(["map", button(v, "board")]);
  });

  test("when what had it is hidden, it goes to the button of the view, and back to what had it", () => {
    // [the address, what has the focus]: a box, a row, a button of the pane.
    for (const [hash, selector] of [["", '[data-part="b"]'], ["", 'aside [data-task="two"]'], ["#part=a", '[data-go="b"]'], ["#part=a", 'details[data-list="done"] > summary']] as const) {
      for (const size of [WIDE, NARROW]) {
        const v = open(hash, size);
        v.one(selector).focus();
        v.navigate(hash ? `${hash}&view=board` : "#view=board");
        expect([viewOf(v), focused(v)], selector).toEqual(["board", button(v, "board")]);
        // What is hidden with the focus in it: here made by hand, as the
        // board has no button yet.
        const inside = v.doc.createElement("button");
        v.one(".board").append(inside);
        inside.focus();
        v.navigate(hash);
        expect([viewOf(v), focused(v)], selector).toEqual(["map", v.one(selector)]);
      }
    }
  });

  test("of two buttons for one task it goes back to the one that had it, also when the page was drawn again", () => {
    const made = { ...MADE, tasks: [...MADE.tasks!, { id: "far", name: "Far", status: "todo" as const, parts: [] }] };
    const v = open("", WIDE, made);
    const row = v.one('aside [data-task="far"]');
    expect(v.all('[data-task="far"]').indexOf(row)).toBe(1);
    for (const again of [false, true]) {
      v.one('aside [data-task="far"]').focus();
      v.navigate("#view=board");
      if (again) {
        v.resize(1500, 900);
        v.wait(150);
      }
      const inside = v.doc.createElement("button");
      v.one(".board").append(inside);
      inside.focus();
      v.navigate("");
      expect(focused(v)!.getAttribute("data-task")).toBe("far");
      if (!again) expect(focused(v)).toBe(row);
    }
  });

  test("when what had it is not there any more, it goes to the button of the view", () => {
    const v = open("#part=a");
    v.one('[data-go="b"]').focus();
    v.navigate("#task=two&view=board");
    const inside = v.doc.createElement("button");
    v.one(".board").append(inside);
    inside.focus();
    v.navigate("#task=two");
    expect([viewOf(v), focused(v)]).toEqual(["map", button(v, "map")]);
  });

  test("one that was nowhere stays nowhere", () => {
    const v = open();
    for (const hash of ["#view=board", "#part=a", "#part=a&view=board", ""]) {
      v.navigate(hash);
      expect(focused(v), hash).toBe(v.doc.body);
    }
    expect(v.doc.focused).toEqual([]);
  });
});

describe("the map", () => {
  const { progress: _, ...before } = MADE;
  const drawnOf = (v: Viewer) => {
    const all = (e: El): unknown => [e.name, [...e.attrs], e.children.map(all)];
    return JSON.stringify(all(v.one('[data-role="map"]')));
  };

  test("is the same with a progress file as without, in any view it was drawn in", () => {
    for (const [made, progress] of [[before, PROGRESS], [{ ...before, tasks: [] }, UNLINKED]] as [Made, object][]) {
      for (const size of [WIDE, { width: 1366, height: 768 }, { width: 2400, height: 1230 }, NARROW, { width: 320, height: 900 }]) {
        const want = drawnOf(open("", size, made));
        const v = open("", size, { ...made, progress });
        expect(drawnOf(v)).toBe(want);
        button(v, "board").click();
        button(v, "map").click();
        expect(drawnOf(v)).toBe(want);
        const w = open("#view=board", { width: size.width + 40, height: size.height + 40 }, { ...made, progress });
        w.resize(size.width, size.height);
        w.wait(150);
        button(w, "map").click();
        expect(drawnOf(w)).toBe(want);
      }
    }
  });

  test("a change of view lays nothing out", () => {
    const v = open();
    const [measured, main] = [v.doc.measured, v.one("main")];
    button(v, "board").click();
    button(v, "map").click();
    expect([v.doc.measured, v.one("main")]).toEqual([measured, main]);
  });

  test("moves no box when the status of an item changes", () => {
    const PAGE = "docs/codeplan/codeplan.html";
    const FILE = "docs/codeplan/progress.json";
    const plan = { format: 1, name: "p", about: "", parts: ["a", "b", "c"].map((id) => ({ id, name: id, about: "", paths: [`src/${id}/**`] })), tasks: [{ id: "t", name: "T", parts: ["a", "b"] }] };
    const repo = makeRepo({ "package.json": lines(1), "src/a/x.ts": lines(300), "src/b/x.ts": lines(20), "src/c/x.ts": lines(2000), "docs/codeplan/plan.json": JSON.stringify(plan), [FILE]: "{}" });
    const seen = ["todo", "doing", "blocked", "done"].map((status) => {
      writeFileSync(join(repo, FILE), JSON.stringify(progressOf([stage("s", [status, "todo"], { task: "t" })])));
      expect(run(["update"], repo).code).toBe(0);
      return [1440, 700].map((width) => openViewer(join(repo, PAGE), "", new Map(), { width, height: 900 }).places());
    });
    for (const places of seen) expect(places).toEqual(seen[0]);
  });
});

test("the frame with a board keeps the promises of the one without", () => {
  const page = readFileSync(pageOfData(MADE), "utf8");
  const at = page.indexOf('id="codeplan-data"');
  const outside = page.slice(0, at) + page.slice(page.indexOf("</script>", at));
  expect(outside).not.toMatch(/@keyframes|animation|transition|<animate|requestAnimationFrame|setInterval|scroll-behavior|smooth|innerHTML|outerHTML|insertAdjacentHTML|https?:\/\/(?!www\.w3\.org)|url\(|@import|fetch\(/);
  expect(outside.match(/setTimeout/g)).toHaveLength(1);
  // One for a step, one for the stages of what is chosen, one for a figure.
  expect(outside.match(/scrollIntoView/g)).toHaveLength(3);
  expect(outside.match(/localStorage/g)).toHaveLength(readFileSync(pageOfData({ parts: [] }), "utf8").match(/localStorage/g)!.length);
  const { progress: _, ...made } = MADE;
  const plain = readFileSync(pageOfData(made), "utf8");
  // No word of the board is in a page without one.
  expect(plain).not.toMatch(/data-view|boarded|glance|Progress data|#bar\b/);
  const style = (p: string) => p.slice(p.indexOf("<style>") + 7, p.indexOf("</style>"));
  const more = style(page).replace(style(plain).trimEnd(), "");
  expect(more.length).toBeGreaterThan(100);
  expect(more.length).toBeLessThan(style(page).length / 2);
  expect(more).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/);
});
