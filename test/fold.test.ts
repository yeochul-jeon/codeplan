// The button that hides the list beside the map in a wide window: what is
// kept, what the map gains, the line over it, the info pane over it, the
// steps, the focus and the help.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made, type MadeTask } from "./plans.js";
import { fakeWidth, inherited, openViewer, rulesOf, won, type El, type Storage, type Viewer } from "./viewer-dom.js";

const KEY = "codeplan-list";
const HIDDEN = () => new Map([[KEY, "hidden"]]);
const PROGRESS = { format: 1, stages: [{ id: "st", name: "Stage", items: [{ id: "i", name: "Item", status: "todo" }] }] };
// Twelve parts in three zones, higher than the window; p11 stands last.
const PARTS = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Part ${i}`, zone: ["low", "mid", "top"][i % 3]!, lines: 6000 - i * 300, files: 2, uses: i ? ["p0"] : [] }));
const STATUS: MadeTask["status"][] = ["todo", "todo", "todo", "done"];
// Tasks t0 to t3, the first `doing` of them being done; t2 has no place.
const tasksOf = (doing: number, last: MadeTask["status"] = "done") => STATUS.map((s, i): MadeTask => ({ id: `t${i}`, name: `Task ${i}`, status: i < doing ? "doing" : i === 3 ? last : s, parts: i === 2 ? [] : [`p${i}`, `p${i + 4}`] }));
const planOf = (doing: number, progress = false, more: Partial<Made> = {}): Made => ({
  name: "Orchard", about: "An orchard. It is old.", goal: "Pick by hand.", parts: PARTS, tasks: doing < 0 ? [] : tasksOf(doing),
  externals: [{ id: "x", name: "Rain" }],
  scenarios: [{ id: "go", name: "Go", steps: ["p0", "p11", "x", "p5", "p0"].map((at) => ({ at, does: "" })) }],
  links: [{ name: "Plan", url: "https://wiki.example/" }],
  ...(progress && { progress: PROGRESS }), ...more,
});
// Doing 0, 1 and 3 tasks and no tasks at all, each without and with a file.
const CASES = [0, 1, 3, -1].flatMap((doing) => [false, true].map((file) => [`${doing < 0 ? "no tasks" : `${doing} doing`}, ${file ? "a" : "no"} progress file`, doing, file] as const));
const open = (made: Made, storage: Storage = HIDDEN(), hash = "", width = 1440, height = 900) => openViewer(pageOfData(made), hash, storage, { width, height }, fakeWidth, "2026-11-16");
const body = (v: Viewer, selector: string) => v.doc.body.querySelector(selector)!;
const fold = (v: Viewer) => body(v, '[data-role="fold"]');
const theme = (v: Viewer) => body(v, '[data-role="theme"]');
const help = (v: Viewer) => body(v, "#help");
const question = (v: Viewer) => body(v, '[data-role="help"]');
const view = (v: Viewer, name: string) => body(v, `#bar [data-view="${name}"]`);
const size = (v: Viewer, width: number, height = 900) => {
  v.resize(width, height);
  v.wait(150);
};
const has = (v: Viewer) => v.doc.activeElement;
const isBare = (v: Viewer) => v.doc.documentElement.matches(".folded");
const rect = (e: El) => e.getBoundingClientRect();
const main = (v: Viewer) => v.one("main");
// The room at the end of the map. The browser keeps the same free when it
// scrolls to what gets the focus, so that Tab brings no box under the pane.
const room = (v: Viewer) => {
  const { paddingBottom = "", scrollPaddingBottom = "" } = main(v).style;
  expect(scrollPaddingBottom).toBe(paddingBottom);
  return paddingBottom;
};
const kept = (v: Viewer) => [...(v.storage as Map<string, string>)];
const over = (a: El, b: El) => {
  const [p, q] = [rect(a), rect(b)];
  return p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top;
};

