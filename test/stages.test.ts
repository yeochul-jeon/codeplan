// The board: the figures, a row for each stage with its items, what opens
// under a chosen one, and the stages in the info pane of the map.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made, type MadePart, type MadeTask } from "./plans.js";
import { fakeWidth, openViewer, type El, type Viewer } from "./viewer-dom.js";

interface Item { id: string; name: string; status: string; after?: string[]; waits?: string }
interface Stage { id: string; name: string; task?: string; items: Item[] }
interface Progress { format: number; source?: string; stages: Stage[]; questions?: { id: string; text: string; blocks?: string[] }[] }
const WIDE = { width: 1440, height: 900 };
// Everything of the board is in it, so nothing is said twice.
const TALL = { width: 1440, height: 4000 };
const NARROW = { width: 700, height: 900 };
const TINY = { width: 320, height: 900 };
const part = (id: string, more: Partial<MadePart> = {}): MadePart => ({ id, name: id.toUpperCase(), lines: 500, files: 3, zone: "core", ...more });
const item = (id: string, status = "todo", more: Partial<Item> = {}): Item => ({ id, name: `Item ${id}`, status, ...more });
const items = (id: string, ...statuses: string[]) => statuses.map((s, i) => item(`${id}-${i}`, s));
const progressOf = (stages: Stage[], more: Partial<Progress> = {}): Progress => ({ format: 1, stages, ...more });
const MADE: Made = {
  parts: [part("a", { uses: ["b"] }), part("b"), part("c", { zone: "web" })],
  tasks: [
    { id: "rota", name: "Rota", status: "doing", parts: ["a", "b"] },
    { id: "pump", name: "Pump", status: "todo", parts: ["c"] },
    { id: "guide", name: "Guide", status: "todo", parts: [] },
    { id: "old", name: "Old", status: "done", parts: ["a"] },
  ],
  scenarios: [{ id: "go", name: "Go", steps: [{ at: "a", does: "" }, { at: "c", does: "" }] }],
  progress: progressOf([
    { id: "r1", name: "Rota one", task: "rota", items: [item("r1-a", "todo", { waits: "Rain" }), item("r1-b", "done"), item("r1-c", "doing"), item("r1-d", "blocked", { waits: "" }), item("r1-e"), item("r1-f", "done")] },
    { id: "talks", name: "Talks", items: items("talks", "doing", "todo") },
    { id: "p", name: "Pump", task: "pump", items: [] },
    { id: "r2", name: "Rota two", task: "rota", items: items("r2", "done") },
    { id: "g", name: "", task: "guide", items: [item("g-1", "todo", { name: "" })] },
    { id: "o", name: "Old", task: "old", items: items("o", "done") },
    { id: "seeds", name: "Seeds", items: items("seeds", "done", "done") },
  ], { questions: [{ id: "q", text: "Q", blocks: ["r1-e", "r1-f", "talks-0"] }] }),
};
const withStages = (stages: Stage[], more: Partial<Progress> = {}): Made => ({ ...MADE, progress: progressOf(stages, more) });
const open = (hash = "", size = WIDE, made = MADE) => openViewer(pageOfData(made), hash, new Map(), size, fakeWidth, "2026-11-16");
const go = (v: Viewer, view: string) => v.doc.body.querySelector(`#bar [data-view="${view}"]`)!.click();
const row = (v: Viewer, id: string) => v.one(`[data-of-stage="${id}"]`);
const head = (v: Viewer, id: string) => row(v, id).querySelector(".stage")!;
const ids = (list: El[]) => list.map((e) => e.getAttribute("data-of-stage"));
const rows = (v: Viewer) => v.all("[data-of-stage]");
const opened = (v: Viewer) => ids(rows(v).filter((r) => r.querySelector(".detail")));
const pale = (v: Viewer) => ids(rows(v).filter((r) => r.querySelector(".stage")!.hasAttribute("data-off")));
const cells = (v: Viewer, id: string) => row(v, id).querySelectorAll(".cells .cell").map((c) => c.className.replace("cell ", ""));
const texts = (e: El, selector: string) => e.querySelectorAll(selector).map((x) => x.textContent.replaceAll("\u00a0", " ").trim());
const figures = (v: Viewer) => v.one(".figures").seenText.replace(/\s+/g, " ").trim();
const view = (v: Viewer) => (v.one(".board").shown ? "board" : "map");

