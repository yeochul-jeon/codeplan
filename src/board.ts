// What a page with a progress file has more than one without: the board, the
// row of buttons that changes between it and the map, and their styles. Only
// such a page gets this text; viewer.ts puts it in and calls it.
//
//   - view is the view the page shall show, seen the one it shows. turn goes
//     from the one to the other, in the same way after a button and after an
//     address.
//   - The map is hidden while the board is seen, and what is hidden has no
//     size. So draw draws and measures with the map and the summary in sight,
//     and dress hides them after that.
//   - due is the view that has not shown the present choice yet: the map
//     shows it again when it is back, and the board goes to its first stage,
//     or to the one of aim. settled does this for a choice made on the board.
//     A page that is only drawn again has no new choice.
//   - downs has the places where each view was scrolled. opener is what had
//     the focus when the board opened, and like a selector for it, for when
//     the page was drawn again since then. stood is where the heading of the
//     stages was: names that came or went over it do not move the rows.
//     mapped is the drawing that the map was left with: when it has been drawn
//     again since then, a step over the pane is looked for once more. read is
//     where the pane over the map was scrolled.
//   - A stage that is not linked to a task is a fourth thing that can be
//     chosen. The functions of the map take it for nothing chosen.
//     After such a choice the list beside the map starts at the info pane.
//   - quiet is the row that was pressed: it stays where it is in the window
//     while rows open and close. It is true when the page was drawn again;
//     then too the board does not move.
//   - lift says the names of the first items beside the figures, and the first
//     question, when the groups or the questions are out of the window. It
//     asks once after the page was drawn, for the board at its top. relift
//     asks again when a narrow window, which is not drawn again, has got
//     another height; the bar of a browser on a phone is no reason to.
//   - caught has the items that cannot go on: blocked, waiting, or not begun
//     and after one of these. The stuck of a task, all of whose items that
//     are left are caught, is the word for the texts. stop makes the mark; in
//     a box it goes over the corner of the rectangle of the task, further
//     over the name of the part than over the rectangles beside and above it,
//     which are 3px away. blame goes back to the items with a reason.
//   - A time is a number of days, and at its place in the scale in per cent.
//     The scale has every bar, and today while a stage with dates is open.
//   - The goal of the plan is one element for both widths: beside the name in
//     a wide window, alone over the figures in a narrow one. With the name it
//     is one child of app, as the name alone is without a goal.
//   - The links of a task are under the items of its first stage that is open,
//     those of the plan over the source.
//   - The width of a cell comes from the room for the cells, which the style
//     sheet leaves free: the longest row that can be in one line is.

