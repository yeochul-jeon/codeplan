// Choosing a part, a task or a scenario: which boxes keep their colour, the
// rings, the info pane, the fragment, the focus and the scrolling.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made, type MadePart } from "./plans.js";
import { inherited, openViewer, rulesOf, won, type Viewer } from "./viewer-dom.js";

const part = (id: string, more: Partial<MadePart> = {}): MadePart => ({ id, name: id.toUpperCase(), lines: 500, files: 3, zone: "core", ...more });
// a uses b, c and the external; b uses a; d uses a. e stands alone.
const MADE: Made = {
  externals: [{ id: "db", name: "Database" }],
  parts: [
    part("a", { about: "Reads {b} from {db}.", uses: ["b", "c", "b", "a", "db"] }),
    part("b", { uses: ["a"] }),
    part("c"),
    part("d", { uses: ["a"] }),
    part("e", { planned: true, files: 0, lines: 0 }),
  ],
  tasks: [
    { id: "one", name: "First", status: "doing", parts: ["a", "b"], makes: ["x.ts", "y.ts", "z.ts"], missing: ["y.ts"] },
    { id: "two", name: "Second", status: "todo", parts: ["a"] },
    { id: "old", name: "Old", status: "done", parts: ["a", "c"] },
    { id: "none", name: "Homeless", status: "todo", parts: [] },
  ],
  scenarios: [
    { id: "go", name: "Go", steps: [{ at: "a", does: "asks" }, { at: "db", does: "keeps" }, { at: "c", does: "writes" }, { at: "a", does: "ends" }] },
    { id: "bare", name: "Bare", steps: [] },
  ],
};
const open = (hash = "", size = { width: 1440, height: 900 }, made = MADE) => openViewer(pageOfData(made), hash, new Map(), size);
const NOTHING = { active: [], rings: [], pressed: [], hash: "", step: "" };
const info = (v: Viewer) => v.all(".info > p, .info h4, .info li").map((e) => e.textContent);

describe("what each choice keeps in colour", () => {
  test("a part: itself, what it uses and what uses it, with a ring for each", () => {
    const v = open();
    v.click('[data-part="a"]');
    expect(v.state()).toMatchObject({ active: ["a", "b", "c", "d"], rings: ["uses b", "uses c", "used-by d", "chosen a"], pressed: ["part a"], hash: "#part=a", history: 1 });
    // The boxes that lose their colour, and the tasks that are not on it.
    expect(v.all(".card[data-off]").map((e) => e.getAttribute("data-part"))).toEqual(["e"]);
    expect([...new Set(v.all("[data-task][data-off]").map((e) => e.getAttribute("data-task")))]).toEqual(["none"]);
    v.click('[data-part="d"]');
    expect(v.state()).toMatchObject({ active: ["a", "d"], rings: ["uses a", "chosen d"], pressed: ["part d"] });
    v.click('[data-part="d"]');
    expect(v.state()).toMatchObject(NOTHING);
    expect(v.all("[data-off], [data-active]")).toEqual([]);
  });

  test("a task: its parts; in a box with cells its own cell; a done task the whole box", () => {
    const v = open("#task=two");
    expect(v.state()).toMatchObject({ active: ["a"], rings: ["task a"], pressed: ["task two"] });
    const cells = () => v.card("a").querySelectorAll("[data-number]").map((e) => [e.getAttribute("data-for"), e.hasAttribute("data-off")]);
    expect(cells()).toEqual([["one", true], ["two", false]]);
    // Every button of another task fades; those of the chosen one do not.
    for (const e of v.all("[data-task]")) expect(e.hasAttribute("data-off")).toBe(e.getAttribute("data-task") !== "two");
    v.navigate("#task=old");
    expect(v.state()).toMatchObject({ active: ["a", "c"], rings: ["task a", "task c"] });
    expect(cells()).toEqual([["one", false], ["two", false]]);
    v.navigate("#task=none");
    expect(v.state()).toMatchObject({ active: [], rings: [], pressed: ["task none"] });
    expect(v.all(".card").every((e) => e.hasAttribute("data-off"))).toBe(true);
  });

  test("a scenario: every part with a step, a ring at the present one, and no task fades", () => {
    const v = open("#scenario=go");
    expect(v.state()).toMatchObject({ active: ["a", "c"], rings: ["step a"], pressed: ["scenario go"] });
    expect(v.all("[data-task][data-off]")).toEqual([]);
    expect(v.all(".card [data-at]").map((e) => [e.closest("button")!.getAttribute("data-part"), e.getAttribute("data-at"), e.getAttribute("aria-current")])).toEqual([["a", "1", "step"], ["a", "4", null], ["c", "3", null]]);
    v.navigate("#scenario=bare");
    expect(v.state()).toMatchObject({ active: [], rings: [], pressed: ["scenario bare"] });
  });
});

