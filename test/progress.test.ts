// The progress file: reading it, the findings in it, the status of a task
// counted from the items of its stages, and the outputs that show it.
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { check, run } from "../src/cli.js";
import { lines, makeRepo, tempDir, type Tree } from "./helpers.js";
import { readBlock } from "./page-helpers.js";
import { openViewer } from "./viewer-dom.js";

type Obj = Record<string, any>;
const PLAN = "docs/codeplan/plan.json";
const PROGRESS = "docs/codeplan/progress.json";
const PAGE = "docs/codeplan/codeplan.html";

const planOf = (tasks: unknown): Obj => ({
  format: 1,
  name: "garden",
  about: "",
  parts: [
    { id: "beds", name: "Beds", about: "", paths: ["src/beds/**"] },
    { id: "shed", name: "Shed", about: "", paths: ["src/shed/**"] },
  ],
  tasks,
});
const text = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));
// plan: a list of tasks or a whole plan; null for no plan file. progress: a
// value or the text of the file; undefined for no file.
function repoOf(plan: unknown, progress?: unknown): string {
  const files: Tree = { "package.json": lines(1), "src/beds/dig.ts": lines(3), "src/shed/tools.ts": lines(2) };
  if (plan !== null) files[PLAN] = text(Array.isArray(plan) ? planOf(plan) : plan);
  if (progress !== undefined) files[PROGRESS] = text(progress);
  return makeRepo(files);
}
const task = (id: string, status?: unknown, more: Obj = {}): Obj => ({ id, name: `Task ${id}`, ...(status === undefined ? {} : { status }), ...more });
const item = (id: string, status: unknown = "todo", more: Obj = {}): Obj => ({ id, name: `Item ${id}`, status, ...more });
const stage = (id: string, items: unknown, more: Obj = {}): Obj => ({ id, name: `Stage ${id}`, items, ...more });
const progressOf = (stages: unknown, more: Obj = {}): Obj => ({ format: 1, stages, ...more });

interface Found {
  at: string;
  code: string;
  severity: string;
  message: string;
}
function found(repo: string): Found[] {
  const result = check(repo);
  if (result.kind !== "measured") throw new Error(result.message);
  return result.diagnostics;
}
const short = (list: Found[]) => list.map((d) => `${d.at} ${d.code}`);
const statuses = (repo: string): Record<string, string | null> =>
  Object.fromEntries((JSON.parse(run(["snapshot"], repo).stdout) as Obj).tasks.map((t: Obj) => [t.id, t.status]));

describe("the cases counted apart from the code", () => {
  interface Case {
    id: string;
    plan: { tasks: Obj[] } | null;
    progress?: Obj;
    progressText?: string;
    expect: { severity?: string | null; update?: number; check?: number; missingStatusReported?: boolean; tasks?: Record<string, { status?: string | null; differs?: boolean }> };
  }
  const CASES = JSON.parse(readFileSync(join(import.meta.dirname, "progress-cases.json"), "utf8")) as Case[];
  test("there are 83", () => expect(CASES).toHaveLength(83));
  test.each(CASES)("$id", (c) => {
    const repo = repoOf(c.plan && c.plan.tasks.map((t) => ({ name: "", ...t })), c.progressText ?? c.progress);
    const want = c.expect;
    const updated = run(["update"], repo);
    if (want.update !== undefined) expect(updated.code, updated.stderr).toBe(want.update);
    if (want.check !== undefined) expect(run(["check"], repo).code).toBe(want.check);
    const result = check(repo);
    if (result.kind !== "measured") return expect(want.severity).toBe("error");
    const mine = result.diagnostics.filter((d) => d.code !== "no-plan");
    if (want.severity !== undefined) expect(["error", "warning", "info"].find((s) => mine.some((d) => d.severity === s)) ?? null).toBe(want.severity);
    if (want.missingStatusReported === false) expect(mine.filter((d) => d.code === "bad-shape")).toEqual([]);
    for (const [id, t] of Object.entries(want.tasks ?? {})) {
      if ("status" in t) expect(statuses(repo)[id], id).toBe(t.status);
      if ("differs" in t) expect(mine.some((d) => d.code === "task-status-differs" && d.message.includes(`"${id}"`)), id).toBe(t.differs);
    }
  });
});

