// Planned parts: a part with `planned: true` has no code yet.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { check, run } from "../src/cli.js";
import { runDraft } from "./draft-helpers.js";
import { lines, makeRepo, type Tree } from "./helpers.js";
import { expectPage } from "./page-helpers.js";
import { openViewer } from "./viewer-dom.js";

// Three watched files, a test file and a README. Nothing under src/refund.
const K: Tree = {
  "package.json": lines(1),
  "README.md": lines(1),
  "src/shop/cart.ts": lines(3),
  "src/shop/pay.ts": lines(2),
  "src/shop/cart.test.ts": lines(1),
  "src/auth/login.ts": lines(4),
};
const PLAN_FILE = "docs/codeplan/plan.json";
const PAGE_FILE = "docs/codeplan/codeplan.html";

type Item = Record<string, unknown>;
interface Plan {
  parts: Item[];
  scenarios: { steps: Item[] }[];
}

// The plan every case starts from; `change` edits a fresh copy.
function planWith(change: (plan: Plan) => void = () => {}): Plan {
  const plan = {
    format: 1,
    name: "shopfront",
    about: "",
    parts: [
      { id: "shop", name: "Shop", about: "", paths: ["src/shop/**"], uses: [{ to: "refund" }] },
      { id: "auth", name: "Auth", about: "", paths: ["src/auth/**"] },
      { id: "refund", name: "Refund", about: "", paths: ["src/refund/**"], planned: true },
    ],
    scenarios: [
      {
        id: "give-back",
        name: "",
        steps: [
          { at: "shop", does: "" },
          { at: "refund", does: "" },
        ],
      },
    ],
  };
  change(plan);
  return plan;
}

const DIAGNOSTIC = /^(\S+): ([a-z-]+) \[(error|warning)\] (.*)$/;

// Writes the plan, runs update and then check.
function checked(plan: Plan, more: Tree = {}) {
  const repo = makeRepo({ ...K, ...more, [PLAN_FILE]: JSON.stringify(plan, null, 2) });
  run(["update"], repo);
  const out = run(["check"], repo);
  const result = check(repo);
  if (result.kind !== "measured") throw new Error(result.message);
  const found = out.stderr
    .split("\n")
    .map((l) => DIAGNOSTIC.exec(l))
    .filter((m): m is RegExpExecArray => m !== null);
  return {
    repo,
    out,
    rows: found.map((m) => [m[1], m[2], m[3]]),
    messages: found.map((m) => m[4]!),
    parts: Object.fromEntries(result.measurement.parts.map((p) => [p.id, [p.files, p.lines]])),
    measurement: result.measurement,
    excluded: result.excluded,
  };
}

const BASE_PARTS = { shop: [2, 5], auth: [1, 4], refund: [0, 0] };