describe("the button", () => {
  test.each(CASES)("%s: hides and shows the list, says so, and is kept only when it was pressed", (_, doing, file) => {
    const v = open(planOf(doing, file), new Map(), "#part=p1");
    const look = () => [fold(v).textContent, fold(v).getAttribute("aria-expanded"), isBare(v), kept(v)];
    expect(v.doc.body.querySelectorAll('[data-role="fold"]')).toHaveLength(1);
    const beside = theme(v).parentNode!.children;
    expect(beside[beside.indexOf(theme(v)) + 1]).toBe(fold(v));
    for (let i = 0; i < 2; i++) {
      expect(look()).toEqual(["Hide list", "true", false, []]);
      fold(v).click();
      expect(look()).toEqual(["Show list", "false", true, [[KEY, "hidden"]]]);
      fold(v).click();
    }
    expect([v.location.hash, v.history.length, fold(v).hasAttribute("aria-pressed")]).toEqual(["#part=p1", 1, false]);
  });

  test("a page opens as it was left; another value is none and stays", () => {
    for (const [value, bare] of [["hidden", true], ["shown", false], ["", false], ["HIDDEN", false]] as const) {
      const v = open(planOf(1), new Map([[KEY, value]]));
      expect([isBare(v), kept(v)]).toEqual([bare, [[KEY, value]]]);
    }
  });

  test("with a storage that throws it works while the page is open", () => {
    const v = open(planOf(1, true), "throws");
    for (const bare of [true, false, true]) {
      fold(v).click();
      expect(isBare(v)).toBe(bare);
    }
    view(v, "board").click();
    view(v, "map").click();
    size(v, 700);
    size(v, 1440);
    expect(isBare(v)).toBe(true);
  });

  test("is seen on the map of a wide window alone", () => {
    for (const stored of [new Map<string, string>(), HIDDEN()]) for (const [, doing, file] of CASES) {
      const v = open(planOf(doing, file), new Map(stored));
      for (const [width, there] of [[1366, true], [1365, false], [1440, true], [320, false]] as const) {
        size(v, width);
        expect(fold(v).shown, String(width)).toBe(there);
      }
      if (!file) continue;
      size(v, 1440);
      view(v, "board").click();
      expect([fold(v).shown, isBare(v)]).toEqual([false, false]);
    }
  });

  test("with the list and no tasks it takes no room from the text over the map", () => {
    const rules = rulesOf(readFileSync(pageOfData(planOf(-1)), "utf8"));
    const place = (v: Viewer) => ["position", "right", "top"].map((k) => won(rules, fold(v), k));
    for (const file of [false, true]) {
      const v = open(planOf(-1, file), new Map());
      expect(place(v)).toEqual(["absolute", "0", "calc(100% + 5px)"]);
      expect(won(rules, fold(v).closest(".top")!, "position")).toBe("relative");
      for (const w of [open(planOf(-1, file)), open(planOf(0, file), new Map()), open(planOf(1, file), new Map())]) expect(place(w)).toEqual([undefined, undefined, undefined]);
    }
  });

  test("in the list the buttons go under a name that has no room beside them in one line", () => {
    const rules = rulesOf(readFileSync(pageOfData(planOf(1)), "utf8"));
    const v = open(planOf(1), new Map());
    // The name asks for its whole width, so the buttons wrap before it does.
    expect(["flex", "overflow-wrap", "max-width"].map((k) => won(rules, v.one("aside h1"), k))).toEqual(["1 1 auto", "break-word", "100%"]);
    expect(won(rules, v.one("aside .top"), "flex-wrap")).toBe("wrap");
    expect(won(rules, v.one("#tools"), "margin-left")).toBe("auto");
  });
});

describe("the map", () => {
  test.each([1366, 1439, 1440, 1920])("%i wide: has the whole width, less the line of 40, and is as before when the list is back", (width) => {
    for (const [name, doing, file] of CASES) {
      const v = open(planOf(doing, file), new Map(), "", width);
      const before = v.places();
      fold(v).click();
      const bare = v.places();
      expect(bare, name).not.toEqual(before);
      // The same map stands beside a list in a window that is wider by it.
      expect(bare, name).toEqual(open(planOf(doing, file), new Map(), "", width + 368, 860).places());
      for (const hash of ["#part=p11", "#task=t1", "#scenario=go&step=2", ""]) {
        v.navigate(hash);
        expect(v.places()).toEqual(bare);
      }
      expect(open(planOf(doing, file), HIDDEN(), "", width).places()).toEqual(bare);
      fold(v).click();
      expect(v.places(), name).toEqual(before);
    }
  });

  test("a progress file or another status moves no box", () => {
    for (const width of [1366, 1439, 1440, 1920]) {
      const places = [0, 1, 3].flatMap((doing) => [false, true].map((file) => open(planOf(doing, file), HIDDEN(), "", width).places()));
      places.push(open(planOf(3, false, { tasks: tasksOf(3, "todo") }), HIDDEN(), "", width).places());
      for (const p of places) expect(p).toEqual(places[0]);
      expect(open(planOf(-1, true), HIDDEN(), "", width).places()).toEqual(open(planOf(-1), HIDDEN(), "", width).places());
    }
  });

  test("what is chosen, what is unfolded and the place of the map stay; the list begins at its top", () => {
    const v = open(planOf(1), new Map(), "#part=p0");
    v.one('details[data-list="done"]').setAttribute("open", "");
    v.one('details[data-list="used-by"]').setAttribute("open", "");
    main(v).scrollTop = 120;
    v.one("aside").scrollTop = 90;
    for (const bare of [true, false]) {
      fold(v).click();
      expect([isBare(v), v.state().pressed, main(v).scrollTop, v.one("aside").scrollTop]).toEqual([bare, ["part p0"], 120, 0]);
      expect(["done", "used-by"].map((k) => v.one(`details[data-list="${k}"]`).hasAttribute("open"))).toEqual([true, true]);
    }
  });
});

