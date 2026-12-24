// What the page draws: the boxes of the parts and the plates of the zones,
// the texts in them, the colours of the four states, the lines over and
// under the map, and when it is drawn again.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { describe, expect, test } from "vitest";
import { forEsbuild } from "../scripts/map-text.mjs";
import { run } from "../src/cli.js";
import { lines, makeRepo, tempDir } from "./helpers.js";
import { madeUpPlan, pageOfData, type Made, type MadePart, type MadeTask } from "./plans.js";
import { clashes, inherited, openViewer, rulesOf, shownIn, won, type El, type Viewer } from "./viewer-dom.js";

const at = (width: number, height = 900) => ({ width, height });
const open = (made: Made, size = at(1440), hash = "") => openViewer(pageOfData(made), hash, new Map(), size);
const part = (id: string, more: Partial<MadePart> = {}): MadePart => ({ id, name: id, lines: 500, files: 3, zone: "core", ...more });
const task = (id: string, status: MadeTask["status"], parts: string[], more: Partial<MadeTask> = {}): MadeTask => ({ id, name: `Task ${id}`, status, parts, ...more });
const textOf = (v: Viewer, id: string, selector: string) => v.card(id).querySelectorAll(selector).map((e) => e.textContent);

describe("a plan without tasks", () => {
  test("boxes, plates, counts and title", () => {
    const v = open({
      name: "mall",
      about: "A small shop. {cart} uses {pay}.",
      parts: [part("cart", { name: "Cart", zone: "store", lines: 1005, files: 2 }), part("pay", { name: "", zone: "store", lines: 1, files: 1 }), part("admin", { name: "Admin", zone: undefined, lines: 60 })],
      orphans: 1,
      unwatched: 12,
    });
    expect(v.doc.title).toBe("mall");
    expect([v.texts("h1"), v.texts(".goal")]).toEqual([["mall"], ["A small shop."]]);
    expect(v.texts('[data-role="summary"] > span')).toEqual(["3 parts", "1 zone", "1,066 lines", "6 files"]);
    expect(v.texts('[data-role="counts"] > span')).toEqual(["1 orphan file: no part owns it", "12 unwatched files: code outside the watch set"]);
    // One plate, for the zone with a name, and the name and lines on it.
    expect(v.all("rect[data-zone]").map((e) => [e.getAttribute("data-zone"), e.getAttribute("data-colour")])).toEqual([["store", "1"]]);
    expect(v.all(".zone-name").map((e) => e.children.map((c) => c.textContent))).toEqual([["store", "1,006 lines"]]);
    expect(["cart", "pay", "admin"].map((id) => [textOf(v, id, ".name")[0], textOf(v, id, ".counts")[0]])).toEqual([["Cart", "1,005 lines, 2 files"], ["pay", "1 line, 1 file"], ["Admin", "60 lines, 3 files"]]);
    expect(v.card("cart").getAttribute("aria-label")).toBe("Cart. 1,005 lines, 2 files");
    expect(v.all('[data-state], [data-number], [data-role="check"], [data-task]')).toEqual([]);
    // With no line to write there is none.
    expect(open({ parts: [part("a")] }).all('[data-role="counts"]')).toEqual([]);
  });

  test("the zones take four colours in the order of the map, then the first again; a step leaves them", () => {
    const zones = ["", "z1", "z2", "z3", "z4", "z5"];
    const made: Made = {
      parts: zones.map((zone, i) => part(`p${i}`, { zone, lines: 6000 - i * 1000 })),
      scenarios: [{ id: "s", name: "S", steps: [{ at: "p1", does: "" }] }],
    };
    const want = [["z1", "1"], ["z2", "2"], ["z3", "3"], ["z4", "4"], ["z5", "1"]];
    const file = pageOfData(made);
    const rules = rulesOf(readFileSync(file, "utf8"));
    for (const hash of ["", "#scenario=s"]) {
      const plates = openViewer(file, hash).all("rect[data-zone]");
      expect(plates.map((e) => [e.getAttribute("data-zone"), e.getAttribute("data-colour")])).toEqual(want);
      expect(plates.map((e) => won(rules, e, "fill"))).toEqual(want.map(([, c]) => `var(--cp-pale-${c})`));
    }
    // With tasks every plate has the one colour of a panel.
    const tasked = open({ ...made, tasks: [task("t", "todo", ["p1"])] }).all("rect[data-zone]");
    expect(tasked.map((e) => [e.hasAttribute("data-colour"), won(rules, e, "fill")])).toEqual(want.map(() => [false, "var(--cp-panel)"]));
  });

  test("a plan with no parts says so and lays nothing out", () => {
    for (const tasks of [[], [task("t", "doing", [])]]) {
      const v = open({ name: "empty", parts: [], tasks, scenarios: [{ id: "s", name: "S", steps: [] }] });
      expect(v.one('[data-role="map"]').textContent).toBe("This plan has no parts.");
      v.click('[data-scenario="s"]');
      expect(v.state().pressed).toEqual(["scenario s"]);
    }
  });
});

