// What the page draws: the boxes of the parts and the zone areas,
// the texts in them, the colours of the four states, the lines over and
// under the map, and when it is drawn again.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { describe, expect, test } from "vitest";
import { forEsbuild } from "../scripts/map-text.mjs";
import { run } from "../src/cli.js";
import { mapTools } from "../src/map.js";
import { lines, makeRepo, tempDir } from "./helpers.js";
import { madeUpPlan, pageOfData, type Made, type MadePart, type MadeTask } from "./plans.js";
import { clashes, fakeWidth, inherited, openViewer, rulesOf, shownIn, styleOf, won, type El, type Viewer } from "./viewer-dom.js";

const at = (width: number, height = 900) => ({ width, height });
const open = (made: Made, size = at(1440), hash = "") => openViewer(pageOfData(made), hash, new Map(), size);
const part = (id: string, more: Partial<MadePart> = {}): MadePart => ({ id, name: id, lines: 500, files: 3, zone: "core", ...more });
const task = (id: string, status: MadeTask["status"], parts: string[], more: Partial<MadeTask> = {}): MadeTask => ({ id, name: `Task ${id}`, status, parts, ...more });
const textOf = (v: Viewer, id: string, selector: string) => v.card(id).querySelectorAll(selector).map((e) => e.textContent);

// Boxes of the known maps of map-cases.json, with tasks on them.
type Known = [string, number, number, boolean, number, [string, number, string[]][], [string, string, number, boolean, number][]];
const KNOWN = JSON.parse(readFileSync(join(import.meta.dirname, "map-cases.json"), "utf8")) as Known[];
const known = ([, , , , count, zones, parts]: Known): Made => ({
  parts: parts.map(([id, name, lines, planned]) => ({ id, name, lines, planned, files: 1 + (lines % 40), zone: zones.find((z) => z[2].includes(id))![0], about: "Keeps what it reads. Gives it to others." })),
  tasks: Array.from({ length: count }, (_, i) => task(`t${i}`, (["doing", "todo", "done"] as const)[i % 3]!, parts.filter((p) => p[4] > i).map((p) => p[0]), { name: `Write the ${i} report again` })),
});

describe("a plan without tasks", () => {
  test("boxes, zone areas, counts and title", () => {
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
    // One zone area, for the zone with a name, and the name and lines on it.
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
      const zoneAreas = openViewer(file, hash).all("rect[data-zone]");
      expect(zoneAreas.map((e) => [e.getAttribute("data-zone"), e.getAttribute("data-colour")])).toEqual(want);
      expect(zoneAreas.map((e) => won(rules, e, "fill"))).toEqual(want.map(([, c]) => `var(--cp-pale-${c})`));
    }
    // With tasks every zone area has the one colour of a panel.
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
    expect(textOf(v, "b", ".title")).toEqual(["now Task y"]);
  });
});

// What is under the numbers of the steps: a text of a box, or the numbers of
// another box. A row of numbers starts or ends where its side says.
function stampsOver(v: Viewer): { stamp: string; text: string; other: boolean }[] {
  const cards = v.all(".card").map((card) => ({ card, id: card.getAttribute("data-part"), x: styleOf(card, "left"), y: styleOf(card, "top"), w: styleOf(card, "width"), shown: shownIn(card) }));
  const all = cards.flatMap((a) => {
    const steps = a.card.querySelector(".steps")!;
    return steps.children.flatMap((line, i) => {
      const own = line.children.map((e) => {
        const now = e.hasAttribute("aria-current");
        return { of: a, k: e.textContent, w: Math.max(now ? 26 : 22, v.doc.width(e.textContent, now ? 15 : 13, 700) + 10), h: now ? 24 : 22, x: 0, y: 0 };
      });
      const wide = own.reduce((s, q) => s + q.w + 3, -3);
      let x = a.x + (steps.getAttribute("style")!.startsWith("left") ? styleOf(steps, "left") : a.w - styleOf(steps, "right") - wide);
      for (const q of own) {
        q.x = x;
        q.y = a.y + styleOf(steps, "top") + 27 * i + (24 - q.h) / 2;
        x += q.w + 3;
      }
      return own;
    });
  });
  const over = (q: { x: number; y: number; w: number; h: number }, x: number, y: number, w: number, h: number) =>
    Math.min(q.x + q.w, x + w) - Math.max(q.x, x) > 0.1 && Math.min(q.y + q.h, y + h) - Math.max(q.y, y) > 0.1;
  return all.flatMap((q, i) => [
    ...cards.flatMap((b) => b.shown.filter((t) => over(q, b.x + t.x, b.y + t.y, t.w, t.h)).map((t) => ({ stamp: `${q.k} of ${q.of.id}`, text: `${b.id}: ${t.what}`, other: b !== q.of }))),
    ...all.slice(i + 1).filter((o) => over(q, o.x, o.y, o.w, o.h)).map((o) => ({ stamp: `${q.k} of ${q.of.id}`, text: `step ${o.k} of ${o.of.id}`, other: true })),
  ]);
}