describe("the info pane", () => {
  test("a part: counts, state, description, uses, used by and tasks; an external is text", () => {
    const v = open("#part=a");
    expect(v.texts(".info h2")).toEqual(["A"]);
    expect(info(v)).toEqual([
      "500 lines, 3 files, now", "Reads B from Database.",
      "Uses 3 solid ring on the map", "B", "C", "Database outside the repository",
      "Used by 2 dashed ring on the map", "B", "D",
      "3 tasks", "1. First doing", "2. Second todo", "Old done",
    ]);
    expect(v.all(".info [data-go]").map((e) => e.getAttribute("data-go"))).toEqual(["b", "c", "b", "d"]);
    expect(info(open("#part=e"))).toEqual(["planned (no files yet), outside the plan"]);
    expect(v.one('[data-role="info"]').closest("[aria-live]")!.getAttribute("aria-live")).toBe("polite");
    // A planned part that has files, and a plan without tasks.
    expect(info(open("#part=p", undefined, { parts: [part("p", { planned: true, files: 1, lines: 1200 })] }))).toEqual(["planned, 1,200 lines, 1 file"]);
  });

  test("nothing is said of a ring when no box gets one", () => {
    const v = open("#part=a", undefined, { externals: MADE.externals, parts: [part("a", { uses: ["db"] })] });
    expect([info(v), v.state().rings]).toEqual([["500 lines, 3 files", "Uses 1", "Database outside the repository"], ["chosen a"]]);
    // Each uses the other, so the ring is solid; with one more there is a dashed one.
    const both = [part("a", { uses: ["b"] }), part("b", { uses: ["a"] })];
    const w = open("#part=a", undefined, { parts: both });
    expect([info(w), w.state().rings]).toEqual([["500 lines, 3 files", "Uses 1 solid ring on the map", "B", "Used by 1", "B"], ["uses b", "chosen a"]]);
    expect(info(open("#part=a", undefined, { parts: [...both, part("c", { uses: ["a"] })] }))).toContain("Used by 2 dashed ring on the map");
  });

  test("a task: status, files, the files that are not there, and its parts", () => {
    expect(info(open("#task=one"))).toEqual(["doing, 2 of 3 files", "1 file not there yet", "y.ts", "2 parts", "A", "B"]);
    expect(open("#task=one").texts(".info h2")).toEqual(["1. First"]);
    expect([open("#task=old").texts(".info h2"), info(open("#task=old"))]).toEqual([["Old"], ["done", "2 parts", "A", "C"]]);
    expect(info(open("#task=none"))).toEqual(["to do", "no place on the map"]);
  });

  test("a list of seven or more starts closed, with its count", () => {
    const ids = Array.from({ length: 8 }, (_, i) => `q${i}`);
    const made = (n: number): Made => ({
      parts: [part("a", { uses: ids.slice(0, n) }), ...ids.map((id, i) => part(id, { uses: i < n ? ["a"] : [] }))],
      tasks: [{ id: "t", name: "T", status: "todo", parts: ids.slice(0, n), makes: ids, missing: ids.slice(0, n) }],
    });
    const lists = (hash: string, n: number) => open(hash, undefined, made(n)).all(".info details").map((e) => [e.getAttribute("data-list"), e.hasAttribute("open"), e.children[0]!.textContent]);
    expect(lists("#part=a", 6)).toEqual([]);
    expect(lists("#part=a", 7)).toEqual([["uses", false, "Uses 7 solid ring on the map"], ["used-by", false, "Used by 7"]]);
    expect(lists("#task=t", 6)).toEqual([]);
    expect(lists("#task=t", 7)).toEqual([["missing", false, "7 files not there yet"]]);
  });

  test("its buttons choose a part or a task, and the focus goes there", () => {
    const v = open("#part=a");
    v.click('[data-go="d"]');
    expect(v.state()).toMatchObject({ pressed: ["part d"], hash: "#part=d" });
    expect(v.doc.activeElement).toBe(v.card("d"));
    v.click('[data-go="a"]');
    v.click('[data-go-task="old"]');
    expect(v.state()).toMatchObject({ pressed: ["task old"], hash: "#task=old" });
    expect(v.doc.activeElement).toBe(v.one('[data-task="old"]'));
    expect(v.doc.focused.at(-1)!.preventScroll).toBe(true);
  });

  test("Close and Esc end the choice, and the focus goes to the button of what was chosen", () => {
    for (const [kind, id] of [["part", "b"], ["task", "two"], ["scenario", "go"]] as const) {
      for (const end of [(v: Viewer) => v.click('[data-role="close"]'), (v: Viewer) => v.press("Escape")]) {
        const v = open(`#${kind}=${id}`);
        end(v);
        expect(v.state()).toMatchObject(NOTHING);
        expect(v.all(".info")).toEqual([]);
        expect(v.doc.activeElement).toBe(v.one(`button[data-${kind}="${id}"]`));
        expect(v.doc.focused.at(-1)!.preventScroll).toBe(true);
      }
    }
    const v = open("#part=a");
    for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) v.press("Escape", mod);
    expect(v.state().pressed).toEqual(["part a"]);
  });

  // The stand-in lays nothing out: these are the rules that keep Close in one
  // line, as wide as its word, and break the name, also inside a word.
  test("a long name breaks in its own column, and Close stays in one line, with a progress file and without", () => {
    const name = `${"a long name ".repeat(12)}${"x".repeat(120)}`;
    const made: Made = { parts: [part("a", { name })], tasks: [{ id: "one", name, status: "todo", parts: ["a"] }], scenarios: [{ id: "go", name, steps: [{ at: "a", does: "asks" }] }] };
    const progress = { format: 1, stages: [{ id: "s", name, items: [{ id: "i", name: "Item", status: "todo", task: "one" }] }] };
    for (const [plan, hashes] of [[made, ["#part=a", "#task=one", "#scenario=go"]], [{ ...made, progress }, ["#part=a", "#task=one", "#scenario=go"]]] as const) {
      const rules = rulesOf(readFileSync(pageOfData(plan), "utf8"));
      for (const hash of hashes) for (const width of [1440, 1366, 360]) {
        const v = open(hash, { width, height: 900 }, plan);
        const [head, title, close] = [v.one(".info .head"), v.one(".info h2"), v.one('.info [data-role="close"]')];
        expect(title.textContent, hash).toContain(name);
        expect(close.textContent).toBe("Close");
        expect([won(rules, head, "display"), won(rules, head, "flex-wrap")]).toEqual(["flex", undefined]);
        expect(["white-space", "overflow-wrap"].map((k) => inherited(rules, title, k))).toEqual([undefined, "anywhere"]);
        expect(["white-space", "min-width", "overflow"].map((k) => won(rules, close, k)), `${hash} ${width}`).toEqual(["nowrap", undefined, undefined]);
      }
    }
  });

  test("in a narrow window the height of the pane is kept free at the end of the page", () => {
    const v = open("#part=a", { width: 700, height: 900 });
    const free = () => [v.app.style.paddingBottom, v.doc.documentElement.style.scrollPaddingBottom];
    expect(free()).toEqual(["min(46vh, 343px)", "min(46vh, 343px)"]);
    // A list that opens makes the pane higher.
    v.doc.contentHeight = 900;
    v.app.dispatch("toggle");
    expect(free()).toEqual(["min(46vh, 903px)", "min(46vh, 903px)"]);
    expect(won(rulesOf(readFileSync(pageOfData(MADE), "utf8")), v.one(".info"), "max-height")).toBe("46vh");
    v.press("Escape");
    expect(free()).toEqual(["", ""]);
    expect(open("#part=a").app.style.paddingBottom).toBe("");
  });
});