describe("the status of a task", () => {
  test.each<[string, (string | string[])[], string]>([
    ["all done", [["done", "done"]], "done"],
    ["one done", [["done", "todo"]], "doing"],
    ["one doing", [["doing", "todo"]], "doing"],
    ["done and blocked", [["done", "blocked"]], "doing"],
    ["todo and blocked", [["todo", "blocked"]], "todo"],
    ["all blocked", [["blocked", "blocked", "blocked"]], "todo"],
    ["a finished stage and one not begun", [["done"], ["todo"]], "doing"],
    ["two finished stages", [["done"], ["done"]], "done"],
    ["an empty stage and one with items", [[], ["done"]], "done"],
  ])("%s", (_name, stages, want) => {
    let n = 0;
    const repo = repoOf([task("t")], progressOf(stages.map((s, i) => stage(`s${i}`, (s as string[]).map((x) => item(`i${n++}`, x)), { task: "t" }))));
    expect(statuses(repo)).toEqual({ t: want });
    expect(found(repo)).toEqual([]);
  });

  test("a task with no stage, or with empty stages, keeps the written one and needs it", () => {
    const progress = progressOf([stage("s", [item("a", "done")]), stage("e", [], { task: "u" }), stage("f", [], { task: "u" })]);
    const repo = repoOf([task("t", "todo"), task("u", "doing")], progress);
    expect(statuses(repo)).toEqual({ t: "todo", u: "doing" });
    expect(found(repo)).toEqual([]);
    const without = repoOf([task("t"), task("u")], progress);
    expect(found(without).map((d) => [d.at, d.code, d.message])).toEqual([
      ["tasks[0].status", "bad-shape", 'task "t": `status` is required'],
      ["tasks[1].status", "bad-shape", 'task "u": `status` is required'],
    ]);
  });

  test("a written status: the same, another, and one that is not allowed", () => {
    const progress = progressOf([stage("s", [item("a", "done"), item("b")], { task: "t" })]);
    const same = repoOf([task("t", "doing")], progress);
    expect(found(same)).toEqual([]);
    const other = repoOf([task("t", "todo")], progress);
    expect(found(other)).toEqual([
      { at: "tasks[0].status", code: "task-status-differs", severity: "info", message: 'task "t": the items in progress.json give doing, and that is used' },
    ]);
    expect(run(["update"], other).code).toBe(0);
    const out = run(["check"], other);
    expect([out.code, out.stdout.endsWith("check: ok\n")]).toEqual([0, true]);
    expect(out.stderr).toContain("  fix: task-status-differs: remove the status of the task from the plan file: its items give it\n");
    for (const status of ["late", "Doing", "blocked", null, 1]) {
      // done by its items, with a file that is not there: no finding on that.
      const bad = repoOf([task("t", status, { makes: ["src/beds/new.ts"] })], progressOf([stage("s", [item("a", "done")], { task: "t" })]));
      expect(short(found(bad)), String(status)).toEqual(["tasks[0].status bad-shape"]);
      expect(statuses(bad)).toEqual({ t: "done" });
      expect([run(["update"], bad).code, run(["check"], bad).code]).toEqual([2, 2]);
    }
  });

  test("the later task of a repeated id is not counted", () => {
    const progress = progressOf([stage("s", [item("a", "done")], { task: "t" })]);
    const repo = repoOf([task("t"), task("t"), task("t", "todo")], progress);
    expect(short(found(repo))).toEqual(["tasks[1].id repeated-id", "tasks[1].status bad-shape", "tasks[2].id repeated-id"]);
    expect(statuses(repo)).toEqual({ t: "done" });
    // A task with the id of a part is a later one too, so a stage cannot name it.
    expect(short(found(repoOf([task("beds", "todo")], progressOf([stage("s", [], { task: "beds" })]))))).toEqual(["tasks[0].id repeated-id", "progress.stages[0].task progress-unknown-id"]);
  });
});

