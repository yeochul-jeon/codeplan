// The help behind the "?" button: each line and when it is there, where the
// focus goes, what closes it, and what it leaves alone.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made } from "./plans.js";
import { fakeWidth, openViewer, rulesOf, won, type El, type Viewer } from "./viewer-dom.js";

const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 700, height: 900 };
const PARTS = [
  { id: "a", name: "A", lines: 500, files: 3, uses: ["b"] },
  { id: "b", name: "B", lines: 200, files: 1, planned: true },
  { id: "c", name: "C", lines: 100, files: 1 },
];
const ALONE = [{ id: "a", name: "A", lines: 500, files: 3 }];
const task = (id: string, status: "todo" | "doing" | "done", parts = ["a"]) => ({ id, name: `Task ${id}`, status, parts });
const items = (id: string, ...statuses: string[]) => statuses.map((status, i) => ({ id: `${id}${i}`, name: `Item ${id}${i}`, status }));
const DATES = { start: "2026-11-02", end: "2026-11-20" };
const FULL: Made = {
  parts: PARTS,
  tasks: [task("one", "doing"), task("two", "todo", ["b"]), task("old", "done", ["c"])],
  scenarios: [{ id: "go", name: "Go", steps: [{ at: "a", does: "" }] }],
  progress: {
    format: 1,
    stages: [
      { id: "s1", name: "Stage 1", task: "one", items: items("s", "doing", "done", "todo"), ...DATES, openEnd: true },
      { id: "s2", name: "Stage 2", task: "two", items: items("t", "blocked") },
      { id: "s3", name: "Stage 3", items: items("u", ...Array<string>(400).fill("todo")) },
    ],
    questions: [{ id: "q", text: "Which one?" }],
  },
};
const without = (made: Made, ...names: (keyof Made)[]) => Object.fromEntries(Object.entries(made).filter(([k]) => !names.includes(k as keyof Made))) as unknown as Made;
const progress = (stages: object[], more: object = {}) => ({ format: 1, stages, ...more });

const open = (made: Made, hash = "", size = WIDE) => openViewer(pageOfData(made), hash, new Map(), size, fakeWidth, "2026-11-16");
const button = (v: Viewer) => v.doc.body.querySelector('[data-role="help"]')!;
const help = (v: Viewer) => v.doc.body.querySelector("#help")!;
const close = (v: Viewer) => help(v).querySelector('[data-role="close-help"]')!;
const go = (v: Viewer, view: string) => v.doc.body.querySelector(`#bar [data-view="${view}"]`)!.click();
const opened = (made: Made, hash = "", size = WIDE) => {
  const v = open(made, hash, size);
  button(v).click();
  return v;
};
const plain = (text: string) => text.replace(/\s+/g, " ").trim();
// The headings and lines that are there, under the name of their half.
const said = (from: El) => from.querySelectorAll("h3, li").filter((e) => e.shown).map((e) => plain((e.name === "li" && e.matches(".shaped") ? e.children[1]! : e).textContent));
const halves = (v: Viewer) => Object.fromEntries(help(v).querySelectorAll("details").map((d) => [d.children[0]!.textContent, said(d)]));