// Each cell of the table: a fragment when the page opens, and later when a
// part is chosen already.
describe("the fragment", () => {
  const D = ["part d"];
  const TABLE: [string, first: string[], later: string[]][] = [
    ["", [], []],
    ["#", [], []],
    ["#part=a", ["part a"], ["part a"]],
    ["#task=one", ["task one"], ["task one"]],
    ["#scenario=go", ["scenario go"], ["scenario go"]],
    ["#scenario=go&step=3", ["scenario go"], ["scenario go"]],
    ["#scenario=bare", ["scenario bare"], ["scenario bare"]],
    // An id that is not there.
    ["#part=nope", [], D],
    ["#part=db", [], D],
    ["#task=nope", [], D],
    ["#scenario=nope", [], D],
    ["#part=constructor", [], D],
    ["#task=__proto__", [], D],
    // The first key that is there decides, also when its id is not there.
    ["#scenario=go&task=one&part=a", ["scenario go"], ["scenario go"]],
    ["#part=a&task=one", ["task one"], ["task one"]],
    ["#scenario=nope&task=one", [], D],
    ["#task=nope&part=a", [], D],
    // The last of two equal keys.
    ["#part=a&part=b", ["part b"], ["part b"]],
    ["#part=a&part=nope", [], D],
    // Keys the page does not know, with and without one that it knows.
    ["#picture=raised", [], D],
    ["#picture=plane", [], D],
    ["#picture", [], D],
    ["#other=1", [], D],
    ["#scenario", [], D],
    ["#picture=raised&scenario=go", ["scenario go"], ["scenario go"]],
    ["#picture=raised&task=one", ["task one"], ["task one"]],
    ["#%70art=%61", ["part a"], ["part a"]],
    ["#part=%E0%A4%A", [], D],
  ];
  test.each(TABLE)("%s", (hash, first, later) => {
    const v = open(hash);
    expect(v.state()).toMatchObject({ pressed: first, hash });
    expect(v.places()).toEqual(open().places());
    const w = open("#part=d");
    w.navigate(hash);
    expect(w.state()).toMatchObject({ pressed: later, hash });
  });
  test.each([["", 1], ["&step=3", 3], ["&step=03", 3], ["&step=0", 1], ["&step=5", 1], ["&step=x", 1], ["&step=1.5", 1], ["&step=", 1]] as const)("#scenario=go%s opens step %i, first and later", (more, k) => {
    expect(open(`#scenario=go${more}`).state().step).toMatch(new RegExp(`^${k}/4 `));
    const v = open("#scenario=go&step=2");
    v.navigate(`#scenario=go${more}`);
    expect(v.state().step).toMatch(new RegExp(`^${k}/4 `));
  });

  test("choosing keeps nothing but the fragment", () => {
    const v = open();
    v.click('[data-part="a"]');
    v.click('[data-task="two"]');
    v.click('[data-scenario="go"]');
    v.press("ArrowRight");
    expect(v.location.hash).toBe("#scenario=go&step=2");
    expect(v.history.length).toBe(1);
    expect(v.storage).toEqual(new Map());
    v.click('[data-scenario="bare"]');
    expect(v.location.hash).toBe("#scenario=bare");
    v.press("Escape");
    expect(v.location.hash).toBe("");
  });
});