describe("planned parts in check", () => {
  test("a planned part without code gives no finding, and uses and steps may name it", () => {
    const r = checked(planWith());
    expect(r.rows).toEqual([]);
    expect(r.parts).toEqual(BASE_PARTS);
    expect(r.measurement.orphans).toEqual([]);
    expect(r.measurement.contested).toEqual([]);
    expect(r.measurement.unwatched).toEqual([]);
    expect(r.out.code, r.out.stderr).toBe(0);
    expect(r.out.stdout).toContain("check: ok");
  });

  test("a planned part that has received a file is reported once, with one fix line", () => {
    const r = checked(planWith(), { "src/refund/give.ts": lines(2) });
    expect(r.rows).toEqual([["parts[2].planned", "planned-has-files", "warning"]]);
    expect(r.messages[0]).toContain("refund");
    expect(r.parts).toEqual({ ...BASE_PARTS, refund: [1, 2] });
    expect(r.out.code).toBe(1);
    expect(r.out.stderr.split("\n").filter((l) => l.startsWith("  fix: planned-has-files: "))).toHaveLength(1);
    expect(r.out.stderr).not.toContain("undefined");
  });

  test("planned: false is the same as no planned key", () => {
    const r = checked(planWith((p) => (p.parts[2]!.planned = false)));
    expect(r.rows).toEqual([["parts[2].paths", "empty-part", "warning"]]);
    expect(r.messages[0]).toContain("refund");
    expect(r.out.code).toBe(1);
  });

  test.each([["a string", "yes"], ["null", null], ["a number", 1]])(
    "planned as %s is a bad shape, and the part is not planned",
    (_what, value) => {
      const r = checked(planWith((p) => (p.parts[2]!.planned = value)));
      expect(r.rows).toEqual([
        ["parts[2].paths", "empty-part", "warning"],
        ["parts[2].planned", "bad-shape", "error"],
      ]);
      for (const message of r.messages) expect(message).toContain("refund");
      expect(r.parts).toEqual(BASE_PARTS);
      expect(r.excluded).toBe(0);
      expect(r.out.stderr).not.toContain("measurement incomplete");
      expect(r.out.code).toBe(2);
    },
  );

  test("a planned part's start may name a file that is not there yet", () => {
    const r = checked(planWith((p) => (p.parts[2]!.start = "src/refund/index.ts")));
    expect(r.rows).toEqual([]);
    expect(r.out.code, r.out.stderr).toBe(0);
  });

  test("a planned part's start in another part's files is still reported", () => {
    const r = checked(planWith((p) => (p.parts[2]!.start = "src/auth/login.ts")));
    expect(r.rows).toEqual([["parts[2].start", "start-elsewhere", "warning"]]);
    expect(r.messages[0]).toContain("refund");
    expect(r.out.code).toBe(1);
  });

  test("contested files counted in a planned part are files it has", () => {
    const r = checked(
      planWith((p) => {
        p.parts[2]!.id = "basket";
        p.parts[2]!.paths = ["src/shop/**"];
        (p.parts[0]!.uses as Item[])[0]!.to = "basket";
        p.scenarios[0]!.steps[1]!.at = "basket";
      }),
    );
    expect(r.measurement.contested.map((c) => c.path)).toEqual(["src/shop/cart.ts", "src/shop/pay.ts"]);
    expect(r.parts).toEqual({ shop: [0, 0], auth: [1, 4], basket: [2, 5] });
    expect(r.rows).toEqual([
      ["parts[0].paths", "empty-part", "warning"],
      ["parts[2].planned", "planned-has-files", "warning"],
    ]);
    expect(r.messages[0]).toContain("shop");
    expect(r.messages[1]).toContain("basket");
    expect(r.out.code).toBe(1);
  });

  test("a planned part with broken paths gets only the finding for the paths", () => {
    const r = checked(planWith((p) => (p.parts[2]!.paths = [""])));
    expect(r.rows).toEqual([["parts[2].paths[0]", "bad-shape", "error"]]);
    expect(r.messages[0]).toContain("refund");
    expect(r.excluded).toBeGreaterThan(0);
    expect(r.out.stderr).toContain("measurement incomplete");
    expect(r.out.stderr).not.toContain("orphan files: no part owns them");
    expect(r.out.code).toBe(2);
  });

  test("a planned part with a repeated id gets only the finding for the id", () => {
    const r = checked(
      planWith((p) => p.parts.push({ id: "auth", name: "", about: "", paths: ["src/auth/**"], planned: true })),
    );
    expect(r.rows).toEqual([["parts[3].id", "repeated-id", "error"]]);
    expect(r.messages[0]).toContain("auth");
    expect(r.parts).toEqual(BASE_PARTS);
    expect(r.out.code).toBe(2);
  });
});

describe("planned parts on the page", () => {
  test("the box is marked, its line of counts reads planned, and check passes", () => {
    const repo = makeRepo({ ...K, [PLAN_FILE]: JSON.stringify(planWith(), null, 2) });
    expect(run(["update"], repo).code).toBe(0);
    const block = expectPage(repo, PAGE_FILE);
    expect(Object.keys(block.plan.parts[2]!)).toEqual(["id", "name", "about", "paths", "planned"]);
    expect("planned" in block.plan.parts[0]!).toBe(false);
    expect("planned" in block.plan.parts[1]!).toBe(false);

    const v = openViewer(join(repo, PAGE_FILE));
    const counts = (id: string) => v.card(id).querySelector(".counts")!.textContent;
    expect(v.all("[data-planned]").map((e) => [e.getAttribute("data-part"), e.getAttribute("data-planned")])).toEqual([["refund", "true"]]);
    expect([counts("refund"), counts("shop"), counts("auth")]).toEqual(["planned", "5 lines, 2 files", "4 lines, 1 file"]);
    // The dashed line is around the planned part and no other.
    expect(v.all(".dash").map((e) => e.getAttribute("data-of"))).toEqual(["refund"]);
    expect(readFileSync(join(repo, PAGE_FILE), "utf8")).toMatch(/\.dash \{[^}]*stroke-dasharray: [0-9 ]+; \}/);
    expect(run(["check"], repo).code).toBe(0);

    writeFileSync(join(repo, PLAN_FILE), JSON.stringify(planWith((p) => (p.parts[2]!.planned = false)), null, 2));
    expect(run(["update"], repo).code).toBe(0);
    const after = openViewer(join(repo, PAGE_FILE));
    expect(after.all("[data-planned], .dash")).toEqual([]);
    expect(after.card("refund").querySelector(".counts")!.textContent).toBe("0 lines, 0 files");
  });
});

describe("planned parts and draft", () => {
  test("draft writes no planned key", () => {
    const { plan } = runDraft(makeRepo(K));
    expect(plan.parts.length).toBeGreaterThan(0);
    for (const part of plan.parts) expect("planned" in part).toBe(false);
  });
});