describe("the line over the map", () => {
  test.each(CASES)("%s", (_, doing, file) => {
    const v = open(planOf(doing, file));
    const rules = rulesOf(readFileSync(pageOfData(planOf(doing, file)), "utf8"));
    const names = doing > 0 ? ["Orchard", "Pick by hand."] : [];
    const seen = v.one("aside").children.filter((e) => e.shown);
    const line = seen[0]!;
    expect(seen.map((e) => e.getAttribute("id") ?? e.className)).toEqual([doing > 0 ? "top" : "tools", "pane"]);
    expect([won(rules, line, "grid-area"), won(rules, main(v), "grid-area"), won(rules, v.app, "grid-template")]).toEqual(["1 / 1", "2 / 1", "40px minmax(0, 1fr) / minmax(0, 1fr)"]);
    // The name and the goal, each in one line with the whole in its title.
    const texts = line.querySelectorAll("h1, .goal");
    expect(texts.map((e) => e.textContent)).toEqual(names);
    for (const e of texts) expect([e.getAttribute("title"), won(rules, e, "text-overflow"), won(rules, e, "white-space"), won(rules, e, "order") ?? "0"]).toEqual([e.textContent, "ellipsis", "nowrap", "0"]);
    // The goal gives way to the name, which has 40% at most.
    if (texts.length > 0) expect(texts.map((e) => [won(rules, e, "flex"), won(rules, e, "max-width")])).toEqual([["none", "40%"], ["0 1 auto", undefined]]);
    // Then the buttons, which are not over the map too.
    expect(line.querySelectorAll("button").map((e) => e.textContent)).toEqual([...(file ? [] : ["?"]), "auto", "Show list"]);
    expect(main(v).querySelectorAll('[data-role="theme"], [data-role="fold"], [data-role="help"]')).toEqual([]);
    expect(main(v).querySelectorAll("h1").map((e) => e.textContent)).toEqual(doing > 0 ? [] : ["Orchard"]);
    const order = v.doc.body.querySelectorAll("button").filter((e) => e.shown);
    if (file) {
      expect(order.slice(0, 3).map((e) => e.textContent)).toEqual(["Map", "Board", "?"]);
      const bar = body(v, "#bar");
      expect([bar.offsetHeight, bar.querySelector(".glance")!.shown]).toEqual([40, false]);
      expect(won(rules, line, "padding-right")).toBe("384px");
      fold(v).click();
      expect([bar.offsetHeight, bar.querySelector(".glance")!.shown, v.one("aside").style["marginTop"]]).toEqual([88, true, "88px"]);
    }
    if (isBare(v)) fold(v).click();
    expect(v.one("aside").children.every((e) => e.shown)).toBe(true);
  });

  test("of the list only this and the info pane are left: the rest takes no focus and is not heard", () => {
    for (const [, doing, file] of CASES) {
      const v = open(planOf(doing, file), HIDDEN(), "#task=t0");
      const rules = rulesOf(readFileSync(pageOfData(planOf(doing, file)), "utf8"));
      const aside = v.one("aside");
      expect(won(rules, aside, "display")).toBe("contents");
      for (const e of aside.querySelectorAll("button, summary, a")) {
        const left = e.closest(".top, #tools, .pane") !== null;
        expect(e.shown, e.textContent).toBe(left);
        const before = has(v);
        e.focus();
        expect(has(v) === e).toBe(left);
        if (!left) expect(has(v)).toBe(before);
      }
      expect(aside.textContent).toMatch(/1 scenario/);
      expect(aside.seenText).not.toMatch(/\d (to do|done|doing|scenario)|Structure|About|Links/);
      const pane = v.one(".pane");
      expect([pane.getAttribute("aria-live"), pane.shown, pane.hasAttribute("aria-hidden")]).toEqual(["polite", true, false]);
    }
  });

  test("is not on the board, and is back after it, with the map drawn for it also when the size changed there", () => {
    for (const doing of [1, 0, -1]) {
      const v = open(planOf(doing, true));
      view(v, "board").click();
      expect(v.app.children.filter((e) => e.shown).map((e) => e.className)).toEqual(["aim", "board"]);
      size(v, 1920);
      expect(isBare(v)).toBe(false);
      view(v, "map").click();
      expect(isBare(v)).toBe(true);
      expect(v.places()).toEqual(open(planOf(doing, true), HIDDEN(), "", 1920).places());
      // A page that opens on the board, too.
      const w = open(planOf(doing, true), HIDDEN(), "#view=board", 1920);
      view(w, "map").click();
      expect([isBare(w), w.places()]).toEqual([true, v.places()]);
    }
  });
});