// Each line, with what it needs. The words are those of the specification.
type Need = "always" | "tasks" | "file" | "planned" | "open" | "stuck" | "related" | "both" | "scenario" | "bar" | "linked" | "loose" | "dates" | "today" | "striped" | "end" | "later" | "asked";
const MAP: [Need, string][] = [
  ["tasks", "The numbers over the map"],
  ["tasks", "The first group counts tasks. The group with the small boxes (now, next, done, outside) counts parts."],
  ["file", "Items are the smaller pieces of work on the board, so their numbers are not the same."],
  ["always", "A box is a part of the code"],
  ["always", "A part with more lines has a larger box, but only roughly. Compare the line counts."],
  ["tasks", "now: a task on this part is being done. The box has the colour of the task."],
  ["tasks", "next: at least one task on this part is still to do, and none is being done."],
  ["tasks", "done: all tasks on this part are done."],
  ["tasks", "outside: no task is on this part."],
  ["planned", "planned: the code of this part is not there yet."],
  ["open", "Large number: the task, with the same number as in the list. A box with several open tasks has a tile for each. Two tasks can have the same colour, so go by the number."],
  ["stuck", "stuck: none of the work that is left in this task can go on. Click the task to see why."],
  ["always", "When you click a box"],
  ["always", "Thick ring: the part you clicked."],
  ["related", "Uses: a solid ring is around each part it uses."],
  ["related", "Used by: a dashed ring is around each part that uses it. When both are true, the ring is solid."],
  ["always", "Faded: a box that has lost its colour has nothing to do with what you clicked."],
  ["both", "A dashed line inside a box means planned. A dashed ring outside a box means used by."],
  ["tasks", "Click a task to see its parts."],
  ["scenario", "Click a scenario to go through its steps."],
  ["always", "Click the same thing again, or press Esc, to end. While this help is open, Esc closes the help first."],
];
const BOARD: [Need, string][] = [
  ["always", "Items"],
  ["always", "The board counts items, the smaller pieces of work. The map counts tasks and parts."],
  ["always", "Each row is a stage, and each small square in it is one item."],
  ["bar", "In a long stage, a bar has the numbers instead."],
  ["always", "done: finished."],
  ["always", "doing: being done now."],
  ["always", "blocked: cannot go on now."],
  ["always", "to do: not begun."],
  ["linked", "Number: the task of this stage, as on the map."],
  ["loose", "Dot: a stage that is not linked to an open task."],
  ["dates", "Dates"],
  ["dates", "Bar: from the first day of the stage to the last. It is filled when the stage has begun, an outline when it has not, and grey when it is done."],
  ["today", "Line: today."],
  ["dates", "Late: the last day has passed and the stage is not done. The dashed line goes on to today."],
  ["dates", "Late start: the first day has passed and nothing has begun."],
  ["striped", "Striped end: some of the work in the stage has no date yet, so it can end later."],
  ["end", "Planned end is the latest last day of the stages that are not done. Somebody wrote that date. It is not a forecast."],
  ["later", "“Or later” means that some of the work that is left has no date yet."],
  ["always", "Now"],
  ["always", "Doing: being done now."],
  ["always", "Blocked: somebody wrote that it cannot go on."],
  ["always", "Waiting: not begun, and waits for a reply or an answer."],
  ["always", "Can start: not begun, and nothing holds it up."],
  ["always", "An item that only has to come after another one is not here. Click its stage to see it."],
  ["always", "Blocked is about one item. Stuck is about a whole task: none of the work that is left in it can go on. A stuck task has the blocked mark at the corner of its number."],
  ["asked", "To decide"],
  ["asked", "Questions that somebody has to answer, the earliest date first. “Holds up” names the items that wait for the answer. Overdue: the date has passed."],
];
const lines = (table: [Need, string][], ...has: Need[]) => table.filter(([need]) => need === "always" || has.includes(need)).map(([, text]) => text);

