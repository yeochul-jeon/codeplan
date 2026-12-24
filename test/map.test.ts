// Where the map puts zones and parts: rectangles known beforehand, the rules
// they keep on made-up plans, what does not move them, a map too narrow for
// any height, the time it takes, and the function's text run on its own as
// the page will run it.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { describe, expect, test } from "vitest";
import TEXT from "../src/map.js?text";
import { forEsbuild } from "../scripts/map-text.mjs";
import { mapTools, type MapInput, type MapPart, type MapPlaces, type Rect } from "../src/map.js";
import { tempDir } from "./helpers.js";

// A width for each character, added one after the other: the order of the
// additions decides the last digits, and with them where a name breaks.
function fakeWidth(text: string, size: number, weight: number): number {
  let width = 0;
  for (const c of text) width += size * (c.codePointAt(0)! < 0x1100 ? 0.5 : 1);
  return weight >= 700 ? width * 1.06 : width;
}
const tools = mapTools(fakeWidth);

// map-cases.json: one row for each case, [title, W, H0, wide, tasks, zones,
// parts, before, after]. A zone is [name, lines, part ids], a part [id, name,
// lines, planned, tasks], and before and after are [H, zones, parts] with
// [x, y, w, h] for each zone and part, in the order of the case.
type Four = [number, number, number, number];
type Places = [H: number, zones: Four[], parts: Four[]];
type Case = [string, number, number, boolean, number, [string, number, string[]][], [string, string, number, boolean, number][], Places, Places];
const CASES = JSON.parse(readFileSync(join(import.meta.dirname, "map-cases.json"), "utf8")) as Case[];
const inputOf = ([, W, H0, wide, tasks, zones, parts]: Case): MapInput => ({
  zones: zones.map(([name, lines, ids]) => ({ name, lines, parts: ids })),
  parts: parts.map(([id, name, lines, planned, tasks]) => ({ id, name, lines, planned, tasks })),
  tasks, W, H0, wide,
});
const four = (r: Rect): Four => [r.x, r.y, r.w, r.h];
const shown = (input: MapInput, p: MapPlaces): Places => [p.H, p.zones.map(four), input.parts.map((q) => four(p.parts.get(q.id)!))];

describe("known rectangles", () => {
  test.each(CASES.map((c) => [c[0], c] as const))("%s", (_, c) => {
    const input = inputOf(c);
    expect(shown(input, tools.place(input, false))).toEqual(c[7]);
    expect(shown(input, tools.place(input))).toEqual(c[8]);
  });
});

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const weight = (lines: number) => 1 + 0.36 * (lines < 100 ? 0 : Math.floor(Math.log(lines / 100) / Math.log(4)) + 1);
const headOf = (input: MapInput) => (input.zones.filter((z) => z.name).length > 5 ? 29 : 40);

// The input for parts with their zones, as the page would make it.
function inputFor(list: (MapPart & { zone: string })[], tasks: number, W: number, window: number, wide: boolean): MapInput {
  const zones = [...new Set(list.map((p) => p.zone))]
    .map((name) => {
      const inside = list.filter((p) => p.zone === name).sort((a, b) => b.lines - a.lines || (a.id < b.id ? -1 : 1));
      return { name, lines: inside.reduce((s, p) => s + p.lines, 0), parts: inside.map((p) => p.id) };
    })
    .sort((a, b) => b.lines - a.lines);
  const units = list.reduce((s, p) => s + weight(p.lines), 0);
  const named = zones.filter((z) => z.name).length;
  const H0 = wide
    ? Math.max(window - 136, Math.round((units * 7600) / W))
    : Math.round(Math.max(window * 0.7, (units * 8200) / W + named * ((named > 5 ? 29 : 40) + 24)));
  return { zones, parts: list.map(({ zone: _, ...p }) => p), tasks, W, H0, wide };
}