describe("the info pane over the map", () => {
  test("is as wide as the list at the bottom right, and as high as its content up to 46vh", () => {
    const page = readFileSync(pageOfData(planOf(1)), "utf8");
    const rules = rulesOf(page);
    const v = open(planOf(1), HIDDEN(), "#part=p1");
    const get = (k: string) => won(rules, v.one(".info"), k);
    expect(["position", "left", "right", "bottom", "width", "max-height", "overflow", "margin"].map(get)).toEqual(["fixed", "auto", "0", "0", "368px", "46vh", "auto", "0"]);
    // It makes no row of the grid.
    expect(won(rules, v.one(".pane"), "position")).toBe("absolute");
    expect(page).toContain("@media (max-width: 1439px) { .folded .wide .info { width: 294px; } }");
    // The buttons of the views are as wide, and the line ends 16 before them.
    const file = readFileSync(pageOfData(planOf(1, true)), "utf8");
    expect(file).toContain("\n.folded aside > :is(.top, #tools) { padding-right: 384px; }\n@media (max-width: 1439px) { .folded aside > :is(.top, #tools) { padding-right: 310px; } }\n");
    expect(file).toContain("@media (max-width: 1439px) { #bar.right { width: 294px; } }");
    fold(v).click();
    expect([get("position"), won(rules, v.one(".pane"), "position")]).toEqual([undefined, undefined]);
  });

  test("the map has room for it at its end while it is there, and follows its height", () => {
    const v = open(planOf(1));
    const free = "calc(min(46vh, 343px) + 20px)";
    expect(room(v)).toBe("");
    v.click('[data-part="p0"]');
    expect(room(v)).toBe(free);
    v.doc.contentHeight = 280;
    v.one(".info details").dispatch("toggle");
    expect(room(v)).toBe("calc(min(46vh, 283px) + 20px)");
    v.doc.contentHeight = 340;
    question(v).click();
    expect([room(v), v.one(".info").getClientRects().length, inherited(v.doc.rules, v.one(".info"), "visibility")]).toEqual(["", 1, "hidden"]);
    question(v).click();
    expect([room(v), inherited(v.doc.rules, v.one(".info"), "visibility") ?? "visible"]).toEqual([free, "visible"]);
    v.one(".info").scrollTop = 50;
    v.click('[data-part="p1"]');
    expect([v.one(".info").scrollTop, room(v)]).toEqual([0, free]);
    v.press("Escape");
    expect(room(v)).toBe("");
    // The page itself is not made longer, and nothing is left of it elsewhere.
    v.click('[data-part="p0"]');
    expect(v.app.style["paddingBottom"]).toBe("");
    fold(v).click();
    expect(room(v)).toBe("");
    fold(v).click();
    size(v, 1300);
    expect([room(v), v.app.style["paddingBottom"]]).toEqual(["", "min(46vh, 343px)"]);
    size(v, 1440);
    expect([room(v), v.app.style["paddingBottom"]]).toEqual([free, ""]);
  });

  test("with it every box can be scrolled to where it is not covered", () => {
    const v = open(planOf(1), HIDDEN(), "#part=p0");
    const end = Math.max(...PARTS.map((p) => rect(v.card(p.id)).bottom));
    // What the map can be scrolled: to its end and the room after it.
    main(v).scrollTop = end + 343 + 20 - 900;
    for (const p of PARTS) expect(rect(v.card(p.id)).bottom).toBeLessThanOrEqual(rect(v.one(".info")).top - 17);
  });
});

