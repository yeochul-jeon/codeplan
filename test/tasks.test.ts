// Tasks: the checks on them in the plan file, the info findings, the task
// pane of the page, and the task tables of summary, snapshot and report.
import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { check, run } from "../src/cli.js";
import { lines, makeRepo, tempDir, type Tree } from "./helpers.js";
import { readBlock } from "./page-helpers.js";
import { openViewer, type Viewer } from "./viewer-dom.js";

const K: Tree = {
  "package.json": lines(1),
  "README.md": lines(1),
  "src/shop/cart.ts": lines(3),
  "src/shop/pay.ts": lines(2),
  "src/shop/cart.test.ts": lines(1),
  "src/auth/login.ts": lines(4),
};
const PLAN = "docs/codeplan/plan.json";
const PAGE = "docs/codeplan/codeplan.html";

interface Task {
  id: string;
  name: string;
  status?: unknown;
  parts?: unknown;
  makes?: unknown;
  [key: string]: unknown;
}
interface Plan {
  format: number;
  name: string;
  about: string;
  parts: Record<string, unknown>[];
  tasks?: unknown;
  [key: string]: unknown;
}

// The base plan. Each call gives a new value, so a case can change it.
const T = (): Plan & { tasks: Task[] } => ({
  format: 1,
  name: "shopfront",
  about: "",
  parts: [
    { id: "shop", name: "Shop", about: "", paths: ["src/shop/**"] },
    { id: "auth", name: "Auth", about: "", paths: ["src/auth/**"] },
    { id: "refund", name: "Refund", about: "", paths: ["src/refund/**"], planned: true },
  ],
  tasks: [
    { id: "refund-flow", name: "Refund flow", status: "doing", parts: ["shop", "refund"], makes: ["src/shop/pay.ts", "src/refund/give.ts"] },
    { id: "login-limit", name: "", status: "done", parts: ["auth"], makes: ["src/auth/login.ts"] },
    { id: "receipts", name: "Receipts", status: "todo" },
  ],
});
const changed = (change: (plan: ReturnType<typeof T>) => void) => {
  const plan = T();
  change(plan);
  return plan;
};
const LEGACY = { id: "legacy", name: "", about: "", paths: [""] };
const MAIL = { id: "mail", name: "", about: "" };
// login-limit is done and one of its two files is not there.
const doneMissing = (plan: ReturnType<typeof T>) => {
  plan.tasks[1]!.makes = ["src/auth/login.ts", "src/auth/limit.ts"];
};

const repoOf = (plan: unknown, tree: Tree = {}) => makeRepo({ ...K, ...tree, [PLAN]: JSON.stringify(plan, null, 2) });
const setPlan = (repo: string, plan: unknown) => writeFileSync(join(repo, PLAN), JSON.stringify(plan, null, 2));

type Row = [at: string, code: string, severity: "error" | "warning" | "info", id?: string];
const FINDING = /^(\S+): ([a-z-]+) \[(error|warning|info)\] (.*)$/;

// Writes the page as a user would, then runs check.
function checked(plan: unknown, tree: Tree = {}) {
  const repo = repoOf(plan, tree);
  run(["update"], repo);
  const out = run(["check"], repo);
  const found = out.stderr
    .split("\n")
    .map((l) => FINDING.exec(l))
    .filter((m): m is RegExpExecArray => m !== null);
  return { repo, out, found };
}

function expectFindings(plan: unknown, rows: Row[], code: 0 | 1 | 2, tree: Tree = {}) {
  const { out, found, repo } = checked(plan, tree);
  expect(found.map((m) => [m[1], m[2], m[3]]), out.stderr).toEqual(rows.map(([at, c, severity]) => [at, c, severity]));
  rows.forEach(([, , , id], i) => {
    if (id !== undefined) expect(found[i]![4]).toContain(`"${id}"`);
  });
  expect(out.code, out.stderr + out.stdout).toBe(code);
  // Every code has its fix line.
  for (const [, c] of rows) expect(out.stderr).toContain(`  fix: ${c}: `);
  return { out, repo };
}