const WORDS = ["order", "pay", "stock", "gateway", "report", "주문", "정산", "configuration", "a", "x-ray", "user profile", "src/api"];
const ZONES = ["", "web", "core services", "배치 작업", "infra", "a zone with a rather long name", "data", "tools", "old"];
function madeUp(seed: number, W: number, window: number, wide: boolean): MapInput {
  const r = random(seed);
  const below = (n: number) => Math.floor(r() * n);
  const zones = ZONES.slice(0, 1 + below(ZONES.length));
  const tasks = below(16);
  const list = Array.from({ length: 1 + below(seed % 4 === 0 ? 60 : 30) }, (_, i) => ({
    id: `p${i}`,
    name: r() < 0.04 ? "x".repeat(20 + below(30)) : Array.from({ length: 1 + below(4) }, () => WORDS[below(WORDS.length)]).join(r() < 0.5 ? " " : "-"),
    lines: r() < 0.3 ? below(100) : Math.floor(100 * 4 ** (r() * 4)),
    planned: r() < 0.1,
    tasks: r() < 0.5 ? 0 : below(Math.min(tasks, 9) + 1),
    zone: zones[below(zones.length)]!,
  }));
  return inputFor(list, tasks, W, window, wide);
}

const apart = (a: Rect, b: Rect, gap: number) =>
  a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y;

// The rules, as the list of those that are broken.
function broken(input: MapInput, p: MapPlaces): string[] {
  const out = new Set<string>();
  const parts = input.parts.map((q) => p.parts.get(q.id)!);
  if (p.parts.size !== input.parts.length || parts.some((r) => !r) || p.zones.length !== input.zones.length) return ["each part once"];
  for (const r of [...parts, ...p.zones]) {
    if (!four(r).every((n) => Number.isInteger(n) && n >= 0) || r.w === 0 || r.h === 0) out.add("whole numbers");
    if (r.x + r.w > input.W || r.y + r.h > p.H) out.add("inside the map");
  }
  if (p.H < input.H0) out.add("H is H0 or more");
  // A window of 320 and more has room for a box that is no column.
  if (input.W >= 288 && parts.some((r) => r.w < 42)) out.add("42 wide");
  parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => apart(a, b, 9) || out.add("9 between parts")));
  p.zones.forEach((a, i) => p.zones.slice(i + 1).forEach((b) => apart(a, b, 13) || out.add("13 between zones")));
  input.zones.forEach((zone, i) => {
    const z = p.zones[i]!;
    let last: Rect | null = null;
    for (const id of zone.parts) {
      const r = p.parts.get(id)!;
      if (r.x - z.x < 9 || z.x + z.w - r.x - r.w < 9 || z.y + z.h - r.y - r.h < 9) out.add("9 inside a zone");
      if (r.y - z.y < (zone.name ? headOf(input) : 9)) out.add("room for the zone's name");
      // The next part is to the right in the same row, or in a lower row.
      if (last && !(r.y === last.y && r.h === last.h && r.x > last.x) && !(r.y > last.y + last.h)) out.add("parts in order");
      last = r;
    }
  });
  // Zones in order, in rows; in columns only in a wide window.
  const inRows = p.zones.every((z, i) => i === 0 || (z.y === p.zones[i - 1]!.y ? z.x > p.zones[i - 1]!.x : z.y > p.zones[i - 1]!.y));
  const inColumns = p.zones.every((z, i) => i === 0 || (z.x === p.zones[i - 1]!.x ? z.y > p.zones[i - 1]!.y : z.x > p.zones[i - 1]!.x));
  if (!inRows && !(input.wide && inColumns)) out.add("zones in order");
  return [...out];
}

const SIZES: [string, number, number, boolean][] = [["1440 wide", 1038, 900, true], ["700 wide", 668, 900, false], ["320 wide", 288, 900, false], ["430 wide, 700 high", 398, 700, false]];

