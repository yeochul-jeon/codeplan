// What the map shows of a plan: the parts, number and colour of each task,
// the state of each part and the order of the zones.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { check } from "../src/cli.js";
import { mapData, type MapData } from "../src/mapdata.js";
import { ownersIfMade, type Measurement } from "../src/measure.js";
import type { PlanTask } from "../src/validate.js";
import { lines, makeRepo, type Tree } from "./helpers.js";

interface Task {
  id: string;
  status: string;
  parts?: string[];
  makes?: string[];
}
interface Part {
  id: string;
  zone?: string;
  paths?: string[];
  planned?: boolean;
}

function repoOf(files: Tree, parts: Part[], tasks: Task[], config?: Record<string, unknown>): string {
  return makeRepo({
    "package.json": lines(1),
    ...files,
    ...(config ? { "codeplan.json": JSON.stringify(config) } : {}),
    "docs/codeplan/plan.json": JSON.stringify({
      format: 1, name: "map", about: "",
      parts: parts.map((p) => ({ name: p.id, about: "", paths: [`src/${p.id}/**`], ...p })),
      tasks: tasks.map((t) => ({ name: t.id, ...t })),
    }),
  });
}
// The data of the repository as it is now.
function read(repo: string): MapData {
  const result = check(repo);
  if (result.kind !== "measured") throw new Error(result.message);
  const parts = (result.plan as { parts: { id: string; zone?: string; paths: string[] }[] }).parts;
  return mapData(parts, result.measurement, result.tasks, ownersIfMade(result.config, parts as never));
}
const dataOf = (files: Tree, parts: Part[], tasks: Task[], config?: Record<string, unknown>) => read(repoOf(files, parts, tasks, config));

describe("a plan with 17 parts and 9 tasks", () => {
  // [id, zone, lines]; no lines: a planned part.
  const PARTS: [string, string, number][] = [
    ["units", "planning", 80], ["trees", "field", 539], ["probes", "field", 564], ["weather", "field", 904], ["leaf-photos", "field", 0],
    ["valves", "water", 1665], ["pump", "water", 360], ["tank", "water", 2930], ["frost", "water", 0], ["demand", "planning", 354],
    ["rota", "planning", 700], ["clock", "planning", 291], ["journal", "planning", 1344], ["row-map", "web", 212], ["day-page", "web", 2448],
    ["alerts", "web", 225], ["season-report", "web", 0],
  ];
  const TASKS: Task[] = [
    { id: "first-valves", status: "done", parts: ["valves", "journal"], makes: ["src/water/valves/open.ts"] },
    { id: "probe-filter", status: "done", parts: ["probes"] },
    { id: "frost-night", status: "doing", parts: ["weather"], makes: ["src/water/frost/watch.ts", "src/water/valves/mist.ts", "src/web/alerts/frost.ts"] },
    { id: "rain-counts", status: "doing", parts: ["demand", "weather"], makes: ["src/planning/demand/forecast.ts"] },
    { id: "season-sums", status: "todo", makes: ["src/web/season-report/table.ts", "src/web/season-report/sums.ts"] },
    { id: "pump-pressure", status: "todo", parts: ["pump", "alerts"] },
    { id: "grower-guide", status: "todo" },
    { id: "night-order", status: "todo", parts: ["rota", "row-map"], makes: ["src/planning/rota/swap.ts"] },
    { id: "tank-warning", status: "done", parts: ["tank", "alerts"] },
  ];
  const data = () =>
    dataOf(
      Object.fromEntries(PARTS.filter(([, , n]) => n > 0).map(([id, zone, n]) => [`src/${zone}/${id}/${id === "valves" ? "open" : "index"}.ts`, lines(n)])),
      PARTS.map(([id, zone, n]) => ({ id, zone, paths: [`src/${zone}/${id}/**`], ...(n > 0 ? {} : { planned: true }) })),
      TASKS,
    );

  test("tasks", () => {
    expect(data().tasks.map((t) => [t.id, t.number, t.colour, t.marks])).toEqual([
      ["first-valves", null, 1, ["valves", "journal"]],
      ["probe-filter", null, 2, ["probes"]],
      ["frost-night", 1, 3, ["weather", "valves", "frost", "alerts"]],
      ["rain-counts", 2, 4, ["weather", "demand"]],
      ["season-sums", 3, 1, ["season-report"]],
      ["pump-pressure", 4, 2, ["pump", "alerts"]],
      ["grower-guide", 5, null, []],
      ["night-order", 6, 3, ["rota", "row-map"]],
      ["tank-warning", null, 4, ["tank", "alerts"]],
    ]);
    expect(data().tasks[4]!.missing).toEqual(["src/web/season-report/sums.ts", "src/web/season-report/table.ts"]);
    expect(Object.keys(data().tasks[0]!)).toEqual(["id", "number", "colour", "marks", "missing"]);
  });

  test("parts and zones", () => {
    const { parts, zones } = data();
    expect(parts.map((p) => p.id)).toEqual(PARTS.map((p) => p[0]));
    const at = (state: string) => parts.filter((p) => p.state === state).map((p) => p.id);
    expect([at("now"), at("next"), at("done"), at("outside")]).toEqual([
      ["weather", "valves", "frost", "demand", "alerts"],
      ["pump", "rota", "row-map", "season-report"],
      ["probes", "tank", "journal"],
      ["units", "trees", "leaf-photos", "clock", "day-page"],
    ]);
    expect(zones).toEqual([
      { name: "water", lines: 4955, parts: ["tank", "valves", "pump", "frost"] },
      { name: "web", lines: 2885, parts: ["day-page", "alerts", "row-map", "season-report"] },
      { name: "planning", lines: 2769, parts: ["journal", "rota", "demand", "clock", "units"] },
      { name: "field", lines: 2007, parts: ["weather", "probes", "trees", "leaf-photos"] },
    ]);
  });
});