describe("a step", () => {
  const number = (v: Viewer) => v.one(".steps [aria-current]");
  const free = (v: Viewer) => [40, rect(v.one(".info")).top] as const;
  const inSight = (v: Viewer, ...of: El[]) => {
    const [high, low] = free(v);
    for (const e of of) {
      expect(rect(e).top).toBeGreaterThanOrEqual(high - 0.01);
      expect(rect(e).bottom).toBeLessThanOrEqual(low + 0.01);
    }
  };

  test.each(CASES)("%s: its box and number come over the pane by the least, and do not move when they are there", (_, doing, file) => {
    const v = open(planOf(doing, file), HIDDEN(), "", 1440, 1100);
    v.click('[data-part="p0"]');
    // The scenario is opened by its address: its button is in the list.
    v.navigate("#scenario=go&step=1");
    inSight(v, v.card("p0"), number(v));
    v.press("ArrowRight");
    inSight(v, v.card("p11"), number(v));
    const down = main(v).scrollTop;
    expect(down).toBeGreaterThan(0);
    // By the least: the lower of the two is right over the pane, to the pixel.
    expect(free(v)[1] - Math.max(rect(v.card("p11")).bottom, rect(number(v)).bottom)).toBeLessThan(1);
    // An external has no box, and so nothing moves.
    v.click('[data-role="next"]');
    expect([v.state().step.slice(0, 3), main(v).scrollTop]).toEqual(["3/5", down]);
    v.press("ArrowRight");
    inSight(v, v.card("p5"), number(v));
    const there = main(v).scrollTop;
    v.press("ArrowLeft");
    v.press("ArrowRight");
    expect(main(v).scrollTop).toBe(there);
    v.press("ArrowRight");
    inSight(v, v.card("p0"), number(v));
    expect(v.doc.scrolls).toEqual([]);
  });

  test("is in sight when the page opens with it, when the help closes, and when the list goes", () => {
    for (const file of [false, true]) {
      const v = open(planOf(1, file), HIDDEN(), "#scenario=go&step=2", 1440, 1100);
      inSight(v, v.card("p11"), number(v));
      question(v).click();
      main(v).scrollTop = 0;
      question(v).click();
      inSight(v, v.card("p11"), number(v));
      fold(v).click();
      main(v).scrollTop = 0;
      fold(v).click();
      inSight(v, v.card("p11"), number(v));
      size(v, 1500, 1100);
      inSight(v, v.card("p11"), number(v));
    }
  });

  test("of a box that is higher than what is free shows its number", () => {
    const big = planOf(0, false, { parts: [{ ...PARTS[0]!, lines: 90000 }, { ...PARTS[11]!, lines: 90000 }, PARTS[5]!], tasks: [] });
    const v = open(big, HIDDEN(), "#scenario=go&step=2", 1440, 700);
    expect(rect(v.card("p11")).height).toBeGreaterThan(free(v)[1] - 40);
    inSight(v, number(v));
  });

  test("is looked for again after the board when the map was drawn again there, and else the map is where it was", () => {
    const v = open(planOf(1, true), HIDDEN(), "#scenario=go&step=2", 1440, 1100);
    const away = (then: () => void) => {
      main(v).scrollTop = 0;
      view(v, "board").click();
      then();
      view(v, "map").click();
      return main(v).scrollTop;
    };
    expect(away(() => {})).toBe(0);
    expect(away(() => size(v, 1440, 700))).toBeGreaterThan(0);
    inSight(v, v.card("p11"), number(v));
    expect(away(() => {})).toBe(0);
    // With the list the map stays where it was, as before.
    fold(v).click();
    v.doc.scrolls.length = 0;
    expect([away(() => size(v, 1440, 800)), v.doc.scrolls]).toEqual([0, []]);
  });

  test("that is pressed low in the pane stays in sight there, by button, key and address; another scenario begins at the top", () => {
    const steps = Array.from({ length: 12 }, (_, i) => ({ at: PARTS[i]!.id, does: "" }));
    const long = planOf(1, false, { scenarios: [{ id: "go", name: "Go", steps }, { id: "on", name: "On", steps }] });
    const v = open(long, HIDDEN(), "#scenario=go&step=1");
    v.doc.contentHeight = 1500;
    const pane = () => v.one(".info");
    const button = (k: number) => v.one(`.info [data-at="${k}"]`);
    const inPane = (e: El) => rect(e).top >= rect(pane()).top && rect(e).bottom <= rect(pane()).bottom;
    const put = (k: number) => (pane().scrollTop += rect(button(k)).top - rect(pane()).top - 100);
    const look = (k: number, down: number) => expect([v.state().step.split("/")[0], has(v) === button(9), inPane(button(9)), pane().scrollTop]).toEqual([String(k), true, true, down]);
    const down = put(9);
    expect(down).toBeGreaterThan(300);
    button(9).click();
    look(9, down);
    v.press("ArrowLeft");
    look(8, down);
    v.navigate("#scenario=go&step=7");
    look(7, down);
    // The text of a step has more lines: what has the focus is looked for.
    pane().scrollTop = 0;
    button(9).focus();
    v.press("ArrowRight");
    expect([has(v) === button(9), inPane(button(9))]).toEqual([true, true]);
    v.navigate("#scenario=on&step=7");
    v.doc.activeElement = v.doc.body;
    put(9);
    v.navigate("#scenario=go&step=7");
    expect(pane().scrollTop).toBe(0);
    // A narrow window is as before.
    size(v, 1300);
    pane().scrollTop = 200;
    button(9).click();
    expect([v.state().step.split("/")[0], pane().scrollTop]).toEqual(["9", 0]);
  });

  test("closing the help is no new choice for the board", () => {
    const linked = { format: 1, stages: [{ ...PROGRESS.stages[0]!, task: "t0" }] };
    const v = open(planOf(1, false, { progress: linked }), HIDDEN(), "#task=t0");
    view(v, "board").click();
    v.one(".board").scrollTop = 33;
    view(v, "map").click();
    question(v).click();
    question(v).click();
    v.doc.scrolls.length = 0;
    view(v, "board").click();
    expect([v.one(".board").scrollTop, v.doc.scrolls]).toEqual([33, []]);
  });
});