test("the numbers of the steps are over no text of another box in the known maps, and stay from step to step", () => {
  for (const c of KNOWN) {
    const made = known(c);
    const ids = made.parts.map((p) => p.id);
    made.scenarios = [{ id: "s", name: "S", steps: Array.from({ length: Math.min(12, ids.length * 2) }, (_, i) => ({ at: ids[(i * 5) % ids.length]!, does: "" })) }];
    for (const size of [at(1440), at(700)]) {
      const v = open(made, size);
      let first: unknown;
      for (const k of [1, 2, made.scenarios[0]!.steps.length]) {
        v.navigate(`#scenario=s&step=${k}`);
        expect(stampsOver(v).filter((x) => x.other), `${c[0]}, ${size.width}, step ${k}`).toEqual([]);
        const places = v.all(".steps").map((e) => e.children.length > 0 && e.getAttribute("style"));
        first ??= places;
        expect(places).toEqual(first);
      }
    }
  }
}, 20000);

describe("made-up plans drawn", () => {
  // Every text in its box; every part, zone area, number and check once.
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
    // The numbers of the steps are over no text of another box.
    for (const s of made.scenarios!) for (let k = 1; k <= s.steps.length; k++) {
      v.navigate(`#scenario=${s.id}&step=${k}`);
      expect(stampsOver(v).filter((x) => x.other), `${s.id} ${k}`).toEqual([]);
    }
    v.navigate("");
    // Everything can be chosen, and nothing is laid out again for it.
    const [measured, first] = [v.doc.measured, v.app.children[0]];
    for (const button of [...v.all("[data-part]"), ...v.all("[data-task]"), ...v.all("[data-scenario]")]) button.click();
    expect(v.doc.measured).toBe(measured);
    expect(v.app.children[0]).toBe(first);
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

describe("names that do not fit", () => {
  test("a box whose name ends in … has the whole name in its title, and no other box has one", () => {
    const long = "x".repeat(600);
    const v = open({ parts: [part("long", { name: long, lines: 1 }), ...Array.from({ length: 11 }, (_, i) => part(`p${i}`, { name: `Order part ${i}` }))] }, at(700));
    expect(textOf(v, "long", ".name")[0]!.endsWith("…")).toBe(true);
    expect(v.all(".card").filter((e) => e.getAttribute("title") !== null).map((e) => [e.getAttribute("data-part"), e.getAttribute("title")])).toEqual([["long", long]]);
  });

  test("the name of a zone gets smaller letters, down to 11, and then ends in … with the whole name in its title", () => {
    const seen = (zone: string) => {
      const e = open({ parts: [part("a", { zone, lines: 40 }), part("b", { zone: "other", lines: 9000 })] }, at(320)).all(".zone-name").find((x) => x.textContent.startsWith(zone))!;
      return { size: styleOf(e, "font-size"), title: e.getAttribute("title") };
    };
    const [short, middle, long] = ["core", "orders and payments", "z".repeat(60)].map(seen);
    expect(short!.title).toBe(null);
    expect(middle!.title).toBe(null);
    expect(middle!.size).toBeLessThan(short!.size);
    expect(middle!.size).toBeGreaterThan(11);
    expect(long).toEqual({ size: 11, title: "z".repeat(60) });
  });
});

test("the numbers of tasks are 21 pixels high or more in a wide window and 18 in a narrow one", () => {
  const lowest = (width: number) => Math.min(...KNOWN.flatMap((c) => open(known(c), at(width)).all(".card [data-number]").map((e) => Number(e.getAttribute("height")))));
  expect(lowest(1440)).toBeGreaterThanOrEqual(21);
  expect(lowest(1366)).toBeGreaterThanOrEqual(21);
  expect(lowest(700)).toBeGreaterThanOrEqual(18);
  expect(lowest(320)).toBeGreaterThanOrEqual(18);
}, 20000);

test("the strokes of a number of any height have a width of 0 or more", () => {
  const made: Made = { parts: [part("a")], tasks: [task("t", "todo", ["a"]), task("d", "doing", ["a"]), ...Array.from({ length: 5 }, (_, i) => task(`h${i}`, "todo", []))] };
  for (const width of [1440, 700, 320]) {
    const strokes = open(made, at(width)).all(".num path").map((e) => Number(e.getAttribute("stroke-width")));
    expect(strokes.length).toBeGreaterThan(5);
    expect(Math.min(...strokes)).toBeGreaterThanOrEqual(0);
  }
});

test("the rings of what is chosen and of the present step are twice as thick as the others", () => {
  const made: Made = { parts: [part("a", { uses: ["b"] }), part("b"), part("c", { uses: ["a"] })], tasks: [task("t", "doing", ["b"])], scenarios: [{ id: "s", name: "S", steps: [{ at: "b", does: "" }] }] };
  const file = pageOfData(made);
  const rules = rulesOf(readFileSync(file, "utf8"));
  const rings = ["#part=a", "#task=t", "#scenario=s"].flatMap((hash) => openViewer(file, hash).all("[data-ring]").map((e) => [e.getAttribute("data-ring"), won(rules, e, "stroke-width"), won(rules, e, "stroke-dasharray")]));
  expect(rings).toEqual([["uses", "2.5", undefined], ["used-by", "2.5", "7 5"], ["chosen", "5", undefined], ["task", "2.5", undefined], ["step", "5", undefined]]);
});

test("more steps than fit the width of a box are in rows, over no text or step of another box", () => {
  const parts = Array.from({ length: 9 }, (_, i) => part(`p${i}`, { name: `Part ${i}` }));
  const steps = Array.from({ length: 24 }, (_, i) => ({ at: i % 2 ? `p${1 + (i % 8)}` : "p4", does: "" }));
  const v = open({ parts, scenarios: [{ id: "s", name: "S", steps }] }, at(320), "#scenario=s");
  let first: unknown;
  for (let k = 1; k <= 24; k++) {
    v.navigate(`#scenario=s&step=${k}`);
    expect(stampsOver(v).filter((x) => x.other)).toEqual([]);
    const rows = v.card("p4").querySelectorAll(".steps > span").map((e) => e.children.map((s) => s.textContent));
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.flat()).toEqual(steps.flatMap((s, i) => (s.at === "p4" ? [String(i + 1)] : [])));
    for (const row of rows) expect(row.reduce((w, n) => w + 3 + Math.max(26, fakeWidth(n, 15, 700) + 10), -3)).toBeLessThanOrEqual(styleOf(v.card("p4"), "width"));
    first ??= rows;
    expect(rows).toEqual(first);
  }
});

test("the text of the page has a space between what stands apart, and the names are whole", () => {
  const made: Made = {
    about: "A shop. It uses {x}.",
    parts: [part("a", { name: "Order-intake for the whole of the shop and for each of its many branches in town", about: "Keeps {b}. Asks it.", uses: ["b", "x"] }), part("b", { name: "Stock", zone: "back" }), part("c", { name: "Mail" })],
    externals: [{ id: "x", name: "Ledger" }],
    tasks: [task("t", "doing", ["a", "b"], { name: "Refund the orders", makes: ["x.ts"], missing: ["x.ts"] }), task("u", "todo", ["a"]), task("d", "done", ["c"]), task("h", "todo", [])],
    scenarios: [{ id: "s", name: "Buy", steps: [{ at: "a", does: "asks" }, { at: "x", does: "keeps" }] }],
    orphans: 1,
  };
  const lines = "name title about head".split(" ");
  for (const tasks of [made.tasks!, []]) for (const hash of ["", "#part=a", "#task=t", "#scenario=s"]) for (const width of [1440, 320]) {
    const v = open({ ...made, tasks }, at(width), hash);
    const together = v.app.all().filter((e) => !["b", "small"].includes(e.name) && !lines.some((c) => e.className.split(" ").includes(c) && e.name === "span")).flatMap((e) =>
      e.childNodes.slice(1).flatMap((next, i) => (e.childNodes[i]!.name !== "#text" && next.name !== "#text" && e.childNodes[i]!.textContent && next.textContent ? [`${e.childNodes[i]!.textContent}|${next.textContent}`] : [])),
    );
    expect(together, `${hash} ${width}`).toEqual([]);
    expect(["a", "b", "c"].map((id) => textOf(v, id, ".name")[0])).toEqual(["Order-intake for the whole of the shop and for each of its many branches in town", "Stock", "Mail"]);
    // The name is on more than one line, so its spaces come from the breaks.
    expect(v.card("a").querySelectorAll(".name > span").length).toBeGreaterThan(1);
    if (tasks.length) expect(v.texts('[data-role="headline"] [data-task] > span').at(-1)).toMatch(/^Refund the orders( in Order-intake for the whole of the shop and for each of its many branches in town, Stock)?$/);
  }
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
    expect(v.texts('[data-role="summary"] > span')).toEqual(["1 doing 1 to do 1 done 3 tasks", "6 of 8 parts in the plan", "3 now 2 next 1 done 2 outside"]);
    expect(v.all(".sample").map((e) => e.children.map((c) => inherited(rules, c, c.name === "path" ? "stroke" : "fill")))).toEqual([
      [token("ink")], [token("ink"), token("panel")], [token("done"), token("dim")], [token("line"), token("panel")],
    ]);
  });
});