describe("the counts worked out apart from the code", () => {
  interface Set {
    tasks: MadeTask[];
    progress?: Progress;
    like?: string;
    statuses?: string;
    want: { cards: { done: number; total: number; doing: number; blocked: number; plannedEnd: string | null }; waiting: number; stages: Record<string, [Record<string, number> | null, number]> };
  }
  const DATA = JSON.parse(readFileSync(join(import.meta.dirname, "board-sets.json"), "utf8")) as { parts: { id: string; name: string }[]; sets: Record<string, Set> };
  const LETTERS: Record<string, string> = { d: "done", g: "doing", b: "blocked", t: "todo" };
  const progressIn = (set: Set): Progress => {
    if (set.progress) return set.progress;
    const copy = structuredClone(DATA.sets[set.like!]!.progress!);
    let i = 0;
    for (const s of copy.stages) for (const x of s.items) x.status = LETTERS[set.statuses![i++]!]!;
    return copy;
  };
  // The sets with a stage that is not finished and has no dates, beside an end.
  const OPEN = ["full", "stress", "variants/doing-0", "variants/doing-1", "variants/doing-many", "variants/blocked-many", "variants/all-todo", "waiting"];
  test("are there for twelve sets", () => expect(Object.keys(DATA.sets)).toHaveLength(12));

  test.each(Object.entries(DATA.sets))("%s", (name, set) => {
    const progress = progressIn(set);
    const { cards, waiting, stages } = set.want;
    const v = open("#view=board", TALL, { parts: DATA.parts.map((p) => part(p.id, { name: p.name })), tasks: set.tasks, progress });
    const some = (n: number, word: string) => (n > 0 ? [`${n} item${n === 1 ? "" : "s"} ${word}`] : []);
    const end = cards.plannedEnd && `Planned end ${["Nov", "Dec"][Number(cards.plannedEnd.slice(5, 7)) - 11]} ${Number(cards.plannedEnd.slice(8))}`;
    expect(figures(v)).toBe([...some(cards.doing, "doing"), ...some(cards.blocked, "blocked"), ...some(waiting, "waiting"), `${cards.done} of ${cards.total} items done`, ...(end ? [end + (OPEN.includes(name) ? " or later" : "")] : [])].join(" "));

    // Every stage once, in the order of the file, with its counts.
    expect(ids(rows(v))).toEqual(progress.stages.map((s) => s.id));
    expect(Object.keys(stages)).toEqual(progress.stages.map((s) => s.id));
    for (const s of progress.stages) {
      const [counts, waits] = stages[s.id]!;
      const n = { ...(counts ?? Object.fromEntries(["done", "doing", "blocked", "todo"].map((k) => [k, s.items.filter((x) => x.status === k).length]))), waiting: waits } as Record<string, number>;
      const more = ["doing", "blocked", "waiting"].filter((k) => n[k]).map((k) => `${n[k]} ${k}`).join(", ");
      expect(texts(row(v, s.id), ".count"), s.id).toEqual([s.items.length ? `${n.done} of ${s.items.length} ${more}`.trim() : ""]);
      const inCells = cells(v, s.id);
      if (inCells.length) expect(inCells).toEqual(["done", "doing", "blocked", "todo"].flatMap((k) => Array.from({ length: n[k]! }, () => k)));
      else if (s.items.length) expect(texts(row(v, s.id), ".ratio .cell")).toEqual(["done", "doing", "blocked", "todo"].filter((k) => n[k]).map((k) => String(n[k])));
    }
    // Every item once in what opens, whatever stage it is in.
    const seen: string[] = [];
    for (const s of progress.stages) {
      if (!opened(v).includes(s.id)) head(v, s.id).click();
      expect(opened(v)).toEqual(progress.stages.filter((x) => (s.task ? x.task === s.task : x === s)).map((x) => x.id));
      seen.push(...texts(row(v, s.id), ".detail li b"));
    }
    expect(seen).toEqual(progress.stages.flatMap((s) => s.items.map((x) => x.name || x.id)));
  }, 20000);
});