describe("the focus", () => {
  test.each(CASES)("%s: stays on the button, with the help open too", (_, doing, file) => {
    const v = open(planOf(doing, file), new Map());
    fold(v).click();
    expect(has(v)).toBe(fold(v));
    fold(v).click();
    expect(has(v)).toBe(fold(v));
    fold(v).click();
    question(v).click();
    expect(has(v)).toBe(help(v));
    fold(v).click();
    // The list is under the help, and with it the button when it is there.
    expect([help(v).shown, has(v)]).toEqual([true, doing > 0 ? help(v) : fold(v)]);
    if (doing > 0) return;
    fold(v).click();
    expect([help(v).shown, has(v)]).toEqual([true, fold(v)]);
  });

  test("stays on what was pressed, and goes back to it, or to the button when it is in the list", () => {
    for (const file of [false, true]) {
      const v = open(planOf(1, file));
      for (const selector of ['[data-part="p1"]', '[data-role="headline"] [data-task="t0"]', '.under [data-task="t2"]']) for (const end of [() => v.press("Escape"), () => v.click('[data-role="close"]')]) {
        v.click(selector);
        expect([has(v), v.state().pressed.length], selector).toEqual([v.one(selector), 1]);
        end();
        expect([has(v), v.state().pressed.length], selector).toEqual([v.one(selector), 0]);
      }
      // A task whose button is in the list alone, a done one, and a scenario.
      for (const hash of ["#task=t1", "#task=t3", "#scenario=go&step=1"]) for (const end of [() => v.press("Escape"), () => v.click('[data-role="close"]')]) {
        v.navigate(hash);
        end();
        expect(has(v), hash).toBe(fold(v));
      }
    }
  });

  test("goes from the pane to the box of a part and to the button of a task that is seen", () => {
    const v = open(planOf(1), HIDDEN(), "#part=p1");
    v.click('[data-go="p0"]');
    expect(has(v)).toBe(v.card("p0"));
    v.click('[data-go-task="t0"]');
    expect(has(v)).toBe(v.one('[data-role="headline"] [data-task="t0"]'));
    v.navigate("#part=p1");
    v.click('[data-go-task="t1"]');
    expect(has(v)).toBe(fold(v));
  });

  test("goes to the theme when the window gets narrow, and to what is seen of the same when it gets wide", () => {
    for (const [, doing, file] of CASES) {
      const v = open(planOf(doing, file));
      fold(v).focus();
      size(v, 1365);
      expect(has(v)).toBe(theme(v));
      size(v, 1366);
      expect(has(v)).toBe(theme(v));
    }
    const v = open(planOf(1), HIDDEN(), "", 1300);
    for (const [selector, to] of [['aside [data-task="t1"]', fold], ['[data-scenario="go"]', fold], ['aside > .links a', fold], ['[data-part="p3"]', (x: Viewer) => x.card("p3")], ['.under [data-task="t2"]', (x: Viewer) => x.one('.under [data-task="t2"]')]] as const) {
      size(v, 1300);
      v.one(selector).focus();
      size(v, 1440);
      expect(has(v), selector).toBe(to(v));
    }
  });

  test("is where it was when the view is back, or on the button of the view", () => {
    const v = open(planOf(1, true));
    const there = (from: El) => {
      from.focus();
      v.navigate("#view=board");
      expect(has(v) === view(v, "board")).toBe(true);
      v.one("[data-stage]").focus();
      v.navigate("#view=map");
      return has(v);
    };
    expect(there(v.card("p2")) === v.card("p2")).toBe(true);
    expect(there(fold(v)) === fold(v)).toBe(true);
  });

  test("is nowhere when the page opens and when nothing had it", () => {
    for (const [, doing, file] of CASES) for (const hash of ["", "#part=p1", "#scenario=go&step=2", "#task=t1"]) {
      const v = open(planOf(doing, file), HIDDEN(), hash);
      expect(has(v)).toBe(v.doc.body);
      size(v, 1500);
      size(v, 1300);
      expect(has(v)).toBe(v.doc.body);
    }
  });
});