test("200 tasks on a part, all done or all open, leave every box where it is", () => {
  const made = (status: MadeTask["status"]): Made => ({ parts: ["a", "b", "c", "d"].map((id) => part(id)), tasks: Array.from({ length: 200 }, (_, i) => task(`t${i}`, status, ["a"])) });
  for (const width of [1440, 320]) {
    const [done, todo] = (["done", "todo"] as const).map((status) => open(made(status), at(width)));
    expect(done!.places()).toEqual(todo!.places());
    expect([done!.all('[data-role="check"]').length, todo!.all(".card [data-number]").length]).toEqual([1, 200]);
  }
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

  test("open tasks without a part are under the map by number, some of them", () => {
    const tasks = [...doing(1), ...Array.from({ length: 10 }, (_, i) => task(`h${i}`, "todo", [])), task("gone", "done", [])];
    const line = (width: number) => {
      const v = open({ parts, tasks, orphans: 2 }, at(width));
      return { text: v.texts('[data-role="counts"] > span'), ids: v.all('[data-role="counts"] [data-task]').map((e) => [e.getAttribute("data-task"), e.getAttribute("title")]) };
    };
    const wide = line(1440);
    expect(wide.text).toEqual(["1,000 lines, 6 files", "2 orphan files: no part owns them", "Not on the map     and 6 more"]);
    expect(wide.ids).toEqual(["h0", "h1", "h2", "h3"].map((id) => [id, `Task ${id}`]));
    expect(line(700).ids).toHaveLength(8);
    expect(line(700).text.at(-1)).toBe("Not on the map         and 2 more");
  });
});