describe("the lines", () => {
  test("a page with everything has every line, in this order", () => {
    const v = opened(FULL);
    expect(halves(v)).toEqual({ "The map": MAP.map(([, t]) => t), "The board": BOARD.map(([, t]) => t) });
  });

  const TASKS = ["tasks", "open", "file"] as Need[];
  const LINKED = progress([{ id: "s", name: "S", task: "one", items: items("s", "doing") }]);
  test.each<[string, Made, Need[], Need[]]>([
    ["no tasks", { parts: ALONE, progress: progress([]) }, [], []],
    ["no items yet", { parts: ALONE, tasks: [task("one", "todo")], progress: progress([{ id: "s", name: "S", task: "one", items: [] }]) }, TASKS, ["linked"]],
    ["an empty stage of a task that is done", { parts: ALONE, tasks: [task("one", "done")], progress: progress([{ id: "s", name: "S", task: "one", items: [] }]) }, ["tasks", "file"], ["loose"]],
    ["a task and one item", { parts: ALONE, tasks: [task("one", "doing")], progress: LINKED }, TASKS, ["linked"]],
    ["only done tasks, a stage that ended", { parts: ALONE, tasks: [task("one", "done")], progress: progress([{ id: "s", name: "S", items: items("s", "done"), ...DATES }]) }, ["tasks", "file"], ["dates"]],
    ["a planned part, nothing related", { parts: [{ ...ALONE[0]!, planned: true }], progress: progress([{ id: "s", name: "S", items: items("s", "todo") }]) }, ["planned"], ["loose"]],
    ["related, nothing planned", { parts: PARTS.map(({ planned: _, ...p }) => p), progress: progress([], { questions: [{ id: "q", text: "?" }] }) }, ["related"], ["asked"]],
    ["an external is no relation of parts", { parts: [{ ...ALONE[0]!, uses: ["db"] }], externals: [{ id: "db", name: "DB" }], progress: progress([]) }, [], []],
    ["a stuck task and an end", { parts: ALONE, tasks: [task("one", "todo")], progress: progress([{ id: "s", name: "S", task: "one", items: items("s", "blocked"), ...DATES }]) }, [...TASKS, "stuck"], ["linked", "dates", "today", "end"]],
    ["a stage without dates beside one with", { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", "todo"), ...DATES }, { id: "r", name: "R", items: [] }]) }, [], ["loose", "dates", "today", "end", "later"]],
    ["an open end", { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", "todo"), ...DATES, openEnd: true }]) }, [], ["loose", "dates", "today", "striped", "end", "later"]],
    ["an open end of a stage that ended", { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", "done"), ...DATES, openEnd: true }]) }, [], ["dates"]],
  ])("%s", (_, made, map, board) => {
    expect(halves(opened(made))).toEqual({ "The map": lines(MAP, ...map), "The board": lines(BOARD, ...board) });
  });

  test("the bar in place of the cells is said of while a stage has one", () => {
    const made = { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", ...Array<string>(100).fill("todo")) }]) };
    const v = opened(made, "", { width: 1800, height: 900 });
    for (const [width, bar] of [[1800, false], [320, true], [1800, false]] as const) {
      v.resize(width, 900);
      v.wait(150);
      expect(v.all(".ratio").length > 0, String(width)).toBe(bar);
      expect(halves(v)["The board"], String(width)).toEqual(lines(BOARD, "loose", ...(bar ? ["bar" as const] : [])));
    }
  });

  test("without a progress file only the map, not folded, and no word of the board", () => {
    for (const [made, has] of [[without(FULL, "progress"), ["tasks", "open", "planned", "related", "both", "scenario"]], [{ parts: ALONE }, []]] as [Made, Need[]][]) {
      const v = opened(made);
      expect(help(v).querySelectorAll("details")).toEqual([]);
      expect(said(help(v))).toEqual(lines(MAP, ...has));
      const page = readFileSync(pageOfData(made), "utf8");
      expect(page).not.toMatch(/\bBoard\b|\bstuck\b|\bBlocked\b|\bWaiting\b|smaller pieces of work|data-view/);
    }
  });

  test("a shape is as on the page, hidden from a screen reader, and the name before the colon is bold", () => {
    const v = opened(FULL, "#part=a&view=board");
    const [shapes, own] = [1, 0].map((half) => Object.fromEntries(help(v).querySelectorAll("details")[half]!.querySelectorAll(".shaped").map((e) => {
      expect(e.children[0]!.getAttribute("aria-hidden")).toBe("true");
      const name = e.querySelector("b")!.textContent;
      expect(name.endsWith(":")).toBe(true);
      return [name.slice(0, -1), e.children[0]!.children[0]!];
    }))) as [Record<string, El>, Record<string, El>];
    const print = (e: El): unknown => [e.name, Object.fromEntries([...e.attrs].filter(([k]) => k !== "title" && k !== "style")), e.children.map(print)];
    for (const [i, state] of ["now", "next", "done", "outside"].entries()) expect(print(shapes[state]!)).toEqual(print(v.all(".states .sample")[i]!));
    const row = v.one('[data-of-stage="s1"]');
    expect(print(own["Number"]!)).toEqual(print(row.querySelector(".badge")!));
    expect(print(shapes["Large number"]!)).toEqual(print(row.querySelector(".badge")!));
    expect(print(own["Dot"]!)).toEqual(print(v.one('[data-of-stage="s3"] .mark')));
    expect(print(shapes["stuck"]!)).toEqual(print(v.one(".key .cell")));
    for (const [name, k] of [["done", "done"], ["doing", "doing"], ["blocked", "blocked"], ["to do", "todo"]] as const) expect(print(own[name]!)).toEqual(print(v.one(`.legend .cell.${k}`)));
    for (const [name, k] of [["Doing", "doing"], ["Blocked", "blocked"], ["Can start", "todo"]] as const) expect(print(own[name]!)).toEqual(print(v.one(`[data-group="${k}"] h3 .cell`)));
    const kinds = (e: El) => e.querySelectorAll("i").map((x) => x.className);
    expect([kinds(own["Bar"]!), kinds(own["Line"]!), kinds(own["Late"]!), kinds(own["Striped end"]!)]).toEqual([["bar begun"], ["today"], ["over", "bar begun"], ["bar begun open"]]);
    expect(kinds(row.querySelector(".track")!)).toEqual(["bar begun open", "today"]);
    expect([own["Late start"]!.className, own["Late start"]!.textContent]).toEqual(["tag", "Late start"]);
    const ring = (name: string) => shapes[name]!.querySelectorAll(".ring").map((e) => e.getAttribute("data-ring"));
    expect([ring("Thick ring"), ring("Uses"), ring("Used by"), ring("Faded")]).toEqual([["chosen"], ["uses"], ["used-by"], []]);
    expect(shapes["planned"]!.querySelectorAll(".dash")).toHaveLength(1);
  });

  test("the number in the help has no mark of a stuck task", () => {
    const v = opened({ parts: ALONE, tasks: [task("one", "todo")], progress: progress([{ id: "s", name: "S", task: "one", items: items("s", "blocked") }]) });
    expect([v.all("aside .badge .stop").length > 0, help(v).querySelectorAll(".stop")]).toEqual([true, []]);
  });
});

const PAGES: [string, Made][] = [
  ["no progress file", without(FULL, "progress")],
  ["no progress file and no tasks", { parts: PARTS }],
  ["no progress file and nothing being done", { parts: PARTS, tasks: [task("one", "todo"), task("two", "todo", ["b"])] }],
  ["no tasks", { parts: PARTS, progress: progress([]) }],
  ["a progress file and no item", { ...FULL, progress: progress([]) }],
  ["one task", { ...FULL, tasks: [task("one", "doing")], progress: progress([{ id: "s", name: "S", task: "one", items: items("s", "doing") }]) }],
  ["everything", FULL],
];

describe.each(PAGES)("the button and the window: %s", (_, made) => {
  const board = made.progress !== undefined;
  const isOpen = (v: Viewer) => {
    const yes = help(v).shown;
    expect(button(v).getAttribute("aria-expanded")).toBe(String(yes));
    return yes;
  };

  test("one button with its name, after Board or beside the theme, that is not pressed", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(made, "", size);
      const b = button(v);
      expect(v.doc.body.querySelectorAll('[data-role="help"]')).toEqual([b]);
      expect(["type", "title", "aria-label", "aria-expanded", "aria-controls"].map((k) => b.getAttribute(k))).toEqual(["button", "Help", "Help", "false", "help"]);
      expect(b.textContent).toBe("?");
      const buttons = v.doc.body.querySelectorAll("button").filter((e) => e.closest("#bar, #tools") && !e.closest("#help"));
      expect(buttons.map((e) => e.textContent)).toEqual(board ? ["Map", "Board", "?", "auto"] : ["?", "auto"]);
      expect([help(v).name, help(v).getAttribute("aria-label"), isOpen(v)]).toEqual(["section", "Help", false]);
      b.click();
      if (board) go(v, "board");
      expect([b, close(v)].map((e) => e.hasAttribute("aria-pressed"))).toEqual([false, false]);
    }
  });

  test("Close, the button again and Esc close it, and the focus goes in and back", () => {
    for (const size of [WIDE, NARROW]) {
      // Without a progress file the button is beside the theme. With a task
      // being done that is in the list, which the help lies over.
      const under = !board && size === WIDE && made.tasks?.[0]!.status === "doing";
      const seen = open(made, "", size);
      button(seen).click();
      button(seen).click();
      expect(isOpen(seen)).toBe(under);
      for (const end of [(v: Viewer) => close(v).click(), ...(under ? [] : [(v: Viewer) => button(v).click()]), (v: Viewer) => v.press("Escape")]) {
        const v = open(made, "", size);
        button(v).click();
        expect([isOpen(v), v.doc.activeElement]).toEqual([true, help(v)]);
        end(v);
        expect([isOpen(v), v.doc.activeElement]).toEqual([false, button(v)]);
        expect(v.doc.focused.at(-1)!.preventScroll).toBe(true);
      }
    }
  });

  test("the first Esc closes it and what is chosen stays; the next one ends that", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(made, "#part=a", size);
      button(v).click();
      for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) v.press("Escape", mod);
      expect(isOpen(v)).toBe(true);
      v.press("Escape");
      expect([isOpen(v), v.state().pressed]).toEqual([false, ["part a"]]);
      v.press("Escape");
      expect([v.state().pressed, v.doc.activeElement]).toEqual([[], v.card("a")]);
    }
  });

  test("it stays open while boxes are chosen, and the boxes do not move", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(made, "", size);
      const places = v.places();
      button(v).click();
      v.card("a").click();
      v.card("b").click();
      expect(v.places()).toEqual(places);
      expect([isOpen(v), v.state().pressed, v.doc.activeElement]).toEqual([true, ["part b"], v.card("b")]);
      close(v).click();
      expect(v.places()).toEqual(places);
    }
  });

  test("what it lies over takes no focus, and does again when it is closed", () => {
    for (const [size, under] of [[WIDE, "aside"], [NARROW, ".info"]] as const) {
      const v = open(made, "#part=a", size);
      const inside = v.one('.info [data-role="close"]');
      expect(inside.closest(under)).not.toBe(null);
      button(v).click();
      inside.focus();
      expect(v.doc.activeElement).toBe(help(v));
      // The place at the end of a narrow page is for the help then.
      expect(v.app.style.paddingBottom).toBe(size === NARROW ? "46vh" : "");
      close(v).click();
      expect(v.app.style.paddingBottom).toBe(size === NARROW ? "min(46vh, 343px)" : "");
      inside.focus();
      expect(v.doc.activeElement).toBe(inside);
    }
    // A box that is chosen while it is open: its pane is there afterwards.
    const w = open(made, "", NARROW);
    button(w).click();
    w.card("b").click();
    const sheet = () => w.one('.info [data-role="close"]');
    sheet().focus();
    expect(w.doc.activeElement).toBe(w.card("b"));
    close(w).click();
    sheet().focus();
    expect(w.doc.activeElement).toBe(sheet());
    // The list under the map in a narrow window is not under the help.
    if (!made.tasks?.[1]) return;
    const v = open(made, "", NARROW);
    button(v).click();
    const row = v.one('aside [data-task="two"]');
    row.focus();
    expect(v.doc.activeElement).toBe(row);
  });

  test("a new size leaves it open with the focus in it", () => {
    const v = open(made);
    button(v).click();
    close(v).focus();
    for (const width of [700, 1500, 1366, 1365]) {
      v.resize(width, 900);
      v.wait(150);
      expect([isOpen(v), v.doc.activeElement], String(width)).toEqual([true, close(v)]);
    }
    // The button that had the focus may be under it after that.
    button(v).focus();
    v.resize(1500, 900);
    v.wait(150);
    expect([button(v), help(v)]).toContain(v.doc.activeElement);
  });

  test("the address and the storage keep nothing of it, and a page opens with it closed", () => {
    const v = open(made, "#part=a");
    const before = [v.location.hash, v.history.length, [...(v.storage as Map<string, string>)]];
    button(v).click();
    expect([v.location.hash, v.history.length, [...(v.storage as Map<string, string>)]]).toEqual(before);
    close(v).click();
    expect([v.location.hash, v.history.length, [...(v.storage as Map<string, string>)]]).toEqual(before);
  });
});