export const BOARD = `
  let view = "map";
  let seen = "";
  let due = "";
  let quiet;
  let aim = "";
  let fresh;
  let opener;
  let like = "";
  let tall = 0;
  let stood = 0;
  let mapped;
  let read;
  const downs = {};
  const { source, questions = [] } = data.progress;
  const clock = new Date();
  const two = (n) => String(n).padStart(2, "0");
  const today = clock.getFullYear() + "-" + two(clock.getMonth() + 1) + "-" + two(clock.getDate());
  const when = (q) => q.by || "9999-99";
  const asked = questions.map((q) => ({ ...q, name: q.text || q.id })).sort((a, b) => (when(a) > when(b)) - (when(a) < when(b)));
  const answer = Object.create(null);
  for (const q of asked) for (const id of q.blocks || []) answer[id] = answer[id] || q;
  const WORDS = { done: "done", doing: "doing", blocked: "blocked", todo: "to do" };
  const KINDS = Object.keys(WORDS);
  const tally = (items) => {
    const n = { done: 0, doing: 0, blocked: 0, todo: 0, waiting: 0, all: items.length };
    for (const x of items) {
      n[x.status]++;
      if (x.waiting) n.waiting++;
    }
    return n;
  };
  const stages = data.progress.stages.map((s) => {
    const stage = { ...s, name: called(s), t: things.task[s.task] || { marks: [] } };
    stage.items = s.items.map((x) => ({ ...x, name: called(x), stage, waiting: x.status === "todo" && !!(x.waits || answer[x.id]) }));
    const n = (stage.n = tally(stage.items));
    stage.ended = n.all > 0 && n.done === n.all;
    stage.begun = !stage.ended && n.done + n.doing > 0;
    stage.open = s.openEnd && s.end && !stage.ended;
    stage.late = stage.ended || !s.end ? "" : s.end < today ? "Late" : !stage.begun && s.start < today ? "Late start" : "";
    return stage;
  });
  const items = stages.flatMap((s) => s.items);
  const item = by(items);
  const next = Object.create(null);
  for (const x of items) for (const id of x.after || []) (next[id] = next[id] || []).push(x);
  const held = (x) => x.status === "blocked" || x.waiting;
  const caught = new Set(items.filter(held));
  for (const x of caught) for (const y of next[x.id] || []) if (y.status === "todo") caught.add(y);
  const left = (t) => items.filter((x) => x.stage.task === t.id && x.status !== "done");
  for (const t of tasks) t.stuck = left(t).length > 0 && left(t).every((x) => caught.has(x)) ? ", stuck" : "";
  const stop = (t, more) => t.stuck && el("i", { class: "stop", "aria-hidden": "true", ...more });
  const stopAt = (t, c, { cells }) => {
    const [size, out, up] = cells.length < 2 ? [14, 4, 4] : [12, 1, c.y === cells[0].y ? 5 : 1];
    return stop(t, { "data-by": t.id, style: put(c.x + c.w - size + out, c.y - up, "width:" + size + "px;height:" + size + "px") });
  };
  const why = (x, name) => (x.waits ? "Waits for: " + x.waits : answer[x.id] ? "Waits for an answer: " + name(answer[x.id]) : "");
  function blame(t) {
    const seen = new Set(t.stuck ? left(t) : []);
    for (const x of seen) if (!held(x)) for (const id of x.after) if (caught.has(item[id])) seen.add(item[id]);
    return items.filter((x) => seen.has(x) && held(x)).map((x) => [x.name, " ", el("small", "why", (x.stage.task === t.id ? "" : "Comes first, in " + x.stage.name + ". ") + (why(x, (q) => q.name) || "Blocked"))]);
  }
  things.stage = by(stages.filter((s) => !s.task));
  const total = tally(items);
  const dated = (day) => "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[day.slice(5, 7) - 1] + "\\u00a0" + +day.slice(8) + (day.slice(0, 4) === today.slice(0, 4) ? "" : ",\\u00a0" + day.slice(0, 4));
  const last = stages.filter((s) => s.end && !s.ended).map((s) => s.end).sort().pop();
  const orLater = "or\\u00a0later";
  const unsure = last && stages.some((s) => s.open || (!s.end && !s.ended));
  const cell = (status, more, ...kids) => el("i", { class: "cell " + status, ...more }, kids);
  const figure = (k) => [k !== "waiting" && cell(k), counted(total[k], "item"), " " + k];
  const rest = () => [
    el("span", null, counted(total.done, "")[0], " of ", counted(total.all, "item"), " done"),
    last && el("span", null, "Planned end ", el("b", null, dated(last)), unsure && " " + orLater)];
  const bar = el("div", { id: "bar" }, apart(
    el("div", { class: "views", role: "group", "aria-label": "View" }, ["Map", "Board"].map((name) => el("button", { type: "button", "data-view": name.toLowerCase() }, name))),
    helpButton,
    el("div", "glance", apart(["doing", "blocked"].map((k) => total[k] > 0 && el("span", null, figure(k))), rest()))));
  app.before(bar);
  const go = (to) => {
    if (to === view) return;
    view = to;
    writeFragment();
    turn();
  };
  for (const e of [bar, app]) e.addEventListener("click", (event) => {
    quiet = event.target.closest(".stage");
    const button = event.target.closest("[data-view], [data-open], [data-item], [data-jump]");
    if (!button) return;
    const said = (k) => button.getAttribute("data-" + k);
    if (said("jump")) {
      const to = app.querySelector(said("jump") === "decide" ? ".decide" : '[data-group="' + said("jump") + '"]');
      to.scrollIntoView({ block: "nearest" });
      return focusOn(to.querySelector("button") || to);
    }
    const s = said("item") ? item[said("item")].stage : stages.find((s) => s.id === said("open"));
    if (s) {
      aim = s.id;
      choose(s.task ? "task" : "stage", s.task || s.id);
    }
    go(s ? "board" : said("view"));
  });

  function measure(narrow, aside) {
    bar.className = narrow ? "" : "right";
    const high = bar.offsetHeight + "px";
    aside.style.marginTop = narrow ? "" : high;
    page.style.scrollPaddingTop = narrow ? high : "";
  }
  function dress() {
    quiet = seen === view;
    seen = view;
    for (const e of [app, bar]) e.classList.toggle("boarded", view === "board");
    for (const b of bar.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", b.getAttribute("data-view") === view);
    foldNow(bare());
    keepFree();
    if (view === "board" && fresh) lift();
  }
  const stands = () => app.querySelector(".scale").getBoundingClientRect().top + scrollY;
  function turn() {
    if (view === seen) return;
    if (seen === "board") stood = stands();
    else [mapped, read] = [drawn, (app.querySelector(".info") || {}).scrollTop];
    const had = document.activeElement;
    downs[seen] = [scrollY, ...[...app.children].map((e) => e.scrollTop)];
    if (view === "board") like = app.contains(had) ? keys((opener = had)) : "";
    const news = due === view;
    dress();
    sortHelp();
    if (news && view === "map") show(new Set([...app.querySelectorAll("details[open]")].map((d) => d.getAttribute("data-list"))));
    const [down, ...tops] = downs[view] || [0];
    if (news) tops[1] = 0;
    [...app.children].forEach((e, i) => { e.scrollTop = tops[i] || 0; });
    scrollTo(0, view === "board" && down ? down + stands() - stood : down);
    if (bare() && !news && read) app.querySelector(".info").scrollTop = read;
    if (news || (bare() && mapped !== drawn)) toStep();
    due = "";
    if (had !== document.body && !shown(had)) focusOn([...(like ? [opener, ...app.querySelectorAll(like)] : []), bar.querySelector('[aria-pressed="true"]')].find(shown));
    clear();
  }
  function settled() {
    const still = quiet;
    quiet = null;
    if (still !== true) due = view === "map" ? "board" : "map";
    if (view === "map") return false;
    const rows = [...app.querySelectorAll('.stage[aria-pressed="true"]')].map((e) => e.parentNode);
    const row = rows.find((e) => e.getAttribute("data-of-stage") === aim) || rows[0];
    if (!still && row) {
      for (const e of [row, row.firstChild]) e.scrollIntoView({ block: "nearest" });
      if (aim) focusOn(row.firstChild);
    }
    aim = "";
    return true;
  }

  const number = (n) => count(n, "").split(" ")[0];
  const of = (k, n) => number(k) + " of " + number(n.all);
  const some = (n, ...kinds) => kinds.filter((k) => n[k]).map((k) => number(n[k]) + " " + k);
  const mark = (s, w, h, high) => (s.t.number ? badge(s.t, w, h, high) : el("span", "mark" + (s.ended ? " ended" : "")));
  const hue = (s) => (s.t.number ? s.t.colour : null);
  const tag = (text) => text && el("em", "tag", text);

  const days = (day) => Date.parse(day) / 864e5;
  const timed = stages.filter((s) => s.end);
  const now = timed.some((s) => !s.ended) ? days(today) : null;
  const from = Math.min(...timed.map((s) => days(s.start)), now ?? Infinity);
  const to = Math.max(...timed.map((s) => days(s.end) + 1), now === null ? 0 : now + 1);
  const share = (n) => ((n / (to - from)) * 100).toFixed(2) + "%";
  const strip = (name, left, width) => el("i", { class: name, style: "left:" + left + (width ? ";width:" + width : "") });
  const span = (name, a, b) => strip(name, share(a - from), share(b - a));
  const nowLine = () => now !== null && strip("today", share(now - from));
  const track = (s) => el("span", "track", !s.end ? [nowLine(), el("span", "none", "No dates")]
    : [s.late === "Late" && span("over", days(s.end) + 1, now), span("bar" + (s.ended ? " ended" : s.begun ? " begun" : "") + (s.open ? " open" : ""), days(s.start), days(s.end) + 1), nowLine()]);
  // The months from the last to the first, without those too near the next.
  function months(room) {
    const names = [];
    const day = new Date((to - 1) * 864e5);
    let next = to;
    for (day.setUTCDate(1); next > from; day.setUTCMonth(day.getUTCMonth() - 1)) {
      const at = Math.max(from, day / 864e5);
      if (((next - at) / (to - from)) * room >= 32) {
        names.unshift(el("i", { style: "left:" + share(at - from) }, dated(day.toISOString().slice(0, 10)).slice(0, 3)));
        next = at;
      }
      if (at === from) break;
    }
    return el("span", { class: "track months", "aria-hidden": "true" }, nowLine(), names, now !== null && el("b", { style: "left:clamp(42px," + share(now - from) + ",100% - 42px)" }, "Today, " + dated(today)));
  }

  function stageRow(s, fits) {
    const { n } = s;
    const place = !s.task ? "Not linked to the map" : s.t.marks.length ? where(s.t) : "No place on the map";
    const more = some(n, "doing", "blocked", "waiting").join(", ");
    const cells = fits(n.all);
    const dates = s.end ? dated(s.start) + "\\u00a0\u2013 " + dated(s.end) : "";
    return el("li", { "data-of-stage": s.id, "data-colour": hue(s), class: s.ended ? "ended" : null },
      el("button", { type: "button", class: "stage", [s.task ? "data-task" : "data-stage"]: s.task || s.id, "aria-label": [s.name, place, n.all ? of(n.done, n) + " done" : "No items yet", more, timed.length > 0 && (dates || "No dates") + (s.open ? " " + orLater : ""), s.late].filter((x) => x).join(". ") }, apart(
        mark(s, 40, 28, 19),
        el("span", "name", apart(el("b", null, s.name), el("small", null, place))),
        !n.all ? el("span", "none", "No items yet")
          : el("span", { class: cells ? "cells" : "ratio", "aria-hidden": "true" }, KINDS.filter((k) => n[k]).map((k) => (cells
            ? s.items.filter((x) => x.status === k).map((x) => cell(k, { title: x.name + " (" + WORDS[k] + ")" }))
            : cell(k, { style: "flex-grow:" + n[k], title: number(n[k]) + " " + WORDS[k] }, number(n[k]))))),
        el("span", "count", n.all > 0 && apart(el("b", null, of(n.done, n)), el("small", null, more.replace(/(\\d) /g, "$1\\u00a0")))),
        timed.length > 0 && [el("span", "dates", apart(dates, s.open ? el("span", null, apart(orLater, tag(s.late))) : tag(s.late))), track(s)])));
  }
  function detail(s, first) {
    const map = first && s.t.marks.length > 0 && app.querySelector("main .map > svg").cloneNode(true);
    if (map) {
      map.setAttribute("viewBox", "0 0 " + map.getAttribute("width") + " " + map.getAttribute("height"));
      for (const k of ["width", "height"]) map.removeAttribute(k);
      map.querySelector(".rings").removeAttribute("class");
      for (const e of map.querySelectorAll("*")) for (const k of ["of", "by", "for", "zone", "ring"]) e.removeAttribute("data-" + k);
    }
    const links = first && linksOf("h3", "task " + s.task, s.t.links);
    return el("div", "detail", apart(
      map && el("button", { type: "button", "data-view": "map" }, el("span", "map", map), el("b", null, "Show on the map")),
      el("div", null, apart(s.items.length > 0 && el("ul", "items", apart(s.items.map((x) => el("li", null, cell(x.status, { "aria-hidden": "true" }), el("span", null, apart(el("b", null, x.name), x.waits && el("small", null, "Waits for: " + x.waits), el("span", "said", "(" + WORDS[x.status] + ")"))))))), links))));
  }
  const entry = (x, brief) => el("li", null, el("button", { type: "button", class: brief ? "brief" : "entry", "data-item": x.id, "data-colour": hue(x.stage), title: brief ? x.name : null }, apart(
    mark(x.stage, 30, 20, 14),
    brief ? el("b", null, x.name) : el("span", null, apart(
      el("b", null, x.name),
      x.status !== "doing" && why(x, String) && el("span", "why", why(x, (q) => q.who || q.name)),
      el("small", null, x.stage.name))))));
  const five = (key, list, open) => [
    el("ul", null, apart(list.slice(0, 5))),
    list.length > 5 && el("details", { "data-list": key, open: open.has(key) ? "" : null }, apart(el("summary", null, number(list.length - 5) + " more"), el("ul", null, apart(list.slice(5)))))];
  const whose = (q) => (q.who || q.by) && el("span", "asked", apart([q.who, q.by && "by " + dated(q.by)].filter((x) => x).join(", "), tag(q.by < today && "Overdue")));
  const having = (status) => items.filter((x) => x.status === status);
  const groups = [
    ["doing", "Doing", having("doing")],
    ["blocked", "Blocked", having("blocked")],
    ["waiting", "Waiting", having("todo").filter((x) => x.waiting)],
    ["todo", "Can start", having("todo").filter((x) => !x.waiting && (x.after || []).every((id) => item[id].status === "done"))],
  ].filter(([, , list]) => list.length);
  const jump = (k, ...text) => el("button", { type: "button", "data-jump": k, title: "Go to the list" }, text);

  function board(open) {
    const W = innerWidth - 51;
    const wide = innerWidth >= 1366;
    const some = timed.length > 0;
    const room = Math.floor(wide ? W * (some ? 0.26 : 0.5) : some && innerWidth >= 620 ? W * 0.44 : W - 54);
    const fits = (n) => 3 * Math.floor((room + 3) / 13) >= n;
    const most = Math.max(1, ...stages.map((s) => s.n.all).filter(fits));
    const cellWidth = Math.max(10, Math.min(24, Math.floor((room + 3) / most) - 3));
    const bars = stages.filter((s) => !fits(s.n.all)).map(({ n }) => KINDS.reduce((sum, k) => sum + (n[k] ? (k === "done" || k === "blocked" ? 28 : 13) + 8 * number(n[k]).length : 0), -3));
    const cells = Math.min(room, Math.max(bars.length ? 169 : 120, ...bars, most * (cellWidth + 3)));
    fresh = true;
    flag(barLine, "hidden", !bars.length);
    return [goal ? el("div", "aim", apart(el("h1", { title }, title), el("p", { title: goal }, goal))) : el("h1", { title }, title), el("div", { class: "board" + (some ? " dated" : ""), style: "--cell:" + cellWidth + "px;--cells:" + cells + "px" }, apart(
      el("div", "figures", apart(
        groups.map(([k, , list]) => (k === "doing" || k === "blocked") && el("div", "lead", apart(jump(k, figure(k)), el("ul", null, apart(list.slice(0, 3).map((x) => entry(x, true))))))),
        el("div", "rest", apart(total.waiting > 0 && jump("waiting", figure("waiting")), rest())),
        asked.length > 0 && el("div", "ask", apart(jump("decide", pair(number(asked.length), "to decide")), el("p", null, apart(el("b", null, asked[0].name), whose(asked[0]))))))),
      el("section", { "aria-label": "Stages" }, apart(
        el("div", "scale", apart(el("h2", null, count(stages.length, "stage")), el("span", "legend", apart(KINDS.filter((k) => total[k]).map((k) => el("span", null, cell(k), WORDS[k])))),
          some && months(wide ? ((W - cells - 390) * 5) / 9 : innerWidth < 620 ? W : W * 0.56 - 64))),
        el("ul", null, apart(stages.map((s) => stageRow(s, fits)))))),
      el("div", "below", apart(
        el("section", { class: "now", "aria-label": "Now" }, apart(el("h2", null, "Now"), groups.length
          ? el("div", "groups", apart(groups.map(([k, name, list], i) => el("div", { "data-group": k, class: i < 2 && total.doing && total.blocked ? null : "broad" }, apart(
            el("h3", null, cell(k === "waiting" ? "todo" : k), name + (k === "todo" ? " " + number(list.length) : "")), five(k, list.map((x) => entry(x)), open))))))
          : el("p", null, !total.all ? "No items yet" : total.done === total.all ? "All done" : "Nothing can start yet"))),
        asked.length > 0 && el("section", { class: "decide", tabindex: "-1", "aria-label": "To decide" }, apart(
          el("h2", null, "To decide " + number(asked.length)),
          five("questions", asked.map((q) => el("li", "question", apart(el("b", null, q.name), whose(q), (q.blocks || []).length > 0 && el("small", null, "Holds up: " + [...new Set(q.blocks)].map((id) => item[id].name).join("; "))))), open))))),
      plan.links && plan.links.length > 0 && el("section", { "aria-label": "Links" }, apart(linksOf("h2", "plan", plan.links))),
      source && el("p", "source", "Progress data: " + source)))];
  }
  function lift() {
    fresh = false;
    tall = innerHeight;
    const sheet = app.querySelector(".board");
    for (const name of ["far", "asks"]) sheet.classList.toggle(name, false);
    const down = innerWidth < 1366 ? scrollY : sheet.scrollTop;
    // Twice, because what one adds can push the other out.
    for (const [name, to] of [["far", "[data-group]"], ["asks", ".decide"], ["far", "[data-group]"]]) {
      const e = sheet.querySelector(to);
      if (e && e.getBoundingClientRect().top + down + Math.min(120, e.offsetHeight) > innerHeight) sheet.classList.toggle(name, true);
    }
  }
  function relift() {
    if (Math.abs(innerHeight - tall) <= 120) return;
    fresh = true;
    if (view === "map") return;
    const had = document.activeElement;
    lift();
    if (had !== document.body && !shown(had)) focusOn([...app.querySelectorAll(keys(had)), app.querySelector(".decide")].find(shown));
  }
  function light() {
    const { kind, id } = chosen;
    const top = () => quiet.getBoundingClientRect().top;
    const before = quiet && top();
    const lit = (s) => (kind === "stage" ? s.id === id : kind === "task" && s.task === id);
    const off = (s) => !lit(s) && (kind === "part" ? !part[id].tasks.some((t) => t.id === s.task) : kind === "task" || kind === "stage");
    for (const e of app.querySelectorAll("[data-item]")) flag(e, "data-off", off(item[e.getAttribute("data-item")].stage));
    let first = true;
    for (const [i, row] of app.querySelectorAll("[data-of-stage]").entries()) {
      const s = stages[i];
      const [head, open] = row.children;
      flag(head, "data-off", off(s));
      for (const k of ["pressed", "expanded"]) head.setAttribute("aria-" + k, lit(s));
      if (open && !lit(s)) open.remove();
      if (lit(s) && !open) row.append(detail(s, first));
      if (lit(s)) first = false;
    }
    if (!quiet) return;
    const by = top() - before;
    if (innerWidth < 1366) scrollTo(0, scrollY + by);
    else app.querySelector(".board").scrollTop += by;
  }
  const stagesOf = (thing) => stages.filter((s) => (thing.tasks || [thing]).some((t) => t.id === s.task)).sort((a, b) => a.ended - b.ended).map(({ id, name, n, ended }) => [
    el("button", { type: "button", class: "link", "data-open": id }, name), " ",
    el("small", null, !n.all ? "No items yet" : ended ? "done" : [of(n.all - n.done, n) + " left", ...some(n, "blocked", "waiting")].join(", ")),
  ]);
`;

