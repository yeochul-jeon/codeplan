// Links to addresses outside the repository, of the plan, a part and a task:
// their findings, the addresses that are taken, where the page shows them,
// and that no other output knows of them or of the goal.
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, test } from "vitest";
import { run } from "../src/cli.js";
import { lines, makeRepo, tempDir, type Tree } from "./helpers.js";
import { pageOfData, type Link, type Made } from "./plans.js";
import { fakeWidth, inherited, openViewer, rulesOf, won, type El, type Viewer } from "./viewer-dom.js";

const PLAN = "docs/codeplan/plan.json";
const PAGE = "docs/codeplan/codeplan.html";

// ---- the field

const FINDING = /^(\S+): ([a-z-]+) \[(error|warning|info)\] (.*)$/;
type Obj = Record<string, unknown>;
const planOf = (top: Obj = {}, part: Obj = {}, task: Obj = {}) => ({
  format: 1, name: "orchard", about: "",
  parts: [{ id: "shed", name: "Shed", about: "", paths: ["src/shed/**"], ...part }],
  tasks: [{ id: "oil", name: "Oil", status: "doing", ...task }],
  ...top,
});
const repoOf = (plan: object) => makeRepo({ "package.json": lines(1), "src/shed/a.ts": lines(3), [PLAN]: JSON.stringify(plan) });
function found(plan: object) {
  const repo = repoOf(plan);
  const update = run(["update"], repo);
  const out = run(["check"], repo);
  return { codes: [update.code, out.code], said: out.stderr + update.stderr, rows: out.stderr.split("\n").flatMap((l) => (FINDING.test(l) ? [FINDING.exec(l)!.slice(1)] : [])) as string[][] };
}
const GOOD = { name: "Work plan", url: "https://wiki.example/plan" };
const URL_RULE = "`url` must be a full http:// or https:// address, with no space, backslash or hidden character, and no @ before the path";
// The three places: how a plan has links there, their path, and who has them.
const PLACES: [string, (links: unknown) => object, string, string][] = [
  ["the plan", (links) => planOf({ links }), "links", ""],
  ["a part", (links) => planOf({}, { links }), "parts[0].links", 'part "shed": '],
  ["a task", (links) => planOf({}, {}, { links }), "tasks[0].links", 'task "oil": '],
];

describe.each(PLACES)("the shape of the links of %s", (_, plan, at, who) => {
  test.each<[string, unknown]>([
    ["none", []], ["one", [GOOD]], ["the same twice", [GOOD, GOOD]], ["no name to show", [{ ...GOOD, name: "" }]],
    ["a note", [{ ...GOOD, note: "Ask first. {nobody}" }]], ["braces are no reference", [{ name: "{nobody}", url: "https://wiki.example/{nobody}" }]],
  ])("%s: no finding", (_, links) => expect(found(plan(links))).toMatchObject({ codes: [0, 0], rows: [] }));

  test.each<[string, unknown, [string, string][]]>([
    ["null", null, [["", "`links` must be an array"]]],
    ["an object", GOOD, [["", "`links` must be an array"]]],
    ["a text", "https://wiki.example", [["", "`links` must be an array"]]],
    ["elements that are no objects", ["https://wiki.example", null, [GOOD], GOOD], [["[0]", "a link must be an object"], ["[1]", "a link must be an object"], ["[2]", "a link must be an object"]]],
    ["no name", [{ url: GOOD.url }], [["[0].name", "`name` is required"]]],
    ["no url", [GOOD, { name: "" }], [["[1].url", "`url` is required"]]],
    ["neither", [{}], [["[0].name", "`name` is required"], ["[0].url", "`url` is required"]]],
    ["no strings", [{ url: null, name: 3 }], [["[0].name", "`name` must be a string"], ["[0].url", "`url` must be a string"]]],
    ["a note that is no string", [{ ...GOOD, note: 1 }], [["[0].note", "`note` must be a string"]]],
    ["unknown keys, after all others", [{ zeta: 1, href: "x", note: 1, url: "", name: 1 }], [["[0].name", "`name` must be a string"], ["[0].url", URL_RULE], ["[0].note", "`note` must be a string"], ["[0].href", "unknown key `href`"], ["[0].zeta", "unknown key `zeta`"]]],
  ])("%s", (_, links, want) => {
    expect(found(plan(links))).toMatchObject({ codes: [2, 2], rows: want.map(([place, text]) => [at + place, "bad-shape", "error", who + text]) });
  });
});

