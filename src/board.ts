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
//   - downs has the places where each view was scrolled. opener is what had
//     the focus when the board opened, and like a selector for it, for when
//     the page was drawn again since then.
//   - A stage that is not linked to a task is a fourth thing that can be
//     chosen. The functions of the map take it for nothing chosen.
//     After such a choice the list beside the map starts at the info pane.
//   - quiet is the row that was pressed: it stays where it is in the window
//     while rows open and close. It is true when the page was drawn again;
//     then too the board does not move.
//   - The width of a cell comes from the room for the cells, which the style
//     sheet leaves free: the longest row that can be in one line is.

export const BOARD = `
  let view = "map";
  let seen = "";
  let due = "";
  let quiet;
  let aim = "";
  let opener;
  let like = "";
  const downs = {};
  const { source, questions = [] } = data.progress;
  const held = new Set(questions.flatMap((q) => q.blocks || []));
  const WORDS = { done: "done", doing: "doing", blocked: "blocked", todo: "to do" };
  const KINDS = Object.keys(WORDS);
  const tally = (items) => {
    const n = { done: 0, doing: 0, blocked: 0, todo: 0, waiting: 0, all: items.length };
    for (const x of items) {
      n[x.status]++;
      if (x.status === "todo" && (x.waits || held.has(x.id))) n.waiting++;
    }
    return n;
  };
  const stages = data.progress.stages.map((s) => {
    const n = tally(s.items);
    return { ...s, name: called(s), items: s.items.map((x) => ({ ...x, name: called(x) })), n, ended: n.all > 0 && n.done === n.all };
  });
  things.stage = by(stages.filter((s) => !s.task));
  const total = tally(stages.flatMap((s) => s.items));
  const year = new Date().getFullYear();
  const dated = (day) => "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[day.slice(5, 7) - 1] + " " + +day.slice(8) + (+day.slice(0, 4) === year ? "" : ", " + day.slice(0, 4));
  const last = stages.filter((s) => s.end && !s.ended).map((s) => s.end).sort().pop();
  const cell = (status, more, ...kids) => el("i", { class: "cell " + status, ...more }, kids);
  const figures = (name, ...kinds) => el("div", name, apart(
    kinds.map((k) => total[k] > 0 && el("span", k, k !== "waiting" && cell(k), counted(total[k], "item"), " " + k)),
    el("span", null, counted(total.done, "")[0], " of ", counted(total.all, "item"), " done"),
    last && el("span", null, "Planned end ", el("b", null, dated(last)))));
  const bar = el("div", { id: "bar" }, apart(
    el("div", { class: "views", role: "group", "aria-label": "View" }, ["Map", "Board"].map((name) => el("button", { type: "button", "data-view": name.toLowerCase() }, name))),
    figures("glance", "doing", "blocked")));
  app.before(bar);
  const go = (to) => {
    if (to === view) return;
    view = to;
    writeFragment();
    turn();
  };
  for (const e of [bar, app]) e.addEventListener("click", (event) => {
    quiet = event.target.closest(".stage");
    const button = event.target.closest("[data-view], [data-open]");
    if (!button) return;
    aim = button.getAttribute("data-open");
    if (aim) choose("task", stages.find((s) => s.id === aim).task);
    go(aim ? "board" : button.getAttribute("data-view"));
  });

  function measure(narrow, aside) {
    bar.className = narrow ? "" : "right";
    const high = bar.offsetHeight + "px";
    aside.style.marginTop = narrow ? "" : high;
    page.style.scrollPaddingTop = narrow ? high : "";
  }
  const shown = (e) => e.getClientRects().length > 0;
  function dress() {
    quiet = seen === view;
    seen = view;
    for (const e of [app, bar]) e.classList.toggle("boarded", view === "board");
    for (const b of bar.querySelectorAll("button")) b.setAttribute("aria-pressed", b.getAttribute("data-view") === view);
    keepFree();
  }
  function turn() {
    if (view === seen) return;
    const had = document.activeElement;
    downs[seen] = [scrollY, ...[...app.children].map((e) => e.scrollTop)];
    if (view === "board") like = app.contains(had) ? keys((opener = had)) : "";
    const news = due === view;
    dress();
    if (news && view === "map") show(new Set([...app.querySelectorAll("details[open]")].map((d) => d.getAttribute("data-list"))));
    const [down, ...tops] = downs[view] || [0];
    if (news) tops[1] = 0;
    [...app.children].forEach((e, i) => { e.scrollTop = tops[i] || 0; });
    scrollTo(0, down);
    if (news) toStep();
    due = "";
    if (had !== document.body && !shown(had)) focusOn([...(like ? [opener, ...app.querySelectorAll(like)] : []), bar.querySelector('[aria-pressed="true"]')].find(shown));
  }
  function settled() {
    const still = quiet;
    quiet = null;
    due = view === "map" ? "board" : "map";
    if (view === "map") return false;
    const rows = [...app.querySelectorAll('.stage[aria-pressed="true"]')].map((e) => e.parentNode);
    const row = rows.find((e) => e.getAttribute("data-of-stage") === aim) || rows[0];
    if (!still && row) for (const e of [row, row.firstChild]) e.scrollIntoView({ block: "nearest" });
    aim = "";
    return true;
  }

  const number = (n) => count(n, "").split(" ")[0];
  const of = (k, n) => number(k) + " of " + number(n.all);
  const some = (n, ...kinds) => kinds.filter((k) => n[k]).map((k) => number(n[k]) + " " + k);
  function stageRow(s, fits) {
    const { n } = s;
    const t = things.task[s.task];
    const place = !t ? "Not linked to the map" : t.marks.length ? where(t) : "No place on the map";
    const more = some(n, "doing", "blocked", "waiting").join(", ");
    const line = fits(n.all);
    return el("li", { "data-of-stage": s.id, "data-colour": t && t.number && t.colour },
      el("button", { type: "button", class: "stage", [t ? "data-task" : "data-stage"]: s.task || s.id, "aria-label": [s.name, place, n.all ? of(n.done, n) + " done" : "No items yet", more].filter((x) => x).join(". ") }, apart(
        t && t.number ? badge(t, 40, 28, 19) : el("span", "mark" + (s.ended ? " ended" : "")),
        el("span", "name", apart(el("b", null, s.name), el("small", null, place))),
        !n.all ? el("span", "none", "No items yet")
          : el("span", { class: line ? "cells" : "ratio", "aria-hidden": "true" }, KINDS.filter((k) => n[k]).map((k) => (line
            ? s.items.filter((x) => x.status === k).map((x) => cell(k, { title: x.name + " (" + WORDS[k] + ")" }))
            : cell(k, { style: "flex-grow:" + n[k], title: number(n[k]) + " " + WORDS[k] }, number(n[k]))))),
        el("span", "count", n.all > 0 && apart(el("b", null, of(n.done, n)), el("small", null, more))))));
  }
  function detail(s, first) {
    const map = first && s.task && things.task[s.task].marks.length > 0 && app.querySelector("main .map > svg").cloneNode(true);
    if (map) {
      map.setAttribute("viewBox", "0 0 " + map.getAttribute("width") + " " + map.getAttribute("height"));
      for (const k of ["width", "height"]) map.removeAttribute(k);
      map.querySelector(".rings").removeAttribute("class");
      for (const e of map.querySelectorAll("*")) for (const k of ["of", "by", "for", "zone", "ring"]) e.removeAttribute("data-" + k);
    }
    return el("div", "detail", apart(
      map && el("button", { type: "button", "data-view": "map" }, el("span", "map", map), el("b", null, "Show on the map")),
      el("ul", null, apart(s.items.map((x) => el("li", null, cell(x.status, { "aria-hidden": "true" }), el("span", null, apart(el("b", null, x.name), x.waits && el("small", null, "Waits for: " + x.waits), el("span", "said", "(" + WORDS[x.status] + ")")))))))));
  }
  function board() {
    const room = innerWidth < 1366 ? innerWidth - 105 : Math.round((innerWidth - 51) / 2);
    const fits = (n) => 3 * Math.floor((room + 3) / 13) >= n;
    const most = Math.max(1, ...stages.map((s) => s.n.all).filter(fits));
    const wide = Math.max(10, Math.min(24, Math.floor((room + 3) / most) - 3));
    return [el("h1", { title }, title), el("div", { class: "board", style: "--cell:" + wide + "px;--cells:" + Math.min(room, Math.max(120, most * (wide + 3))) + "px" }, apart(
      figures("figures", "doing", "blocked", "waiting"),
      el("section", { "aria-label": "Stages" }, apart(
        el("div", "scale", apart(el("h2", null, count(stages.length, "stage")), el("span", "legend", apart(KINDS.filter((k) => total[k]).map((k) => el("span", null, cell(k), WORDS[k])))))),
        el("ul", null, apart(stages.map((s) => stageRow(s, fits)))))),
      source && el("p", "source", "Progress data: " + source)))];
  }
  function mark() {
    const { kind, id } = chosen;
    const top = () => quiet.getBoundingClientRect().top;
    const before = quiet && top();
    let first = true;
    for (const s of stages) {
      const row = app.querySelector('[data-of-stage="' + s.id + '"]');
      const [head, open] = row.children;
      const lit = kind === "stage" ? s.id === id : kind === "task" && s.task === id;
      flag(head, "data-off", !lit && (kind === "part" ? !part[id].tasks.some((t) => t.id === s.task) : kind === "task" || kind === "stage"));
      for (const k of ["pressed", "expanded"]) head.setAttribute("aria-" + k, lit);
      if (open && !lit) open.remove();
      if (lit && !open) row.append(detail(s, first));
      if (lit) first = false;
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

export const BOARD_STYLE = `
#bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; padding: 6px 16px; position: sticky; top: 0; z-index: 4; background: var(--cp-page); }
#bar.right { position: fixed; right: 0; width: 368px; background: var(--cp-panel); }
#bar.right.boarded { background: var(--cp-page); }
@media (max-width: 1439px) { #bar.right { width: 294px; } }
.wide aside { padding-top: 0; }
.views { flex: none; display: flex; font-size: 13px; }
.views button { padding: 3px 13px; border: 1px solid var(--cp-line); font-weight: 600; line-height: 20px; }
.views button:first-child { border-radius: 4px 0 0 4px; border-right: 0; }
.views button:last-child { border-radius: 0 4px 4px 0; border-left: 0; }
.views [aria-pressed="true"] { background: var(--cp-ink); border-color: var(--cp-ink); color: var(--cp-panel); }
.glance, .figures, .legend { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 16px; font-size: 13px; }
.cell { flex: none; display: inline-block; position: relative; width: 14px; height: 14px; border-radius: 2px; background: var(--own, var(--cp-ink)); }
:is(.glance, .figures, .legend) .cell { margin-right: 6px; vertical-align: -2px; }
.cell.todo { background: var(--pale, var(--cp-panel)); box-shadow: inset 0 0 0 1.5px var(--own, var(--cp-ink)); }
.cell.blocked { background: linear-gradient(var(--cp-panel), var(--cp-panel)) 50% / calc(100% - 4px) 25% no-repeat var(--cp-ink); }
.cell.done { background: var(--cp-done); }
.cell.done::after, .mark.ended::after { content: ""; position: absolute; left: calc(50% - 3px); top: calc(50% - 6px); width: 6px; height: 9px; border: solid var(--cp-dim); border-width: 0 1.8px 1.8px 0; transform: rotate(42deg); }
.mark { position: relative; height: 20px; }
.mark::after { content: ""; position: absolute; left: 16px; top: 6px; width: 8px; height: 8px; border-radius: 4px; background: var(--cp-line); }
.mark.ended::after { border-radius: 0; background: none; transform: rotate(42deg) scale(1.5); }
.boarded .glance, .boarded > :is(main, aside), #app:not(.boarded) > :is(h1, .board), .narrow > h1 { display: none; }
.wide.boarded { grid-template-rows: 40px minmax(0, 1fr); }
.wide > h1 { padding: 0 18px; font-size: 15px; line-height: 40px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.board { padding: 12px 18px 20px; background: var(--cp-panel); overflow-wrap: anywhere; }
.wide > .board { grid-column: 1 / -1; overflow: auto; }
.board { --own: var(--cp-task-none); --pale: var(--cp-pale-none); }
${[1, 2, 3, 4].map((c) => `.board [data-colour="${c}"] { --own: var(--cp-task-${c}); --pale: var(--cp-pale-${c}); }`).join("\n")}
.board small { font-size: 12px; color: var(--cp-dim); }
.figures { gap: 4px 34px; margin-bottom: 12px; font-size: 16px; }
:is(.figures, .legend) { --own: var(--cp-ink); --pale: var(--cp-panel); }
.figures b { font-size: 24px; line-height: 1; }
.figures :is(.doing, .blocked):not(i) { font-size: 19px; font-weight: 600; }
.figures :is(.doing, .blocked) b { font-size: 48px; }
.figures .cell { width: 26px; height: 26px; margin-right: 9px; vertical-align: 2px; }
.stage, .scale { display: grid; grid-template-columns: 40px minmax(0, 1fr) 122px; gap: 4px 12px; align-items: center; width: 100%; }
.wide :is(.stage, .scale) { grid-template-columns: 40px minmax(0, 1fr) var(--cells) 170px; }
.scale { padding-bottom: 5px; border-bottom: 2px solid var(--cp-ink); }
.scale h2 { grid-column: span 2; font-size: 17px; }
.legend { grid-column: 3 / -1; gap: 3px 14px; font-size: 12px; }
.narrow .legend { grid-column: 1 / -1; }
.board section ul { margin: 0 -6px; }
.stage { min-height: 40px; padding: 5px 6px; border-radius: 4px; overflow-wrap: anywhere; }
[data-of-stage] + li { border-top: 1px solid var(--cp-done); }
.stage[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--cp-ink); }
.stage[data-off] b { font-weight: 500; color: var(--cp-dim); }
.stage b { font-size: 15px; font-weight: 600; }
.stage small { display: block; }
.cells, .ratio { display: flex; flex-wrap: wrap; gap: 3px; }
.cells .cell { width: var(--cell); height: 16px; }
.ratio .cell { flex: 1 1 0; min-width: 40px; height: 20px; padding-left: 20px; font-size: 12px; font-weight: 700; line-height: 20px; }
.ratio .cell::after { left: 7px; }
.ratio .doing { color: var(--cp-on-task); }
.ratio .blocked { color: var(--cp-panel); background-size: 11px 25%; background-position: 5px 50%; }
.none { font-size: 13px; color: var(--cp-dim); }
.narrow :is(.cells, .ratio, .none) { grid-area: 2 / 2 / 3 / -1; }
@media (max-width: 619px) {
  .stage { grid-template-columns: 40px minmax(0, 1fr); }
  .stage .count { grid-area: 3 / 2; }
}
.detail { display: flex; flex-wrap: wrap; align-items: start; gap: 12px 20px; padding: 8px 6px 14px 58px; }
.detail button { width: 200px; border-radius: 4px; }
.detail .map svg { position: static; display: block; width: 100%; max-height: 220px; }
.detail .ring { stroke-width: 14; }
.detail .map, .detail button b { display: block; margin-top: 4px; }
.detail button b { text-decoration: underline; text-underline-offset: 3px; }
.board .detail ul { flex: 1 1 200px; margin: 0; }
.detail li { display: flex; gap: 9px; padding: 3px 0; }
.detail li .cell { margin-top: 2px; }
.detail li b { font-weight: 500; }
.detail small { display: block; }
.said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.source { margin-top: 14px; font-size: 12px; color: var(--cp-dim); }
`;