describe("tasks in the plan file", () => {
  test("the base plan has no finding and measures as before", () => {
    const { out } = expectFindings(T(), [], 0);
    expect(out.stdout).toContain("part shop: 2 files, 5 lines\npart auth: 1 files, 4 lines\npart refund: 0 files, 0 lines\n");
    expect(out.stdout.endsWith("check: ok\n")).toBe(true);
    expect(out.stderr).toBe("");
  });

  test("a done task with a file that is not there is an info finding, and check stays ok", () => {
    const { out, found } = checked(changed(doneMissing));
    expect(found.map((m) => [m[1], m[2], m[3]])).toEqual([["tasks[1].status", "task-done-missing", "info"]]);
    expect(found[0]![4]).toMatch(/"login-limit".*\b1 of 2\b/);
    expect(out.code).toBe(0);
    expect(out.stdout.endsWith("check: ok\n")).toBe(true);
    expect(out.stderr).toContain("  fix: task-done-missing: ");
  });

  test("a todo task with a file that is there is an info finding", () => {
    const { out } = expectFindings(
      changed((p) => (p.tasks[2]!.makes = ["src/shop/cart.ts"])),
      [["tasks[2].status", "task-todo-has-files", "info", "receipts"]],
      0,
    );
    expect(out.stdout.endsWith("check: ok\n")).toBe(true);
    expect(out.stderr).toMatch(/1 of 1/);
  });

  test("a doing task gets no finding about its counts", () => {
    expectFindings(changed((p) => (p.tasks[0]!.makes = ["src/refund/a.ts", "src/refund/b.ts"])), [], 0);
  });

  const UNOWNED: Row[] = [["tasks[0].makes[2]", "task-path-unowned", "info", "refund-flow"]];
  test.each<[string, string[], Row[]]>([
    ["a path in no part", ["src/notify/mail.ts"], UNOWNED],
    ["a path outside src, watched by default", ["lib/mail.ts"], UNOWNED],
    ["a test file", ["src/notify/mail.test.ts"], []],
    ["a path under home", ["docs/codeplan/extra.ts"], []],
    ["a path that is not code", ["notes.md"], []],
    ["a path in a dependency directory", ["node_modules/x/index.js"], []],
    ["the same path twice", ["src/notify/mail.ts", "src/notify/mail.ts"], UNOWNED],
  ])("task-path-unowned: %s", (_name, paths, rows) => {
    const { out } = expectFindings(changed((p) => (p.tasks[0]!.makes as string[]).push(...paths)), rows, 0);
    if (rows.length > 0) expect(out.stderr).toContain(`${paths[0]} would be`);
  });

  test("task-path-unowned is not given for a file that is there; the orphan list has it", () => {
    const { out } = expectFindings(
      changed((p) => (p.tasks[0]!.makes as string[]).push("src/notify/mail.ts")),
      [],
      1,
      { "src/notify/mail.ts": lines(1) },
    );
    expect(out.stderr).toContain("orphan files: no part owns them (1)");
  });

  test("task-path-unowned is not given while a part is left out of measurement; the count findings are", () => {
    const unowned = (p: ReturnType<typeof T>) => {
      (p.tasks[0]!.makes as string[]).push("src/notify/mail.ts");
      p.parts.push(LEGACY);
    };
    expectFindings(changed(unowned), [["parts[3].paths[0]", "bad-shape", "error", "legacy"]], 2);
    expectFindings(
      changed((p) => {
        unowned(p);
        doneMissing(p);
      }),
      [
        ["parts[3].paths[0]", "bad-shape", "error", "legacy"],
        ["tasks[1].status", "task-done-missing", "info", "login-limit"],
      ],
      2,
    );
  });

  const push = (path: unknown) => (p: ReturnType<typeof T>) => void (p.tasks[0]!.makes as unknown[]).push(path);
  test.each<[string, (p: ReturnType<typeof T>) => void, Row[], 0 | 2]>([
    ["tasks is null", (p) => void ((p as Plan).tasks = null), [["tasks", "bad-shape", "error"]], 2],
    ["a task is not an object", (p) => void (p.tasks as unknown[]).push("x"), [["tasks[3]", "bad-shape", "error"]], 2],
    ["status in other letters", (p) => void (p.tasks[1]!.status = "Done"), [["tasks[1].status", "bad-shape", "error", "login-limit"]], 2],
    [
      "status in other letters, with a file that is not there",
      (p) => {
        p.tasks[1]!.status = "Done";
        doneMissing(p);
      },
      [["tasks[1].status", "bad-shape", "error", "login-limit"]],
      2,
    ],
    ["status is null", (p) => void (p.tasks[1]!.status = null), [["tasks[1].status", "bad-shape", "error", "login-limit"]], 2],
    ["no status", (p) => void delete p.tasks[2]!.status, [["tasks[2].status", "bad-shape", "error", "receipts"]], 2],
    ["parts is null", (p) => void (p.tasks[0]!.parts = null), [["tasks[0].parts", "bad-shape", "error", "refund-flow"]], 2],
    ["a part that is not an id", (p) => void (p.tasks[0]!.parts = ["shop", "Shop"]), [["tasks[0].parts[1]", "bad-shape", "error", "refund-flow"]], 2],
    ["a part that is not there", (p) => void (p.tasks[0]!.parts = ["shop", "nope"]), [["tasks[0].parts[1]", "unknown-target", "error", "refund-flow"]], 2],
    ["a task id as a part", (p) => void (p.tasks[0]!.parts = ["shop", "receipts"]), [["tasks[0].parts[1]", "unknown-target", "error", "refund-flow"]], 2],
    ["the same part twice", (p) => void (p.tasks[0]!.parts = ["shop", "shop"]), [], 0],
    ["a path from the root", push("/a"), [["tasks[0].makes[2]", "bad-shape", "error", "refund-flow"]], 2],
    ["a path that ends with a slash", push("a/"), [["tasks[0].makes[2]", "bad-shape", "error", "refund-flow"]], 2],
    ["a path with ..", push("a/../b"), [["tasks[0].makes[2]", "bad-shape", "error", "refund-flow"]], 2],
    ["a path with a backslash", push("a\\b"), [["tasks[0].makes[2]", "bad-shape", "error", "refund-flow"]], 2],
    ["makes is a string", (p) => void (p.tasks[0]!.makes = "src/a.ts"), [["tasks[0].makes", "bad-shape", "error", "refund-flow"]], 2],
    ["an unknown key", (p) => void (p.tasks[1]!.due = "2026-12"), [["tasks[1].due", "bad-shape", "error", "login-limit"]], 2],
    ["a note", (p) => void (p.tasks[1]!.note = "ask ops"), [], 0],
    [
      "a part left out of measurement is still a part a task can name",
      (p) => {
        p.parts.push(LEGACY);
        p.tasks[0]!.parts = ["shop", "legacy"];
      },
      [["parts[3].paths[0]", "bad-shape", "error", "legacy"]],
      2,
    ],
  ])("shape: %s", (_name, change, rows, code) => {
    expectFindings(changed(change), rows, code);
  });

  test("a task with the id of an earlier item is a repeated id, and only its shape is checked", () => {
    const withAuth = (p: ReturnType<typeof T>) =>
      void p.tasks.push({ id: "auth", name: "", status: "done", makes: ["src/auth/gone.ts"] });
    const { out } = expectFindings(changed(withAuth), [["tasks[3].id", "repeated-id", "error", "auth"]], 2);
    expect(out.stdout).toContain("part shop: 2 files, 5 lines\npart auth: 1 files, 4 lines\npart refund: 0 files, 0 lines\n");
    expectFindings(
      changed((p) => void p.tasks.push({ id: "receipts", name: "", status: "Done", parts: ["nope"] })),
      [
        ["tasks[3].id", "repeated-id", "error", "receipts"],
        ["tasks[3].status", "bad-shape", "error", "receipts"],
      ],
      2,
    );
    // No unused-external while any id is repeated.
    expectFindings(
      changed((p) => {
        withAuth(p);
        p.externals = [MAIL];
      }),
      [["tasks[3].id", "repeated-id", "error", "auth"]],
      2,
    );
  });

  test("findings come in document order: tasks after scenarios, a note and unknown keys last", () => {
    expectFindings(
      changed((p) => {
        p.tasks[1]!.status = "Done";
        p.note = "n";
        p.zzz = 1;
        p.tasks[2]!.yyy = 1;
      }),
      [
        ["tasks[1].status", "bad-shape", "error", "login-limit"],
        ["tasks[2].yyy", "bad-shape", "error", "receipts"],
        ["zzz", "bad-shape", "error"],
      ],
      2,
    );
  });

  test("a task id is not a target of a use, a step or a reference in a text", () => {
    expectFindings(
      changed((p) => {
        p.parts[0]!.about = "see {receipts}";
        p.parts[0]!.uses = [{ to: "receipts" }];
      }),
      [
        ["parts[0].about", "unknown-reference", "warning", "shop"],
        ["parts[0].uses[0].to", "unknown-target", "error", "shop"],
      ],
      2,
    );
  });

  test("a directory, and a file behind a symbolic link, are not there", () => {
    const { found } = checked(changed((p) => void (p.tasks[1]!.makes = ["src/auth"])));
    expect(found.map((m) => m[2])).toEqual(["task-done-missing"]);

    // src/link is a link to src/auth, so src/link/login.ts can be read.
    const repo = repoOf(changed((p) => void (p.tasks[1]!.makes = ["src/link/login.ts"])));
    symlinkSync("auth", join(repo, "src/link"));
    expect(readFileSync(join(repo, "src/link/login.ts"), "utf8")).toBe(lines(4));
    run(["update"], repo);
    const out = run(["check"], repo);
    expect(out.stderr.split("\n").filter((l) => FINDING.test(l)).map((l) => FINDING.exec(l)!.slice(1, 3))).toEqual([
      ["tasks[1].status", "task-done-missing"],
      ["tasks[1].makes[0]", "task-path-unowned"],
    ]);
    expect(out.code).toBe(0);
  });
});