test("a step scrolls to its part by the least, however it is shown; nothing else scrolls", () => {
  const to = (id: string) => ({ part: id, options: { block: "nearest" } });
  const v = open("#scenario=go&step=3");
  const seen = () => v.doc.scrolls.splice(0);
  expect(seen()).toEqual([to("c")]);
  v.press("ArrowRight");
  v.click('[data-role="prev"]');
  expect(seen()).toEqual([to("a"), to("c")]);
  // A step outside the repository has no part to scroll to.
  v.click('.info [data-at="2"]');
  expect(seen()).toEqual([]);
  v.navigate("#scenario=go");
  expect(seen()).toEqual([to("a")]);
  v.resize(700, 900);
  v.wait(150);
  expect(seen()).toEqual([to("a")]);
  for (const hash of ["#part=a", "#task=one", ""]) v.navigate(hash);
  v.click('[data-part="b"]');
  v.click('[data-task="two"]');
  v.press("Escape");
  expect(seen()).toEqual([]);
});

test("an address that chooses nothing else changes nothing: lists stay open and the page stays where it is", () => {
  const many = Array.from({ length: 8 }, (_, i) => `p${i}`);
  const made: Made = { parts: many.map((id) => part(id, { uses: many })), scenarios: [{ id: "s", name: "S", steps: [{ at: "p1", does: "" }, { at: "p2", does: "" }] }] };
  const v = open("#part=p1", { width: 1440, height: 900 }, made);
  const pane = v.one('[data-role="info"]');
  v.one('details[data-list="uses"]').setAttribute("open", "");
  for (const hash of ["#part=nope", "#task=nope", "#picture=raised", "#part=p1"]) {
    v.navigate(hash);
    expect(v.one('[data-role="info"]'), hash).toBe(pane);
    expect(v.one('details[data-list="uses"]').hasAttribute("open"), hash).toBe(true);
  }
  v.navigate("#scenario=s&step=2");
  const scrolls = v.doc.scrolls.length;
  for (const hash of ["#scenario=nope", "#scenario=s&step=2", "#other=1"]) v.navigate(hash);
  expect(v.doc.scrolls.length).toBe(scrolls);
  v.navigate("#scenario=s&step=1");
  expect([v.doc.scrolls.length, v.state().step]).toEqual([scrolls + 1, "1/2 P1: "]);
});

