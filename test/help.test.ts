// The help behind the "?" button: each line and when it is there, where the
// focus goes, what closes it, and what it leaves alone.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { pageOfData, type Made } from "./plans.js";
import { fakeWidth, openViewer, rulesOf, won, type El, type Viewer } from "./viewer-dom.js";

const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 700, height: 900 };
const PARTS = [
  { id: "a", name: "A", lines: 500, files: 3, uses: ["b"] },
  { id: "b", name: "B", lines: 200, files: 1, planned: true },
  { id: "c", name: "C", lines: 100, files: 1 },
];
const ALONE = [{ id: "a", name: "A", lines: 500, files: 3 }];
const task = (id: string, status: "todo" | "doing" | "done", parts = ["a"]) => ({ id, name: `Task ${id}`, status, parts });
const items = (id: string, ...statuses: string[]) => statuses.map((status, i) => ({ id: `${id}${i}`, name: `Item ${id}${i}`, status }));
const DATES = { start: "2026-11-02", end: "2026-11-20" };
const FULL: Made = {
  parts: PARTS,
  tasks: [task("one", "doing"), task("two", "todo", ["b"]), task("old", "done", ["c"])],
  scenarios: [{ id: "go", name: "Go", steps: [{ at: "a", does: "" }] }],
  links: [{ name: "Work plan", url: "https://wiki.example/plan" }],
  progress: {
    format: 1,
    stages: [
      { id: "s1", name: "Stage 1", task: "one", items: items("s", "doing", "done", "todo"), ...DATES, openEnd: true },
      { id: "s2", name: "Stage 2", task: "two", items: items("t", "blocked") },
      { id: "s3", name: "Stage 3", items: items("u", ...Array<string>(400).fill("todo")) },
    ],
    questions: [{ id: "q", text: "Which one?" }],
  },
};
const without = (made: Made, ...names: (keyof Made)[]) => Object.fromEntries(Object.entries(made).filter(([k]) => !names.includes(k as keyof Made))) as unknown as Made;
const progress = (stages: object[], more: object = {}) => ({ format: 1, stages, ...more });

const open = (made: Made, hash = "", size = WIDE) => openViewer(pageOfData(made), hash, new Map(), size, fakeWidth, "2026-11-16");
const button = (v: Viewer) => v.doc.body.querySelector('[data-role="help"]')!;
const help = (v: Viewer) => v.doc.body.querySelector("#help")!;
const close = (v: Viewer) => help(v).querySelector('[data-role="close-help"]')!;
const go = (v: Viewer, view: string) => v.doc.body.querySelector(`#bar [data-view="${view}"]`)!.click();
const opened = (made: Made, hash = "", size = WIDE) => {
  const v = open(made, hash, size);
  button(v).click();
  return v;
};
const plain = (text: string) => text.replace(/\s+/g, " ").trim();
// The headings and lines that are there, under the name of their half.
const said = (from: El) => from.querySelectorAll("h3, li").filter((e) => e.shown).map((e) => plain((e.name === "li" && e.matches(".shaped") ? e.children[1]! : e).textContent));
const halvesNow = (v: Viewer) => help(v).querySelectorAll("details").map((d) => [d.children[0]!.textContent, said(d)] as [string, string[]]);
const language = (v: Viewer) => help(v).querySelector('[data-role="help-language"]')!;
const korean = (text: string) => KOREAN[text] ?? `no Korean for: ${text}`;
// Every page that is read in English here is read in Korean too: the same
// lines in the same order.
const halves = (v: Viewer) => {
  const english = halvesNow(v);
  language(v).click();
  expect(halvesNow(v)).toEqual(english.map(([name, lines]) => [korean(name), lines.map(korean)]));
  language(v).click();
  return Object.fromEntries(english);
};