describe("exit codes with info findings", () => {
  test("a warning beside an info finding: exit 1 and one warning in the summary line", () => {
    const { out } = expectFindings(
      changed((p) => {
        doneMissing(p);
        p.externals = [MAIL];
      }),
      [
        ["externals[0]", "unused-external", "warning", "mail"],
        ["tasks[1].status", "task-done-missing", "info", "login-limit"],
      ],
      1,
    );
    expect(out.stdout).toContain("0 errors, 1 warnings\n");
  });

  test("an info finding does not hide an outdated page", () => {
    const repo = repoOf(T());
    expect(run(["update"], repo).code).toBe(0);
    setPlan(repo, changed(doneMissing));
    const out = run(["check"], repo);
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("page outdated: ");
    expect(out.stdout).toContain("0 errors, 0 warnings, page outdated\n");
  });

  test("update writes the page and prints no finding line", () => {
    const repo = repoOf(changed(doneMissing));
    expect(run(["update"], repo)).toEqual({ code: 0, stdout: `update: wrote ${PAGE}\n`, stderr: "" });
  });

  test("summary prints with exit 0 and gives the info line on standard error", () => {
    const out = run(["summary"], repoOf(changed(doneMissing)));
    expect(out.code).toBe(0);
    expect(out.stderr).toMatch(/^tasks\[1\]\.status: task-done-missing \[info\] /);
  });
});