describe("the part of a file that is not there", () => {
  const FILES: Tree = { "src/a/f.ts": lines(3), "src/b/f.ts": lines(2) };
  const task = (path: string): Task[] => [{ id: "t", status: "todo", makes: [path] }];
  const AB: Part[] = [{ id: "b", paths: ["src/b/**"] }, { id: "a", paths: ["src/a/**"] }];
  // [title, parts, path, marks, config]
  const CASES: [string, Part[], string, string[], Record<string, unknown>?][] = [
    ["one owner", AB, "src/a/new.ts", ["a"]],
    ["a path outside the watch set", AB, "src/a/notes.md", []],
    ["a path outside a watch set of its own", AB, "src/a/new.ts", [], { watch: ["src/b/**"] }],
    ["no pattern matches", AB, "lib/new.ts", []],
    ["two parts with equally strong patterns", [{ id: "b", paths: ["src/b/**", "src/new/*.ts"] }, { id: "a", paths: ["src/a/**", "src/new/x*"] }, { id: "c", paths: ["src/new/*"], planned: true }], "src/new/y.ts", []],
    ["two parts, one with a stronger pattern", [{ id: "b", paths: ["src/b/**", "src/*/new.ts"] }, { id: "a", paths: ["src/a/**"] }], "src/a/new.ts", ["a"]],
    ["one part with two equally strong patterns", [{ id: "b", paths: ["src/b/**"] }, { id: "a", paths: ["src/a/**", "src/a/*.ts"] }], "src/a/new.ts", ["a"]],
    ["a path that skip takes out", AB, "src/a/new.ts", [], { skip: ["src/a/new.ts"] }],
    ["a test file when tests are left out", AB, "src/a/new.test.ts", []],
    ["a test file when tests are measured", AB, "src/a/new.test.ts", ["a"], { tests: true }],
    ["a dependency directory", AB, "src/a/node_modules/x.ts", []],
  ];
  test.each(CASES)("%s", (_, parts, path, marks, config) => {
    const { tasks } = dataOf(FILES, parts, task(path), config);
    expect(tasks).toEqual([{ id: "t", number: 1, colour: marks.length > 0 ? 1 : null, marks, missing: [path] }]);
  });

  test("a directory at the path: the written path decides", () => {
    const repo = repoOf(FILES, AB, task("src/a/new.ts"));
    mkdirSync(join(repo, "src/a/new.ts"));
    expect(read(repo).tasks[0]).toMatchObject({ marks: ["a"], missing: ["src/a/new.ts"] });
  });

  test("making the file leaves the marks as they are; so does taking one away", () => {
    const repo = repoOf(FILES, AB, [{ id: "t", status: "doing", makes: ["src/a/new.ts", "src/b/f.ts"] }]);
    const before = read(repo).tasks[0]!;
    expect(before).toMatchObject({ marks: ["b", "a"], missing: ["src/a/new.ts"] });
    writeFileSync(join(repo, "src/a/new.ts"), lines(1));
    expect(read(repo).tasks[0]).toEqual({ ...before, missing: [] });
    rmSync(join(repo, "src/b/f.ts"));
    expect(read(repo).tasks[0]).toEqual({ ...before, missing: ["src/b/f.ts"] });
  });

  test("a file that is there and has no part gives none", () => {
    expect(dataOf({ ...FILES, "lib/x.ts": lines(1) }, AB, task("lib/x.ts")).tasks[0]).toMatchObject({ marks: [], missing: [] });
  });
});