// The help of the board, and what puts the help of the view that is seen over
// the other. barLine is there while a stage has a bar in place of its cells,
// which the width of the window decides.
export const BOARD_HELP = `
  const linked = stages.find((s) => s.t.number);
  const loose = stages.find((s) => !s.t.number && !s.ended);
  const barLine = line("In a long stage, a bar has the numbers instead.", "일이 많은 단계에는 네모 대신 수가 적힌 막대가 있습니다.");
  const samples = (...strips) => el("span", "track", strips);
  const boardHelp = [
    topic("Items", "일(item)",
      line("The board counts items, the smaller pieces of work. The map counts tasks and parts.", "현황판은 더 작은 단위인 일(item)을 셉니다. 지도는 작업(task)과 부분(part)을 셉니다."),
      line("Each row is a stage, and each small square in it is one item.", "한 줄이 단계(stage) 하나이고, 그 안의 작은 네모 하나가 일 하나입니다."),
      barLine,
      line("done: finished.", "done: 끝났습니다.", cell("done")),
      line("doing: being done now.", "doing: 지금 하는 중입니다.", cell("doing")),
      line("blocked: cannot go on now.", "blocked: 지금은 진행할 수 없습니다.", cell("blocked")),
      line("to do: not begun.", "to do: 아직 시작하지 않았습니다.", cell("todo")),
      linked && line("Number: the task of this stage, as on the map.", "숫자: 이 단계가 속한 작업의 번호이고 지도의 번호와 같습니다.", mark({ t: { ...linked.t, stuck: "" } }, 40, 28, 19)),
      loose && line("Dot: a stage that is not linked to an open task.", "점: 끝나지 않은 작업에 연결되어 있지 않은 단계입니다.", mark(loose))),
    timed.length > 0 && topic("Dates", "날짜",
      line("Bar: from the first day of the stage to the last. It is filled when the stage has begun, an outline when it has not, and grey when it is done.", "막대: 단계의 첫날부터 마지막 날까지입니다. 시작했으면 채워져 있고, 시작 전이면 테두리만 있고, 끝났으면 회색입니다.", samples(strip("bar begun", 0, "100%"))),
      now !== null && line("Line: today.", "세로선: 오늘입니다.", samples(strip("today", "50%"))),
      line("Late: the last day has passed and the stage is not done. The dashed line goes on to today.", "Late: 마지막 날이 지났는데 단계가 끝나지 않았습니다. 점선이 오늘까지 이어집니다.", samples(strip("over", "50%", "50%"), strip("bar begun", 0, "50%"))),
      line("Late start: the first day has passed and nothing has begun.", "Late start: 첫날이 지났는데 아무 일도 시작하지 않았습니다.", tag("Late start")),
      stages.some((s) => s.open) && line("Striped end: some of the work in the stage has no date yet, so it can end later.", "줄무늬가 있는 끝: 단계에 아직 날짜가 없는 일이 있어, 막대의 끝보다 늦게 끝날 수 있습니다.", samples(strip("bar begun open", 0, "100%"))),
      last && line("Planned end is the latest last day of the stages that are not done. Somebody wrote that date. It is not a forecast.", "Planned end는 끝나지 않은 단계들의 마지막 날 가운데 가장 늦은 날입니다. 누군가 적어 둔 날짜이고 예측이 아닙니다."),
      unsure && line("“Or later” means that some of the work that is left has no date yet.", "or later는 남은 일 가운데 아직 날짜가 없는 것이 있다는 뜻입니다.")),
    topic("Now", "지금(Now)",
      line("Doing: being done now.", "Doing: 지금 하는 중입니다.", cell("doing")),
      line("Blocked: somebody wrote that it cannot go on.", "Blocked: 진행할 수 없다고 적어 둔 일입니다.", cell("blocked")),
      line("Waiting: not begun, and waits for a reply or an answer.", "Waiting: 시작하지 않았고 회신이나 답을 기다립니다.", cell("todo")),
      line("Can start: not begun, and nothing holds it up.", "Can start: 아직 시작하지 않았고, 막는 것이 없어 바로 시작할 수 있습니다.", cell("todo")),
      line("An item that only has to come after another one is not here. Click its stage to see it.", "다른 일이 먼저 끝나기만 하면 되는 일은 여기에 없습니다. 그 일이 속한 단계를 누르면 보입니다."),
      line("Blocked is about one item. Stuck is about a whole task: none of the work that is left in it can go on. A stuck task has the blocked mark at the corner of its number.", "Blocked는 일 하나의 상태입니다. stuck은 작업 전체의 상태로, 남은 일 가운데 진행할 수 있는 것이 하나도 없다는 뜻입니다. stuck인 작업은 번호의 모서리에 blocked 표시가 있습니다.")),
    asked.length > 0 && topic("To decide", "정할 것(To decide)",
      line("Questions that somebody has to answer, the earliest date first. “Holds up” names the items that wait for the answer. Overdue: the date has passed.", "누군가 답해야 하는 질문을 날짜가 이른 것부터 보여 줍니다. Holds up은 그 답을 기다리는 일입니다. Overdue는 날짜가 지났다는 뜻입니다.")),
  ];
  const [aboutMap, aboutBoard] = [["The map", "지도", mapHelp], ["The board", "현황판", boardHelp]].map(([english, korean, topics]) => el("details", null, apart(told(el("summary"), english, korean), topics)));
  bar.append(help);
  function sortHelp() {
    const had = document.activeElement;
    const [first, second] = view === "board" ? [aboutBoard, aboutMap] : [aboutMap, aboutBoard];
    help.append(first, second);
    flag(first, "open", true);
    flag(second, "open", false);
    help.scrollTop = 0;
    if (help.contains(had)) focusOn(shown(had) ? had : help);
  }
`;