describe("a row", () => {
  test("has the number of its task, the name, the parts, the items by status and the counts", () => {
    const v = open("#view=board");
    const look = (id: string) => {
      const r = row(v, id);
      const badge = r.querySelector(".stage .badge");
      return [badge ? `${badge.className} ${badge.getAttribute("data-colour")}` : r.querySelector(".mark")!.className, ...texts(r, ".name b"), ...texts(r, ".name small"), cells(v, id).join(" "), ...texts(r, ".count"), r.getAttribute("data-colour")];
    };
    expect(look("r1")).toEqual(["badge now 1", "Rota one", "A, B", "done done doing blocked todo todo", "2 of 6 1 doing, 1 blocked, 2 waiting", "1"]);
    expect(look("talks")).toEqual(["mark", "Talks", "Not linked to the map", "doing todo", "0 of 2 1 doing", null]);
    expect(look("p")).toEqual(["badge next 2", "Pump", "C", "", "", "2"]);
    expect(texts(row(v, "p"), ".none")).toEqual(["No items yet"]);
    expect(look("g").slice(1)).toEqual(["g", "No place on the map", "todo", "0 of 1", null]);
    expect(row(v, "g").querySelector(".stage .badge")!.className).toBe("badge next");
    // A finished task has no number, and a finished stage has a check.
    expect(look("o")).toEqual(["mark ended", "Old", "A", "done", "1 of 1", null]);
    expect(look("seeds")[0]).toBe("mark ended");
    // The style sheet gives a finished stage one line.
    expect(rows(v).filter((r) => r.className === "ended").map((r) => r.getAttribute("data-of-stage"))).toEqual(["r2", "o", "seeds"]);
  });

  test("says all of it to a screen reader, and its cells say what they are", () => {
    const v = open("#view=board");
    expect(rows(v).map((r) => r.querySelector(".stage")!.getAttribute("aria-label"))).toEqual([
      "Rota one. A, B. 2 of 6 done. 1 doing, 1 blocked, 2 waiting",
      "Talks. Not linked to the map. 0 of 2 done. 1 doing",
      "Pump. C. No items yet",
      "Rota two. A, B. 1 of 1 done",
      "g. No place on the map. 0 of 1 done",
      "Old. A. 1 of 1 done",
      "Seeds. Not linked to the map. 2 of 2 done",
    ]);
    expect(row(v, "r1").querySelectorAll(".cells .cell").map((c) => c.getAttribute("title"))).toEqual(["Item r1-b (done)", "Item r1-f (done)", "Item r1-c (doing)", "Item r1-d (blocked)", "Item r1-a (to do)", "Item r1-e (to do)"]);
    expect(row(v, "r1").querySelector(".cells")!.getAttribute("aria-hidden")).toBe("true");
    const section = v.one(".board section");
    expect([section.getAttribute("aria-label"), texts(section, "h2"), texts(section, ".legend > span")]).toEqual(["Stages", ["7 stages"], ["done", "doing", "blocked", "to do"]]);
  });

  test("the legend leaves out what is not there, and one stage is one", () => {
    const v = open("#view=board", WIDE, withStages([{ id: "s", name: "S", items: items("s", "done", "todo") }]));
    expect([texts(v.one(".scale"), "h2"), texts(v.one(".board"), ".legend > span")]).toEqual([["1 stage"], ["done", "to do"]]);
    const w = open("#view=board", WIDE, withStages([]));
    expect([figures(w), rows(w), texts(w.one(".scale"), "h2")]).toEqual(["0 of 0 items done", [], ["0 stages"]]);
  });

  test("the figures leave out what is 0", () => {
    expect(figures(open("#view=board"))).toBe("2 items doing 1 item blocked 2 items waiting 6 of 13 items done");
    expect(figures(open("#view=board", WIDE, withStages([{ id: "s", name: "S", items: [item("x", "todo", { waits: "R" })] }])))).toBe("1 item waiting 0 of 1 item done");
  });

  // The room for the cells of a row, as board.ts works it out.
  const roomOf = (width: number) => (width >= 1366 ? Math.round((width - 51) / 2) : width - 105);
  test.each([[1440], [2400], [1366], [700], [320]])("the cells in a window of %i: 10 to 24 wide, the same in all rows, in three lines at most", (width) => {
    const room = roomOf(width);
    const linesOf = (n: number, w: number) => Math.ceil(n / Math.floor((room + 3) / (w + 3)));
    const most = 3 * Math.floor((room + 3) / 13);
    const cellOf = (...sizes: number[]) => {
      const v = open("#view=board", { width, height: 900 }, withStages(sizes.map((n, i) => ({ id: `s${i}`, name: "S", items: items(`s${i}`, ...Array.from({ length: n }, (_, k) => (k % 2 ? "todo" : "done"))) }))));
      const w = Number(/--cell:(\d+)px/.exec(v.one(".board").getAttribute("style")!)![1]);
      return { w, kinds: sizes.map((n, i) => (cells(v, `s${i}`).length === n ? "cells" : "ratio")), ratio: (i: number) => texts(row(v, `s${i}`), ".ratio .cell") };
    };
    expect(cellOf(1).w).toBe(24);
    for (const n of [2, 9, 12, 20, 40, 60, most - 1, most].filter((x) => x <= most)) {
      const { w, kinds } = cellOf(n, 1);
      expect([w >= 10 && w <= 24, linesOf(n, w) <= 3, kinds], String(n)).toEqual([true, true, ["cells", "cells"]]);
      // As wide as one line lets them be.
      if (linesOf(n, 10) === 1 && w < 24) expect(linesOf(n, w + 1)).toBeGreaterThan(1);
    }
    const over = cellOf(most + 1, 5);
    expect([over.kinds, over.ratio(0)]).toEqual([["ratio", "cells"], [String(Math.ceil((most + 1) / 2)), String(Math.floor((most + 1) / 2))]]);
    // The long one has no part in the width of the others.
    expect(over.w).toBe(cellOf(5).w);
  });

  test("a line breaks between the counts of a row, not between a number and its word", () => {
    expect(row(open("#view=board"), "r1").querySelector(".count small")!.textContent).toBe("1\u00a0doing, 1\u00a0blocked, 2\u00a0waiting");
  });

  test("numbers have a comma at every third digit", () => {
    const v = open("#task=pump&view=board", WIDE, withStages([{ id: "s", name: "S", task: "pump", items: items("s", ...Array.from({ length: 2300 }, (_, i) => (i < 1100 ? "done" : "blocked"))) }]));
    expect([texts(row(v, "s"), ".count"), texts(row(v, "s"), ".ratio .cell"), head(v, "s").getAttribute("aria-label")]).toEqual([["1,100 of 2,300 1,200 blocked"], ["1,100", "1,200"], "S. C. 1,100 of 2,300 done. 1,200 blocked"]);
    expect(v.one(".info [data-open]").parentNode!.textContent).toBe("S 1,200 of 2,300 left, 1,200 blocked");
  });

  test("text of the file stays text", () => {
    const evil = '</script><img src=x onerror="x">{a}';
    const long = "Ein".repeat(200);
    const v = open("#stage=s&view=board", WIDE, withStages([{ id: "s", name: evil, items: [item("x", "blocked", { name: long, waits: evil })] }]));
    expect([texts(row(v, "s"), ".name b"), texts(row(v, "s"), ".detail li")]).toEqual([[evil], [`${long} Waits for: ${evil} (blocked)`]]);
  });
});