describe("the texts of a box", () => {
  const nameOf = (made: Made, id: string, size = at(1440)) => {
    const v = open(made, size);
    return { lines: textOf(v, id, ".name > span"), start: textOf(v, id, ".name > i"), title: v.card(id).getAttribute("title") };
  };
  const narrow = (name: string): Made => ({ parts: [part("a", { name }), ...Array.from({ length: 8 }, (_, i) => part(`b${i}`, { name: `B${i}` }))] });

  test("where a name breaks: after a space, -, ., / and _, and inside a word only when it must", () => {
    const seen = (name: string) => nameOf(narrow(name), "a", at(320)).lines;
    expect(seen("order history service")).toEqual(["order history", "service"]);
    expect(seen("payment-gateway-adapter")).toEqual(["payment-", "gateway-adapter"]);
    for (const c of [".", "/", "_"]) expect(seen(`payment${c}gateway${c}adapter`).every((l, i, all) => i === all.length - 1 || l.endsWith(c))).toBe(true);
    const long = "x".repeat(60);
    const cut = nameOf(narrow(long), "a", at(320));
    expect(cut.lines.length).toBeGreaterThan(1);
    expect(cut.lines.at(-1)!.endsWith("…") ? cut.title : cut.lines.join("")).toBe(long);
  });

  test("a name on two lines is above the counts, and the name is in bold and the counts not", () => {
    const file = pageOfData(narrow("order history service"));
    const v = openViewer(file, "", new Map(), at(320));
    const [first, second, counts] = shownIn(v.card("a"));
    expect([first!.what, second!.what]).toEqual(["name order history", "name service"]);
    expect(first!.y + first!.h).toBeLessThanOrEqual(second!.y + 0.01);
    expect(second!.y + second!.h).toBeLessThanOrEqual(counts!.y);
    const rules = rulesOf(readFileSync(file, "utf8"));
    const weight = (selector: string) => inherited(rules, v.card("a").querySelector(selector), "font-weight");
    expect([weight(".name"), weight(".counts")]).toEqual(["700", undefined]);
  });

  test("the start that all names of a zone share is on a line of its own", () => {
    const named = (names: string[]): Made => ({ parts: names.map((name, i) => part(`p${i}`, { name })) });
    expect(nameOf(named(["stream-in", "stream-out", "stream-log"]), "p1")).toEqual({ lines: ["out"], start: ["stream-"], title: null });
    // Two names, a short start, or one name that starts in another way.
    for (const names of [["stream-in", "stream-out"], ["set-in", "set-out", "set-log"], ["stream-in", "stream-out", "log"]]) expect(nameOf(named(names), "p1").start).toEqual([]);
  });

  test("the counts get shorter with the box, and a planned part says planned", () => {
    const made: Made = { parts: [part("a", { lines: 12616, files: 82 }), part("p", { planned: true, files: 4 }), ...Array.from({ length: 58 }, (_, i) => part(`b${i}`, { lines: 12616, files: 82 }))] };
    const counts = new Set<string>();
    for (const size of [at(1440), at(700), at(320)]) for (const c of open(made, size).all(".card")) counts.add(c.querySelector(".counts")!.textContent);
    expect([...counts].sort()).toEqual(expect.arrayContaining(["12,616 lines", "12,616 lines, 82 files", "planned"]));
    for (const text of counts) expect(["12,616", "12,616 lines", "12,616 lines, 82 files", "planned"]).toContain(text);
  });

  test("a description of whole sentences: about, then who uses the part, then what it uses", () => {
    const made: Made = {
      externals: [{ id: "db", name: "Database" }],
      parts: [
        part("a", { name: "Alpha", about: "Reads {b}. Writes a file, e.g. v1.2 of it.", uses: ["b", "b", "a", "db"] }),
        part("b", { name: "Beta" }),
        part("c", { name: "Gamma", uses: ["a", "b", "d", "db"] }),
        part("d", { name: "Delta", uses: ["a", "b"] }),
      ],
    };
    const about = (id: string) => textOf(open(made), id, ".about > span").join(" ");
    expect(about("a")).toBe("Reads Beta. Writes a file, e.g. v1.2 of it. Used by Gamma and Delta. Uses Beta and Database.");
    expect(about("b")).toBe("Used by Alpha, Gamma and Delta.");
    expect(about("c")).toBe("Uses 4 parts and externals.");
  });

  // Boxes of the known maps of map-cases.json, with tasks on them.
  type Known = [string, number, number, boolean, number, [string, number, string[]][], [string, string, number, boolean, number][]];
  const KNOWN = JSON.parse(readFileSync(join(import.meta.dirname, "map-cases.json"), "utf8")) as Known[];
  const known = ([, , , , count, zones, parts]: Known): Made => ({
    parts: parts.map(([id, name, lines, planned]) => ({ id, name, lines, planned, files: 1 + (lines % 40), zone: zones.find((z) => z[2].includes(id))![0], about: "Keeps what it reads. Gives it to others." })),
    tasks: Array.from({ length: count }, (_, i) => task(`t${i}`, (["doing", "todo", "done"] as const)[i % 3]!, parts.filter((p) => p[4] > i).map((p) => p[0]), { name: `Write the ${i} report again` })),
  });
  const KOREAN = "가".repeat(30);
  const FRAGILE: [string, Made][] = [
    ["no zone has a name", { parts: Array.from({ length: 12 }, (_, i) => part(`p${i}`, { zone: undefined, lines: i * 300 })) }],
    ["names with no place to break", { parts: ["x".repeat(45), KOREAN, "Io", "W".repeat(45), KOREAN].map((name, i) => part(`p${i}`, { name, lines: 10 ** i })), tasks: [task("t", "doing", ["p0", "p1", "p2"]), task("u", "todo", ["p0"])] }],
    ["a task name of 211 letters", { parts: ["a", "b", "c"].map((id) => part(id)), tasks: [task("t", "doing", ["a"], { name: "y".repeat(211) }), task("u", "todo", ["b"], { name: "long name ".repeat(21) })] }],
    ["15 tasks on one part", { parts: ["a", "b", "c", "d"].map((id) => part(id)), tasks: Array.from({ length: 15 }, (_, i) => task(`t${i}`, i % 2 ? "todo" : "doing", ["a"])) }],
    ["a zone name longer than the map", { parts: ["a", "b"].map((id) => part(id, { zone: "zone ".repeat(60) })) }],
  ];
  const inBoxes = (made: Made, sizes: { width: number; height: number }[]) => {
    const file = pageOfData(made);
    return sizes.flatMap((size) => openViewer(file, "", new Map(), size).all(".card").flatMap((c) => clashes(c).map((what) => `${size.width}: ${c.getAttribute("data-part")}: ${what}`)));
  };
  const SIZES = [at(1440), at(1366, 700), at(700), at(320, 700)];

  test("stay in the box and off each other in the known maps", () => {
    for (const c of KNOWN) expect(inBoxes(known(c), SIZES), c[0]).toEqual([]);
  });
  test("a description stays off the check of a done part, whatever the size of the box", () => {
    for (let n = 2; n <= 14; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const made: Made = { parts: ids.map((id) => part(id, { about: "Reads it. ".repeat(60) })), tasks: [task("t", "done", ids)] };
      expect(inBoxes(made, [at(1440), at(1366, 700), at(700)]), `${n} parts`).toEqual([]);
    }
  });
  test.each(FRAGILE)("stay in the box and off each other: %s", (_, made) => {
    expect(inBoxes(made, SIZES)).toEqual([]);
  });

  test("two tasks have a cell each, side by side, with the number of each in its own", () => {
    const v = open({ parts: [part("a"), part("b")], tasks: [task("x", "todo", ["a"]), task("y", "doing", ["a", "b"]), task("z", "done", ["a"])] });
    expect(v.card("a").querySelectorAll("[data-number]").map((e) => [e.getAttribute("data-number"), e.getAttribute("data-for"), e.getAttribute("data-colour")])).toEqual([["1", "y", "2"], ["2", "x", "1"]]);
    expect(textOf(v, "a", ".word")).toEqual(["now", "next"]);
    expect(v.card("a").getAttribute("aria-label")).toBe("a. now. Task 1, Task y. Task 2, Task x. 500 lines, 3 files");
    const cells = v.all('rect.o[data-of="a"][data-by]').map((e) => ["x", "width"].map((k) => Number(e.getAttribute(k))) as [number, number]);
    expect(cells).toHaveLength(2);
    expect(cells[0]![0] + cells[0]![1]).toBeLessThan(cells[1]![0]);
    // One task: its name is beside its number.
    expect(textOf(v, "b", ".title")).toEqual(["nowTask y"]);
  });
});