describe("the findings", () => {
  const TASKS = [task("t", "todo")];
  const findingsOf = (progress: unknown) => found(repoOf(TASKS, progress)).map((d) => [d.at, d.code, d.message]);
  const withStage = (more: Obj) => progressOf([{ ...stage("s", [item("a")]), ...more }]);
  const withItem = (more: Obj) => progressOf([stage("s", [{ ...item("a"), ...more }, item("b")])]);
  const withQuestion = (more: Obj) => progressOf([stage("s", [item("a")])], { questions: [{ id: "q", text: "Which?", ...more }] });
  const without = (value: Obj, key: string) => {
    const { [key]: _, ...rest } = value;
    return rest;
  };
  const S = 'stage "s": ';
  const A = 'item "a": ';
  const Q = 'question "q": ';
  const date = (key: string) => `\`${key}\` must be a date written as YYYY-MM-DD`;

  test.each<[string, unknown]>([
    ["no stages", progressOf([])],
    ["every key", {
      format: 1, source: "", note: "n",
      stages: [{ id: "t", name: "", task: "t", start: "2028-02-29", end: "2028-02-29", openEnd: true, note: "n", items: [
        { id: "beds", name: "", status: "todo", after: [], waits: "", note: "n" }, { id: "x-1", name: "X", status: "blocked", after: ["beds", "beds", "y"], waits: "Rain" }] },
        { id: "s2", name: "S", items: [{ id: "y", name: "Y", status: "done" }] }],
      questions: [{ id: "q", text: "", who: "", by: "2026-11-12", blocks: ["y", "y"], note: "n" }],
    }],
    ["no questions", progressOf([], { questions: [] })],
    ["what is not checked", progressOf([stage("s", [item("a", "todo", { after: ["b"] }), item("b", "done", { after: ["c"], waits: "Rain" }), item("c", "doing", { waits: "Sun" })])], { questions: [{ id: "q", text: "Q", blocks: ["b"] }] })],
  ])("none: %s", (_name, progress) => {
    expect(findingsOf(progress).filter(([, code]) => code !== "task-status-differs")).toEqual([]);
  });

  test.each<[string, unknown, string, string]>([
    ["a list", [], "progress", "the progress must be a JSON object"],
    ["null", null, "progress", "the progress must be a JSON object"],
    ["no format", { stages: [] }, "progress.format", "`format` must be 1"],
    ["format 2", { format: 2, stages: [] }, "progress.format", "`format` must be 1"],
    ["source", progressOf([], { source: null }), "progress.source", "`source` must be a string"],
    ["no stages key", { format: 1 }, "progress.stages", "`stages` is required"],
    ["stages", progressOf({}), "progress.stages", "`stages` must be an array"],
    ["a stage", progressOf([null]), "progress.stages[0]", "a stage must be an object"],
    ["no stage id", progressOf([without(stage("s", []), "id")]), "progress.stages[0].id", "`id` is required"],
    ["stage id", progressOf([stage("S3.1", [])]), "progress.stages[0].id", "stage id must be lowercase letters, digits and inner hyphens"],
    ["no stage name", progressOf([without(stage("s", []), "name")]), "progress.stages[0].name", `${S}\`name\` is required`],
    ["stage name", withStage({ name: null }), "progress.stages[0].name", `${S}\`name\` must be a string`],
    ["task", withStage({ task: "" }), "progress.stages[0].task", `${S}\`task\` must be an id`],
    ["task null", withStage({ task: null }), "progress.stages[0].task", `${S}\`task\` must be an id`],
    ["a day that is not there", withStage({ start: "2026-02-30", end: "2026-01-01" }), "progress.stages[0].start", S + date("start")],
    ["short date", withStage({ start: "2026-02-03", end: "2026-2-4" }), "progress.stages[0].end", S + date("end")],
    ["date with a time", withStage({ start: "2026-11-02T00:00", end: "2026-11-03" }), "progress.stages[0].start", S + date("start")],
    ["date null", withStage({ start: "2026-11-02", end: null }), "progress.stages[0].end", S + date("end")],
    ["only a start", withStage({ start: "2026-11-02" }), "progress.stages[0].end", `${S}\`start\` and \`end\` go together`],
    ["only an end", withStage({ end: "2026-11-02" }), "progress.stages[0].start", `${S}\`start\` and \`end\` go together`],
    ["dates the wrong way round", withStage({ start: "2026-11-03", end: "2026-11-02" }), "progress.stages[0].end", `${S}\`end\` is before \`start\``],
    ["no items key", progressOf([without(stage("s", []), "items")]), "progress.stages[0].items", `${S}\`items\` is required`],
    ...[null, "true", 1].map((openEnd): [string, unknown, string, string] => [`openEnd ${JSON.stringify(openEnd)}`, withStage({ openEnd }), "progress.stages[0].openEnd", `${S}\`openEnd\` must be true or false`]),
    ["items", progressOf([stage("s", {})]), "progress.stages[0].items", `${S}\`items\` must be an array`],
    ["an item", progressOf([stage("s", ["a"])]), "progress.stages[0].items[0]", `${S}an item must be an object`],
    ["item id", withItem({ id: 3 }), "progress.stages[0].items[0].id", "item id must be lowercase letters, digits and inner hyphens"],
    ["item name", withItem({ name: 3 }), "progress.stages[0].items[0].name", `${A}\`name\` must be a string`],
    ["no status", progressOf([stage("s", [without(item("a"), "status")])]), "progress.stages[0].items[0].status", `${A}\`status\` is required`],
    ["status", withItem({ status: "Done" }), "progress.stages[0].items[0].status", `${A}\`status\` must be todo, doing, blocked or done`],
    ["status null", withItem({ status: null }), "progress.stages[0].items[0].status", `${A}\`status\` must be todo, doing, blocked or done`],
    ["after", withItem({ after: "b" }), "progress.stages[0].items[0].after", `${A}\`after\` must be an array of item ids`],
    ["an entry of after", withItem({ after: ["b", null] }), "progress.stages[0].items[0].after[1]", `${A}an entry of \`after\` must be an id`],
    ["waits", withItem({ waits: null }), "progress.stages[0].items[0].waits", `${A}\`waits\` must be a string`],
    ["questions", progressOf([], { questions: null }), "progress.questions", "`questions` must be an array"],
    ["a question", progressOf([], { questions: [[]] }), "progress.questions[0]", "a question must be an object"],
    ["question id", withQuestion({ id: "-q" }), "progress.questions[0].id", "question id must be lowercase letters, digits and inner hyphens"],
    ["no text", progressOf([], { questions: [{ id: "q" }] }), "progress.questions[0].text", `${Q}\`text\` is required`],
    ["who", withQuestion({ who: null }), "progress.questions[0].who", `${Q}\`who\` must be a string`],
    ["by", withQuestion({ by: "soon" }), "progress.questions[0].by", Q + date("by")],
    ["blocks", withQuestion({ blocks: null }), "progress.questions[0].blocks", `${Q}\`blocks\` must be an array of item ids`],
    ["note at the top", progressOf([], { note: 1 }), "progress.note", "`note` must be a string"],
    ["note of a stage", withStage({ note: null }), "progress.stages[0].note", `${S}\`note\` must be a string`],
    ["key at the top", progressOf([], { stage: [] }), "progress.stage", "unknown key `stage`"],
    ["key of a stage", withStage({ status: "done" }), "progress.stages[0].status", `${S}unknown key \`status\``],
    ["key of an item", withItem({ owner: "x" }), "progress.stages[0].items[0].owner", `${A}unknown key \`owner\``],
    ["key of a question", withQuestion({ answer: "x" }), "progress.questions[0].answer", `${Q}unknown key \`answer\``],
  ])("progress-shape: %s", (_name, progress, at, message) => {
    expect(findingsOf(progress)).toEqual([[at, "progress-shape", message]]);
  });

  test("progress-repeated-id: the later one in the order of the file, whatever the kinds", () => {
    const again = (at: string, who: string) => [`progress.${at}.id`, "progress-repeated-id", `${who}: the id is used by an earlier item`];
    expect(findingsOf(progressOf([stage("s", [item("a"), item("a")])]))).toEqual([again("stages[0].items[1]", 'item "a"')]);
    expect(findingsOf(progressOf([stage("x", [item("x")])]))).toEqual([again("stages[0].items[0]", 'item "x"')]);
    expect(findingsOf(progressOf([stage("s1", [item("s2")]), stage("s2", [])]))).toEqual([again("stages[1]", 'stage "s2"')]);
    expect(findingsOf(progressOf([stage("s", [item("a")])], { questions: [{ id: "a", text: "" }] }))).toEqual([again("questions[0]", 'question "a"')]);
  });

  test("progress-unknown-id: a task, after and blocks", () => {
    const unknown = (at: string, message: string) => [`progress.${at}`, "progress-unknown-id", message];
    expect(findingsOf(withStage({ task: "beds" }))).toEqual([unknown("stages[0].task", `${S}"beds" is not a task of the plan`)]);
    // A stage, a question and nothing at all; the same id twice is said once.
    expect(findingsOf(progressOf([stage("s", [item("a", "todo", { after: ["s", "q", "zz", "zz"] })])], { questions: [{ id: "q", text: "", blocks: ["a", "q"] }] }))).toEqual([
      unknown("stages[0].items[0].after[0]", `${A}"s" is not an item`),
      unknown("stages[0].items[0].after[1]", `${A}"q" is not an item`),
      unknown("stages[0].items[0].after[2]", `${A}"zz" is not an item`),
      unknown("questions[0].blocks[1]", `${Q}"q" is not an item`),
    ]);
    // An item whose other keys are broken is still there.
    expect(findingsOf(progressOf([stage("s", [item("a", "x"), item("b", "todo", { after: ["a"] })])])).map((f) => f[1])).toEqual(["progress-shape"]);
  });

  test("a repeated item is no target, and what it names is not looked up; items in a repeated stage are", () => {
    const codes = (progress: unknown) => short(found(repoOf(TASKS, progress)));
    expect(codes(progressOf([stage("x", [item("x", "todo", { after: ["zz"] }), item("b", "todo", { after: ["x"] })])]))).toEqual([
      "progress.stages[0].items[0].id progress-repeated-id",
      "progress.stages[0].items[1].after[0] progress-unknown-id",
    ]);
    expect(codes(progressOf([stage("s", []), stage("s", [item("a", "todo", { after: ["zz"] }), item("b", "todo", { after: ["a"] })], { task: "zz" })], { questions: [{ id: "s", text: "", blocks: ["zz"] }] }))).toEqual([
      "progress.stages[1].id progress-repeated-id",
      "progress.stages[1].items[0].after[0] progress-unknown-id",
      "progress.questions[0].id progress-repeated-id",
    ]);
  });

  test("a broken list hides no finding behind others: its ids are not looked up", () => {
    const linked = progressOf([stage("s", [item("a", "done")], { task: "t" })]);
    expect(short(found(repoOf({ ...planOf([]), tasks: {} }, linked)))).toEqual(["tasks bad-shape"]);
    expect(short(found(repoOf({ ...planOf([]), tasks: null }, linked)))).toEqual(["tasks bad-shape"]);
    expect(short(found(repoOf("[]", linked)))).toEqual(["plan bad-shape"]);
    const { tasks: _, ...none } = planOf([]);
    expect(short(found(repoOf(none, linked)))).toEqual(["progress.stages[0].task progress-unknown-id"]);
    expect(short(found(repoOf(TASKS, progressOf({}, { questions: [{ id: "q", text: "", blocks: ["a"] }] }))))).toEqual(["progress.stages progress-shape"]);
    expect(short(found(repoOf(TASKS, progressOf([stage("s", {}), stage("u", [item("b", "todo", { after: ["a"] })])]))))).toEqual(["progress.stages[0].items progress-shape"]);
  });

  test("progress-loop: one finding for the file, with five ids at most", () => {
    const loop = (list: Obj[]) => findingsOf(progressOf([stage("s", list)]));
    const said = (ids: string) => [["progress.stages", "progress-loop", `no order of these items keeps every \`after\`: ${ids}`]];
    const after = (id: string, ...ids: string[]) => item(id, "todo", { after: ids });
    expect(loop([after("a", "a")])).toEqual(said("a"));
    expect(loop([after("c", "b"), after("a", "b"), after("b", "a"), item("d")])).toEqual(said("c, a, b"));
    // The status does not matter.
    expect(loop([item("a", "done", { after: ["b"] }), item("b", "done", { after: ["a"] })])).toEqual(said("a, b"));
    expect(loop(Array.from({ length: 7 }, (_, i) => after(`i${i}`, `i${(i + 1) % 7}`)))).toEqual(said("i0, i1, i2, i3, i4 and 2 more"));
    // A long chain with its first item last has an order.
    const chain = Array.from({ length: 20000 }, (_, i) => (i === 19999 ? item(`i${i}`) : after(`i${i}`, `i${i + 1}`)));
    expect(loop(chain)).toEqual([]);
    const repo = repoOf(TASKS, progressOf([stage("s", [after("a", "a")])]));
    expect([run(["update"], repo).code, run(["check"], repo).code, run(["summary"], repo).code, run(["snapshot"], repo).code]).toEqual([0, 1, 0, 0]);
  });

  test("the order: the plan file first, then the keys of the progress format, note and unknown keys", () => {
    const repo = repoOf(
      [task("u", "todo"), { ...task("t", "todo", { makes: ["src/beds/none.ts"] }), zz: 1 }],
      {
        zz: 1, aa: 1, note: 1,
        questions: [{ blocks: ["b", "zz"], by: "x", who: 1, text: 1, id: "q", zz: 1, note: 1 }],
        stages: [{ zz: 1, note: 1, items: [{ waits: 1, after: ["b"], status: "todo", name: 1, id: "a" }, item("b", "todo", { after: ["a"] })], end: "x", start: "y", task: "x", name: 1, id: "s" }],
        source: 1, format: 1,
      },
    );
    expect(short(found(repo))).toEqual([
      "tasks[1].zz bad-shape",
      "progress.source progress-shape",
      "progress.stages progress-loop",
      "progress.stages[0].name progress-shape",
      "progress.stages[0].task progress-unknown-id",
      "progress.stages[0].start progress-shape",
      "progress.stages[0].end progress-shape",
      "progress.stages[0].items[0].name progress-shape",
      "progress.stages[0].items[0].waits progress-shape",
      "progress.stages[0].note progress-shape",
      "progress.stages[0].zz progress-shape",
      "progress.questions[0].text progress-shape",
      "progress.questions[0].who progress-shape",
      "progress.questions[0].by progress-shape",
      "progress.questions[0].blocks[1] progress-unknown-id",
      "progress.questions[0].note progress-shape",
      "progress.questions[0].zz progress-shape",
      "progress.note progress-shape",
      "progress.aa progress-shape",
      "progress.zz progress-shape",
    ]);
  });

  test("task-status-differs is at its place among the findings of the plan file", () => {
    const repo = repoOf(
      [task("t", "todo", { makes: ["src/beds/none.ts", "tools/x.ts"] }), task("u", "done", { makes: ["src/shed/none.ts"] })],
      progressOf([stage("s", [item("a", "done")], { task: "t" }), stage("r", [item("b", "todo", { after: ["b"] })])]),
    );
    expect(short(found(repo))).toEqual(["tasks[0].status task-done-missing", "tasks[0].status task-status-differs", "tasks[1].status task-done-missing", "progress.stages progress-loop"].flatMap((x, i) => (i === 2 ? ["tasks[0].makes[1] task-path-unowned", x] : [x])));
  });

  test("the fix lines", () => {
    const repo = repoOf(TASKS, progressOf([stage("s", [item("a", "todo", { after: ["a", "zz"], x: 1 }), item("a")])]));
    const lines = run(["check"], repo).stderr.split("\n").filter((l) => l.startsWith("  fix: progress"));
    expect(lines).toEqual([
      "  fix: progress-loop: take entries out of after until these items can be put in an order",
      "  fix: progress-unknown-id: name an existing item in after and blocks, and a task of the plan in task; or remove the id",
      "  fix: progress-shape: give the field at that place in progress.json the type and form of the progress format, or remove an unknown key",
      "  fix: progress-repeated-id: give each stage, item and question in progress.json an id of its own",
    ]);
  });
});