test("the findings of links come after the other fields of what has them, before its note", () => {
  const bad = { links: 1, note: 1, extra: 1 };
  const plan = planOf({ ...bad, scenarios: 1 }, { ...bad, uses: 1 }, { ...bad, makes: 1 });
  expect(found(plan).rows.map(([at]) => at)).toEqual([
    "parts[0].uses", "parts[0].links", "parts[0].note", "parts[0].extra", "scenarios",
    "tasks[0].makes", "tasks[0].links", "tasks[0].note", "tasks[0].extra", "links", "note", "extra",
  ]);
});

test("an item with a repeated id has the findings of its links too", () => {
  const plan = planOf();
  const links = [{ name: 1, url: "wiki.example" }];
  const twice = { ...plan, parts: [...plan.parts, { ...plan.parts[0], links }], tasks: [...plan.tasks, { ...plan.tasks[0], links }] };
  expect(found(twice).rows.map(([at, code]) => [at, code])).toEqual([
    ["parts[1].id", "repeated-id"], ["parts[1].links[0].name", "bad-shape"], ["parts[1].links[0].url", "bad-shape"],
    ["tasks[1].id", "repeated-id"], ["tasks[1].links[0].name", "bad-shape"], ["tasks[1].links[0].url", "bad-shape"],
  ]);
});

// ---- the address

// The addresses are those of the table in the specification.
const TAKEN = [
  "https://wiki.example/plan", "HTTPS://wiki.example/plan", "http://wiki.example", "https://wiki.example:8443/a@b?c=d#e", "https://wiki.example?a@b", "https://wiki.example#a@b",
  "https://과수원.example/길", "https://%31%32%37.1/",
];
const REFUSED = [
  "", "wiki.example", "../plan.md", "//wiki.example", "https:wiki.example", "https:/wiki.example", "https:///wiki.example", "https://", "https://?a", "https://#a",
  "javascript:alert(1)", "JaVaScript:alert(1)", "data:text/html,a", "file:///etc/hosts", "ftp://wiki.example", " https://wiki.example",
  "https://user@wiki.example", "https://user:word@wiki.example", "https://@wiki.example", "https://:@wiki.example",
  "https://wiki.example:99999",
];
const HIDDEN = ["\\", " ", "\t", "\n", "\r", "\0", "\u0085", "\u00a0", "\u3000", "\u200b", "\ufeff", "\u202e", "\u2028", "\u007f"];

describe("the address", () => {
  test("those that are taken, in one plan, and those that are refused, each", () => {
    expect(found(planOf({ links: TAKEN.map((url) => ({ name: "x", url })) }))).toMatchObject({ codes: [0, 0], rows: [] });
    const { codes, rows } = found(planOf({ links: REFUSED.map((url) => ({ name: "x", url })) }));
    expect(codes).toEqual([2, 2]);
    expect(rows).toEqual(REFUSED.map((_, i) => [`links[${i}].url`, "bad-shape", "error", URL_RULE]));
  });

  test("a backslash, a space or a hidden character is refused anywhere", () => {
    const all = HIDDEN.flatMap((c) => [`${c}https://wiki.example/a`, `https${c}://wiki.example/a`, `https://${c}wiki.example/a`, `https://wiki${c}.example/a`, `https://wiki.example/a${c}b`, `https://wiki.example/a?b${c}#c`, `https://wiki.example/a${c}`]);
    expect(found(planOf({ links: all.map((url) => ({ name: "x", url })) })).rows).toEqual(all.map((_, i) => [`links[${i}].url`, "bad-shape", "error", URL_RULE]));
  });

  test("what is written is in no output: there may be a secret in it", () => {
    const { said } = found(planOf({ links: [{ name: "x", url: "https://grower:frost77@wiki.example" }] }));
    expect(said).toContain("links[0].url");
    expect(said).not.toMatch(/frost77|grower|wiki\.example/);
  });

  test("with one that is refused no page is written, and the one that is there stays, byte for byte", () => {
    for (const [, plan] of PLACES) for (const url of ["javascript:alert(1)", "https://a@wiki.example"]) {
      const repo = repoOf(plan([{ name: "x", url }]));
      expect([run(["update"], repo).code, existsSync(join(repo, PAGE))]).toEqual([2, false]);
      writeFileSync(join(repo, PLAN), JSON.stringify(plan([GOOD])));
      expect(run(["update"], repo).code).toBe(0);
      const before = readFileSync(join(repo, PAGE));
      writeFileSync(join(repo, PLAN), JSON.stringify(plan([GOOD, { name: "x", url }])));
      expect(run(["update"], repo).code).toBe(2);
      expect(readFileSync(join(repo, PAGE)).equals(before)).toBe(true);
    }
  });
});