describe("what opens under a row", () => {
  test("every item in the order of the file, with what it waits for", () => {
    const v = open("#task=rota&view=board");
    expect(texts(row(v, "r1"), ".detail li")).toEqual(["Item r1-a Waits for: Rain (to do)", "Item r1-b (done)", "Item r1-c (doing)", "Item r1-d (blocked)", "Item r1-e (to do)", "Item r1-f (done)"]);
    expect(row(v, "r1").querySelectorAll(".detail li .cell").map((c) => c.className)).toEqual(["cell todo", "cell done", "cell doing", "cell blocked", "cell todo", "cell done"]);
    // A stage without items opens with nothing in the list.
    head(v, "p").click();
    expect([opened(v), texts(row(v, "p"), ".detail li")]).toEqual([["p"], []]);
  });

  test("a small map with Show on the map, in one row, when the task has a place", () => {
    const v = open("#task=rota&view=board");
    const place = v.all('.board [data-view="map"]');
    expect(place.map((b) => [b.name, b.textContent.trim(), b.closest("[data-of-stage]")!.getAttribute("data-of-stage")])).toEqual([["button", "Show on the map", "r1"]]);
    const [small, big] = [place[0]!.querySelector("svg")!, v.one("main .map > svg")];
    expect(small.getAttribute("viewBox")).toBe(`0 0 ${big.getAttribute("width")} ${big.getAttribute("height")}`);
    expect(small.querySelectorAll("rect").length).toBe(big.querySelectorAll("rect").length);
    expect(small.querySelectorAll(".ring")).toHaveLength(2);
    expect(small.querySelectorAll("[data-off]").length).toBe(big.querySelectorAll("[data-off]").length);
    // It is a picture: what the page and the tests look for is on the map alone.
    for (const name of ["data-of", "data-by", "data-for", "data-zone", "data-ring", "width", "height"]) expect([small, ...small.querySelectorAll("*")].filter((e) => e.name !== "rect" || !/width|height/.test(name)).some((e) => e.hasAttribute(name)), name).toBe(false);
    place[0]!.click();
    expect([view(v), v.state().pressed, v.location.hash]).toEqual(["map", ["task rota"], "#task=rota"]);
    for (const id of ["g", "talks"]) {
      const w = open("#view=board");
      head(w, id).click();
      expect([opened(w), w.all('.board [data-view="map"]')]).toEqual([[id], []]);
    }
  });
});