describe("made-up plans drawn", () => {
  // Every text in its box; every part, plate, number and check once.
  test.each(Array.from({ length: 60 }, (_, i) => i + 1))("seed %i", (seed) => {
    const made = madeUpPlan(seed);
    const file = pageOfData(made);
    const size = [at(1440), at(700), at(320, 700)][seed % 3]!;
    const v = openViewer(file, "", new Map(), size);
    expect(v.all(".card").flatMap((c) => clashes(c).map((what) => `${c.getAttribute("data-part")}: ${what}`))).toEqual([]);
    const places = Object.entries(v.places());
    expect(places.map(([id]) => id).sort()).toEqual(made.parts.map((p) => p.id).sort());
    places.forEach(([a, [x, y, w, h]], i) => {
      for (const [b, [X, Y, W, H]] of places.slice(i + 1)) expect(x + w + 9 <= X || X + W + 9 <= x || y + h + 9 <= Y || Y + H + 9 <= y, `${a} ${b}`).toBe(true);
    });
    const tasks = made.tasks!;
    for (const p of made.parts) {
      const mine = tasks.filter((t) => t.parts.includes(p.id));
      const numbers = v.card(p.id).querySelectorAll("[data-number]").map((e) => e.getAttribute("data-for")!);
      expect(numbers.sort(), p.id).toEqual(mine.filter((t) => t.status !== "done").map((t) => t.id).sort());
      expect(v.card(p.id).querySelectorAll('[data-role="check"]'), p.id).toHaveLength(mine.length > 0 && numbers.length === 0 ? 1 : 0);
    }
    // Everything can be chosen, and nothing is laid out again for it.
    const measured = v.doc.measured;
    for (const button of [...v.all("[data-part]"), ...v.all("[data-task]"), ...v.all("[data-scenario]")]) button.click();
    expect(v.doc.measured).toBe(measured);
    expect(Object.entries(v.places())).toEqual(places);
  });
});