describe("an error in the progress file", () => {
  const good = progressOf([stage("s", [item("a", "done")], { task: "t" })]);

  test("update and check exit with 2; the page stays as it is, and none is made", () => {
    const repo = repoOf([task("t")], good);
    const bad = JSON.stringify({ ...good, format: 2 });
    writeFileSync(join(repo, PROGRESS), bad);
    const out = run(["update"], repo);
    expect([out.code, out.stdout]).toEqual([2, ""]);
    expect(out.stderr).toBe(
      "progress.format: progress-shape [error] `format` must be 1\n" +
        `update: ${PROGRESS} has errors, so ${PAGE} was not written\n  fix: correct ${PROGRESS}, then run update again\n`,
    );
    expect(existsSync(join(repo, PAGE))).toBe(false);
    writeFileSync(join(repo, PROGRESS), JSON.stringify(good));
    expect(run(["update"], repo).code).toBe(0);
    const page = readFileSync(join(repo, PAGE));
    writeFileSync(join(repo, PROGRESS), bad);
    expect([run(["update"], repo).code, run(["check"], repo).code, run(["summary"], repo).code]).toEqual([2, 2, 2]);
    expect(run(["summary"], repo).stdout).toBe("");
    expect(run(["check"], repo).stderr).not.toContain("page outdated");
    expect(readFileSync(join(repo, PAGE)).equals(page)).toBe(true);
  });

  test("update names the files that have errors, by the finding and not by its place", () => {
    const last = (plan: unknown, progress?: unknown) => run(["update"], repoOf(plan, progress)).stderr.split("\n").slice(-3, -1);
    const both = `${PLAN} and ${PROGRESS}`;
    expect(last([{ ...task("t", "done"), x: 1 }], { ...good, x: 1 })).toEqual([`update: ${both} have errors, so ${PAGE} was not written`, `  fix: correct ${both}, then run update again`]);
    const planOnly = [`update: the plan has errors, so ${PAGE} was not written`, `  fix: correct ${PLAN}, then run update again`];
    expect(last({ ...planOf([task("t")]), progress: 1 }, good)).toEqual(planOnly);
    expect(last({ ...planOf([]), progress: 1 })).toEqual(planOnly);
  });

  test("a file that is not JSON: one line, exit 2 and nothing on standard output", () => {
    const repo = repoOf([task("t")], "{");
    for (const args of [["check"], ["check", "--no-page"], ["update"], ["summary"], ["snapshot"], ["report"]]) {
      const out = run(args, repo);
      expect([out.code, out.stdout], args.join(" ")).toEqual([2, ""]);
      expect(out.stderr).toMatch(/^codeplan: docs\/codeplan\/progress\.json is not valid JSON: [^\n]+\n$/);
    }
    expect(existsSync(join(repo, PAGE))).toBe(false);
    for (const args of [["draft"], ["stamps"]]) expect(run(args, repo)).toEqual(run(args, repoOf([task("t")])));
    // The plan file and the page place come first.
    writeFileSync(join(repo, PAGE), "mine");
    expect(run(["check"], repo).stderr).toContain("not a codeplan page");
    writeFileSync(join(repo, PLAN), "{");
    expect(run(["check"], repo).stderr).toContain("plan.json is not valid JSON");
  });

  test("a directory is not JSON; a link to nothing is no file; with no plan file it is not read", () => {
    const repo = repoOf([task("t", "todo")]);
    mkdirSync(join(repo, PROGRESS));
    expect([run(["check"], repo).code, run(["check"], repo).stderr.startsWith("codeplan: docs/codeplan/progress.json is not valid JSON")]).toEqual([2, true]);
    rmSync(join(repo, PROGRESS), { recursive: true });
    symlinkSync("nowhere", join(repo, PROGRESS));
    expect([run(["update"], repo).code, run(["check"], repo).code]).toEqual([0, 0]);
    const none = repoOf(null, "{");
    expect([run(["update"], none).code, run(["check"], none).code, short(found(none))]).toEqual([0, 1, ["plan no-plan"]]);
  });

  test("no status is counted: the written one, or null", () => {
    const tasks = [task("rota"), task("frost", "done", { makes: ["src/beds/none.ts"] }), task("pump", "late")];
    const stages = [stage("s", [item("a", "doing")], { task: "rota" }), stage("r", [item("b", "doing")], { task: "frost" }), stage("p", [item("c", "done")], { task: "pump" })];
    const repo = repoOf(tasks, { format: 2, stages });
    expect(short(found(repo))).toEqual(["tasks[1].status task-done-missing", "tasks[2].status bad-shape", "progress.format progress-shape"]);
    const taken = run(["snapshot"], repo);
    expect([taken.code, (JSON.parse(taken.stdout) as Obj).plan, statuses(repo)]).toEqual([0, "invalid", { rota: null, frost: "done", pump: null }]);
    const base = join(tempDir(), "base.json");
    writeFileSync(base, taken.stdout);
    for (const args of [["report"], ["report", "--base", base]]) {
      const out = run(args, repo);
      expect(out.code).toBe(0);
      expect(out.stdout).toContain("| rota |  |  |\n| frost | done | 0 of 1 |\n| pump |  |  |\n");
    }
    writeFileSync(join(repo, PLAN), JSON.stringify(planOf(tasks.map((t) => task(t.id)))));
    writeFileSync(join(repo, PROGRESS), JSON.stringify(progressOf(stages)));
    const out = run(["report", "--base", base], repo);
    expect([out.code, out.stdout.includes("| rota | doing |  |\n| frost | doing |  |\n| pump | done |  |\n")]).toEqual([0, true]);
  });
});