describe("choosing on the board", () => {
  test("a linked stage chooses its task and opens all its stages; once more, or Esc, ends it", () => {
    for (const id of ["r1", "r2"]) {
      const v = open("#view=board");
      expect([opened(v), pale(v)]).toEqual([[], []]);
      head(v, id).click();
      expect([opened(v), pale(v), v.location.hash]).toEqual([["r1", "r2"], ["talks", "p", "g", "o", "seeds"], "#task=rota&view=board"]);
      expect(rows(v).map((r) => [r.querySelector(".stage")!.getAttribute("aria-pressed"), r.querySelector(".stage")!.getAttribute("aria-expanded")])).toEqual(rows(v).map((r) => (["r1", "r2"].includes(r.getAttribute("data-of-stage")!) ? ["true", "true"] : ["false", "false"])));
      expect([head(v, id).getAttribute("data-task"), head(v, id).hasAttribute("data-stage")]).toEqual(["rota", false]);
      head(v, id === "r1" ? "r2" : "r1").click();
      expect([opened(v), pale(v), v.location.hash]).toEqual([[], [], "#view=board"]);
      head(v, id).click();
      v.press("Escape");
      expect([opened(v), view(v), v.location.hash]).toEqual([[], "board", "#view=board"]);
      expect(v.doc.activeElement).toBe(head(v, "r1"));
    }
  });

  test("a stage that is not linked is chosen itself, and on the map nothing is", () => {
    const v = open("#view=board");
    head(v, "talks").click();
    expect([opened(v), pale(v), v.location.hash]).toEqual([["talks"], ["r1", "p", "r2", "g", "o", "seeds"], "#stage=talks&view=board"]);
    expect([head(v, "talks").getAttribute("data-stage"), head(v, "talks").hasAttribute("data-task")]).toEqual(["talks", false]);
    go(v, "map");
    const plain = open();
    const look = (w: Viewer) => JSON.stringify(w.one("main").all().map((e) => [e.name, [...e.attrs]]));
    expect([look(v), v.all(".info"), v.state().active, v.location.hash]).toEqual([look(plain), [], [], "#stage=talks"]);
    // What is under the pointer is marked as when nothing is chosen.
    v.press("Escape");
    expect(v.location.hash).toBe("#stage=talks");
    v.card("c").dispatch("pointerover");
    expect(v.all(".row[data-hot]").map((e) => e.getAttribute("data-task"))).toEqual(["pump"]);
    go(v, "board");
    expect(opened(v)).toEqual(["talks"]);
    head(v, "seeds").click();
    expect([opened(v), v.location.hash]).toEqual([["seeds"], "#stage=seeds&view=board"]);
    head(v, "seeds").click();
    expect([opened(v), v.location.hash]).toEqual([[], "#view=board"]);
    // Something chosen on the map takes its place.
    head(v, "talks").click();
    go(v, "map");
    v.click('[data-part="c"]');
    go(v, "board");
    expect([opened(v), v.location.hash]).toEqual([[], "#part=c&view=board"]);
  });

  test("a part opens nothing and leaves the stages of its tasks; a scenario changes nothing", () => {
    expect([opened(open("#part=a&view=board")), pale(open("#part=a&view=board"))]).toEqual([[], ["talks", "p", "g", "seeds"]]);
    expect([opened(open("#scenario=go&view=board")), pale(open("#scenario=go&view=board"))]).toEqual([[], []]);
    const v = open("#task=pump");
    go(v, "board");
    expect(opened(v)).toEqual(["p"]);
  });

  test("the pressed row stays where it is in the window, when it opens, closes and when another closes", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open("#view=board", size);
      const top = (id: string) => head(v, id).getBoundingClientRect().top;
      if (size === WIDE) v.one(".board").scrollTop = 150;
      else v.scroll.y = 150;
      for (const id of ["r2", "talks", "r2", "r1", "seeds", "seeds"]) {
        const before = top(id);
        head(v, id).click();
        expect([top(id), v.doc.scrolls], id).toEqual([before, []]);
      }
    }
  });
});