// Data without a repository: tasks with their marks, and parts with lines.
function made(tasks: [string, string[]][], parts: [string, string | undefined, number][]): MapData {
  const m = { parts: parts.map(([id, , n]) => ({ id, files: 1, lines: n })), owners: new Map() } as unknown as Measurement;
  const list = tasks.map(([status, ids], i) => ({ id: `t${i}`, name: "", status, parts: ids, makes: [], missing: [] }) as PlanTask);
  return mapData(parts.map(([id, zone]) => ({ id, ...(zone === undefined ? {} : { zone }) })), m, list, () => null);
}

describe("colours", () => {
  const PARTS: [string, undefined, number][] = Array.from({ length: 8 }, (_, i) => [`p${i}`, undefined, 1]);
  function random(seed: number): (n: number) => number {
    let s = seed;
    return (n) => Math.floor(((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) * n);
  }
  const plan = (seed: number): [string, string[]][] => {
    const below = random(seed);
    return Array.from({ length: 1 + below(25) }, () => [["todo", "doing", "done"][below(3)]!, PARTS.map((p) => p[0]).filter(() => below(4) === 0)]);
  };
  const colours = (tasks: [string, string[]][]) => made(tasks, PARTS).tasks.map((t) => t.colour);

  test("100 made-up plans: another colour than the nearest three earlier tasks on its parts; the status changes none; tasks without a part count for nothing", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const tasks = plan(seed);
      const got = colours(tasks);
      tasks.forEach(([, ids], i) => {
        expect(got[i] === null, `seed ${seed}`).toBe(ids.length === 0);
        const near = tasks.map((_, k) => k).filter((k) => k < i && tasks[k]![1].some((id) => ids.includes(id))).slice(-3);
        for (const k of near) expect(got[k], `seed ${seed}, tasks ${k} and ${i}`).not.toBe(got[i]);
      });
      for (const status of ["todo", "doing", "done"]) expect(colours(tasks.map(([, ids]) => [status, ids]))).toEqual(got);
      const wider = tasks.flatMap((t) => [["doing", []] as [string, string[]], t]);
      expect(colours(wider).filter((_, i) => i % 2 === 1)).toEqual(got);
      expect(colours([...tasks, ["todo", ["p0"]]]).slice(0, -1)).toEqual(got);
    }
  });

  test("with nothing shared the four colours take turns; the fifth task on a part takes the first again", () => {
    expect(colours(PARTS.map(([id]) => ["todo", [id]]))).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(colours(Array.from({ length: 6 }, () => ["todo", ["p0"]]))).toEqual([1, 2, 3, 4, 1, 2]);
  });
});

describe("numbers and states", () => {
  test("doing tasks first, then todo, each in plan order", () => {
    const { tasks } = made([["todo", []], ["done", []], ["doing", []], ["todo", []], ["doing", []]], []);
    expect(tasks.map((t) => t.number)).toEqual([3, null, 1, 4, 2]);
  });

  test("one doing task makes a part now, else a todo task next, else a done task done", () => {
    const { parts } = made(
      [["done", ["a", "b", "c"]], ["todo", ["a", "b"]], ["doing", ["a"]]],
      [["a", undefined, 1], ["b", undefined, 1], ["c", undefined, 1], ["d", undefined, 1]],
    );
    expect(parts.map((p) => p.state)).toEqual(["now", "next", "done", "outside"]);
  });
});

describe("zones", () => {
  test("equal zones stay in the order they first come in the parts, not in the order of their names", () => {
    const { zones } = made([], [["x", "north", 5], ["y", "east", 5], ["w", "west", 9]]);
    expect(zones.map((z) => z.name)).toEqual(["west", "north", "east"]);
  });

  test("the parts without a zone are one group, placed by the same rule", () => {
    const { zones } = made([], [["x", "a", 5], ["y", undefined, 3], ["z", "", 4], ["w", "b", 7]]);
    expect(zones).toEqual([
      { name: "", lines: 7, parts: ["z", "y"] },
      { name: "b", lines: 7, parts: ["w"] },
      { name: "a", lines: 5, parts: ["x"] },
    ]);
  });

  test("equal parts in a zone go by id, in code unit order; no parts, no zones", () => {
    expect(made([], [["b", "z", 1], ["a-1", "z", 1], ["a", "z", 1], ["c", "z", 2]]).zones[0]!.parts).toEqual(["c", "a", "a-1", "b"]);
    expect(made([], [])).toEqual({ tasks: [], parts: [], zones: [] });
  });
});