// Each line, with what it needs. The words are those of the specification.
type Need = "always" | "tasks" | "file" | "planned" | "open" | "stuck" | "related" | "both" | "scenario" | "link" | "wide" | "bar" | "linked" | "loose" | "dates" | "today" | "striped" | "end" | "later" | "asked";
const MAP: [Need, string][] = [
  ["tasks", "The numbers over the map"],
  ["tasks", "The first group counts tasks. The group with the small boxes (now, next, done, outside) counts parts."],
  ["file", "Items are the smaller pieces of work on the board, so their numbers are not the same."],
  ["always", "A box is a part of the code"],
  ["always", "A part with more lines has a larger box, but only roughly. Compare the line counts."],
  ["tasks", "now: a task on this part is being done. The box has the colour of the task."],
  ["tasks", "next: at least one task on this part is still to do, and none is being done."],
  ["tasks", "done: all tasks on this part are done."],
  ["tasks", "outside: no task is on this part."],
  ["planned", "planned: the code of this part is not there yet."],
  ["open", "Large number: the task, with the same number as in the list. A box with several open tasks has a tile for each. Two tasks can have the same colour, so go by the number."],
  ["stuck", "stuck: none of the work that is left in this task can go on. Click the task to see why."],
  ["always", "When you click a box"],
  ["always", "Thick ring: the part you clicked."],
  ["related", "Uses: a solid ring is around each part it uses."],
  ["related", "Used by: a dashed ring is around each part that uses it. When both are true, the ring is solid."],
  ["always", "Faded: a box that has lost its colour has nothing to do with what you clicked."],
  ["both", "A dashed line inside a box means planned. A dashed ring outside a box means used by."],
  ["tasks", "Click a task to see its parts."],
  ["scenario", "Click a scenario to go through its steps."],
  ["link", "Click a link to open it in a new tab."],
  ["always", "Click the same thing again, or press Esc, to end. While this help is open, Esc closes the help first."],
  ["wide", "Hide list gives the map the whole width. The details of what you click are then at the bottom right."],
];
const BOARD: [Need, string][] = [
  ["always", "Items"],
  ["always", "The board counts items, the smaller pieces of work. The map counts tasks and parts."],
  ["always", "Each row is a stage, and each small square in it is one item."],
  ["bar", "In a long stage, a bar has the numbers instead."],
  ["always", "done: finished."],
  ["always", "doing: being done now."],
  ["always", "blocked: cannot go on now."],
  ["always", "to do: not begun."],
  ["linked", "Number: the task of this stage, as on the map."],
  ["loose", "Dot: a stage that is not linked to an open task."],
  ["dates", "Dates"],
  ["dates", "Bar: from the first day of the stage to the last. It is filled when the stage has begun, an outline when it has not, and grey when it is done."],
  ["today", "Line: today."],
  ["dates", "Late: the last day has passed and the stage is not done. The dashed line goes on to today."],
  ["dates", "Late start: the first day has passed and nothing has begun."],
  ["striped", "Striped end: some of the work in the stage has no date yet, so it can end later."],
  ["end", "Planned end is the latest last day of the stages that are not done. Somebody wrote that date. It is not a forecast."],
  ["later", "“Or later” means that some of the work that is left has no date yet."],
  ["always", "Now"],
  ["always", "Doing: being done now."],
  ["always", "Blocked: somebody wrote that it cannot go on."],
  ["always", "Waiting: not begun, and waits for a reply or an answer."],
  ["always", "Can start: not begun, and nothing holds it up."],
  ["always", "An item that only has to come after another one is not here. Click its stage to see it."],
  ["always", "Blocked is about one item. Stuck is about a whole task: none of the work that is left in it can go on. A stuck task has the blocked mark at the corner of its number."],
  ["asked", "To decide"],
  ["asked", "Questions that somebody has to answer, the earliest date first. “Holds up” names the items that wait for the answer. Overdue: the date has passed."],
];
// The Korean of each text of the help, letter for letter.
const KOREAN: Record<string, string> = {
  "Help": "도움말",
  "Close": "닫기",
  "The map": "지도",
  "The board": "현황판",
  "The numbers over the map": "지도 위의 숫자",
  "The first group counts tasks. The group with the small boxes (now, next, done, outside) counts parts.": "첫 묶음은 작업(task)의 수입니다. 작은 네모가 붙은 묶음(now, next, done, outside)은 부분(part)의 수입니다.",
  "Items are the smaller pieces of work on the board, so their numbers are not the same.": "현황판은 더 작은 단위인 일(item)을 세므로 수가 다릅니다.",
  "A box is a part of the code": "상자 하나는 코드의 한 부분(part)",
  "A part with more lines has a larger box, but only roughly. Compare the line counts.": "줄 수가 많은 부분일수록 상자가 대체로 큽니다. 정확히 비교하려면 줄 수를 보세요.",
  "now: a task on this part is being done. The box has the colour of the task.": "now: 이 부분에 하는 중인 작업이 있습니다. 상자는 그 작업의 색입니다.",
  "next: at least one task on this part is still to do, and none is being done.": "next: 이 부분에 아직 할 작업이 하나 이상 있고, 하는 중인 작업은 없습니다.",
  "done: all tasks on this part are done.": "done: 이 부분의 작업이 모두 끝났습니다.",
  "outside: no task is on this part.": "outside: 이 부분에는 작업이 없습니다.",
  "planned: the code of this part is not there yet.": "planned: 이 부분의 코드는 아직 없습니다.",
  "Large number: the task, with the same number as in the list. A box with several open tasks has a tile for each. Two tasks can have the same colour, so go by the number.": "큰 숫자: 작업의 번호이고 목록의 번호와 같습니다. 끝나지 않은 작업이 여럿이면 상자가 작업마다 칸으로 나뉩니다. 색이 같은 작업이 있을 수 있으니 번호로 구분하세요.",
  "stuck: none of the work that is left in this task can go on. Click the task to see why.": "stuck: 이 작업에 남은 일 가운데 진행할 수 있는 것이 하나도 없습니다. 작업을 누르면 까닭이 보입니다.",
  "When you click a box": "상자를 눌렀을 때",
  "Thick ring: the part you clicked.": "굵은 테두리: 누른 부분입니다.",
  "Uses: a solid ring is around each part it uses.": "Uses: 누른 부분이 쓰는 부분마다 실선 테두리가 있습니다.",
  "Used by: a dashed ring is around each part that uses it. When both are true, the ring is solid.": "Used by: 누른 부분을 쓰는 부분마다 점선 테두리가 있습니다. 서로 쓰는 부분이면 실선입니다.",
  "Faded: a box that has lost its colour has nothing to do with what you clicked.": "흐린 상자: 색이 빠진 상자는 누른 것과 관계가 없습니다.",
  "A dashed line inside a box means planned. A dashed ring outside a box means used by.": "상자 안쪽의 점선은 planned이고, 상자 바깥쪽의 점선 테두리는 Used by입니다.",
  "Click a task to see its parts.": "작업을 누르면 그 작업의 부분이 보입니다.",
  "Click a scenario to go through its steps.": "시나리오를 누르면 그 과정을 순서대로 하나씩 볼 수 있습니다.",
  "Click a link to open it in a new tab.": "링크를 누르면 새 탭에서 열립니다.",
  "Click the same thing again, or press Esc, to end. While this help is open, Esc closes the help first.": "누른 것을 다시 누르거나 Esc를 누르면 선택이 풀립니다. 도움말이 열려 있을 때 Esc를 누르면 도움말이 먼저 닫힙니다.",
  "Hide list gives the map the whole width. The details of what you click are then at the bottom right.": "Hide list를 누르면 목록이 접히고 지도가 넓어집니다. 그때 누른 것의 설명은 오른쪽 아래에 나옵니다.",
  "Items": "일(item)",
  "The board counts items, the smaller pieces of work. The map counts tasks and parts.": "현황판은 더 작은 단위인 일(item)을 셉니다. 지도는 작업(task)과 부분(part)을 셉니다.",
  "Each row is a stage, and each small square in it is one item.": "한 줄이 단계(stage) 하나이고, 그 안의 작은 네모 하나가 일 하나입니다.",
  "In a long stage, a bar has the numbers instead.": "일이 많은 단계에는 네모 대신 수가 적힌 막대가 있습니다.",
  "done: finished.": "done: 끝났습니다.",
  "doing: being done now.": "doing: 지금 하는 중입니다.",
  "blocked: cannot go on now.": "blocked: 지금은 진행할 수 없습니다.",
  "to do: not begun.": "to do: 아직 시작하지 않았습니다.",
  "Number: the task of this stage, as on the map.": "숫자: 이 단계가 속한 작업의 번호이고 지도의 번호와 같습니다.",
  "Dot: a stage that is not linked to an open task.": "점: 끝나지 않은 작업에 연결되어 있지 않은 단계입니다.",
  "Dates": "날짜",
  "Bar: from the first day of the stage to the last. It is filled when the stage has begun, an outline when it has not, and grey when it is done.": "막대: 단계의 첫날부터 마지막 날까지입니다. 시작했으면 채워져 있고, 시작 전이면 테두리만 있고, 끝났으면 회색입니다.",
  "Line: today.": "세로선: 오늘입니다.",
  "Late: the last day has passed and the stage is not done. The dashed line goes on to today.": "Late: 마지막 날이 지났는데 단계가 끝나지 않았습니다. 점선이 오늘까지 이어집니다.",
  "Late start: the first day has passed and nothing has begun.": "Late start: 첫날이 지났는데 아무 일도 시작하지 않았습니다.",
  "Striped end: some of the work in the stage has no date yet, so it can end later.": "줄무늬가 있는 끝: 단계에 아직 날짜가 없는 일이 있어, 막대의 끝보다 늦게 끝날 수 있습니다.",
  "Planned end is the latest last day of the stages that are not done. Somebody wrote that date. It is not a forecast.": "Planned end는 끝나지 않은 단계들의 마지막 날 가운데 가장 늦은 날입니다. 누군가 적어 둔 날짜이고 예측이 아닙니다.",
  "“Or later” means that some of the work that is left has no date yet.": "or later는 남은 일 가운데 아직 날짜가 없는 것이 있다는 뜻입니다.",
  "Now": "지금(Now)",
  "Doing: being done now.": "Doing: 지금 하는 중입니다.",
  "Blocked: somebody wrote that it cannot go on.": "Blocked: 진행할 수 없다고 적어 둔 일입니다.",
  "Waiting: not begun, and waits for a reply or an answer.": "Waiting: 시작하지 않았고 회신이나 답을 기다립니다.",
  "Can start: not begun, and nothing holds it up.": "Can start: 아직 시작하지 않았고, 막는 것이 없어 바로 시작할 수 있습니다.",
  "An item that only has to come after another one is not here. Click its stage to see it.": "다른 일이 먼저 끝나기만 하면 되는 일은 여기에 없습니다. 그 일이 속한 단계를 누르면 보입니다.",
  "Blocked is about one item. Stuck is about a whole task: none of the work that is left in it can go on. A stuck task has the blocked mark at the corner of its number.": "Blocked는 일 하나의 상태입니다. stuck은 작업 전체의 상태로, 남은 일 가운데 진행할 수 있는 것이 하나도 없다는 뜻입니다. stuck인 작업은 번호의 모서리에 blocked 표시가 있습니다.",
  "To decide": "정할 것(To decide)",
  "Questions that somebody has to answer, the earliest date first. “Holds up” names the items that wait for the answer. Overdue: the date has passed.": "누군가 답해야 하는 질문을 날짜가 이른 것부터 보여 줍니다. Holds up은 그 답을 기다리는 일입니다. Overdue는 날짜가 지났다는 뜻입니다.",
};
const lines = (table: [Need, string][], ...has: Need[]) => table.filter(([need]) => need === "always" || has.includes(need)).map(([, text]) => text);