describe("the address of a stage", () => {
  test.each<[string, string, string[], string[], string[]]>([
    // [address, view, what is open: first, after #part=c on the map, and on the board]
    ["#stage=talks", "map", ["talks"], ["talks"], ["talks"]],
    ["#stage=talks&view=board", "board", ["talks"], ["talks"], ["talks"]],
    ["#task=rota&view=board", "board", ["r1", "r2"], ["r1", "r2"], ["r1", "r2"]],
    ["#task=rota&stage=talks&view=board", "board", ["r1", "r2"], ["r1", "r2"], ["r1", "r2"]],
    // A linked stage has no address of its own.
    ["#stage=r1&view=board", "board", [], [], []],
    ["#stage=nope&view=board", "board", [], [], []],
    ["#part=nope&stage=talks&view=board", "board", [], [], []],
  ])("%s", (hash, want, first, fromMap, fromBoard) => {
    const v = open(hash);
    expect([view(v), opened(v), v.location.hash]).toEqual([want, first, hash]);
    for (const [start, then] of [["#part=c", fromMap], ["#part=c&view=board", fromBoard]] as const) {
      const w = open(start);
      w.navigate(hash);
      expect([view(w), opened(w), w.location.hash]).toEqual([want, then, hash]);
      // What is not known leaves the choice.
      if (!then.length) expect(w.state().pressed).toEqual(["part c"]);
    }
  });
  test("a linked or unknown stage without a view changes nothing", () => {
    for (const hash of ["#stage=r1", "#stage=nope"]) {
      const v = open("#stage=talks&view=board");
      v.navigate(hash);
      expect([view(v), opened(v)]).toEqual(["board", ["talks"]]);
      expect(view(open(hash))).toBe("map");
    }
  });
});

describe("what the board shows when it opens", () => {
  const seen = (v: Viewer) => [...new Set(v.doc.scrolls.splice(0).filter((s) => s.stage).map((s) => s.stage))];

  test("the row of what is chosen, the first time and when the choice is a new one", () => {
    expect(seen(open("#task=rota&view=board"))).toEqual(["r1"]);
    expect(seen(open("#view=board"))).toEqual([]);
    const v = open("#stage=talks&view=board");
    expect(seen(v)).toEqual(["talks"]);
    go(v, "map");
    go(v, "board");
    expect(seen(v)).toEqual([]);
    go(v, "map");
    v.click('main [data-task="rota"], aside [data-task="pump"]');
    go(v, "board");
    expect(seen(v)).toHaveLength(1);
    v.navigate("#stage=seeds&view=board");
    expect(seen(v)).toEqual(["seeds"]);
    for (const s of v.doc.scrolls) expect(s.options).toEqual({ block: "nearest" });
    // A change of size keeps the place.
    v.one(".board").scrollTop = 30;
    v.resize(1500, 900);
    v.wait(150);
    expect([seen(v), v.one(".board").scrollTop, opened(v)]).toEqual([[], 30, ["seeds"]]);
  });
});