describe("the rules on made-up plans", () => {
  test.each(SIZES)("%s: 150 plans", (_, W, window, wide) => {
    for (let seed = 1; seed <= 150; seed++) {
      const input = madeUp(seed, W, window, wide);
      expect(broken(input, tools.place(input, false)), `seed ${seed}, before`).toEqual([]);
      expect(broken(input, tools.place(input)), `seed ${seed}, after`).toEqual([]);
    }
  });

  // In these plans a part and its zone both end at an exact half of a pixel.
  test.each([[2520, 430, 700], [2366, 992, 900], [1696, 288, 900]])("plan %i, %i wide: an exact half goes the same way on both sides of a gap", (seed, W, window) => {
    const input = madeUp(seed, W, window, false);
    expect(broken(input, tools.place(input, false))).toEqual([]);
    expect(broken(input, tools.place(input))).toEqual([]);
  });

  // The areas of a zone's parts over their weights differ only by the gaps in
  // a row and the rounding: at most by 1.07 on 400 plans, so 1.15 has room for
  // both and none for another way to share the area.
  test("before low rows are raised the areas in a zone follow the weights", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const input = madeUp(seed, 1038, 900, true);
      const places = tools.place(input, false);
      const lines = new Map(input.parts.map((p) => [p.id, p.lines]));
      for (const zone of input.zones) {
        const each = zone.parts.map((id) => (places.parts.get(id)!.w * places.parts.get(id)!.h) / weight(lines.get(id)!));
        expect(Math.max(...each) / Math.min(...each), `seed ${seed}, ${zone.name}`).toBeLessThan(1.15);
      }
    }
  });

  test("a rectangle too low for its name and number is raised, and the map with it", () => {
    const one = { id: "a", name: "a", lines: 1, planned: false, tasks: 9, zone: "" };
    const input = { ...inputFor([one], 9, 300, 100, false), H0: 60 };
    const before = tools.place(input, false);
    const after = tools.place(input);
    expect(before.H).toBe(60);
    expect(after.H).toBeGreaterThan(60);
    expect(after.H - before.H).toBe(after.parts.get("a")!.h - before.parts.get("a")!.h);
  });
});

describe("what does not move a part", () => {
  test("fields the layout does not take, the order of keys and of the parts' list, and a second run", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const input = madeUp(seed, seed % 2 ? 1038 : 668, 900, seed % 2 === 1);
      const before = JSON.stringify(input);
      const want = shown(input, tools.place(input));
      expect(shown(input, tools.place(input))).toEqual(want);
      expect(JSON.stringify(input)).toBe(before);
      const extra = { status: "doing", number: seed, colour: 1, state: "now", files: seed, about: "text", uses: [{ to: "p0" }] };
      const other = {
        ...extra, wide: input.wide, H0: input.H0, W: input.W, tasks: input.tasks, externals: [], scenarios: [],
        parts: [...input.parts].reverse().map((p) => ({ ...extra, tasks: p.tasks, planned: p.planned, lines: p.lines, name: p.name, id: p.id })),
        zones: input.zones.map((z) => ({ parts: z.parts, lines: z.lines, name: z.name })),
      };
      expect(shown(input, tools.place(other)), `seed ${seed}`).toEqual(want);
    }
  });

  test("ids that are names of every object's members", () => {
    const ids = ["constructor", "valueof", "1", "0", "a"];
    const list = (names: string[]) => names.map((id, i) => ({ id, name: `part ${i}`, lines: 500 - i, planned: false, tasks: i, zone: i < 3 ? "x" : "" }));
    const plain = inputFor(list(["b0", "b1", "b2", "b3", "b4"]), 5, 1038, 900, true);
    const odd = inputFor(list(ids), 5, 1038, 900, true);
    expect(shown(odd, tools.place(odd))).toEqual(shown(plain, tools.place(plain)));
  });
});