const RULES = rulesOf(readFileSync(pageOfData({ parts: [] }), "utf8"));
// The headline: what of it leaves its place, as sentences. Each line is as
// wide as the document measures it.
function headlineFaults(v: Viewer, width: number): string[] {
  const slot = v.one('[data-role="headline"]');
  const heads = slot.querySelector(".heads");
  if (!heads) return [];
  const out: string[] = [];
  const W = width >= 1440 ? width - 402 : width >= 1366 ? width - 328 : width - 32;
  const stacked = heads.className.includes("stacked");
  const lead = heads.querySelector("p");
  const left = lead && !stacked ? styleOf(lead, "width") : 0;
  if (lead && !stacked && v.doc.width(lead.querySelector("b")!.textContent, 54, 700) + 7 + v.doc.width("doing", 19, 600) > left) out.push("the count is wider than its place");
  const grid = heads.children.at(-1)!;
  const columns = grid.getAttribute("style")!.replace("grid-template-columns:", "").split(" ").map((c) => parseFloat(c));
  if (left + columns.reduce((s, c) => s + c, 0) + 18 * (columns.length - 1) > W) out.push("wider than the page");
  const rows: number[] = [];
  grid.children.forEach((button, i) => {
    const [side, gap] = [styleOf(button.children[0]!, "width"), styleOf(button, "gap")];
    const text = button.children[1]!.children.map((block) => {
      const size = styleOf(block, "font-size");
      for (const line of block.children) if (v.doc.width(line.textContent, size, block.name === "b" ? 700 : 500) > columns[i % columns.length]! - side - gap) out.push(`${line.textContent} is wider than its column`);
      return block.children.length * size * styleOf(block, "line-height");
    });
    const row = Math.floor(i / columns.length);
    rows[row] = Math.max(rows[row] ?? 0, styleOf(button.children[0]!, "height"), text.reduce((s, h) => s + h, 0));
  });
  const room = styleOf(slot, "height") - (width >= 1366 ? 0 : 72) - (stacked ? 28 : 0);
  // In a narrow window the name of the plan is right below: 4 stay free, and
  // the letters reach out of their line by a tenth of their size. A name and
  // its parts may be half a pixel off what the letters say.
  const under = width >= 1366 ? 0 : 4 + 0.1 * Math.max(...grid.querySelectorAll("b").map((b) => styleOf(b, "font-size")));
  if (rows.reduce((s, h) => s + h, 0) + 5 * (rows.length - 1) + under > room + 0.5) out.push("higher than its place");
  // The rules for the rows of the list add nothing to these.
  const box = grid.children.map((e) => ["margin", "margin-top", "padding", "min-height"].map((name) => won(RULES, e, name) ?? "0").join(" "));
  if (box.some((b) => b !== "0 0 0 0") || won(RULES, grid, "gap") !== "5px 18px") out.push(`the rows have ${box.join(", ")}`);
  return out;
}