// Many tasks on small parts, so that boxes are raised for their numbers.
describe("the status of the tasks moves no part", () => {
  const STATES = ["doing", "todo", "done"] as const;
  test.each([[1, 320], [2, 320], [3, 700], [4, 700], [5, 1440]])("plan %i, %i wide", (seed, width) => {
    const parts = Array.from({ length: 10 + seed }, (_, i) => part(`p${i}`, { zone: `zone ${i % 3}`, lines: (i * 997 * seed) % 5000 }));
    const plan = (status: (i: number) => MadeTask["status"], none = false): Made => ({
      parts,
      tasks: Array.from({ length: 16 }, (_, i) => task(`t${i}`, status(i), none ? [] : parts.filter((_, k) => (k * 7 + i) % 5 < 3).map((p) => p.id))),
    });
    const drawn = (made: Made) => {
      const v = open(made, at(width, 700));
      return { at: v.places(), high: v.one('[data-role="map"]').style.height };
    };
    const want = drawn(plan(() => "todo"));
    expect(want.high).not.toBe(drawn(plan(() => "todo", true)).high);
    for (const n of [1, 2, 3, 5, 8, 16]) expect(drawn(plan((i) => (i < n ? "doing" : "todo"))), `${n} doing`).toEqual(want);
    expect(drawn(plan(() => "done")), "all done").toEqual(want);
    expect(drawn(plan((i) => STATES[(i * seed) % 3]!)), "mixed").toEqual(want);
  });
});