describe("the same status in every output", () => {
  const tasks = [task("rota", "done", { parts: ["beds"], makes: ["src/beds/dig.ts", "src/beds/none.ts"] }), task("frost", undefined, { parts: ["shed"] }), task("talks", "todo")];
  const progress = progressOf([
    stage("s1", [item("a", "done"), item("b", "todo", { waits: "</script>" })], { task: "rota", start: "2026-11-02", end: "2026-11-20", note: "kept" }),
    stage("s2", [item("c", "blocked")], { task: "frost" }),
  ], { source: "tools/plan.toml", questions: [{ id: "q", text: "Which?" }] });

  test("the page, check, summary, snapshot and report", () => {
    const repo = repoOf(tasks, progress);
    expect(run(["update"], repo).code).toBe(0);
    const { block } = readBlock(readFileSync(join(repo, PAGE), "utf8")) as { block: any };
    expect(Object.keys(block)).toEqual(["format", "plan", "measure", "orphans", "unwatched", "tasks", "parts", "zones", "progress"]);
    expect([block.format, block.progress]).toEqual([3, progress]);
    // A written key stays at its place; a new one is the last.
    expect(block.plan.tasks.map((t: Obj) => [Object.keys(t).join(" "), t.status])).toEqual([["id name status parts makes", "doing"], ["id name parts status", "todo"], ["id name status", "todo"]]);
    expect(block.tasks.map((t: Obj) => t.number)).toEqual([1, 2, 3]);
    expect(block.parts).toEqual([{ id: "beds", state: "now" }, { id: "shed", state: "next" }]);
    const v = openViewer(join(repo, PAGE));
    expect(v.card("beds").getAttribute("data-state")).toBe("now");
    expect(readFileSync(join(repo, PAGE), "utf8").split("</script>")).toHaveLength(4);

    const out = run(["check"], repo);
    expect([out.code, out.stderr]).toEqual([0, 'tasks[0].status: task-status-differs [info] task "rota": the items in progress.json give doing, and that is used\n  fix: task-status-differs: remove the status of the task from the plan file: its items give it\n']);
    expect(statuses(repo)).toEqual({ rota: "doing", frost: "todo", talks: "todo" });
    expect(run(["summary"], repo).stdout).toContain("| Task rota | rota | doing | 1 of 2 | Beds |\n| Task frost | frost | todo |  | Shed |\n");
    expect(run(["report"], repo).stdout).toContain("| rota | doing | 1 of 2 |\n| frost | todo |  |\n");
    // Nothing of the file but the statuses is in them.
    for (const args of [["summary"], ["snapshot"], ["report"]]) expect(run(args, repo).stdout, args[0]).not.toMatch(/blocked|s1|Which|toml/);
  });

  test("the counted status decides what check says of the files", () => {
    const repo = repoOf([task("t", undefined, { makes: ["src/beds/dig.ts", "src/beds/none.ts"] })], progressOf([stage("s", [item("a", "done")], { task: "t" })]));
    expect(found(repo).map((d) => [d.at, d.code, d.message])).toEqual([["tasks[0].status", "task-done-missing", 'task "t": the status is done and 1 of 2 files in `makes` are in the repository']]);
    writeFileSync(join(repo, PROGRESS), JSON.stringify(progressOf([stage("s", [item("a", "blocked")], { task: "t" })])));
    expect(short(found(repo))).toEqual(["tasks[0].status task-todo-has-files"]);
  });

  test("check says the page is outdated after any change of the file's value, and not after one of its spaces", () => {
    const repo = repoOf(tasks, progress);
    expect([run(["update"], repo).stdout, run(["update"], repo).stdout]).toEqual([`update: wrote ${PAGE}\n`, `update: ${PAGE} is up to date\n`]);
    writeFileSync(join(repo, PROGRESS), JSON.stringify(progress, null, 4));
    expect(run(["check"], repo).code).toBe(0);
    for (const change of [(p: Obj) => (p.stages[0].name = "New"), (p: Obj) => (p.stages[0].items[1].status = "done"), (p: Obj) => (p.questions = [])]) {
      const other = structuredClone(progress);
      change(other);
      writeFileSync(join(repo, PROGRESS), JSON.stringify(other));
      const out = run(["check"], repo);
      expect([out.code, out.stderr.includes("page outdated")]).toEqual([1, true]);
    }
    rmSync(join(repo, PROGRESS));
    expect(run(["check"], repo).code).toBe(2);
  });

  test("help names the progress file", () => expect(run(["help"], "/").stdout.match(/progress\.json is not JSON/g)).toHaveLength(3));
});