describe("what has the focus under the pane", () => {
  // The boxes that the pane would cover, and those it would not.
  const parted = (v: Viewer) => {
    const [left, top] = [1440 - 368, 900 - 343];
    const under = PARTS.filter((p) => rect(v.card(p.id)).right > left && rect(v.card(p.id)).bottom > top && rect(v.card(p.id)).top < 900);
    return { under, beside: PARTS.filter((p) => !under.includes(p) && rect(v.card(p.id)).top < 900) };
  };

  test("comes out by the least after a click, and what is not covered does not move", () => {
    const v = open(planOf(1));
    const { under, beside } = parted(v);
    expect([under.length > 0, beside.some((p) => rect(v.card(p.id)).bottom > 557)]).toEqual([true, true]);
    for (const p of beside) {
      v.click(`[data-part="${p.id}"]`);
      expect(main(v).scrollTop, p.id).toBe(0);
      v.press("Escape");
    }
    for (const p of under) {
      const before = rect(v.card(p.id));
      v.click(`[data-part="${p.id}"]`);
      expect(over(v.card(p.id), v.one(".info")), p.id).toBe(false);
      const free = 557 - 40;
      expect(main(v).scrollTop).toBe(before.height > free ? Math.floor(before.top - 40) : Math.ceil(before.bottom - 557));
      v.press("Escape");
      main(v).scrollTop = 0;
    }
  });

  test("comes out also when the view is back, the size changes and the address does", () => {
    const start = (hash: string, storage: Storage = HIDDEN()) => {
      const v = open(planOf(1, true), storage, hash);
      const p = parted(open(planOf(1, true))).under[0]!;
      v.card(p.id).focus();
      main(v).scrollTop = 0;
      return { v, card: () => v.card(p.id) };
    };
    const clear = ({ v, card }: ReturnType<typeof start>) => expect([has(v), over(card(), v.one(".info")), main(v).scrollTop > 0]).toEqual([card(), false, true]);
    const address = start("");
    address.v.navigate("#part=p0");
    clear(address);
    const resized = start("#part=p0");
    size(resized.v, 1440, 901);
    clear(resized);
    const back = start("#part=p0");
    back.v.navigate("#part=p0&view=board");
    back.v.one("[data-stage]").focus();
    back.v.navigate("#part=p0");
    clear(back);
  });

  // Small parts, some of which the help and the pane cover whole.
  const MANY = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, zone: `z${i % 4}`, lines: 9000, files: 1 }));
  const many = (file = false) => planOf(1, file, { parts: MANY, scenarios: [{ id: "go", name: "Go", steps: ["p0", "p39"].map((at) => ({ at, does: "" })) }] });

  test.each(["#part=p0", "#scenario=go&step=1", "#scenario=go&step=2"])("comes out when it has closed the help, also with a scenario: %s", (hash) => {
    const v = open(many(), HIDDEN(), hash);
    main(v).scrollTop = 0;
    const under = MANY.filter(({ id }) => rect(v.card(id)).left >= 1440 - 368 && over(v.card(id), v.one(".info")));
    expect(under.length).toBeGreaterThan(0);
    for (const { id } of under) {
      main(v).scrollTop = 0;
      question(v).click();
      v.card(id).focus();
      expect([help(v).shown, has(v), over(v.card(id), v.one(".info"))], id).toEqual([false, v.card(id), false]);
      // By the least: the box is right over the pane.
      expect(rect(v.one(".info")).top - rect(v.card(id)).bottom, id).toBeLessThan(1);
    }
    // Closed in another way, it is the step that is looked for.
    if (hash.startsWith("#part")) return;
    main(v).scrollTop = 5000;
    question(v).click();
    v.press("Escape");
    const now = rect(v.one(".steps [aria-current]").closest(".card")!);
    expect([has(v), now.top >= 40, now.bottom <= rect(v.one(".info")).top]).toEqual([question(v), true, true]);
  });

  test("is the button when the list goes or comes, which nothing covers", () => {
    const v = open(planOf(1), new Map(), "#part=p0");
    for (const bare of [true, false, true]) {
      v.card("p1").focus();
      main(v).scrollTop = 200;
      fold(v).click();
      expect([isBare(v), has(v), main(v).scrollTop, fold(v).closest("main")]).toEqual([bare, fold(v), 200, null]);
    }
  });

  test("comes out from under the line and from outside the window, also when nothing is chosen any more", () => {
    const v = open(many(), HIDDEN(), "", 1440, 500);
    const seen = (id: string) => rect(v.card(id)).top >= 40 && rect(v.card(id)).bottom <= 500;
    // At the left of the pane, so that it covers none of these.
    const left = MANY.filter(({ id }) => rect(v.card(id)).right <= 1440 - 368).filter((_, i) => i % 6 === 0);
    const at = (id: string, y: number) => {
      main(v).scrollTop = 0;
      main(v).scrollTop = rect(v.card(id)).top - y;
    };
    let tried = 0;
    for (const { id } of left) for (const end of [() => v.press("Escape"), () => v.click('[data-role="close"]'), () => v.click(`[data-part="${id}"]`)]) {
      const { height } = rect(v.card(id));
      // Partly under the line, and partly below the window.
      for (const [y, edge] of [[20, "top"], [500 - height + 20, "bottom"]] as const) {
        at(id, y);
        if (rect(v.card(id)).top !== y) continue;
        tried++;
        v.click(`[data-part="${id}"]`);
        expect(rect(v.card(id))[edge], id).toBe(edge === "top" ? 40 : 500);
        at(id, y);
        end();
        expect([has(v), v.state().pressed], id).toEqual([v.card(id), []]);
        expect(rect(v.card(id))[edge], id).toBe(edge === "top" ? 40 : 500);
      }
      // All of it in sight: nothing moves.
      at(id, 60);
      const down = main(v).scrollTop;
      v.click(`[data-part="${id}"]`);
      expect(main(v).scrollTop, id).toBe(down);
      end();
      expect([seen(id), main(v).scrollTop], id).toEqual([true, down]);
    }
    expect(tried).toBeGreaterThan(9);
    // What the reader has scrolled out of the window comes back with its end.
    v.click('[data-part="p0"]');
    main(v).scrollTop = 5000;
    v.press("Escape");
    expect(seen("p0")).toBe(true);
  });

  test("in the pane is in sight after the page is drawn again, and the pane is scrolled as it was", () => {
    const pane = (v: Viewer) => v.one(".info");
    for (const file of [false, true]) {
      const v = open(planOf(1, file, { parts: PARTS.map((p, i) => ({ ...p, links: i ? [] : Array.from({ length: 9 }, (_, k) => ({ name: `L${k}`, url: "https://wiki.example/" })) })) }), HIDDEN(), "#part=p0", 1439);
      v.doc.contentHeight = 3000;
      const low = () => v.all(".info a")[4]!;
      const inPane = (e: El) => rect(e).top >= rect(pane(v)).top && rect(e).bottom <= rect(pane(v)).bottom;
      low().focus();
      pane(v).scrollTop = rect(low()).top - rect(pane(v)).top - 150;
      expect([pane(v).scrollTop > 100, inPane(low())]).toEqual([true, true]);
      for (const redraw of [() => size(v, 1440), () => size(v, 1440, 901), ...(file ? [() => {
        v.navigate("#part=p0&view=board");
        size(v, 1440, 850);
        v.one("[data-stage]").focus();
        v.navigate("#part=p0");
      }] : [])]) {
        const [down, link] = [pane(v).scrollTop, low()];
        redraw();
        expect([low() === link, has(v) === low(), pane(v).scrollTop, inPane(low())]).toEqual([false, true, down, true]);
      }
      // The lines break elsewhere in a wider pane, so the link is higher.
      size(v, 1439);
      v.one(".info a").focus();
      const first = v.one(".info a");
      pane(v).scrollTop += rect(first).top - rect(pane(v)).top - 20;
      expect(inPane(first)).toBe(true);
      v.doc.contentHeight = 2400;
      size(v, 1440);
      expect([has(v), inPane(v.one(".info a"))]).toEqual([v.one(".info a"), true]);
      // Another choice begins at the top.
      v.click('[data-part="p1"]');
      expect(pane(v).scrollTop).toBe(0);
    }
  });

  test("with a scenario only the step moves the map", () => {
    const v = open(planOf(1), HIDDEN(), "#scenario=go&step=1");
    const { under } = parted(v);
    v.card(under[0]!.id).focus();
    main(v).scrollTop = 0;
    v.press("ArrowRight");
    v.press("ArrowRight");
    const down = main(v).scrollTop;
    v.press("ArrowLeft");
    expect(main(v).scrollTop).toBe(down);
  });

  test("with the list nothing of this happens", () => {
    const v = open(planOf(1), new Map());
    for (const p of PARTS) v.click(`[data-part="${p.id}"]`);
    expect([main(v).scrollTop, room(v), v.doc.scrolls]).toEqual([0, "", []]);
  });
});