// ---- the page ----

function pageOf(plan: unknown, tree: Tree = {}) {
  const repo = repoOf(plan, tree);
  const out = run(["update"], repo);
  expect(out.code, out.stderr).toBe(0);
  const file = join(repo, PAGE);
  const text = readFileSync(file, "utf8");
  return { repo, file, text, ...readBlock(text) };
}
const placesOf = (plan: unknown, tree: Tree = {}) => openViewer(pageOf(plan, tree).file).places();

describe("tasks in the page's data block", () => {
  test("the block has the tasks after the counts, with number, colour, marks and missing files, then the states and the zones", () => {
    const { block } = pageOf(T());
    expect(Object.keys(block)).toEqual(["format", "plan", "measure", "orphans", "unwatched", "tasks", "parts", "zones"]);
    expect(block.format).toBe(3);
    expect(block.tasks).toEqual([
      { id: "refund-flow", number: 1, colour: 1, marks: ["shop", "refund"], missing: ["src/refund/give.ts"] },
      { id: "login-limit", number: null, colour: 2, marks: ["auth"], missing: [] },
      { id: "receipts", number: 2, colour: null, marks: [], missing: [] },
    ]);
    expect(block.parts).toEqual([{ id: "shop", state: "now" }, { id: "auth", state: "done" }, { id: "refund", state: "now" }]);
    expect(block.zones).toEqual([{ name: "", lines: 9, parts: ["shop", "auth", "refund"] }]);
  });

  // Sixteen tasks on four parts, enough for a part to be raised; how many of
  // them are doing or done is all that changes.
  test("the status and the name of a task move no part", () => {
    const parts = ["shop", "auth", "refund"].map((id, i) => ({ id, name: ["Shop", "Auth", "Refund"][i], about: "", paths: [`src/${id}/**`] }));
    const withStatus = (status: (i: number) => string, name = "Task") => ({
      format: 1, name: "shopfront", about: "", parts,
      tasks: Array.from({ length: 16 }, (_, i) => ({ id: `t${i}`, name: `${name} ${i}`, status: status(i), parts: i < 13 ? ["shop"] : i < 15 ? ["shop", "auth"] : [] })),
    });
    for (const [width, height] of [[1440, 900], [700, 900], [320, 700]] as const) {
      const places = (plan: unknown) => {
        const v = openViewer(pageOf(plan).file, "", new Map(), { width, height });
        return { at: v.places(), high: v.one('[data-role="map"]').style.height, over: v.one('[data-role="headline"]').getAttribute("style") };
      };
      const want = places(withStatus(() => "todo"));
      for (const n of [1, 2, 3, 5, 8, 16]) expect(places(withStatus((i) => (i < n ? "doing" : "todo"))), `${n} doing, ${width}`).toEqual(want);
      for (const n of [3, 12, 15, 16]) expect(places(withStatus((i) => (i < n ? "done" : "todo"))), `${n} done, ${width}`).toEqual(want);
      expect(places(withStatus((i) => ["done", "doing", "todo"][i % 3]!, "A much longer name for the task")), `names, ${width}`).toEqual(want);
    }
    // A plan without tasks has the parts, and no list of tasks.
    const without = pageOf(changed((p) => void delete (p as Plan).tasks));
    expect(without.block.tasks).toEqual([]);
    expect(openViewer(without.file).all("[data-task], [data-list], [data-state], [data-number]")).toEqual([]);
  });

  test("a changed status makes the page outdated", () => {
    const { repo } = pageOf(T());
    setPlan(repo, changed((p) => void (p.tasks[0]!.status = "done")));
    const out = run(["check"], repo);
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("page outdated: ");
  });

  test("marks adds the part that holds a file of makes, in plan order", () => {
    expect(pageOf(changed((p) => void (p.tasks[0]!.parts = ["refund"]))).block.tasks[0]!.marks).toEqual(["shop", "refund"]);
  });

  test("a path no part would own adds no part, and is among the missing in code unit order", () => {
    const { block } = pageOf(changed((p) => void (p.tasks[0]!.makes as string[]).push("src/notify/mail.ts")));
    expect(block.tasks[0]).toEqual({
      id: "refund-flow",
      number: 1,
      colour: 1,
      marks: ["shop", "refund"],
      missing: ["src/notify/mail.ts", "src/refund/give.ts"],
    });
  });

  test("no page is written for a plan with a repeated task id", () => {
    const repo = repoOf(changed((p) => void p.tasks.push({ id: "auth", name: "", status: "done" })));
    expect(run(["update"], repo).code).toBe(2);
    expect(() => readFileSync(join(repo, PAGE))).toThrow();
  });
});

const pressed = (v: Viewer) => v.state().pressed;