describe("the lines", () => {
  test("a page with everything has every line, in this order", () => {
    const v = opened(FULL);
    expect(halves(v)).toEqual({ "The map": MAP.map(([, t]) => t), "The board": BOARD.map(([, t]) => t) });
  });

  const TASKS = ["tasks", "open", "file"] as Need[];
  const LINKS = [{ name: "Notes", url: "https://notes.example/" }];
  const LINKED = progress([{ id: "s", name: "S", task: "one", items: items("s", "doing") }]);
  test.each<[string, Made, Need[], Need[]]>([
    ["no tasks", { parts: ALONE, progress: progress([]) }, [], []],
    ["no items yet", { parts: ALONE, tasks: [task("one", "todo")], progress: progress([{ id: "s", name: "S", task: "one", items: [] }]) }, TASKS, ["linked"]],
    ["an empty stage of a task that is done", { parts: ALONE, tasks: [task("one", "done")], progress: progress([{ id: "s", name: "S", task: "one", items: [] }]) }, ["tasks", "file"], ["loose"]],
    ["a task and one item", { parts: ALONE, tasks: [task("one", "doing")], progress: LINKED }, TASKS, ["linked"]],
    ["only done tasks, a stage that ended", { parts: ALONE, tasks: [task("one", "done")], progress: progress([{ id: "s", name: "S", items: items("s", "done"), ...DATES }]) }, ["tasks", "file"], ["dates"]],
    ["a planned part, nothing related", { parts: [{ ...ALONE[0]!, planned: true }], progress: progress([{ id: "s", name: "S", items: items("s", "todo") }]) }, ["planned"], ["loose"]],
    ["related, nothing planned", { parts: PARTS.map(({ planned: _, ...p }) => p), progress: progress([], { questions: [{ id: "q", text: "?" }] }) }, ["related"], ["asked"]],
    ["an external is no relation of parts", { parts: [{ ...ALONE[0]!, uses: ["db"] }], externals: [{ id: "db", name: "DB" }], progress: progress([]) }, [], []],
    ["a stuck task and an end", { parts: ALONE, tasks: [task("one", "todo")], progress: progress([{ id: "s", name: "S", task: "one", items: items("s", "blocked"), ...DATES }]) }, [...TASKS, "stuck"], ["linked", "dates", "today", "end"]],
    ["a stage without dates beside one with", { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", "todo"), ...DATES }, { id: "r", name: "R", items: [] }]) }, [], ["loose", "dates", "today", "end", "later"]],
    ["an open end", { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", "todo"), ...DATES, openEnd: true }]) }, [], ["loose", "dates", "today", "striped", "end", "later"]],
    ["a link of the plan", { parts: ALONE, links: LINKS, progress: progress([]) }, ["link"], []],
    ["a link of a part", { parts: [{ ...ALONE[0]!, links: LINKS }], progress: progress([]) }, ["link"], []],
    ["a link of a task", { parts: ALONE, tasks: [{ ...task("one", "doing"), links: LINKS }], progress: LINKED }, [...TASKS, "link"], ["linked"]],
    ["links that are empty", { parts: [{ ...ALONE[0]!, links: [] }], tasks: [{ ...task("one", "doing"), links: [] }], links: [], progress: LINKED }, TASKS, ["linked"]],
    ["an open end of a stage that ended", { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", "done"), ...DATES, openEnd: true }]) }, [], ["dates"]],
  ])("%s", (_, made, map, board) => {
    expect(halves(opened(made))).toEqual({ "The map": lines(MAP, "wide", ...map), "The board": lines(BOARD, ...board) });
  });

  test("the bar in place of the cells is said of while a stage has one", () => {
    const made = { parts: ALONE, progress: progress([{ id: "s", name: "S", items: items("s", ...Array<string>(100).fill("todo")) }]) };
    const v = opened(made, "", { width: 1800, height: 900 });
    for (const [width, bar] of [[1800, false], [320, true], [1800, false]] as const) {
      v.resize(width, 900);
      v.wait(150);
      expect(v.all(".ratio").length > 0, String(width)).toBe(bar);
      expect(halves(v)["The board"], String(width)).toEqual(lines(BOARD, "loose", ...(bar ? ["bar" as const] : [])));
    }
  });

  test("the button for the list is said of while the window is wide, in either view and with the list or without", () => {
    for (const progress of [undefined, LINKED]) for (const hash of ["", "#view=board"]) for (const stored of ["", "hidden"]) {
      const v = openViewer(pageOfData({ parts: ALONE, tasks: [task("one", "doing")], ...(progress && { progress }) }), hash, new Map([["codeplan-list", stored]]), WIDE, fakeWidth, "2026-11-16");
      button(v).click();
      for (const [width, wide] of [[1366, true], [1365, false], [320, false], [1440, true]] as const) {
        v.resize(width, 900);
        v.wait(150);
        const all = help(v).querySelectorAll("h3, li").filter((e) => !e.hasAttribute("hidden")).map((e) => plain(e.textContent));
        expect(all.some((text) => text.startsWith("Hide list gives")), `${width} ${hash} ${stored}`).toBe(wide);
      }
    }
  });

  test("without a progress file only the map, not folded, and no word of the board", () => {
    for (const [made, has] of [[without(FULL, "progress"), ["tasks", "open", "planned", "related", "both", "scenario", "link"]], [{ parts: ALONE }, []]] as [Made, Need[]][]) {
      const v = opened(made);
      expect(help(v).querySelectorAll("details")).toEqual([]);
      expect(said(help(v))).toEqual(lines(MAP, "wide", ...has));
      const page = readFileSync(pageOfData(made), "utf8");
      expect(page).not.toMatch(/\bBoard\b|\bstuck\b|\bBlocked\b|\bWaiting\b|smaller pieces of work|data-view/);
    }
  });

  test("a shape is as on the page, hidden from a screen reader, and the name before the colon is bold", () => {
    const v = opened(FULL, "#part=a&view=board");
    const [shapes, own] = [1, 0].map((half) => Object.fromEntries(help(v).querySelectorAll("details")[half]!.querySelectorAll(".shaped").map((e) => {
      expect(e.children[0]!.getAttribute("aria-hidden")).toBe("true");
      const name = e.querySelector("b")!.textContent;
      expect(name.endsWith(":")).toBe(true);
      return [name.slice(0, -1), e.children[0]!.children[0]!];
    }))) as [Record<string, El>, Record<string, El>];
    const print = (e: El): unknown => [e.name, Object.fromEntries([...e.attrs].filter(([k]) => k !== "title" && k !== "style")), e.children.map(print)];
    for (const [i, state] of ["now", "next", "done", "outside"].entries()) expect(print(shapes[state]!)).toEqual(print(v.all(".states .sample")[i]!));
    const row = v.one('[data-of-stage="s1"]');
    expect(print(own["Number"]!)).toEqual(print(row.querySelector(".badge")!));
    expect(print(shapes["Large number"]!)).toEqual(print(row.querySelector(".badge")!));
    expect(print(own["Dot"]!)).toEqual(print(v.one('[data-of-stage="s3"] .mark')));
    expect(print(shapes["stuck"]!)).toEqual(print(v.one(".key .cell")));
    for (const [name, k] of [["done", "done"], ["doing", "doing"], ["blocked", "blocked"], ["to do", "todo"]] as const) expect(print(own[name]!)).toEqual(print(v.one(`.legend .cell.${k}`)));
    for (const [name, k] of [["Doing", "doing"], ["Blocked", "blocked"], ["Can start", "todo"]] as const) expect(print(own[name]!)).toEqual(print(v.one(`[data-group="${k}"] h3 .cell`)));
    const kinds = (e: El) => e.querySelectorAll("i").map((x) => x.className);
    expect([kinds(own["Bar"]!), kinds(own["Line"]!), kinds(own["Late"]!), kinds(own["Striped end"]!)]).toEqual([["bar begun"], ["today"], ["over", "bar begun"], ["bar begun open"]]);
    expect(kinds(row.querySelector(".track")!)).toEqual(["bar begun open", "today"]);
    expect([own["Late start"]!.className, own["Late start"]!.textContent]).toEqual(["tag", "Late start"]);
    const ring = (name: string) => shapes[name]!.querySelectorAll(".ring").map((e) => e.getAttribute("data-ring"));
    expect([ring("Thick ring"), ring("Uses"), ring("Used by"), ring("Faded")]).toEqual([["chosen"], ["uses"], ["used-by"], []]);
    expect(shapes["planned"]!.querySelectorAll(".dash")).toHaveLength(1);
  });

  test("the number in the help has no mark of a stuck task", () => {
    const v = opened({ parts: ALONE, tasks: [task("one", "todo")], progress: progress([{ id: "s", name: "S", task: "one", items: items("s", "blocked") }]) });
    expect([v.all("aside .badge .stop").length > 0, help(v).querySelectorAll(".stop")]).toEqual([true, []]);
  });
});

describe("the language", () => {
  const KEY = "codeplan-help-language";
  const at = (made: Made, storage: Map<string, string> | "throws" = new Map(), lang?: string | null, hash = "", size = WIDE) => {
    const v = openViewer(pageOfData(made), hash, storage, size, fakeWidth, "2026-11-16", lang);
    button(v).click();
    return v;
  };
  const kept = (v: Viewer) => [...(v.storage as Map<string, string>)];
  // The language on the screen, asked in each of the places that show it.
  const spoken = (v: Viewer) => {
    const ko = help(v).getAttribute("lang") === "ko";
    expect([help(v).querySelector("h2")!.textContent, close(v).textContent, help(v).getAttribute("aria-label"), help(v).getAttribute("lang")]).toEqual(ko ? ["도움말", "닫기", "도움말", "ko"] : ["Help", "Close", "Help", "en"]);
    expect([language(v).textContent, language(v).getAttribute("lang"), language(v).hasAttribute("aria-pressed")]).toEqual(ko ? ["English", "en", false] : ["한국어", "ko", false]);
    const all = said(help(v));
    const known = Object.entries(KOREAN).map((pair) => pair[ko ? 1 : 0]);
    expect(all.filter((text) => !known.includes(text))).toEqual([]);
    expect(button(v).getAttribute("aria-label")).toBe("Help");
    return ko ? "ko" : "en";
  };

  test("every line has its Korean, and no Korean is left over", () => {
    expect(Object.keys(KOREAN).sort()).toEqual([...new Set(["Help", "Close", "The map", "The board", ...[...MAP, ...BOARD].map(([, text]) => text)])].sort());
    // The name before the colon is bold in both.
    const v = at(FULL, new Map([[KEY, "ko"]]));
    const bold = help(v).querySelectorAll(".shaped").map((e) => [e.querySelector("b")!.textContent, plain(e.children[1]!.textContent)]);
    expect(bold.length).toBeGreaterThan(20);
    for (const [name, text] of bold) expect(name).toBe(text!.slice(0, text!.indexOf(":") + 1));
  });

  test.each<[string | undefined, string | null | undefined, string]>([
    [undefined, "ko", "ko"], [undefined, "ko-KR", "ko"], [undefined, "KO-kr", "ko"],
    [undefined, "en-US", "en"], [undefined, "kok", "en"], [undefined, "kok-IN", "en"], [undefined, "", "en"], [undefined, null, "en"], [undefined, undefined, "en"],
    ["ko", "en-US", "ko"], ["ko", undefined, "ko"], ["en", "ko-KR", "en"],
    ["fr", "ko-KR", "ko"], ["KO", "en-US", "en"], ["", "ko", "ko"],
  ])("at first: %j kept, a browser in %j: %s", (value, lang, want) => {
    const storage = new Map(value === undefined ? [] : [[KEY, value]]);
    const v = at(FULL, storage, lang);
    expect(spoken(v)).toBe(want);
    // Only the button writes.
    expect(kept(v)).toEqual(value === undefined ? [] : [[KEY, value]]);
  });

  test("the button changes it and keeps what was picked, also for the next page, and not in the address", () => {
    const v = at(FULL, new Map(), "ko-KR", "#part=a");
    for (const want of ["en", "ko", "en"]) {
      language(v).click();
      expect([spoken(v), kept(v), v.location.hash, v.history.length]).toEqual([want, [[KEY, want]], "#part=a", 1]);
    }
    expect(spoken(at(FULL, v.storage as Map<string, string>, "ko-KR"))).toBe("en");
  });

  test("without a storage it changes on this page", () => {
    for (const [lang, first, second] of [["ko", "ko", "en"], ["en", "en", "ko"]] as const) {
      const v = at(FULL, "throws", lang);
      expect(spoken(v)).toBe(first);
      language(v).click();
      expect(spoken(v)).toBe(second);
    }
  });

  test("everything else stays: the help open, what is unfolded, chosen and seen, the boxes and the focus", () => {
    for (const size of [WIDE, NARROW]) for (const hash of ["#part=a", "#task=one&view=board"]) {
      const v = at(FULL, new Map(), "en", hash, size);
      const [first, second] = help(v).querySelectorAll("details") as [El, El];
      first.removeAttribute("open");
      second.setAttribute("open", "");
      const look = () => [help(v).shown, first.hasAttribute("open"), second.hasAttribute("open"), help(v).querySelectorAll("details"), v.state().pressed, v.location.hash, v.one(".board").shown, v.places()];
      const [before, outside] = [look(), v.app.textContent];
      language(v).focus();
      language(v).click();
      expect([look(), v.app.textContent, v.doc.activeElement]).toEqual([before, outside, language(v)]);
      expect(spoken(v)).toBe("ko");
    }
  });

  test("it stays when the page is drawn again, the view changes and the help is opened again", () => {
    const v = at(FULL);
    language(v).click();
    v.resize(700, 900);
    v.wait(150);
    expect(spoken(v)).toBe("ko");
    go(v, "board");
    expect([spoken(v), halvesNow(v).map(([name]) => name)]).toEqual(["ko", ["현황판", "지도"]]);
    close(v).click();
    button(v).click();
    expect(spoken(v)).toBe("ko");
  });

  test("without a progress file the lines of the map alone, and no Korean of the board in the page", () => {
    for (const [made, has] of [[without(FULL, "progress"), ["tasks", "open", "planned", "related", "both", "scenario", "link"]], [{ parts: ALONE }, []]] as [Made, Need[]][]) {
      expect(said(help(at(made, new Map(), "ko")))).toEqual(lines(MAP, "wide", ...has).map(korean));
      const page = readFileSync(pageOfData(made), "utf8");
      const mapOnly = MAP.filter(([need]) => need !== "file" && need !== "stuck").map(([, text]) => text);
      for (const [english, text] of Object.entries(KOREAN)) expect(page.includes(`"${text}"`), text).toBe(["Help", "Close", ...mapOnly].includes(english));
    }
  });

  test("Korean words are not broken, and the title and the two buttons are in one line", () => {
    const v = at(FULL, new Map(), "ko");
    const page = readFileSync(pageOfData(FULL), "utf8");
    expect(won(rulesOf(page), help(v), "word-break")).toBe("keep-all");
    language(v).click();
    expect(won(rulesOf(page), help(v), "word-break")).toBeUndefined();
    const head = help(v).querySelector(".head")!;
    expect(head.children).toEqual([help(v).querySelector("h2"), language(v), close(v)]);
    expect(won(rulesOf(page), head, "white-space")).toBe("nowrap");
  });
});

const PAGES: [string, Made][] = [
  ["no progress file", without(FULL, "progress")],
  ["no progress file and no tasks", { parts: PARTS }],
  ["no progress file and nothing being done", { parts: PARTS, tasks: [task("one", "todo"), task("two", "todo", ["b"])] }],
  ["no tasks", { parts: PARTS, progress: progress([]) }],
  ["a progress file and no item", { ...FULL, progress: progress([]) }],
  ["one task", { ...FULL, tasks: [task("one", "doing")], progress: progress([{ id: "s", name: "S", task: "one", items: items("s", "doing") }]) }],
  ["everything", FULL],
];

describe.each(PAGES)("the button and the window: %s", (_, made) => {
  const board = made.progress !== undefined;
  const isOpen = (v: Viewer) => {
    const yes = help(v).shown;
    expect(button(v).getAttribute("aria-expanded")).toBe(String(yes));
    return yes;
  };

  test("one button with its name, after Board or beside the theme, that is not pressed", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(made, "", size);
      const b = button(v);
      expect(v.doc.body.querySelectorAll('[data-role="help"]')).toEqual([b]);
      expect(["type", "title", "aria-label", "aria-expanded", "aria-controls"].map((k) => b.getAttribute(k))).toEqual(["button", "Help", "Help", "false", "help"]);
      expect(b.textContent).toBe("?");
      const buttons = v.doc.body.querySelectorAll("button").filter((e) => e.closest("#bar, #tools") && !e.closest("#help"));
      expect(buttons.map((e) => e.textContent)).toEqual([...(board ? ["Map", "Board", "?", "auto"] : ["?", "auto"]), "Hide list"]);
      expect(buttons.at(-1)!.shown).toBe(size === WIDE);
      expect([help(v).name, help(v).getAttribute("aria-label"), isOpen(v)]).toEqual(["section", "Help", false]);
      b.click();
      if (board) go(v, "board");
      expect([b, close(v)].map((e) => e.hasAttribute("aria-pressed"))).toEqual([false, false]);
    }
  });

  test("Close, the button again and Esc close it, and the focus goes in and back", () => {
    for (const size of [WIDE, NARROW]) {
      // Without a progress file the button is beside the theme. With a task
      // being done that is in the list, which the help lies over.
      const under = !board && size === WIDE && made.tasks?.[0]!.status === "doing";
      const seen = open(made, "", size);
      button(seen).click();
      button(seen).click();
      expect(isOpen(seen)).toBe(under);
      for (const end of [(v: Viewer) => close(v).click(), ...(under ? [] : [(v: Viewer) => button(v).click()]), (v: Viewer) => v.press("Escape")]) {
        const v = open(made, "", size);
        button(v).click();
        expect([isOpen(v), v.doc.activeElement]).toEqual([true, help(v)]);
        end(v);
        expect([isOpen(v), v.doc.activeElement]).toEqual([false, button(v)]);
        expect(v.doc.focused.at(-1)!.preventScroll).toBe(true);
      }
    }
  });

  test("the first Esc closes it and what is chosen stays; the next one ends that", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(made, "#part=a", size);
      button(v).click();
      for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) v.press("Escape", mod);
      expect(isOpen(v)).toBe(true);
      v.press("Escape");
      expect([isOpen(v), v.state().pressed]).toEqual([false, ["part a"]]);
      v.press("Escape");
      expect([v.state().pressed, v.doc.activeElement]).toEqual([[], v.card("a")]);
    }
  });

  test("it stays open while boxes are chosen, and the boxes do not move", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(made, "", size);
      const places = v.places();
      button(v).click();
      v.card("a").click();
      v.card("b").click();
      expect(v.places()).toEqual(places);
      expect([isOpen(v), v.state().pressed, v.doc.activeElement]).toEqual([true, ["part b"], v.card("b")]);
      close(v).click();
      expect(v.places()).toEqual(places);
    }
  });

  test("what it lies over takes no focus, and does again when it is closed", () => {
    for (const [size, under] of [[WIDE, "aside"], [NARROW, ".info"]] as const) {
      const v = open(made, "#part=a", size);
      const inside = v.one('.info [data-role="close"]');
      expect(inside.closest(under)).not.toBe(null);
      button(v).click();
      inside.focus();
      expect(v.doc.activeElement).toBe(help(v));
      // The place at the end of a narrow page is for the help then.
      expect(v.app.style.paddingBottom).toBe(size === NARROW ? "46vh" : "");
      close(v).click();
      expect(v.app.style.paddingBottom).toBe(size === NARROW ? "min(46vh, 343px)" : "");
      inside.focus();
      expect(v.doc.activeElement).toBe(inside);
    }
    // A box that is chosen while it is open: its pane is there afterwards.
    const w = open(made, "", NARROW);
    button(w).click();
    w.card("b").click();
    const sheet = () => w.one('.info [data-role="close"]');
    sheet().focus();
    expect(w.doc.activeElement).toBe(w.card("b"));
    close(w).click();
    sheet().focus();
    expect(w.doc.activeElement).toBe(sheet());
    // The list under the map in a narrow window is not under the help.
    if (!made.tasks?.[1]) return;
    const v = open(made, "", NARROW);
    button(v).click();
    const row = v.one('aside [data-task="two"]');
    row.focus();
    expect(v.doc.activeElement).toBe(row);
  });

  test("a new size leaves it open with the focus in it", () => {
    const v = open(made);
    button(v).click();
    close(v).focus();
    for (const width of [700, 1500, 1366, 1365]) {
      v.resize(width, 900);
      v.wait(150);
      expect([isOpen(v), v.doc.activeElement], String(width)).toEqual([true, close(v)]);
    }
    // The button that had the focus may be under it after that.
    button(v).focus();
    v.resize(1500, 900);
    v.wait(150);
    expect([button(v), help(v)]).toContain(v.doc.activeElement);
  });

  test("the address and the storage keep nothing of it, and a page opens with it closed", () => {
    const v = open(made, "#part=a");
    const before = [v.location.hash, v.history.length, [...(v.storage as Map<string, string>)]];
    button(v).click();
    expect([v.location.hash, v.history.length, [...(v.storage as Map<string, string>)]]).toEqual(before);
    close(v).click();
    expect([v.location.hash, v.history.length, [...(v.storage as Map<string, string>)]]).toEqual(before);
  });
});