describe("the four states", () => {
  const made: Made = {
    parts: [part("n"), part("x"), part("d"), part("o"), part("m"), part("pn", { planned: true }), part("po", { planned: true }), part("px", { planned: true })],
    tasks: [task("one", "doing", ["n", "m", "pn"]), task("two", "todo", ["x", "m", "px"]), task("three", "done", ["d", "n"])],
  };
  const file = pageOfData(made);
  const rules = rulesOf(readFileSync(file, "utf8"));
  const v = openViewer(file);
  const opened = (hash: string) => openViewer(pageOfData(made), hash);
  const fills = (view: Viewer, id: string) => view.all(`rect[data-of="${id}"]`).filter((e) => !e.getAttribute("class")!.startsWith("dash")).map((e) => won(rules, e, "fill"));
  const token = (k: string) => `var(--cp-${k})`;

  test("now is filled with the colour of the task, next is pale with a line, done is grey with a check, outside has a line alone", () => {
    expect(v.all(".card").map((e) => [e.getAttribute("data-part"), e.getAttribute("data-state")]).sort()).toEqual([["d", "done"], ["m", "now"], ["n", "now"], ["o", "outside"], ["pn", "now"], ["po", "outside"], ["px", "next"], ["x", "next"]]);
    // The line, then the area inside it.
    expect(fills(v, "n")).toEqual([token("task-1"), token("task-1")]);
    expect(fills(v, "x")).toEqual([token("task-2"), token("pale-2")]);
    expect(fills(v, "d")).toEqual([token("done"), token("done")]);
    expect(fills(v, "o")).toEqual([token("line"), token("panel")]);
    // Several tasks: the band with the name, then a cell for each.
    expect(fills(v, "m")).toEqual([token("ink"), token("ink"), token("task-1"), token("task-1"), token("task-2"), token("pale-2")]);
    expect(v.all('[data-role="check"]').map((e) => e.closest("button")!.getAttribute("data-part"))).toEqual(["d"]);
    const dashes = v.all(".dash").map((e) => [e.getAttribute("data-of"), won(rules, e, "fill"), won(rules, e, "stroke")]);
    expect(dashes.sort()).toEqual([["pn", "none", token("on-task")], ["po", "none", token("dim")], ["px", "none", token("task-2")]]);
    expect(fills(v, "px")).toEqual([token("pale-2"), token("pale-2")]);
  });

  test("the letters and the strokes of the numbers have the colour that goes with the area", () => {
    const colour = (id: string, selector: string) => inherited(rules, v.card(id).querySelector(selector), "color");
    expect([colour("n", ".name"), colour("x", ".name"), colour("d", ".name"), colour("o", ".counts"), colour("m", ".name")]).toEqual(["on-task", "ink", "dim", "dim", "panel"].map(token));
    const strokes = (id: string) => v.card(id).querySelectorAll("path").map((e) => inherited(rules, e, "stroke"));
    expect(strokes("n")).toEqual([token("on-task")]);
    expect(strokes("x")).toEqual([token("task-2"), token("pale-2")]);
    expect(strokes("d")).toEqual([token("dim")]);
  });

  test("with something chosen the others lose their colour and keep number and check", () => {
    const w = opened("#task=two");
    expect([fills(w, "n"), fills(w, "d")]).toEqual([[token("line"), token("panel")], [token("line"), token("panel")]]);
    expect(fills(w, "x")).toEqual([token("task-2"), token("pale-2")]);
    // Only the cell of the task keeps its colour.
    expect(fills(w, "m").slice(2)).toEqual([token("line"), token("panel"), token("task-2"), token("pale-2")]);
    expect(inherited(rules, w.card("n").querySelector(".name"), "color")).toBe(token("dim"));
    expect(w.card("n").querySelectorAll("path").map((e) => inherited(rules, e, "stroke"))).toEqual([token("line")]);
    expect(w.all('[data-role="check"], [data-number]')).toHaveLength(v.all('[data-role="check"], [data-number]').length);
    // A done task keeps the whole box of each of its parts.
    const done = opened("#task=three");
    expect(fills(done, "px")).toEqual([token("line"), token("panel")]);
    expect([fills(done, "n"), fills(done, "d"), fills(done, "x")]).toEqual([[token("task-1"), token("task-1")], [token("done"), token("done")], [token("line"), token("panel")]]);
  });

  test("the summary has the counts and a sample of each state", () => {
    expect(v.texts('[data-role="summary"] > span')).toEqual(["1 doing1 to do1 done3 tasks", "6 of 8 parts in the plan", "3 now2 next1 done2 outside"]);
    expect(v.all(".sample").map((e) => e.children.map((c) => inherited(rules, c, c.name === "path" ? "stroke" : "fill")))).toEqual([
      [token("ink")], [token("ink"), token("panel")], [token("done"), token("dim")], [token("line"), token("panel")],
    ]);
  });
});