describe("the lists of tasks", () => {
  test("the page is the headline, the summary, the map and the counts, then the list beside them", () => {
    const v = openViewer(pageOf(T()).file);
    const [main, aside] = v.app.children;
    expect(main!.children.map((e) => e.getAttribute("data-role"))).toEqual(["headline", "summary", "map", "counts"]);
    expect(aside!.querySelectorAll("h1, h3, summary").map((e) => e.textContent)).toEqual(["shopfront", "1 to do", "1 done"]);
    // In a narrow window the list is under the map, and the name over it.
    const narrow = openViewer(pageOf(T()).file, "", new Map(), { width: 700, height: 900 });
    expect(narrow.app.className).toBe("narrow tasked busy");
    expect(narrow.app.children[0]!.querySelectorAll("h1")).toHaveLength(1);
    expect(narrow.app.children[1]!.querySelectorAll("h1")).toHaveLength(0);
  });

  test("a button for each task: doing in the headline, todo in the list, done in a closed group", () => {
    const v = openViewer(pageOf(T()).file);
    const ids = (selector: string) => v.all(`${selector} [data-task]`).map((e) => e.getAttribute("data-task"));
    expect(ids('[data-role="headline"]')).toEqual(["refund-flow"]);
    expect(ids("aside")).toEqual(["receipts", "login-limit"]);
    const group = v.one('details[data-list="done"]');
    expect(group.hasAttribute("open")).toBe(false);
    expect(group.children.map((e) => [e.name, e.getAttribute("data-task") ?? e.textContent])).toEqual([["summary", "1 done"], ["button", "login-limit"]]);
    expect(v.state()).toMatchObject({ pressed: [], active: [] });
    // With nothing doing the list says so, and an empty group of done tasks stays.
    const idle = openViewer(pageOf(changed((p) => p.tasks.forEach((t) => (t.status = "todo")))).file);
    expect(idle.texts("aside h3")).toEqual(["0 doing", "3 to do"]);
    expect(idle.texts("summary")).toEqual(["0 done"]);
  });

  test("a row has the number, the name and the parts; a done task the name alone; the files are in the info pane", () => {
    const v = openViewer(pageOf(T()).file);
    const row = (id: string) => {
      const e = v.one(`.row[data-task="${id}"]`);
      return [e.querySelectorAll("path").length > 0, e.querySelector("b")!.textContent, e.querySelector("small")?.textContent ?? null];
    };
    expect(row("refund-flow")).toEqual([true, "Refund flow", "in Shop, Refund"]);
    expect(row("receipts")).toEqual([true, "Receipts", "no place on the map"]);
    expect(row("login-limit")).toEqual([false, "login-limit", null]);
    const first = (id: string) => {
      v.click(`.row[data-task="${id}"]`);
      return v.one('[data-role="info"]').querySelectorAll("p").map((e) => e.textContent);
    };
    expect(first("refund-flow")).toEqual(["doing, 1 of 2 files"]);
    expect(first("login-limit")).toEqual(["done, 1 of 1 file"]);
    expect(first("receipts")).toEqual(["to do", "no place on the map"]);
  });

  test("choosing a task marks its parts, shows the files that are not there, and sets the fragment", () => {
    const v = openViewer(pageOf(T()).file);
    const click = (id: string) => v.click(`.row[data-task="${id}"]`);
    expect(v.app.textContent).not.toContain("src/refund/give.ts");
    click("refund-flow");
    expect(v.state()).toMatchObject({ active: ["refund", "shop"], rings: ["task shop", "task refund"], pressed: ["task refund-flow"], hash: "#task=refund-flow", history: 1 });
    expect(v.app.textContent).toContain("1 file not there yet src/refund/give.ts");

    click("refund-flow");
    expect(v.state()).toMatchObject({ active: [], rings: [], pressed: [], hash: "" });
    expect(v.app.textContent).not.toContain("src/refund/give.ts");

    click("refund-flow");
    v.press("Escape");
    expect(v.state()).toMatchObject({ active: [], pressed: [], hash: "" });

    // Another task takes the place of the chosen one.
    click("refund-flow");
    click("login-limit");
    expect(v.state()).toMatchObject({ active: ["auth"], pressed: ["task login-limit"] });
    expect(v.app.textContent).not.toContain("src/refund/give.ts");
  });

  test("the fragment chooses a task and opens the done group; an unknown id chooses nothing", () => {
    const { file } = pageOf(T());
    const v = openViewer(file, "#task=login-limit");
    expect(v.state()).toMatchObject({ pressed: ["task login-limit"], active: ["auth"], hash: "#task=login-limit" });
    expect(v.one('details[data-list="done"]').hasAttribute("open")).toBe(true);
    expect(openViewer(file, "#task=nope").state()).toMatchObject({ pressed: [], active: [], hash: "#task=nope" });

    // A later unknown id leaves the chosen task; no fragment ends it.
    v.navigate("#task=nope");
    expect(pressed(v)).toEqual(["task login-limit"]);
    v.navigate("#task=refund-flow");
    expect(pressed(v)).toEqual(["task refund-flow"]);
    v.navigate("");
    expect(v.state()).toMatchObject({ pressed: [], active: [] });
  });

  test("the frame changes no letters of a status and has no attribute for the status of a task", () => {
    const { text } = pageOf(T());
    expect(text).not.toMatch(/data-status|text-transform/);
  });
});