// ---- the page

const link = (name: string, url = `https://${name.toLowerCase()}.example/`): Link => ({ name, url });
const item = (id: string) => ({ id, name: `Item ${id}`, status: "todo" });
const PROGRESS = {
  format: 1, source: "plan.toml",
  stages: [
    { id: "s0", name: "Loose", items: [item("z")] },
    { id: "s1", name: "First", task: "oil", items: [item("a"), item("b")] },
    { id: "s2", name: "Second", task: "oil", items: [item("c")] },
    { id: "s3", name: "Empty", task: "far", items: [] },
  ],
};
const MADE: Made = {
  name: "Orchard", about: "An orchard. It is old.",
  parts: [{ id: "shed", name: "Shed", lines: 500, files: 3, uses: ["gate"], links: [link("Doors"), link("Roof")] }, { id: "gate", name: "Gate", lines: 90, files: 1 }],
  tasks: [
    { id: "oil", name: "Oil the gate", status: "doing", parts: ["shed"], links: [link("Can"), link("Can"), link("Rag")] },
    { id: "far", name: "Far away", status: "todo", parts: [], links: [link("Far")] },
    { id: "bare", name: "Bare", status: "todo", parts: ["gate"] },
  ],
  scenarios: [{ id: "walk", name: "Walk", steps: [{ at: "shed", does: "" }] }],
  links: [link("Plan"), link("Sheet")],
  progress: PROGRESS,
};
const { progress: _, ...NO_FILE } = MADE;
const at = (width: number) => ({ width, height: 900 });
const open = (made: Made, hash = "", width = 1440) => openViewer(pageOfData(made), hash, new Map(), at(width), fakeWidth, "2026-11-16");
const texts = (list: El[]) => list.map((e) => e.textContent);
const names = (from: El) => texts(from.querySelectorAll("a bdi:first-child"));
const heads = (from: El) => from.querySelectorAll("h2, h3, h4").filter((h) => h.textContent === "Links").length;
const focused = (v: Viewer) => v.doc.activeElement!;