describe("over and under the map", () => {
  const doing = (n: number, where: string[] = ["a"]) => Array.from({ length: n }, (_, i) => task(`d${i}`, "doing", where));
  const parts = [part("a"), part("b")];

  test("the headline has a height that comes from the window and the number of tasks", () => {
    const high = (width: number, tasks: number) => open({ parts, tasks: Array.from({ length: tasks }, (_, i) => task(`t${i}`, "todo", ["a"])) }, at(width)).one('[data-role="headline"]').getAttribute("style");
    expect([high(1440, 1), high(1366, 12)]).toEqual(["height:70px", "height:70px"]);
    expect([high(700, 1), high(700, 6), high(700, 9)]).toEqual(["height:156px", "height:178px", "height:215px"]);
    expect([high(320, 1), high(320, 2), high(320, 3), high(320, 9)]).toEqual(["height:156px", "height:169px", "height:206px", "height:243px"]);
  });

  test("the tasks that the headline does not hold are first in the list", () => {
    const v = open({ parts, tasks: [...doing(10), task("n", "todo", [])] });
    expect(v.all('[data-role="headline"] [data-task]')).toHaveLength(8);
    expect(v.one('[data-role="headline"]').textContent).toMatch(/^10 doing/);
    expect(v.texts("aside h3")).toEqual(["2 more doing", "1 to do"]);
    // Two or more are counted in the headline, not again in the summary.
    expect(v.texts('[data-role="summary"] > span')[0]).toBe("1 to do0 done11 tasks");
    expect(open({ parts, tasks: doing(5) }, at(320)).all('[data-role="headline"] [data-task]')).toHaveLength(4);
  });

  test("open tasks without a part are under the map by number, some of them", () => {
    const tasks = [...doing(1), ...Array.from({ length: 10 }, (_, i) => task(`h${i}`, "todo", [])), task("gone", "done", [])];
    const line = (width: number) => {
      const v = open({ parts, tasks, orphans: 2 }, at(width));
      return { text: v.texts('[data-role="counts"] > span'), ids: v.all('[data-role="counts"] [data-task]').map((e) => [e.getAttribute("data-task"), e.getAttribute("title")]) };
    };
    const wide = line(1440);
    expect(wide.text).toEqual(["1,000 lines, 6 files", "2 orphan files: no part owns them", "Not on the mapand 6 more"]);
    expect(wide.ids).toEqual(["h0", "h1", "h2", "h3"].map((id) => [id, `Task ${id}`]));
    expect(line(700).ids).toHaveLength(8);
    expect(line(700).text.at(-1)).toBe("Not on the mapand 2 more");
  });
});