describe("the two halves", () => {
  const order = (v: Viewer) => help(v).querySelectorAll("details").map((d) => [d.children[0]!.textContent, d.hasAttribute("open")]);
  const MAP_FIRST = [["The map", true], ["The board", false]];
  const BOARD_FIRST = [["The board", true], ["The map", false]];

  test("that of the view is first and unfolded, also after a change of the view", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(FULL, "#view=board", size);
      button(v).click();
      expect(order(v)).toEqual(BOARD_FIRST);
      go(v, "map");
      expect([help(v).shown, order(v)]).toEqual([true, MAP_FIRST]);
      v.navigate("#view=board");
      expect([help(v).shown, order(v)]).toEqual([true, BOARD_FIRST]);
      close(v).click();
      go(v, "map");
      button(v).click();
      expect(order(v)).toEqual(MAP_FIRST);
    }
  });

  test("what the reader unfolds stays so when the page is drawn again, and the focus stays when the halves change places", () => {
    const v = open(FULL);
    button(v).click();
    help(v).querySelectorAll("details")[1]!.setAttribute("open", "");
    v.resize(1500, 900);
    v.wait(150);
    expect(order(v)).toEqual([["The map", true], ["The board", true]]);
    const summary = help(v).querySelectorAll("summary")[0]!;
    summary.focus();
    v.navigate("#view=board");
    expect([order(v), v.doc.activeElement]).toEqual([BOARD_FIRST, summary]);
  });

  test("on the board a stage is chosen with it open; back on the map the focus does not go under it", () => {
    const v = open(FULL);
    v.one('aside [data-task="two"]').focus();
    go(v, "board");
    button(v).click();
    v.click('[data-of-stage="s1"] .stage');
    expect([help(v).shown, v.state().pressed]).toEqual([true, ["task one"]]);
    v.click('.detail [data-view="map"]');
    expect(help(v).shown).toBe(true);
    expect(v.doc.activeElement!.closest("aside")).toBe(null);
    expect(v.doc.activeElement).not.toBe(v.doc.body);
  });
});