describe("where the links are", () => {
  test("those of the plan at the end of the list beside the map", () => {
    for (const made of [MADE, NO_FILE, { ...NO_FILE, tasks: [] }]) for (const width of [1440, 700]) {
      const v = open(made, "", width);
      const [head, list] = v.one("aside").children.slice(-2);
      expect([head!.name, head!.textContent, names(list!), heads(v.one("aside"))]).toEqual(["h3", "Links", ["Plan", "Sheet"], 1]);
    }
  });

  test("on the board under Now and To decide, over the source", () => {
    for (const questions of [[], [{ id: "q", text: "Which?" }]]) {
      const board = open({ ...MADE, progress: { ...PROGRESS, questions } }, "#view=board").one(".board");
      expect(board.children.map((e) => e.getAttribute("aria-label") ?? e.className)).toEqual(["figures", "Stages", "below", "Links", "source"]);
      const section = board.children[3]!;
      expect([section.name, section.children[0]!.name, names(section), heads(section)]).toEqual(["section", "h2", ["Plan", "Sheet"], 1]);
      expect(won(rulesOf(readFileSync(pageOfData(MADE), "utf8")), section, "background")).toBe("var(--cp-panel)");
    }
  });

  test("those of a part and of a task in the info pane, before the stages", () => {
    const order = (v: Viewer) => texts(v.all(".info h4")).map((t) => t.replace(/ \w+ ring on the map$/, ""));
    expect([order(open(MADE, "#part=shed")), names(open(MADE, "#part=shed").one(".info"))]).toEqual([["Uses 1", "1 task", "Links", "Stages"], ["Doors", "Roof"]]);
    expect([order(open(MADE, "#task=oil")), names(open(MADE, "#task=oil").one(".info"))]).toEqual([["1 part", "Links", "Stages"], ["Can", "Can", "Rag"]]);
    expect(order(open(NO_FILE, "#task=oil"))).toEqual(["1 part", "Links"]);
    // A task with no place on the map has them after the words that say so.
    const far = open(NO_FILE, "#task=far").one(".info").children;
    expect(texts(far.slice(-3))).toEqual(["no place on the map", "Links", "Far far.example"]);
    for (const hash of ["#part=gate", "#task=bare", "#scenario=walk"]) expect(heads(open(MADE, hash).one(".info")), hash).toBe(0);
  });

  test("those of a task under the items of its first stage alone, also of one without items or a place", () => {
    const opened = (hash: string) => open(MADE, `${hash}&view=board`).all("[data-of-stage]").flatMap((row) => (row.children[1] ? [[row.getAttribute("data-of-stage"), names(row), heads(row)]] : []));
    expect(opened("#task=oil")).toEqual([["s1", ["Can", "Can", "Rag"], 1], ["s2", [], 0]]);
    expect(opened("#task=far")).toEqual([["s3", ["Far"], 1]]);
    expect(opened("#stage=s0")).toEqual([["s0", [], 0]]);
    expect(opened("#part=shed")).toEqual([]);
    const v = open(MADE, "#task=oil&view=board");
    // In one column with the items, beside the small map and not under it.
    const [map, column] = v.one(".detail").children;
    expect([map!.getAttribute("data-view"), v.one(".detail").children.length]).toEqual(["map", 2]);
    expect(column!.children.map((e) => [e.name, e.className])).toEqual([["ul", "items"], ["h3", ""], ["ul", "links"]]);
    const rules = rulesOf(readFileSync(pageOfData(MADE), "utf8"));
    expect([won(rules, column!, "flex"), ...column!.children.map((e) => won(rules, e, "columns"))]).toEqual(["1 1 200px", "3 260px", undefined, undefined]);
    expect(won(rules, column!.children[1]!, "margin-top")).toBe("12px");
    // Without a small map, and without items, where they begin at the top.
    const whole = (made: Made, hash: string) => open(made, hash + "&view=board").one(".detail").children.map((e) => e.children.map((c) => c.className || c.name));
    expect(whole(MADE, "#task=far")).toEqual([["h3", "links"]]);
    const none = { ...MADE, progress: { ...PROGRESS, stages: PROGRESS.stages.map((s) => ({ ...s, items: [] })) } };
    expect(whole(none, "#task=oil")[1]).toEqual(["h3", "links"]);
    expect(won(rules, open(none, "#task=oil&view=board").one(".detail h3"), "margin-top")).toBe("0");
  });

  test("without links, or with none in the array, the word is nowhere and nothing is added", () => {
    const none = (links: Link[] | undefined): Made => ({ ...MADE, links, parts: MADE.parts.map((p) => ({ ...p, links })), tasks: MADE.tasks!.map((t) => ({ ...t, links })) });
    for (const hash of ["", "#part=shed", "#task=oil", "#task=oil&view=board"]) {
      const [empty, without] = [open(none([]), hash), open(none(undefined), hash)];
      expect(empty.app.textContent).toBe(without.app.textContent);
      expect(empty.all("*").length).toBe(without.all("*").length);
      expect([without.all("a"), without.app.textContent.includes("Links"), without.all(".links")]).toEqual([[], false, []]);
    }
  });

  test("seven or more are not folded, in the written order", () => {
    const many = Array.from({ length: 9 }, (_, i) => link(`L${9 - i}`));
    const v = open({ ...MADE, links: many, parts: [{ ...MADE.parts[0]!, uses: [], links: many }], tasks: [{ ...MADE.tasks![0]!, links: many }, MADE.tasks![1]!] }, "#task=oil&view=board");
    for (const from of [v.one("aside > .links"), v.one(".info .links"), v.one(".detail .links"), v.one('section[aria-label="Links"]')]) {
      expect(names(from)).toEqual(many.map((l) => l.name));
      expect(from.closest("details")).toBeNull();
    }
  });
});