describe("drawing again", () => {
  const made: Made = {
    parts: Array.from({ length: 6 }, (_, i) => part(`p${i}`, { uses: ["p0"] })),
    tasks: [task("t", "doing", ["p1"]), task("u", "done", ["p2"])],
    scenarios: [{ id: "s", name: "S", steps: [{ at: "p1", does: "" }, { at: "p2", does: "" }] }],
  };

  test("once, 150 ms after the last change of size", () => {
    const v = open(made);
    const [before, first] = [v.places(), v.app.children[0]];
    for (const width of [1300, 1000, 800, 700]) {
      v.resize(width, 900);
      v.wait(100);
      expect(v.app.children[0]).toBe(first);
    }
    v.wait(50);
    const drawn = v.app.children[0];
    expect(drawn).not.toBe(first);
    expect(v.places()).toEqual(open(made, at(700)).places());
    expect(v.places()).not.toEqual(before);
    v.wait(1000);
    expect(v.app.children[0]).toBe(drawn);
    // Dragged out and back: the same size draws nothing.
    v.resize(900, 900);
    v.resize(700, 900);
    v.wait(150);
    expect(v.app.children[0]).toBe(drawn);
  });

  test("a narrow window whose height alone changes is not drawn again; a wide one is", () => {
    for (const [width, again] of [[700, false], [1440, true]] as const) {
      const v = open(made, at(width));
      const first = v.app.children[0];
      v.resize(width, 700);
      v.wait(150);
      expect(v.app.children[0] !== first, String(width)).toBe(again);
    }
  });

  test("what was chosen, the step, the open lists and the focus stay; there is one theme button", () => {
    const v = open(made, at(1440), "#part=p0");
    v.one('details[data-list="done"]').setAttribute("open", "");
    v.card("p3").focus();
    v.resize(700, 900);
    v.wait(150);
    expect(v.state()).toMatchObject({ pressed: ["part p0"], hash: "#part=p0", active: ["p0", "p1", "p2", "p3", "p4", "p5"] });
    expect(v.one('details[data-list="done"]').hasAttribute("open")).toBe(true);
    expect(v.doc.activeElement).toBe(v.card("p3"));
    expect(v.all('[data-role="theme"]')).toHaveLength(1);
    v.theme().button.focus();
    v.navigate("#scenario=s&step=2");
    v.resize(1440, 900);
    v.wait(150);
    expect(v.state()).toMatchObject({ step: "2/2 p2: ", rings: ["step p2"] });
    expect(v.doc.activeElement).toBe(v.theme().button);
  });

  test("choosing and a fragment do not lay out again", () => {
    const v = open(made);
    const [measured, first] = [v.doc.measured, v.app.children[0]];
    v.click('[data-part="p0"]');
    v.click('.row[data-task="t"]');
    v.click('[data-scenario="s"]');
    v.press("ArrowRight");
    v.navigate("#task=u");
    v.navigate("");
    expect([v.doc.measured, v.app.children[0]]).toEqual([measured, first]);
  });
});

test("the page of the bundled codeplan.mjs is the page of the source, byte for byte, and shows the same", async () => {
  const tree = { "package.json": lines(1), "src/a/x.ts": lines(300), "src/b/y.ts": lines(20), "src/c/z.ts": lines(2000) };
  const plan = {
    format: 1, name: "shop", about: "One. Two.",
    parts: ["a", "b", "c"].map((id) => ({ id, name: `Part ${id}`, zone: id === "b" ? "back" : "front", about: "Keeps {a}.", paths: [`src/${id}/**`], uses: [{ to: "a" }] })),
    scenarios: [{ id: "s", name: "S", steps: [{ at: "a", does: "{b}" }] }],
    tasks: [{ id: "t", name: "T", status: "doing", parts: ["a", "b"] }, { id: "u", name: "U", status: "todo", parts: ["a"] }],
  };
  const file = join(tempDir(), "codeplan.mjs");
  await build({ entryPoints: [join(import.meta.dirname, "../src/cli.ts")], outfile: file, bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "warning", plugins: [forEsbuild] });
  const bundled = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as { run: typeof run };
  const shown = (update: typeof run) => {
    const repo = makeRepo({ ...tree, "docs/codeplan/plan.json": JSON.stringify(plan) });
    expect(update(["update"], repo)).toMatchObject({ code: 0, stderr: "" });
    const page = join(repo, "docs/codeplan/codeplan.html");
    const views = [at(1440), at(700), at(320)].map((size) => {
      const v = openViewer(page, "#scenario=s", new Map(), size);
      const all = (e: El): unknown => [e.name, [...e.attrs], e.style, e.own, e.children.map(all)];
      return JSON.stringify(all(v.app));
    });
    return { bytes: readFileSync(page, "utf8"), views };
  };
  expect(shown(bundled.run)).toEqual(shown(run));
});