test("on the board of a wide window it closes when the focus goes to what it covers whole, and the focus stays there", () => {
  // The help begins at 1072 of 1440.
  for (const [left, size, stays] of [[1072, WIDE, false], [1300, WIDE, false], [1071, WIDE, true], [18, WIDE, true], [500, NARROW, true]] as const) {
    const v = open(FULL, "#view=board", size);
    button(v).click();
    const to = v.one('[data-jump="blocked"]');
    v.doc.lefts.set(to, left);
    to.focus();
    expect([help(v).shown, button(v).getAttribute("aria-expanded"), v.doc.activeElement], `${left} of ${size.width}`).toEqual([stays, String(stays), to]);
  }
  // On the map it covers no more than the list, which takes no focus then.
  const v = open(FULL);
  button(v).click();
  v.doc.lefts.set(v.card("a"), 1300);
  v.card("a").focus();
  expect([help(v).shown, v.doc.activeElement]).toEqual([true, v.card("a")]);
});

test("one class opens it, no :has() does, and it is a window beside the map, over the board or at the foot", () => {
  const page = readFileSync(pageOfData(FULL), "utf8");
  const v = open(FULL);
  const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
  expect(css.split("}").filter((r) => r.includes("help") && r.includes(":has("))).toEqual([]);
  const look = (...names: string[]) => names.map((n) => won(rulesOf(page), help(v), n));
  expect(look("display")).toEqual(["none"]);
  button(v).click();
  expect(v.doc.documentElement.className).toBe("helped");
  expect(look("display", "position", "top", "width")).toEqual(["block", "absolute", "100%", "368px"]);
  // The stand-in does not know @media: in a narrow window it is a sheet.
  expect(css).toMatch(/@media \(max-width: 1365px\) \{ #help \{ width: 100%; height: auto; max-height: 46vh;/);
  expect(css).toMatch(/@media \(max-width: 1365px\) \{ #bar #help, #bar\.boarded #help \{ position: fixed; top: auto; width: 100%; height: auto;/);
});