describe("a task and a scenario end each other", () => {
  const WITH_SCENARIO = () =>
    changed((p) => {
      p.scenarios = [{ id: "pay", name: "", steps: [{ at: "shop", does: "" }, { at: "auth", does: "" }] }];
      p.parts[0]!.uses = [{ to: "auth" }];
    });
  const TASK = '.row[data-task="refund-flow"]';

  test("the scenarios are after the tasks in the list", () => {
    const v = openViewer(pageOf(WITH_SCENARIO()).file);
    const kinds = v.all("aside button").flatMap((e) => ["data-task", "data-scenario"].filter((k) => e.hasAttribute(k)));
    expect(kinds).toEqual(["data-task", "data-task", "data-scenario"]);
    expect(v.texts("aside h3")).toEqual(["1 to do", "1 scenario"]);
  });

  test("choosing a scenario ends the chosen task", () => {
    const v = openViewer(pageOf(WITH_SCENARIO()).file);
    v.click(TASK);
    v.click('[data-scenario="pay"]');
    expect(v.state()).toMatchObject({ pressed: ["scenario pay"], active: ["auth", "shop"], rings: ["step shop"], hash: "#scenario=pay&step=1" });
    expect(v.app.textContent).not.toContain("src/refund/give.ts");
  });

  test("choosing a task ends the walk-through", () => {
    const v = openViewer(pageOf(WITH_SCENARIO()).file);
    v.click('[data-scenario="pay"]');
    v.click('[data-role="next"]');
    expect(v.state().rings).toEqual(["step auth"]);
    v.click(TASK);
    const chosen = { step: "", pressed: ["task refund-flow"], active: ["refund", "shop"], hash: "#task=refund-flow", disabled: null };
    expect(v.state()).toMatchObject(chosen);
    // The arrow keys now do nothing; Esc ends the task.
    v.press("ArrowRight");
    expect(v.state()).toMatchObject(chosen);
    v.press("Escape");
    expect(v.state().active).toEqual([]);
  });

  test("a fragment with a scenario key opens the scenario and does not look at the task key", () => {
    const { file } = pageOf(WITH_SCENARIO());
    const v = openViewer(file, "#scenario=pay&task=refund-flow");
    expect(v.state().step).toMatch(/^1\/2 /);
    expect(pressed(v)).toEqual(["scenario pay"]);

    v.navigate("#task=receipts");
    expect(v.state()).toMatchObject({ pressed: ["task receipts"], active: [], hash: "#task=receipts" });
    expect(openViewer(file, "#scenario=nope&task=refund-flow").state()).toMatchObject({ pressed: [], step: "" });
  });
});

// ---- summary, snapshot, report ----

const out0 = (repo: string, ...argv: string[]) => {
  const out = run(argv, repo);
  expect(out.code, out.stderr).toBe(0);
  return out.stdout;
};

describe("tasks in the summary", () => {
  const TABLE = [
    "## Tasks",
    "",
    "| Task | Id | Status | Files | Parts |",
    "|---|---|---|---|---|",
    "| Refund flow | refund-flow | doing | 1 of 2 | Shop, Refund |",
    "| login-limit | login-limit | done | 1 of 1 | Auth |",
    "| Receipts | receipts | todo |  |  |",
    "",
    "",
  ].join("\n");

  test("the table is after the parts and before the diagram; without tasks the output is as before", () => {
    const withTasks = out0(repoOf(T()), "summary");
    expect(withTasks).toContain(`\n\n${TABLE}## Diagram\n`);
    const without = out0(repoOf(changed((p) => void delete (p as Plan).tasks)), "summary");
    expect(without).not.toContain("Tasks");
    expect(withTasks.replace(TABLE, "")).toBe(without);
  });

  test("the table is after the scenarios", () => {
    const text = out0(
      repoOf(
        changed((p) => {
          p.scenarios = [{ id: "pay", name: "", steps: [{ at: "shop", does: "" }, { at: "shop", does: "" }] }];
        }),
      ),
      "summary",
    );
    expect(text.indexOf("## Scenarios")).toBeLessThan(text.indexOf("## Tasks"));
    expect(text.indexOf("## Tasks")).toBeLessThan(text.indexOf("## Diagram"));
  });

  test("a name is written as Markdown shows it, and parts come once in the written order", () => {
    const text = out0(
      repoOf(
        changed((p) => {
          p.tasks[0]!.name = "a|b";
          p.tasks[0]!.parts = ["refund", "shop", "refund"];
        }),
      ),
      "summary",
    );
    expect(text).toContain("\n| a\\|b | refund-flow | doing | 1 of 2 | Refund, Shop |\n");
  });

  test("the mermaid diagram is the same with and without tasks", () => {
    expect(out0(repoOf(T()), "summary", "--mermaid")).toBe(
      out0(repoOf(changed((p) => void delete (p as Plan).tasks)), "summary", "--mermaid"),
    );
  });
});