describe("a small zone among large ones", () => {
  const part = (id: string, name: string, lines: number, zone: string) => ({ id, name, lines, planned: false, tasks: 1, zone });
  // What a box must show: its numbers no lower than the limit, and no name
  // in pieces of one or two letters.
  function tooNarrow(input: MapInput): string[] {
    const places = tools.place(input);
    const least = input.wide ? 21 : 18;
    const out = broken(input, places);
    for (const zone of input.zones) {
      const list = zone.parts.map((id) => input.parts.find((p) => p.id === id)!);
      const start = tools.sharedStart(list.map((p) => p.name));
      for (const p of list) {
        const { w, h } = places.parts.get(p.id)!;
        const numbers = Array.from({ length: p.tasks }, (_, i) => ({ number: input.tasks - i, doing: true }));
        const face = tools.face(p, start, w, h, numbers, false, least, { counts: ["1 line"], sentences: [] });
        if (p.tasks > 0 && face.numberHeight < least) out.push(`${p.id}: a number ${face.numberHeight} high`);
        if (face.name.lines.slice(0, -1).some((line) => [...line].length < 3 && !/[\s\-./_]$/.test(line) && !p.name.includes(`${line} `))) out.push(`${p.id}: ${face.name.lines.join("|")}`);
      }
    }
    return out;
  }

  // By weight the one part alone would get 1/38 of the last row. In a row of
  // its own it would be too low, and in a column too.
  test("one part alone in a zone, beside three zones of 19 parts", () => {
    const big = ["one", "two", "three"].flatMap((zone, z) => Array.from({ length: 19 }, (_, i) => part(`${zone}${i}`, `Order part ${i}`, [40000, 7000, 900, 90][(i + z) % 4]!, zone)));
    for (const [W, window, wide] of [[1038, 900, true], [668, 900, false], [288, 900, false]] as const) {
      expect(tooNarrow(inputFor([...big, part("alone", "Import server for mobile", 11, "")], 57, W, window, wide)), String(W)).toEqual([]);
    }
  });

  // Plans whose narrowest box had a width of 1 to 33 without held.
  test.each([[327, 668, 900], [806, 668, 900], [1443, 668, 900], [477, 398, 700], [1021, 398, 700], [1554, 398, 700]])("plan %i, %i wide", (seed, W, window) => {
    expect(tooNarrow(madeUp(seed, W, window, false))).toEqual([]);
  });

  // The digests are of the rectangles from before there was a second layout:
  // of 400 plans for each window only the three left out had such a box. A
  // low zone, or one narrower than its name, is no reason to lay out again.
  test.each([[1038, 900, true, [], "519cb1d509d44016"], [668, 900, false, [327], "c80cc8df97c977ef"], [398, 700, false, [290, 369], "ca8c537e1bc9cbee"], [288, 900, false, [], "3dcd8b227c0ce24a"]] as [number, number, boolean, number[], string][])("%i wide: no other plan is laid out in another way", (W, window, wide, narrow, digest) => {
    const all = createHash("sha256");
    for (let seed = 1; seed <= 400; seed++) {
      if (narrow.includes(seed)) continue;
      const input = madeUp(seed, W, window, wide);
      all.update(JSON.stringify(shown(input, tools.place(input))));
    }
    expect(all.digest("hex").slice(0, 16)).toBe(digest);
  }, 30000);

  test("the first layout does not look at the letters on a line: this plan stays as it was", () => {
    const input = madeUp(162, 288, 900, false);
    for (const p of input.parts) if (p.name.startsWith("xxxx") || p.name === "order") p.name = "관측소돔제어셔터순서조정기".repeat(2);
    expect(createHash("sha256").update(JSON.stringify(shown(input, tools.place(input)))).digest("hex").slice(0, 16)).toBe("5021b869318ab6cd");
  });

  test("a name with no place to break has three letters or more on a line", () => {
    const long = "관측소돔제어셔터순서조정기".repeat(2);
    const input = madeUp(4148, 1038, 900, true);
    for (const p of input.parts) if (p.name.startsWith("xxxx") || p.name === "order") p.name = long;
    expect(input.parts.filter((p) => p.name === long).length).toBeGreaterThan(1);
    expect(tooNarrow(input)).toEqual([]);
  });
});

test("names that end where the shared start ends keep that start: nothing of them would be left", () => {
  expect(["same---", "Shared code "].map((name) => tools.sharedStart([name, name, name]))).toEqual(["", ""]);
  expect(tools.sharedStart(["order-", "order-a", "order-b"])).toBe("");
  expect(tools.sharedStart(["order-c", "order-a", "order-b"])).toBe("order-");
  for (const name of ["same---", "Shared code ", " ", "-"]) {
    const list = ["a", "b", "c"].map((id) => ({ id, name, lines: 100, planned: false, tasks: 1, zone: "" }));
    for (const [W, H0, wide] of [[1050, 90, true], [1038, 104, true], [288, 60, false]] as const) {
      const input = { ...inputFor(list, 1, W, 900, wide), H0 };
      expect(broken(input, tools.place(input))).toEqual([]);
    }
  }
  // A box is drawn also when there is no name at all.
  expect(tools.face({ id: "a", name: "", lines: 1, planned: false, tasks: 1 }, "", 90, 41, [{ number: 1, doing: true }], false, 21).name.lines).toEqual([]);
});