describe("a link", () => {
  const shown = (name: string, url: string) => {
    const a = open({ ...NO_FILE, links: [{ name, url }] }).one("aside > .links a");
    return { a, texts: texts(a.children) };
  };

  test.each<[string, string, string[]]>([
    ["Work plan", "https://wiki.example:8443/w?id=3", ["Work plan", "wiki.example:8443"]],
    ["Work plan", "https://%31%32%37.1/", ["Work plan", "127.0.0.1"]],
    ["", "https://wiki.example/w", ["https://wiki.example/w"]],
    [" \n", "HTTPS://WIKI.example", ["https://wiki.example/"]],
    ["", "https://%31%32%37.1/", ["https://127.0.0.1/"]],
    ["Work plan", "https://wiki.example:443/", ["Work plan", "wiki.example"]],
    ["Work plan", "http://wiki.example:80/", ["Work plan", "wiki.example"]],
    ["Work plan", "http://wiki.example:443/", ["Work plan", "wiki.example:443"]],
    ["\u202egnirahS", "https://wiki.example/", ["\u202egnirahS", "wiki.example"]],
    [`</script><b title="x">'"&amp;`, `https://wiki.example/?"'</script>`, [`</script><b title="x">'"&amp;`, "wiki.example"]],
    ["{shed}", "https://wiki.example/{shed}", ["{shed}", "wiki.example"]],
  ])("%j, %s", (name, url, want) => {
    const { a, texts } = shown(name, url);
    expect(texts).toEqual(want);
    expect(a.children.every((e) => e.name === "bdi")).toBe(true);
    expect(["href", "title", "target", "rel"].map((k) => a.getAttribute(k))).toEqual([new URL(url).href, url, "_blank", "noopener noreferrer"]);
  });

  test("a host in Korean is seen as the browser asks for it", () => {
    const { a, texts } = shown("일정", "https://과수원.example:8443/길");
    expect(texts[1]).toMatch(/^xn--[a-z0-9-]+\.example:8443$/);
    expect([texts[1], a.getAttribute("href")]).toEqual([new URL("https://과수원.example:8443/길").host, new URL("https://과수원.example:8443/길").href]);
  });

  test("has the colours of the page, a line under it, and breaks anywhere", () => {
    const rules = rulesOf(readFileSync(pageOfData(MADE), "utf8"));
    const v = open(MADE, "#task=oil&view=board");
    expect(v.all("a").length).toBe(2 + 3 + 3 + 2);
    for (const a of v.all("a")) {
      expect([won(rules, a, "color"), won(rules, a, "text-decoration"), inherited(rules, a, "overflow-wrap")]).toEqual(["var(--cp-ink)", undefined, "anywhere"]);
      expect(won(rules, a.children[1]!, "color")).toBe("var(--cp-dim)");
    }
  });

  test("a click leaves what is chosen, the view and the address", () => {
    for (const [hash, selector] of [["#task=oil&view=board", ".detail a"], ["#task=oil&view=board", 'section[aria-label="Links"] a'], ["#part=shed", ".info a"], ["#scenario=walk&step=1", "aside > .links a"]] as const) {
      const v = open(MADE, hash);
      const look = () => [v.state(), v.app.className, v.app.textContent, v.places()];
      const before = look();
      v.click(selector);
      expect(look(), hash + selector).toEqual(before);
      expect(focused(v)).toBe(v.one(selector));
    }
  });
});