describe("tasks in the snapshot", () => {
  const TASKS = [
    { id: "refund-flow", status: "doing", makes: ["src/refund/give.ts", "src/shop/pay.ts"], missing: ["src/refund/give.ts"] },
    { id: "login-limit", status: "done", makes: ["src/auth/login.ts"], missing: [] },
    { id: "receipts", status: "todo", makes: [], missing: [] },
  ];
  const snap = (repo: string) => JSON.parse(out0(repo, "snapshot")) as Record<string, unknown> & { tasks: unknown[]; diagnostics: Record<string, string>[] };

  test("the tasks come before the findings, with the paths in code unit order", () => {
    const text = out0(repoOf(T()), "snapshot");
    const value = JSON.parse(text) as Record<string, unknown>;
    expect(value.tasks).toEqual(TASKS);
    expect([value.snapshot, value.rules]).toEqual([1, 1]);
    const keys = Object.keys(value);
    expect(keys.indexOf("tasks")).toBe(keys.indexOf("diagnostics") - 1);
    expect(text).toContain(
      '  "tasks": [\n    {\n      "id": "refund-flow",\n      "status": "doing",\n      "makes": [\n        "src/refund/give.ts",\n        "src/shop/pay.ts"\n      ],\n      "missing": [\n        "src/refund/give.ts"\n      ]\n    },\n',
    );
  });

  test("a status that is not one of the three is null; tasks that are not an array, or no plan file, give none", () => {
    const bad = snap(repoOf(changed((p) => void (p.tasks[1]!.status = "Done"))));
    expect(bad.plan).toBe("invalid");
    expect(bad.tasks[1]).toEqual({ id: "login-limit", status: null, makes: ["src/auth/login.ts"], missing: [] });
    expect(snap(repoOf(changed((p) => void ((p as Plan).tasks = null)))).tasks).toEqual([]);
    expect(snap(makeRepo(K)).tasks).toEqual([]);
  });

  test("an info finding is among the findings", () => {
    const { diagnostics } = snap(repoOf(changed(doneMissing)));
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ at: "tasks[1].status", code: "task-done-missing", severity: "info" });
    expect(diagnostics[0]!.fix).not.toBe("");
  });
});