describe("many tasks being done", () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Move the ${["orders", "stock", "reader of the mail", "report"][i % 4]} to number ${i}`, where: "Order part, Stock" }));

  test("200 of them measure no more than twice what 20 do", () => {
    for (const [width, room] of [[1038, 70], [668, 143], [288, 171]] as const) {
      const measured = (n: number) => {
        let times = 0;
        const { items } = mapTools((...text) => (times++, fakeWidth(...text))).headline(names(n), width, room, width < 1000 ? 4 : 0);
        expect(items.length).toBeGreaterThan(1);
        return times;
      };
      expect(measured(200), String(width)).toBeLessThanOrEqual(2 * measured(20));
    }
  });

  // Counting down from all of them takes longer than a test may.
  test("of 10000 only as many are tried as the place can hold", () => {
    expect(tools.headline(names(10000), 1038, 70).items.length).toBeGreaterThan(1);
  });

  test("a place too low for any name gives none, and ends", () => {
    for (const room of [0, 10, 24]) expect(tools.headline(names(3), 288, room, 4).items).toEqual([]);
  });
});

// The layout counts 16 tasks of a part at most: more make it no slower.
test("many tasks on one part or on four measure as many texts as 20 do", () => {
  for (const on of [1, 4]) for (const [W, wide] of [[1038, true], [288, false]] as const) {
    const measured = (tasks: number) => {
      let times = 0;
      const own = mapTools((...text) => (times++, fakeWidth(...text)));
      const list = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `Order part ${i}`, lines: 900, planned: false, tasks: i < on ? tasks : 0, zone: i < 4 ? "one" : "two" }));
      const input = inputFor(list, tasks, W, 900, wide);
      const places = own.place(input);
      expect(broken(input, places)).toEqual([]);
      // The numbers that are drawn are all of them, once.
      const { w, h } = places.parts.get("p0")!;
      const shown = Array.from({ length: tasks }, (_, i) => ({ number: i + 1, doing: i < 3, name: "Move the orders" }));
      expect(own.face(list[0]!, "", w, h, shown, false, wide ? 21 : 18, { counts: ["900 lines"], sentences: [] }).cells).toHaveLength(tasks);
      return times;
    };
    const twenty = measured(20);
    for (const tasks of [50, 100, 200]) expect(measured(tasks), `${tasks} on ${on}, ${W} wide`).toBeLessThanOrEqual(3 * twenty);
  }
});

describe("a size with no place for every part", () => {
  const list = (n: number, zone: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `part ${i}`, lines: 50, planned: false, tasks: 0, zone: zone(i) }));

  // Many groups in a narrow window: at H0 a zone is too low for any part.
  test.each([[1419, 430, 700], [1443, 430, 700], [1200, 992, 900], [1637, 668, 900]])("plan %i, %i wide: a greater height is taken when H0 leaves a part out", (seed, W, window) => {
    const input = madeUp(seed, W, window, false);
    const places = tools.place(input, false);
    expect(places.H).toBeGreaterThan(input.H0);
    // Not the rows of one part each: two parts share a row.
    expect(new Set([...places.parts.values()].map((r) => r.y)).size).toBeLessThan(input.parts.length);
    expect(broken(input, places)).toEqual([]);
    expect(broken(input, tools.place(input))).toEqual([]);
  });

  test("a low window with 60 zones", () => {
    const input = inputFor(list(60, (i) => `zone ${i}`), 0, 1038, 300, true);
    expect(broken(input, tools.place(input, false))).toEqual([]);
    expect(broken(input, tools.place(input))).toEqual([]);
  });

  test.each([[40, 7], [30, 60], [19, 12]])("a map %i wide with %i parts: every zone and every part in a row of its own", (W, n) => {
    const input = inputFor(list(n, (i) => (i % 3 ? `zone ${i % 5}` : "")), 0, W, 700, false);
    const places = tools.place(input, false);
    expect(broken(input, places)).toEqual([]);
    expect(broken(input, tools.place(input))).toEqual([]);
    expect(places.zones.every((z) => z.x === 0 && z.w === W)).toBe(true);
    expect([...places.parts.values()].every((r) => r.x === 9 && r.w === W - 18 && r.h === 60)).toBe(true);
  });

  test("a map narrower than the space at its sides still gives every part a rectangle", () => {
    for (const W of [18, 1, 0]) {
      const input = { ...inputFor(list(5, () => "z"), 0, 40, 700, false), W };
      const places = tools.place(input);
      expect(places.parts.size).toBe(5);
      expect([...places.parts.values(), ...places.zones].every((r) => four(r).every(Number.isInteger) && r.w > 0 && r.h > 0)).toBe(true);
    }
  });
});

describe("the time a layout takes", () => {
  const many = (zone: (i: number) => string) =>
    Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, name: `${WORDS[i % 12]} ${WORDS[(i * 7) % 12]}`, lines: (i * 137) % 9000, planned: false, tasks: i % 4, zone: zone(i) }));
  test.each<[string, (i: number) => string, number]>([
    ["200 parts in 5 zones", (i) => `zone ${i % 5}`, 1038],
    ["200 parts, 60% in one of 5 zones", (i) => `zone ${i < 120 ? 0 : i % 5}`, 1038],
    ["200 parts in one zone", () => "zone", 1038],
    ["200 parts, a map too narrow for any height", (i) => `zone ${i % 5}`, 60],
  ])("%s within 10 seconds", (name, zone, W) => {
    const input = inputFor(many(zone), 20, W, 900, W > 1000);
    const started = performance.now();
    const places = tools.place(input);
    const seconds = (performance.now() - started) / 1000;
    console.log(`${name}: ${seconds.toFixed(3)} s`);
    expect(broken(input, places)).toEqual([]);
    expect(seconds).toBeLessThan(10);
  });
});

describe("the cells of a box with two or more tasks", () => {
  const boxOf = (w: number, h: number, doing: boolean[], least = 21) =>
    mapTools(fakeWidth).face({ id: "a", name: "Order validation", lines: 9, planned: false, tasks: doing.length }, "", w, h, doing.map((d, i) => ({ number: i + 9, doing: d, name: "Write it" })), false, least, { counts: ["9 lines"], sentences: [] });

  test("they say now and next when the tasks differ and a cell has 34 pixels", () => {
    expect([[102, [true, false, false]], [101, [true, false, false]], [68, [true, false]], [67, [true, false]], [200, [true, true]], [200, [false, false]]].map(([w, doing]) => boxOf(w as number, 120, doing as boolean[]).words)).toEqual([true, false, true, false, false, false]);
  });

  test("they go in more rows when one row has numbers under the lower limit", () => {
    const four = [true, false, false, false];
    const seen = (least: number) => {
      const { cells, numberHeight } = boxOf(100, 110, four, least);
      return { rows: new Set(cells.map((c) => c.y)).size, enough: numberHeight >= least };
    };
    expect([seen(18), seen(21)]).toEqual([{ rows: 1, enough: true }, { rows: 2, enough: true }]);
    for (const c of boxOf(100, 110, four).cells) expect(c.x >= 0 && c.x + c.w <= 100 && c.y + c.h <= 110).toBe(true);
  });
});

// The page holds the function as text. It must run where only the language is
// there.
test("the text in the page gives the same places on its own", () => {
  // esbuild itself writes the one mark that is not code.
  expect(TEXT.replaceAll("/* @__PURE__ */", "")).not.toMatch(/\/\/ |\/\*/);
  const own = (runInNewContext(`(${TEXT})`, {}) as typeof mapTools)(fakeWidth);
  for (const c of CASES) {
    const input = inputOf(c);
    expect(JSON.stringify(shown(input, own.place(input, false))), c[0]).toBe(JSON.stringify(c[7]));
    expect(JSON.stringify(shown(input, own.place(input))), c[0]).toBe(JSON.stringify(c[8]));
  }
});

// In a bundle esbuild renames an inner name that another module has at its
// top. The text is not made there, so no other module can change it, and with
// it the page.
test("the names of other modules do not change the text", async () => {
  const file = join(tempDir(), "bundled.mjs");
  const names = ["count", "sum", "place", "face", "wrap", "split", "raise", "p", "list", "GAP", "textWidth"];
  await build({
    stdin: {
      contents: `
        import TEXT from "./src/map.js?text";
        import { mapTools } from "./src/map.ts";
        ${names.map((n) => `export const ${n} = "${n} of another module";`).join("\n")}
        export { TEXT, mapTools };`,
      resolveDir: join(import.meta.dirname, ".."),
      loader: "ts",
    },
    outfile: file, bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "warning", plugins: [forEsbuild],
  });
  const bundled = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as { TEXT: string; mapTools: typeof mapTools };
  // The function itself was renamed inside, so the names do meet.
  expect(bundled.mapTools.toString()).toMatch(/\bcount2\b/);
  expect(TEXT).not.toMatch(/\bcount2\b/);
  expect(bundled.TEXT).toBe(TEXT);
});