describe("the headline", () => {
  const parts = ["a", "b", "c"].map((id) => part(id, { name: `Part ${id}` }));
  const NAMES = ["Sort the orders by day", "Pay", "Keep a record of each refund", "주문 화면을 새로 만든다", "Read the settings once", "Send mail", "Count again after a restart", "Show the stock"];
  const doing = (names: string[], where: (i: number) => string[] = (i) => [["a"], ["a", "b"], ["b", "c"]][i % 3]!): Made => ({ parts, tasks: names.map((name, i) => task(`d${i}`, "doing", where(i), { name })) });
  const seen = (v: Viewer) => v.all('[data-role="headline"] [data-task]').map((e) => ({
    size: styleOf(e.querySelector("b")!, "font-size"), name: e.querySelectorAll("b > span").map((l) => l.textContent), where: e.querySelectorAll("small > span").map((l) => l.textContent).join(" "), title: e.getAttribute("title"),
  }));
  const LONG = `${"a very long name of a task ".repeat(8)}end`;
  const SETS: [string, string[]][] = [
    ...[1, 2, 3, 5, 8, 12].map((n): [string, string[]] => [`${n} doing`, Array.from({ length: n }, (_, i) => NAMES[i % 8]!)]),
    ["a name over 60 characters", [LONG]],
    ["211 letters with no place to break", ["y".repeat(211)]],
    ["30 Korean letters with no place to break", ["가".repeat(30), "Pay"]],
    ["two of 59 Korean letters in words", Array<string>(2).fill("가나다라마바사아자차카 ".repeat(5).trim())],
    ["eight names over 60 characters", Array<string>(8).fill(LONG)],
  ];

  test.each(SETS)("%s: every line in its place, every task on the page, at every width", (_, names) => {
    for (const width of [1440, 1366, 1024, 700, 482, 481, 390, 320]) {
      const v = open(doing(names), at(width));
      expect(headlineFaults(v, width), String(width)).toEqual([]);
      const shown = seen(v);
      expect(shown.length, String(width)).toBeGreaterThan(0);
      for (const { size, name, title } of shown) {
        expect(size >= 14 && size <= 40, `${size}`).toBe(true);
        // The end of a name goes only when it is long or cannot be broken,
        // or when it is the only one left and still has no room.
        const whole = names.find((n) => n === title);
        expect(title === null || (whole !== undefined && ([...whole].length > 60 || !/[\s-]/.test(whole) || shown.length === 1) && name.at(-1)!.endsWith("…")), title ?? "").toBe(true);
      }
      // What the headline does not hold is first in the list, and counted there.
      const rest = names.length - shown.length;
      const list = v.all("aside [data-task]").map((e) => e.getAttribute("data-task"));
      expect(list, String(width)).toEqual(names.map((_, i) => `d${i}`).slice(shown.length));
      expect(v.texts("aside [data-task] b"), String(width)).toEqual(names.slice(shown.length));
      expect(v.texts("aside h3")[0], String(width)).toBe(rest > 0 ? `${rest} more doing` : "0 to do");
      expect(v.texts('[data-role="summary"] > span')[0]!.startsWith("1 doing"), String(width)).toBe(names.length === 1);
      expect(v.texts(".heads p")).toEqual(names.length === 1 ? [] : [`${names.length} tasks doing`]);
    }
  });

  test("it ends in any width, and the last task stays", () => {
    const { headline } = mapTools(fakeWidth);
    for (const width of [0, 100, 150, 250, 449, 450]) {
      for (const [, names] of SETS) {
        for (const room of [84, 97, 171]) {
          const { items } = headline(names.map((name) => ({ name, where: "a part" })), width, room);
          expect(items.length, `${names[0]} ${width}`).toBeGreaterThan(0);
        }
      }
    }
  });

  test("a name of 60 characters or fewer that can break keeps its end: it breaks inside a word before a task leaves", () => {
    const name = `Go ${"x".repeat(38)}`;
    const { items } = mapTools(fakeWidth).headline(Array.from({ length: 6 }, () => ({ name, where: "a part" })), 1038, 70);
    expect(items.map((t) => [t.name.length, t.name.join("").replaceAll(" ", ""), t.cut])).toEqual(Array(6).fill([2, name.replaceAll(" ", ""), false]));
  });

  test("one task has the largest letters and says in which parts it is; more tasks have smaller ones", () => {
    const one = seen(open(doing(["Pay"])));
    expect(one).toEqual([{ size: 40, name: ["Pay"], where: "in Part a", title: null }]);
    expect(seen(open(doing(["Pay"], () => [])))[0]!.where).toBe("no place on the map");
    const two = seen(open(doing(["Pay", "Send mail"], (i) => (i ? [] : ["a", "b"]))));
    expect(two.map((t) => t.where)).toEqual(["Part a, Part b", "no place on the map"]);
    const size = (n: number) => seen(open(doing(NAMES.slice(0, n))))[0]!.size;
    expect([1, 2, 3, 5, 8].map(size)).toEqual([1, 2, 3, 5, 8].map(size).sort((a, b) => b - a));
    // Eight tasks are all in the headline of a wide window.
    expect(seen(open(doing(NAMES)))).toHaveLength(8);
  });

  test("when the room runs out the parts go first, then names take more lines, then they lose their end", () => {
    const width = 1440;
    const forNames = (names: string[]) => seen(open(doing(names), at(width)));
    const steps = [forNames(["Pay"]), forNames(["Sort the orders of the last week by the day they came in"]), forNames([LONG])];
    expect(steps[0]![0]).toMatchObject({ where: "in Part a" });
    expect(steps[2]![0]!.name.length).toBeGreaterThan(1);
    // The parts go before the names get smaller than one line needs.
    const words = "Sort all of the orders of the last week by the day on which they came in";
    expect(forNames([words, words, words]).map((t) => [t.where, t.title])).toEqual(Array(3).fill(["", null]));
    // Several at once: parts are gone and every name is still on one line.
    const eight = forNames(NAMES);
    expect(eight.every((t) => t.where === "" && t.name.length === 1)).toBe(true);
    // Names that no longer fit whole are cut before a task leaves.
    const cut = forNames(Array<string>(4).fill("y".repeat(211)));
    expect(cut.some((t) => t.title !== null)).toBe(true);
  });

  test("in a narrow window the first sentence has the whole lines that the name of the plan leaves it", () => {
    const v = open({ ...doing(["Pay"]), name: "A plan with a name of two lines", about: "A shop." }, at(320));
    const rules = rulesOf(readFileSync(pageOfData(doing(["Pay"])), "utf8"));
    const [name, goal] = [v.one("h1"), v.one(".goal")];
    expect(name.getAttribute("title")).toBe("A plan with a name of two lines");
    // The place is 72 high; the name has two lines at most, of 16 by 1.15.
    expect([won(rules, name, "font-size"), won(rules, goal, "font-size")]).toEqual(["16px", "14px"]);
    expect([won(rules, name, "-webkit-line-clamp"), won(rules, name, "overflow"), won(rules, goal, "overflow"), won(rules, v.one(".top"), "height")]).toEqual(["2", "hidden", "hidden", "72px"]);
    // Letters that the reader made larger can leave less than one line.
    const linesAt = (y: number) => {
      v.doc.topOf = (el) => (el.className === "goal" ? 200 + y : 200);
      v.resize(320 + y, 900);
      v.wait(150);
      return styleOf(v.one(".goal"), "-webkit-line-clamp");
    };
    expect([22.4, 30, 34.2, 34.3, 40.8, 60, 90].map(linesAt)).toEqual([2, 2, 2, 1, 1, 1, 1]);
  });

  // 25 by 1.15 twice, and 15 by 1.35 three times with the first lines on one
  // line: both are under the 70 of the place.
  test("in a wide window a long name of the plan has two lines and leaves the first sentence 260 pixels", () => {
    for (const tasks of [[], [task("t", "todo", ["a"])]]) {
      const v = open({ name: "A long name ".repeat(9), about: "A shop.", parts, tasks });
      const [name, goal] = [v.one("main h1"), v.one("main .goal")];
      expect(won(RULES, goal, "min-width")).toBe("260px");
      if (tasks.length) expect([won(RULES, name, "-webkit-line-clamp"), won(RULES, goal, "-webkit-line-clamp"), won(RULES, name, "overflow")]).toEqual(["2", "3", "hidden"]);
    }
  });

  test("with nothing doing the name and the first sentence are there, and in a narrow window always", () => {
    const made = (n: number): Made => ({ name: "mall", about: "A shop. More.", parts, tasks: [...doing(NAMES.slice(0, n)).tasks!, task("t", "todo", ["a"])] });
    const where = (n: number, width: number) => ["h1", ".goal", '[data-role="theme"]'].map((s) => open(made(n), at(width)).one(s).closest('[data-role="headline"]') !== null);
    expect([where(0, 1440), where(2, 1440), where(0, 700), where(2, 700), where(2, 320)]).toEqual([true, false, true, true, true].map((x) => [x, x, x]));
    const v = open(made(0));
    expect([v.texts("h1"), v.texts(".goal"), v.one(".goal").getAttribute("title")]).toEqual([["mall"], ["A shop."], "A shop."]);
    // An empty description leaves the place empty.
    expect(open({ ...made(0), about: "" }).texts(".goal")).toEqual([""]);
    expect(open({ ...made(0), about: "Uses v1.2 of {a}" }).texts(".goal")).toEqual(["Uses v1.2 of Part a"]);
  });
});