describe("the focus on the board", () => {
  test("goes to the row when what had it is folded away", () => {
    for (const end of [(v: Viewer) => v.press("Escape"), (v: Viewer) => v.navigate("#stage=talks&view=board")]) {
      const v = open("#task=rota&view=board");
      v.one('.board [data-view="map"]').focus();
      end(v);
      expect(v.doc.activeElement).toBe(head(v, "r1"));
    }
  });

  test("stays on a row, also when the page is drawn again", () => {
    const v = open("#view=board");
    head(v, "r2").click();
    expect(v.doc.activeElement).toBe(head(v, "r2"));
    v.resize(700, 900);
    v.wait(150);
    expect([v.doc.activeElement === head(v, "r2"), opened(v)]).toEqual([true, ["r1", "r2"]]);
    v.one('.board [data-view="map"]').focus();
    v.resize(800, 900);
    v.wait(150);
    expect(v.doc.activeElement).toBe(v.one('.board [data-view="map"]'));
  });

  test("the list beside the map starts at its top, where the pane is, after a choice on the board", () => {
    const v = open("#task=pump");
    v.one("aside").scrollTop = 340;
    go(v, "board");
    go(v, "map");
    expect(v.one("aside").scrollTop).toBe(340);
    go(v, "board");
    head(v, "r1").click();
    go(v, "map");
    expect(v.one("aside").scrollTop).toBe(0);
  });

  test("the list stays where it was when only the size of the window changed on the board", () => {
    const v = open("#task=pump");
    v.one("aside").scrollTop = 140;
    go(v, "board");
    v.resize(1600, 900);
    v.wait(150);
    go(v, "map");
    expect(v.one("aside").scrollTop).toBe(140);
    // A choice before the change of size is still new to the map.
    go(v, "board");
    head(v, "r1").click();
    v.resize(1500, 900);
    v.wait(150);
    go(v, "map");
    expect(v.one("aside").scrollTop).toBe(0);
  });

  test("the board stays where it was when only the size of the window changed on the map", () => {
    const v = open("#task=pump&view=board", { width: 700, height: 900 });
    go(v, "map");
    v.resize(720, 900);
    v.wait(150);
    v.doc.scrolls.length = 0;
    go(v, "board");
    expect(v.doc.scrolls).toEqual([]);
  });

  test("on the map Esc and Close still give it to what was chosen there", () => {
    const v = open();
    v.click('aside .row[data-task="pump"]');
    v.click('[data-role="close"]');
    expect([v.doc.activeElement!.getAttribute("data-task"), v.doc.activeElement!.shown]).toEqual(["pump", true]);
    v.click('[data-part="c"]');
    v.click('[data-go-task="pump"]');
    expect([v.doc.activeElement!.getAttribute("data-task"), v.doc.activeElement!.shown]).toEqual(["pump", true]);
  });
});

describe("the stages in the info pane", () => {
  const listed = (v: Viewer) => {
    const li = v.all(".info [data-open]").map((b) => b.parentNode!);
    return li.map((e) => e.textContent);
  };
  test("of a task and of a part: first those that are not finished, with what is left", () => {
    expect(listed(open("#task=rota"))).toEqual(["Rota one 4 of 6 left, 1 blocked, 2 waiting", "Rota two done"]);
    expect(listed(open("#part=a"))).toEqual(["Rota one 4 of 6 left, 1 blocked, 2 waiting", "Rota two done", "Old done"]);
    expect(listed(open("#task=pump"))).toEqual(["Pump No items yet"]);
    expect(listed(open("#task=guide"))).toEqual(["g 1 of 1 left"]);
    const v = open("#task=rota");
    expect(v.texts(".info h4").at(-1)).toBe("Stages");
    const none = open("#task=pump", WIDE, withStages([{ id: "s", name: "S", items: [] }]));
    expect(none.texts(".info h4")).not.toContain("Stages");
    expect(open("#scenario=go").all(".info [data-open]")).toEqual([]);
    const order = withStages([{ id: "x", name: "X", task: "pump", items: items("x", "done") }, { id: "y", name: "Y", task: "pump", items: items("y", "todo") }, { id: "z", name: "Z", task: "pump", items: [] }]);
    expect(listed(open("#task=pump", WIDE, order))).toEqual(["Y 1 of 1 left", "Z No items yet", "X done"]);
  });

  test("a click opens the board at that stage with its task chosen, and Map brings the focus back", () => {
    for (const [hash, id, task] of [["#part=a", "r2", "rota"], ["#task=rota", "r2", "rota"], ["#part=c", "p", "pump"]] as const) {
      for (const size of [WIDE, NARROW, TINY]) {
        const v = open(hash, size);
        v.doc.scrolls.length = 0;
        v.click(`[data-open="${id}"]`);
        expect([view(v), v.location.hash, opened(v).includes(id)]).toEqual(["board", `#task=${task}&view=board`, true]);
        expect([...new Set(v.doc.scrolls.map((s) => s.stage))]).toEqual([id]);
        expect(v.doc.activeElement!.shown).toBe(true);
        go(v, "map");
        expect(v.state().pressed).toEqual([`task ${task}`]);
      }
    }
  });
});