export const BOARD_STYLE = `
#bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; padding: 6px 16px; position: sticky; top: 0; z-index: 4; background: var(--cp-page); }
#bar.right { position: fixed; right: 0; width: 368px; background: var(--cp-panel); }
#bar.right.boarded { background: var(--cp-page); }
@media (max-width: 1439px) { #bar.right { width: 294px; } }
.wide aside { padding-top: 0; }
.folded aside > :is(.top, #tools) { padding-right: 384px; }
@media (max-width: 1439px) { .folded aside > :is(.top, #tools) { padding-right: 310px; } }
.wide .pane:first-child { border-top: 1px solid var(--cp-line); }
.wide .pane:first-child .info { padding-top: 14px; }
.wide.plain .pane { margin-bottom: 16px; }
.views { flex: none; display: flex; font-size: 13px; }
.views button { padding: 3px 13px; border: 1px solid var(--cp-line); font-weight: 600; line-height: 20px; }
.views button:first-child { border-radius: 4px 0 0 4px; border-right: 0; }
.views button:last-child { border-radius: 0 4px 4px 0; border-left: 0; }
.views [aria-pressed="true"] { background: var(--cp-ink); border-color: var(--cp-ink); color: var(--cp-panel); }
#bar .help-button { margin-left: -12px; border-radius: 4px; }
#bar #help { position: absolute; top: 100%; height: calc(100vh - 100%); --own: var(--cp-ink); --pale: var(--cp-panel); }
#bar.boarded #help { width: 368px; border-left: 1px solid var(--cp-line); }
@media (max-width: 1365px) { #bar #help, #bar.boarded #help { position: fixed; top: auto; width: 100%; height: auto; border-left: 0; } }
#help summary { margin: 8px 0 4px; }
#help details + details { margin-top: 16px; border-top: 1px solid var(--cp-line); }
#help .mark { width: 40px; }
#help .track { width: 46px; }
#help .today { top: 0; bottom: 0; }
#help .tag { white-space: normal; text-align: center; }
.glance, .figures, .rest, .legend { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 16px; font-size: 13px; }
.cell { flex: none; display: inline-block; position: relative; width: 14px; height: 14px; border-radius: 2px; background: var(--own, var(--cp-ink)); }
:is(.glance, .figures, .legend, h3, .key) .cell { margin-right: 6px; vertical-align: -2px; }
.cell.todo { background: var(--pale, var(--cp-panel)); box-shadow: inset 0 0 0 1.5px var(--own, var(--cp-ink)); }
.cell.blocked, .stop { background: linear-gradient(var(--cp-panel), var(--cp-panel)) 50% / calc(100% - 4px) 25% no-repeat var(--cp-ink); }
.stop { position: absolute; border-radius: 2px; box-shadow: 0 0 0 1.5px var(--cp-panel); }
.map .stop[data-off] { background-color: var(--cp-line); }
.badge { position: relative; }
.badge .stop { right: -4px; top: -4px; width: 12px; height: 12px; }
.head .stop { right: -2px; }
.states:has(.key) { flex: 1 1 auto; align-items: baseline; min-width: 0; }
.key { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-content: start; width: 0; min-width: 0; height: 24px; margin-left: -16px; overflow: hidden; }
.key::before { content: "\\200b"; }
.key span { margin-left: 16px; }
.narrow .key span { margin-right: 16px; }
@media (max-width: 481px) {
  .states:has(.key) { overflow: hidden; }
  .key { flex: 0 1 auto; width: auto; margin-bottom: -24px; }
  .narrow .key span { margin-right: 0; }
}
.cell.done { background: var(--cp-done); }
.cell.done::after, .mark.ended::after { content: ""; position: absolute; inset: 0 0 3px; margin: auto; width: 6px; height: 9px; border: solid var(--cp-dim); border-width: 0 1.8px 1.8px 0; transform: rotate(42deg); }
.cells .cell::after { width: min(6px, calc(var(--cell) * .42)); height: min(9px, calc(var(--cell) * .7)); }
.mark { position: relative; height: 20px; }
.mark::after { content: ""; position: absolute; left: 16px; top: 6px; width: 8px; height: 8px; border-radius: 4px; background: var(--cp-line); }
.mark.ended::after { border-radius: 0; background: none; transform: rotate(42deg) scale(1.5); }
:is(.boarded, .folded) .glance, .boarded > :is(main, aside), #app:not(.boarded) > :is(h1, .aim, .board), .narrow > h1, .narrow .aim h1 { display: none; }
.wide.boarded { grid-template-rows: 40px minmax(0, 1fr); }
.wide > :is(h1, .aim) { padding: 0 18px; font-size: 15px; line-height: 40px; }
.wide > .aim { display: flex; gap: 16px; }
.aim h1 { flex: none; max-width: 60%; font-size: inherit; line-height: inherit; }
.narrow > .aim { padding: 8px 18px 2px; font-size: 15px; overflow-wrap: anywhere; }
.wide > h1, .wide .aim > *, .brief b, .narrow .ask p b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.board { padding: 4px 8px 16px; background: var(--cp-page); overflow-wrap: anywhere; --own: var(--cp-task-none); --pale: var(--cp-pale-none); }
.wide > .board { grid-column: 1 / -1; overflow: auto; }
${[1, 2, 3, 4].map((c) => `.board [data-colour="${c}"] { --own: var(--cp-task-${c}); --pale: var(--cp-pale-${c}); }`).join("\n")}
.board :is(.figures, section) { padding: 7px 10px 8px; border-radius: 6px; background: var(--cp-panel); }
.wide .dated > section { padding-top: 17px; }
.board small { display: block; font-size: 12px; line-height: 1.25; color: var(--cp-dim); }
.board h2 { font-size: 17px; line-height: 1.2; }
.board h3 { margin: 9px 0 4px; font-size: 15px; }
.tag { display: inline-block; padding: 0 6px; border-radius: 3px; background: var(--cp-ink); color: var(--cp-panel); font-size: 12px; font-style: normal; font-weight: 700; line-height: 16px; white-space: nowrap; }
.figures, .rest { gap: 2px 34px; font-size: 16px; }
.figures { margin-bottom: 8px; }
:is(.figures, .legend, h3) .cell { --own: var(--cp-ink); --pale: var(--cp-panel); }
.rest b, .figures button[data-jump] b { font-size: 24px; line-height: 1; }
.figures button[data-jump] { flex: none; border-radius: 4px; white-space: nowrap; }
.lead > button { font-size: 19px; font-weight: 600; }
.figures .lead > button b { font-size: 48px; }
.figures .cell { width: 26px; height: 26px; margin-right: 9px; vertical-align: 2px; }
.board:not(.far) .lead ul, .board:not(.asks) .ask { display: none; }
.far .lead { flex: 1 1 340px; display: flex; align-items: center; gap: 16px; min-width: 0; }
.wide .far .rest, .wide .far .rest > * { display: block; }
.narrow .far :is(.lead, .rest) { flex-basis: 100%; }
.narrow .far .lead > button { min-width: 190px; }
.lead ul { flex: 1; min-width: 0; }
.asks .ask { flex: 1 1 100%; display: flex; align-items: baseline; gap: 4px 16px; min-width: 0; }
.ask p { display: flex; align-items: baseline; gap: 4px 12px; min-width: 0; }
.asked { flex: none; max-width: 100%; }
.asked, .dates, .why, .none { font-size: 13px; }
.stage, .scale { display: grid; grid-template-columns: 40px minmax(0, 1fr) 170px; gap: 4px 12px; align-items: center; width: 100%; }
.wide :is(.stage, .scale) { grid-template-columns: 40px minmax(0, 1fr) var(--cells) 170px; }
.dated :is(.stage, .scale) { grid-template-columns: 40px 44% minmax(90px, 1fr) auto; }
.wide .dated :is(.stage, .scale) { grid-template-columns: 40px minmax(0, 1fr) var(--cells) 170px 120px minmax(0, 1.25fr); }
.scale { align-items: end; padding-bottom: 5px; border-bottom: 2px solid var(--cp-ink); }
.scale h2 { grid-column: span 2; }
.legend { grid-column: 3 / -1; gap: 3px 14px; font-size: 12px; }
.wide .dated .legend { grid-column: 3 / 6; }
.narrow .legend { grid-column: 1 / -1; }
.narrow .dated .legend { grid-area: 2 / 1 / 3 / 3; }
.narrow .months { grid-area: 1 / 3 / 3 / -1; }
.dates { overflow-wrap: normal; }
.dates > :is(.tag, :has(.tag)) { display: table; }
.track { position: relative; align-self: stretch; display: flex; align-items: center; min-height: 20px; }
.track .none { position: relative; padding-right: 8px; background: var(--cp-panel); }
.track i, .months b { position: absolute; }
.bar, .over { top: calc(50% - 6px); min-width: 3px; height: 12px; border-radius: 2px; background: var(--pale); box-shadow: inset 0 0 0 1.5px var(--own); }
.bar.begun { background: var(--own); }
.bar.ended { background: var(--cp-done); box-shadow: inset 0 0 0 1.5px var(--cp-line); }
.bar.open { background-image: repeating-linear-gradient(90deg, var(--own) 0 2px, var(--cp-panel) 2px 4px); background-position: 100%; background-size: 10px; background-repeat: no-repeat; }
.over { top: calc(50% - 1.5px); height: 0; border-top: 3px dashed var(--cp-ink); box-shadow: none; }
.today { top: -6px; bottom: -6px; border-left: 2px solid var(--cp-ink); }
.months { align-self: end; height: 20px; font-size: 12px; color: var(--cp-dim); }
.months i { bottom: 0; }
.months .today { top: auto; bottom: -7px; height: 9px; }
.months b { bottom: 17px; transform: translateX(-50%); color: var(--cp-ink); white-space: nowrap; }
.stage { min-height: 40px; width: calc(100% + 12px); margin: 0 -6px; padding: 3px 6px; border-radius: 4px; overflow-wrap: anywhere; }
.ended .stage { min-height: 28px; padding: 1px 6px; }
.narrow .stage { padding: 7px 6px; }
[data-of-stage] + li { border-top: 1px solid var(--cp-done); }
.stage[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--cp-ink); }
.board [data-off] b { font-weight: 500; color: var(--cp-dim); }
.stage b { font-size: 15px; font-weight: 600; }
.stage .name b { line-height: 1.2; }
.ended .name b { font-weight: 500; }
.ended .name small { display: inline; margin-left: 5px; }
.cells, .ratio { display: flex; gap: 3px; }
.cells { flex-wrap: wrap; }
.cells .cell { width: var(--cell); height: 16px; }
.ratio .cell { flex: 1 1 0; min-width: max-content; height: 20px; padding: 0 5px; white-space: nowrap; font-size: 12px; font-weight: 700; line-height: 20px; }
.ratio :is(.done, .blocked) { padding-left: 20px; }
.ratio .cell::after { left: 7px; right: auto; }
.ratio .doing { color: var(--cp-on-task); }
.ratio .blocked { color: var(--cp-panel); background-size: 11px 25%; background-position: 5px 50%; }
.none { color: var(--cp-dim); }
.narrow :is(.cells, .ratio, .none) { grid-area: 2 / 2 / 3 / -1; }
.narrow .dated :is(.cells, .ratio, .none) { grid-column-end: 3; }
.narrow .stage .track { grid-area: 2 / 3 / 3 / -1; }
.now > p { margin-top: 8px; font-size: 19px; font-weight: 600; }
.below { display: grid; gap: 8px; margin-top: 8px; }
.board > .below + section { margin-top: 8px; padding-top: 7px; }
.decide h2 { padding-bottom: 5px; border-bottom: 2px solid var(--cp-ink); }
.wide .below { grid-template-columns: minmax(0, 3.5fr) minmax(0, 1fr); }
.wide .now:last-child { grid-column: 1 / -1; }
.groups { display: grid; gap: 12px; margin-top: 4px; }
[data-group] { padding: 0 6px 2px; border-radius: 6px; background: var(--cp-page); }
.board [data-group] h3 { margin: 7px 0 5px; }
[data-group] li { padding-bottom: 6px; }
.wide .groups { grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
.narrow .groups { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.narrow .broad { grid-column: 1 / -1; }
.narrow .broad ul { columns: 2; column-gap: 26px; }
.entry, .brief { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 8px; align-items: start; width: 100%; padding: 5px 6px; border-radius: 4px; background: var(--cp-panel); }
.brief { align-items: center; padding: 2px 0; }
.brief b, .ask p b { font-size: 14px; }
:is(.groups, .detail) li { break-inside: avoid; }
.entry b { font-size: 15px; line-height: 1.2; font-weight: 500; }
.question b { line-height: 1.25; }
:is([data-group="doing"], [data-group="blocked"]) .entry:not([data-off]) b { font-weight: 700; }
.entry b, .why, .question > * { display: block; }
[data-item] .mark::after { left: 11px; }
.question { padding: 7px 0; border-bottom: 1px solid var(--cp-done); }
.board details summary { margin: 5px 0; font-size: 13px; }
@media (max-width: 619px) {
  .stage { grid-template-columns: 40px minmax(0, 1fr); }
  .stage .count { grid-area: 3 / 2; }
  .dated .stage { grid-template-columns: 40px minmax(90px, 1fr) auto; }
  .dated .stage .name, .narrow .dated :is(.cells, .ratio, .stage > .none) { grid-column: 2 / -1; }
  .dated .stage .dates { grid-area: 3 / 3; }
  .narrow .dated .stage .track { grid-area: 4 / 1 / 5 / -1; }
  .dated .scale { display: block; }
  .narrow .months { height: 38px; }
  .far .lead, .asks .ask { display: block; }
  .figures .lead > button b { font-size: 36px; }
  .narrow .groups { grid-template-columns: minmax(0, 1fr); }
  .narrow .broad ul { columns: auto; }
  .ask, .ask p { flex-wrap: wrap; }
  .narrow .ask p b { flex: 1 1 100%; }
}
.detail { display: flex; flex-wrap: wrap; align-items: start; gap: 12px 20px; padding: 8px 0 14px 52px; }
.detail button { width: 200px; border-radius: 4px; }
.detail .map svg { position: static; display: block; width: 100%; max-height: 220px; }
.detail .ring { stroke-width: 14; }
.detail .map, .detail button b { display: block; margin-top: 4px; }
.detail button b { text-decoration: underline; text-underline-offset: 3px; }
.detail > div { flex: 1 1 200px; font-size: 13px; }
.items { columns: 3 260px; column-gap: 24px; }
.items li { display: flex; gap: 9px; padding: 2px 0; }
.detail li .cell { margin-top: 2px; }
.detail li b { font-weight: 500; }
.detail h3 { margin-top: 0; font-size: inherit; }
.items + h3 { margin-top: 12px; }
.said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.source { margin-top: 14px; font-size: 12px; color: var(--cp-dim); }
`;