describe("the focus on a link", () => {
  // Each place, with the view it is in.
  const SPOTS: [string, string, string][] = [
    ["the info pane of a part", "#part=shed", ".info a"],
    ["the info pane of a task", "#task=oil", ".info a"],
    ["the list", "", "aside > .links a"],
    ["the list, with a task chosen", "#task=oil", "aside > .links a"],
    ["the end of the board", "#view=board", 'section[aria-label="Links"] a'],
    ["what opens under a stage", "#task=oil&view=board", ".detail a"],
  ];
  test.each(SPOTS)("%s: the same link when the page is drawn again, by where it is written and its place there", (_, hash, selector) => {
    // Every link twice: only the place tells them apart.
    const twice = (links?: Link[]) => links && [links[0]!, links[0]!, links[0]!];
    const made: Made = { ...MADE, links: twice(MADE.links), parts: MADE.parts.map((p) => ({ ...p, links: twice(p.links) })), tasks: MADE.tasks!.map((t) => ({ ...t, links: twice(t.links) })) };
    for (const [i] of [0, 1, 2].entries()) {
      const v = open(made, hash);
      v.all(selector)[i]!.focus();
      for (const width of [700, 1500]) {
        v.resize(width, 900);
        v.wait(150);
        expect(v.all(selector).indexOf(focused(v)), `${i} at ${width}`).toBe(i);
        expect(focused(v).shown).toBe(true);
      }
    }
  });

  test("without a progress file too", () => {
    const v = open(NO_FILE, "#part=shed");
    v.all(".info a")[1]!.focus();
    v.resize(700, 900);
    v.wait(150);
    expect(focused(v)).toBe(v.all(".info a")[1]);
  });

  test("goes to the row of its stage when what is open there is folded away", () => {
    for (const leave of [(v: Viewer) => v.press("Escape"), (v: Viewer) => v.navigate("#task=far&view=board"), (v: Viewer) => v.navigate("#part=shed&view=board")]) {
      const v = open(MADE, "#task=oil&view=board");
      v.all(".detail a")[1]!.focus();
      leave(v);
      expect(focused(v)).toBe(v.one('[data-of-stage="s1"] button'));
    }
  });

  test("goes to the same link in the other view, and comes back", () => {
    const v = open(MADE, "#task=oil");
    const go = (view: string) => v.navigate(view === "board" ? "#task=oil&view=board" : "#task=oil");
    v.all(".info a")[2]!.focus();
    go("board");
    expect(focused(v)).toBe(v.all(".detail a")[2]);
    v.resize(1500, 900);
    v.wait(150);
    go("map");
    expect(focused(v)).toBe(v.all(".info a")[2]);
  });
});

// ---- the other outputs

describe("summary, snapshot and report say the same with a goal and links as without", () => {
  const OLD = JSON.parse(readFileSync(join(import.meta.dirname, "old-output/e2e37b1-no-progress.json"), "utf8")) as { repos: Record<string, { files: Tree }> };
  const self = () => {
    const [root, to] = [join(import.meta.dirname, ".."), tempDir()];
    for (const name of ["package.json", "codeplan.json", "vitest.config.ts", "src", "scripts", "skill", "docs"]) cpSync(join(root, name), join(to, name), { recursive: true, filter: (f) => basename(f) !== "node_modules" });
    return to;
  };
  test.each<[string, () => string]>([["this repository", self], ["quiet", () => makeRepo(OLD.repos["quiet"]!.files)], ["noisy", () => makeRepo(OLD.repos["noisy"]!.files)]])("%s", (_, make) => {
    const repo = make();
    const file = join(repo, PLAN);
    const plan = JSON.parse(readFileSync(file, "utf8")) as Obj & { parts: Obj[]; tasks?: Obj[] };
    const said = () => {
      expect(run(["update"], repo).code).toBe(0);
      return [["summary"], ["snapshot"], ["report"], ["check"]].map((args) => run(args, repo));
    };
    const before = said();
    expect(before[2]!.stdout.length).toBeGreaterThan(100);
    const page = readFileSync(join(repo, PAGE), "utf8");
    const links = [GOOD, { name: "", url: "https://sheets.example/a", note: "x" }];
    const more = { ...plan, goal: `Less work for {${plan.parts[0]!["id"] as string}}.`, links, parts: plan.parts.map((p) => ({ ...p, links })), ...(plan.tasks && { tasks: plan.tasks.map((t) => ({ ...t, links })) }) };
    writeFileSync(file, JSON.stringify(more));
    expect(said()).toEqual(before);
    expect(readFileSync(join(repo, PAGE), "utf8")).not.toBe(page);
    // A reference to nothing is said of the goal as of about.
    writeFileSync(file, JSON.stringify({ ...more, goal: "For {nobody}" }));
    expect(said().map((out) => (out.stdout + out.stderr).includes("{nobody} names no part or external"))).toEqual([true, true, true, true]);
  });
});