describe("the two halves", () => {
  const order = (v: Viewer) => help(v).querySelectorAll("details").map((d) => [d.children[0]!.textContent, d.hasAttribute("open")]);
  const MAP_FIRST = [["The map", true], ["The board", false]];
  const BOARD_FIRST = [["The board", true], ["The map", false]];

  test("that of the view is first and unfolded, also after a change of the view", () => {
    for (const size of [WIDE, NARROW]) {
      const v = open(FULL, "#view=board", size);
      button(v).click();
      expect(order(v)).toEqual(BOARD_FIRST);
      go(v, "map");
      expect([help(v).shown, order(v)]).toEqual([true, MAP_FIRST]);
      v.navigate("#view=board");
      expect([help(v).shown, order(v)]).toEqual([true, BOARD_FIRST]);
      close(v).click();
      go(v, "map");
      button(v).click();
      expect(order(v)).toEqual(MAP_FIRST);
    }
  });

  test("what the reader unfolds stays so when the page is drawn again, and the focus stays when the halves change places", () => {
    const v = open(FULL);
    button(v).click();
    help(v).querySelectorAll("details")[1]!.setAttribute("open", "");
    v.resize(1500, 900);
    v.wait(150);
    expect(order(v)).toEqual([["The map", true], ["The board", true]]);
    const summary = help(v).querySelectorAll("summary")[0]!;
    summary.focus();
    v.navigate("#view=board");
    expect([order(v), v.doc.activeElement]).toEqual([BOARD_FIRST, summary]);
  });

  test("on the board a stage is chosen with it open; back on the map the focus does not go under it", () => {
    const v = open(FULL);
    v.one('aside [data-task="two"]').focus();
    go(v, "board");
    button(v).click();
    v.click('[data-of-stage="s1"] .stage');
    expect([help(v).shown, v.state().pressed]).toEqual([true, ["task one"]]);
    v.click('.detail [data-view="map"]');
    expect(help(v).shown).toBe(true);
    expect(v.doc.activeElement!.closest("aside")).toBe(null);
    expect(v.doc.activeElement).not.toBe(v.doc.body);
  });
});