describe("tasks in the report", () => {
  const updated = (plan: unknown, tree: Tree = {}) => {
    const repo = repoOf(plan, tree);
    run(["update"], repo);
    return repo;
  };
  const baseFile = (edit: (snapshot: Record<string, unknown> & { tasks: Record<string, unknown>[] }) => void = () => {}) => {
    const value = JSON.parse(out0(updated(T()), "snapshot"));
    edit(value);
    const file = join(tempDir(), "base.json");
    writeFileSync(file, JSON.stringify(value));
    return file;
  };
  const GIVE = { "src/refund/give.ts": lines(2) };
  // The blocks from "### Changes" on.
  const changes = (text: string) => text.slice(text.indexOf("### Changes"));

  test("without a base: the state line and a table of the tasks", () => {
    expect(out0(updated(T()), "report")).toBe(
      [
        "## codeplan",
        "",
        "check: ok",
        "",
        "### Tasks",
        "",
        "| Task | Status | Files |",
        "|---|---|---|",
        "| refund-flow | doing | 1 of 2 |",
        "| login-limit | done | 1 of 1 |",
        "| receipts | todo |  |",
        "",
        "### JS and TS imports",
        "",
        "3 files read, 0 import paths not resolved, 0 imports to check.",
        "",
      ].join("\n"),
    );
  });

  test("an info finding is listed and the state line stays ok", () => {
    const text = out0(updated(changed(doneMissing)), "report");
    expect(text).toContain("\n\ncheck: ok\n\n### Findings\n\n- tasks\\[1\\].status: task-done-missing [info] ");
  });

  test("a table shows 30 rows and says how many more there are", () => {
    const ids = Array.from({ length: 31 }, (_, i) => `t${String(i + 1).padStart(2, "0")}`);
    const text = out0(
      updated(changed((p) => void (p.tasks = ids.map((id) => ({ id, name: "", status: "todo" }))))),
      "report",
    );
    expect(text).toContain("check: ok");
    expect(text.endsWith("| t30 | todo |  |\n\nAnd 1 more rows.\n\n### JS and TS imports\n\n3 files read, 0 import paths not resolved, 0 imports to check.\n")).toBe(true);
    expect(text).not.toContain("t31");
    expect(text.match(/^\| t\d\d /gm)).toHaveLength(30);
  });

  test("with a base: changed, new and removed tasks after the part changes", () => {
    const head = changed((p) => {
      p.tasks[0]!.status = "done";
      p.tasks.splice(2, 1, { id: "audit", name: "", status: "todo" });
    });
    const text = out0(updated(head, GIVE), "report", "--base", baseFile());
    expect(text).toContain("\ncheck: fails (1 warnings)\n");
    expect(text).toContain("| refund-flow | done | 2 of 2 |\n| login-limit | done | 1 of 1 |\n| audit | todo |  |\n\n### JS and TS imports\n\n4 files read, 0 import paths not resolved, 0 imports to check. In the base: 3, 0, 0.\n\n### Changes");
    expect(changes(text)).toBe(
      [
        "### Changes",
        "",
        "| Part | Files | Lines | Change |",
        "|---|---|---|---|",
        "| refund | 0 → 1 | 0 → 2 | planned, has code |",
        "",
        "| Task | Status | Files | Change |",
        "|---|---|---|---|",
        "| refund-flow | doing → done | 1 of 2 → 2 of 2 | changed |",
        "| audit | todo |  | new |",
        "| receipts | todo |  | removed |",
        "",
      ].join("\n"),
    );
  });

  test("a base from before tasks: every task of the head is new", () => {
    const text = out0(updated(T()), "report", "--base", baseFile((s) => void delete (s as Record<string, unknown>).tasks));
    expect(changes(text)).toContain(
      "No part changed.\n\n| Task | Status | Files | Change |\n|---|---|---|---|\n| refund-flow | doing | 1 of 2 | new |\n| login-limit | done | 1 of 1 | new |\n| receipts | todo |  | new |\n",
    );
  });

  test("a file of makes that is now there is a change with the status written on both sides", () => {
    const text = out0(updated(T(), GIVE), "report", "--base", baseFile());
    expect(changes(text)).toContain("| refund | 0 → 1 | 0 → 2 | planned, has code |\n\n| Task | Status | Files | Change |\n|---|---|---|---|\n| refund-flow | doing → doing | 1 of 2 → 2 of 2 | changed |\n");
    expect(changes(text).match(/\| changed \|/g)).toHaveLength(1);
  });

  test("nothing changed", () => {
    expect(changes(out0(updated(T()), "report", "--base", baseFile()))).toBe("### Changes\n\nNo part changed.\n\nNo task changed.\n");
  });

  test("a task that had no makes writes 0 of 0 on that side", () => {
    const text = out0(updated(changed((p) => void (p.tasks[2]!.makes = ["src/shop/cart.ts"]))), "report", "--base", baseFile());
    expect(changes(text)).toContain("\n| receipts | todo → todo | 0 of 0 → 1 of 1 | changed |\n");
  });

  test("other paths with the same counts are a change", () => {
    const text = out0(
      updated(changed((p) => void (p.tasks[0]!.makes = ["src/shop/cart.ts", "src/refund/give.ts"]))),
      "report",
      "--base",
      baseFile(),
    );
    expect(changes(text)).toContain("\n| refund-flow | doing → doing | 1 of 2 → 1 of 2 | changed |\n");
  });

  test("a plan with an error: task changes are not shown", () => {
    const text = out0(updated(changed((p) => void (p.tasks[1]!.status = "Done"))), "report", "--base", baseFile());
    expect(changes(text)).toBe("### Changes\n\nNo part changed.\n\nThe plan has errors, so task changes are not shown.\n");
  });

  test("no plan file in the head: no task table, and every task of the base is removed", () => {
    const text = out0(makeRepo(K), "report", "--base", baseFile());
    expect(text).not.toContain("### Tasks");
    expect(changes(text)).toContain(
      "| Task | Status | Files | Change |\n|---|---|---|---|\n| refund-flow | doing | 1 of 2 | removed |\n| login-limit | done | 1 of 1 | removed |\n| receipts | todo |  | removed |\n",
    );
  });

  test("no tasks on either side: nothing about tasks", () => {
    const noTasks = changed((p) => void delete (p as Plan).tasks);
    const base = baseFile((s) => void (s.tasks = []));
    expect(changes(out0(updated(noTasks), "report", "--base", base))).toBe("### Changes\n\nNo part changed.\n");
  });

  test.each<[string, (s: { tasks: Record<string, unknown>[] }) => void]>([
    ["tasks is null", (s) => void ((s as Record<string, unknown>).tasks = null)],
    ["two tasks with one id", (s) => void (s.tasks[1]!.id = "refund-flow")],
    ["a status that is not one of the three", (s) => void (s.tasks[1]!.status = "Done")],
    ["makes is not an array of strings", (s) => void (s.tasks[1]!.makes = [1])],
  ])("a base file that cannot be used: %s", (_name, edit) => {
    const out = run(["report", "--base", baseFile(edit)], updated(T()));
    expect(out.code).toBe(2);
    expect(out.stdout).toBe("");
    expect(out.stderr).toContain("cannot be used");
  });
});

test("check gives the tasks it read", () => {
  const result = check(repoOf(T()));
  if (result.kind !== "measured") throw new Error(result.message);
  expect(result.tasks.map((t) => [t.id, t.status, t.parts, t.makes.length - t.missing.length, t.makes.length])).toEqual([
    ["refund-flow", "doing", ["shop", "refund"], 1, 2],
    ["login-limit", "done", ["auth"], 1, 1],
    ["receipts", "todo", [], 0, 0],
  ]);
});