describe("the list beside the map", () => {
  const parts = [part("a", { zone: "front", lines: 1200 }), part("b", { zone: "front", lines: 34 }), part("c", { zone: "back", lines: 1 }), part("d", { zone: undefined })];
  const scenarios = [{ id: "s", name: "Buy", steps: [{ at: "a", does: "asks {b}" }, { at: "x", does: "keeps it" }] }, { id: "t", name: "Wait", steps: [] }];
  const externals = [{ id: "x", name: "Ledger" }];

  test("without tasks: the whole description, the zones with colour and counts, and every step of every scenario", () => {
    const v = open({ about: "A shop. It uses {x}.", parts, scenarios, externals });
    expect(v.one("aside").children.map((e) => e.className || e.textContent)).toEqual(["pane", "about-plan", "Structure", "structure", "structure", "2 scenarios", "scenario", "told", "scenario", "told"]);
    expect(v.texts(".about-plan")).toEqual(["A shop. It uses Ledger."]);
    expect(v.all(".structure").map((e) => [e.getAttribute("data-colour"), ...e.children.slice(1).map((c) => c.textContent)])).toEqual([["1", "front, 2 parts", "1,234 lines"], ["2", "back, 1 part", "1 line"]]);
    expect(v.all("rect[data-zone]").map((e) => [e.getAttribute("data-zone"), e.getAttribute("data-colour")])).toEqual([["front", "1"], ["back", "2"]]);
    expect(v.texts(".told li")).toEqual(["1 a asks b", "2 Ledger keeps it"]);
    // Neither heading without a zone that has a name, or a scenario.
    expect(open({ parts: [part("a", { zone: undefined })] }).all("aside h3, .about-plan")).toEqual([]);
  });

  test("with tasks: About at the end, and the scenarios without their steps", () => {
    const v = open({ about: "A shop. It uses {x}.", parts, scenarios, externals, tasks: [task("t", "todo", ["a"])] });
    expect(v.texts("aside h3")).toEqual(["0 doing", "1 to do", "2 scenarios", "About"]);
    expect(v.one("aside").children.at(-1)!.textContent).toBe("A shop. It uses Ledger.");
    expect(v.all(".told, .structure")).toEqual([]);
  });

  test("the description is there only when it is longer than its first sentence", () => {
    for (const tasks of [[], [task("t", "todo", ["a"])]]) {
      for (const about of ["", "A shop.", "A shop. ", "A shop with no full stop"]) expect(open({ about, parts, tasks }).all(".about-plan"), about).toEqual([]);
      expect(open({ about: "A shop.\nMore.", parts, tasks }).all(".about-plan")).toHaveLength(1);
    }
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

  test("the page and both columns stay where they were scrolled, and lists in the pane stay open", () => {
    const many = Array.from({ length: 8 }, (_, i) => `p${i}`);
    const v = open({ ...made, parts: many.map((id) => part(id, { uses: many })) }, at(1440), "#part=p1");
    const [main, aside] = v.app.children;
    main!.scrollTop = 120;
    aside!.scrollTop = 340;
    v.one('details[data-list="uses"]').setAttribute("open", "");
    v.one('details[data-list="uses"] summary').focus();
    v.scroll.y = 560;
    v.resize(1500, 900);
    v.wait(150);
    expect(v.scroll.y).toBe(560);
    expect(v.app.children.map((e) => e.scrollTop)).toEqual([120, 340]);
    expect(v.app.children[0]).not.toBe(main);
    expect(["uses", "used-by"].map((k) => v.one(`details[data-list="${k}"]`).hasAttribute("open"))).toEqual([true, false]);
    expect(v.doc.activeElement).toBe(v.one('details[data-list="uses"] summary'));
    // A list of another part starts closed.
    v.click('[data-part="p2"]');
    expect(v.one('details[data-list="uses"]').hasAttribute("open")).toBe(false);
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