test("on the board of a wide window it closes when the focus goes to what it covers whole, and the focus stays there", () => {
  // The help begins at 1072 of 1440.
  for (const [left, size, stays] of [[1072, WIDE, false], [1300, WIDE, false], [1071, WIDE, true], [18, WIDE, true], [500, NARROW, true]] as const) {
    const v = open(FULL, "#view=board", size);
    button(v).click();
    const to = v.one('[data-jump="blocked"]');
    v.doc.lefts.set(to, left);
    to.focus();
    expect([help(v).shown, button(v).getAttribute("aria-expanded"), v.doc.activeElement], `${left} of ${size.width}`).toEqual([stays, String(stays), to]);
  }
  // On the map it covers no more than the list, which takes no focus then.
  const v = open(FULL);
  button(v).click();
  v.doc.lefts.set(v.card("a"), 1300);
  v.card("a").focus();
  expect([help(v).shown, v.doc.activeElement]).toEqual([true, v.card("a")]);
});

test("one class opens it, no :has() does, and it is a window beside the map, over the board or at the foot", () => {
  const page = readFileSync(pageOfData(FULL), "utf8");
  const v = open(FULL);
  const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
  expect(css.split("}").filter((r) => r.includes("help") && r.includes(":has("))).toEqual([]);
  const look = (...names: string[]) => names.map((n) => won(rulesOf(page), help(v), n));
  expect(look("display")).toEqual(["none"]);
  button(v).click();
  expect(v.doc.documentElement.className).toBe("helped");
  expect(look("display", "position", "top", "width")).toEqual(["block", "absolute", "100%", "368px"]);
  // The stand-in does not know @media: in a narrow window it is a sheet.
  expect(css).toMatch(/@media \(max-width: 1365px\) \{ #help \{ width: 100%; height: auto; max-height: 46vh;/);
  expect(css).toMatch(/@media \(max-width: 1365px\) \{ #bar #help, #bar\.boarded #help \{ position: fixed; top: auto; width: 100%; height: auto;/);
});
