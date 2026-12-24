// What a page with a progress file has more than one without: the board, the
// row of buttons that changes between it and the map, and their styles. Only
// such a page gets this text; viewer.ts puts it in and calls it.
//
//   - view is the view the page shall show, seen the one it shows. turn goes
//     from the one to the other, in the same way after a button and after an
//     address.
//   - The map is hidden while the board is seen, and what is hidden has no
//     size. So draw draws and measures with the map and the summary in sight,
//     and dress hides them after that. What was chosen since then is shown again when the map is back:
//     toStep leaves word of it in due.
//   - downs has the places where each view was scrolled. opener is what had
//     the focus when the board opened, and like a selector for it, for when
//     the page was drawn again since then.
//   - The short summary does not depend on what is chosen, so it is made once.

export const BOARD = `
  let view = "map";
  let seen = view;
  let due = false;
  let opener;
  let like = "";
  const downs = {};
  const { stages, source } = data.progress;
  const year = new Date().getFullYear();
  const dated = (day) => "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[day.slice(5, 7) - 1] + " " + +day.slice(8) + (+day.slice(0, 4) === year ? "" : ", " + day.slice(0, 4));
  const items = stages.flatMap((s) => s.items);
  const amount = (status) => items.filter((x) => x.status === status).length;
  const last = stages.filter((s) => s.end && !(s.items.length && s.items.every((x) => x.status === "done"))).map((s) => s.end).sort().pop();
  const bar = el("div", { id: "bar" }, apart(
    el("div", { class: "views", role: "group", "aria-label": "View" }, ["Map", "Board"].map((name) => el("button", { type: "button", "data-view": name.toLowerCase() }, name))),
    el("div", "glance", apart(
      ["doing", "blocked"].map((s) => amount(s) > 0 && el("span", null, el("i", "cell " + s), counted(amount(s), "item"), " " + s)),
      el("span", null, counted(amount("done"), "")[0], " of ", counted(items.length, "item"), " done"),
      last && el("span", null, "Planned end ", el("b", null, dated(last))))),
  ));
  app.before(bar);
  bar.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.getAttribute("data-view") === view) return;
    view = button.getAttribute("data-view");
    writeFragment();
    turn();
  });

  function measure(narrow, aside) {
    bar.className = narrow ? "" : "right";
    const high = bar.offsetHeight + "px";
    aside.style.marginTop = narrow ? "" : high;
    page.style.scrollPaddingTop = narrow ? high : "";
  }
  const shown = (e) => e.getClientRects().length > 0;
  function dress() {
    seen = view;
    for (const e of [app, bar]) e.classList.toggle("boarded", view === "board");
    for (const b of bar.querySelectorAll("button")) b.setAttribute("aria-pressed", b.getAttribute("data-view") === view);
    keepFree();
  }
  function turn() {
    if (view === seen) return;
    const had = document.activeElement;
    downs[seen] = [scrollY, ...[...app.children].map((e) => e.scrollTop)];
    if (view === "board") like = keys((opener = had));
    dress();
    if (due) show(new Set([...app.querySelectorAll("details[open]")].map((d) => d.getAttribute("data-list"))));
    const [down, ...tops] = downs[view] || [0];
    [...app.children].forEach((e, i) => { e.scrollTop = tops[i] || 0; });
    scrollTo(0, down);
    if (due) toStep();
    if (had !== document.body && !shown(had)) focusOn([...(like ? [opener, ...app.querySelectorAll(like)] : []), bar.querySelector('[aria-pressed="true"]')].find(shown));
  }
  const board = () => [el("h1", { title }, title), el("div", "board", source && el("p", "source", "Progress data: " + source))];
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
.glance { display: flex; flex-wrap: wrap; gap: 3px 16px; font-size: 13px; }
.cell { display: inline-block; width: 14px; height: 14px; margin-right: 6px; border-radius: 2px; vertical-align: -2px; background: var(--cp-ink); }
.cell.blocked { background: linear-gradient(var(--cp-panel), var(--cp-panel)) center / 8px 3px no-repeat var(--cp-ink); }
.boarded .glance, .boarded > :is(main, aside), #app:not(.boarded) > :is(h1, .board), .narrow > h1 { display: none; }
.wide.boarded { grid-template-rows: 40px minmax(0, 1fr); }
.wide > h1 { padding: 0 18px; font-size: 15px; line-height: 40px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.board { padding: 12px 18px 20px; background: var(--cp-panel); overflow-wrap: anywhere; }
.wide > .board { grid-column: 1 / -1; overflow: auto; }
.source { font-size: 12px; color: var(--cp-dim); }
`;