describe("the help over the map", () => {
  test("is under the line at the right, and the buttons in the line close it", () => {
    for (const [, doing, file] of CASES) {
      const v = open(planOf(doing, file), HIDDEN(), "#part=p1");
      question(v).click();
      expect([help(v).shown, has(v)]).toEqual([true, help(v)]);
      // The line is not under it, so its buttons take the focus and leave it.
      for (const e of [theme(v), fold(v), question(v)]) {
        e.focus();
        expect([has(v), help(v).shown]).toEqual([e, true]);
      }
      question(v).click();
      expect([help(v).shown, has(v), v.state().pressed]).toEqual([false, question(v), ["part p1"]]);
      question(v).click();
      v.press("Escape");
      expect([help(v).shown, has(v), v.state().pressed]).toEqual([false, question(v), ["part p1"]]);
    }
    const page = readFileSync(pageOfData(planOf(1)), "utf8");
    expect(page).toContain(".folded #help { height: calc(100vh - 40px); }");
  });

  test.each([false, true])("closes when the focus goes to a box it covers whole, wherever the map is scrolled (progress file: %s)", (file) => {
    // Many small parts have boxes that are under the help as a whole, some of
    // them out of the window; a few large ones have boxes that are partly so.
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, zone: `z${i % 4}`, lines: 9000, files: 1 }));
    const kinds = new Set<string>();
    for (const parts of [many, PARTS, PARTS.slice(0, 5)]) {
      const made = planOf(1, file, { parts, scenarios: [] });
      const v = open(made, HIDDEN(), "", 1440, 500);
      const all = parts.map(({ id }) => {
        const r = rect(v.card(id));
        return [id, r.left >= 1440 - 368 ? "whole" : r.right > 1440 - 368 ? "partly" : "not", r.top > 500 ? "below" : "seen"] as const;
      });
      for (const [id, kind, where] of all) {
        kinds.add(`${kind} ${where}`);
        if (!help(v).shown) question(v).click();
        v.card(id).focus();
        expect([help(v).shown, has(v) === v.card(id)], `${id} ${kind}`).toEqual([kind !== "whole", true]);
      }
    }
    for (const kind of ["whole seen", "whole below", "partly seen", "not seen"]) expect([...kinds]).toContain(kind);
  });

  test("stays open when the list goes or comes, and has the place of what is seen", () => {
    const v = open(planOf(0), new Map());
    question(v).click();
    for (const bare of [true, false, true]) {
      fold(v).click();
      expect([help(v).shown, isBare(v)]).toEqual([true, bare]);
    }
    size(v, 1300);
    expect(help(v).shown).toBe(true);
  });
});

test("to and fro over the limits of the width and the views, all stays as it was", () => {
  const v = open(planOf(1, true), HIDDEN(), "#part=p0");
  v.one('details[data-list="used-by"]').setAttribute("open", "");
  const look = () => [isBare(v), v.state().pressed, v.one('details[data-list="used-by"]').hasAttribute("open"), room(v) !== "", body(v, "#bar").offsetHeight, v.places()];
  const at = new Map([1366, 1439, 1440].map((width) => (size(v, width), [width, look()] as const)));
  for (const [, seen] of at) expect(seen.slice(0, 5)).toEqual([true, ["part p0"], true, true, 40]);
  for (const [away, back] of [[1365, 1366], [1366, 1365], [1439, 1440], [1440, 1439]] as const) {
    size(v, away);
    if (away >= 1366) expect(look()).toEqual(at.get(away));
    size(v, back);
    if (back >= 1366) expect(look()).toEqual(at.get(back));
    else {
      // A narrow window is the one it was before there was such a button.
      const plain = open(planOf(1, true), new Map(), "#part=p0", back);
      expect([v.places(), v.app.className, isBare(v), v.one("aside").seenText]).toEqual([plain.places(), plain.app.className, false, plain.one("aside").seenText]);
    }
  }
  size(v, 1440);
  view(v, "board").click();
  view(v, "map").click();
  expect(look()).toEqual(at.get(1440));
  expect(kept(v)).toEqual([[KEY, "hidden"]]);
});

test("a page without a progress file has no word of the row of buttons in what this adds", () => {
  expect(readFileSync(pageOfData(planOf(1)), "utf8")).not.toMatch(/#bar\b|data-view|boarded/);
});