describe("what is under the pointer or has the focus of the keyboard", () => {
  const hot = (v: Viewer) => [...new Set(v.all("[data-hot]").map((e) => e.getAttribute("data-part") ?? `task ${e.getAttribute("data-task")}`))].sort();
  const over = (v: Viewer, selector: string) => v.one(selector).dispatch("pointerover");

  test("a box marks the rows of its open tasks, a row the boxes of its task", () => {
    const v = open();
    over(v, '[data-part="a"]');
    expect(hot(v)).toEqual(["task one", "task two"]);
    // What is inside a button counts as the button.
    over(v, '[data-part="b"] .name');
    expect(hot(v)).toEqual(["task one"]);
    over(v, '[data-part="c"]');
    expect(hot(v)).toEqual([]);
    over(v, '[data-role="headline"] [data-task="one"]');
    expect(hot(v)).toEqual(["a", "b"]);
    over(v, '[data-task="old"]');
    expect(hot(v)).toEqual(["a", "c"]);
    over(v, '[data-role="summary"]');
    expect(hot(v)).toEqual([]);
    over(v, '[data-part="a"]');
    v.app.dispatch("pointerleave");
    expect(hot(v)).toEqual([]);
  });

  test("the focus marks the same when it came with the keyboard, and not after a click", () => {
    const v = open();
    v.card("a").focus();
    expect(hot(v)).toEqual([]);
    v.doc.byKeyboard = true;
    v.card("b").focus();
    expect(hot(v)).toEqual(["task one"]);
    v.one('aside [data-task="two"]').focus();
    expect(hot(v)).toEqual(["a"]);
    v.theme().button.focus();
    expect(hot(v)).toEqual([]);
  });

  test("nothing is marked while something is chosen", () => {
    const v = open();
    over(v, '[data-part="a"]');
    v.click('[data-part="a"]');
    expect(hot(v)).toEqual([]);
    over(v, '[data-part="b"]');
    expect(hot(v)).toEqual([]);
    v.press("Escape");
    over(v, '[data-part="b"]');
    expect(hot(v)).toEqual(["task one"]);
  });
});
