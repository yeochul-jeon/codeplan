// The code that the page runs. It reads the data block, lays the map out for
// the size of the window and draws the page; later it answers clicks, keys,
// the fragment and a change of the window's size.
//
// The text below goes into the page as it is, so the comments are here.
//   - Plan text is only ever set as text or as the value of an attribute. No
//     HTML is parsed from a string.
//   - draw makes everything anew: on load and after a change of size. show
//     only changes what the choice changes: which parts keep their colour,
//     the rings, the numbers of the steps and the info pane.
//   - chosen is the one thing chosen, a part, a task or a scenario, and the
//     fragment says the same.
//   - What has something to do with the button under the pointer, or with
//     the one that has the focus of the keyboard, gets data-hot while nothing
//     is chosen: the rows of the open tasks of a part, the boxes of a task.
//   - The numbers of the steps stand at a corner of a box, partly out of it.
//     A row of them is no wider than the box; there can be more rows. Of
//     twelve places stamps takes the one that covers the least height of
//     texts, of other boxes and their steps before its own. It counts every
//     number as the largest, so they stay where they are from step to step.
//   - kept runs a change that may remove the element with the focus and gives
//     the focus to the element that stands for the same thing, or to the
//     other step button when that one can no longer be used.
//   - keys(e) is a selector for what a button or a link stands for. A link
//     that is folded away with its stage gives the focus to the row of that.
//   - linksOf makes a heading and the links under it. from is where they are
//     written: a link is known by that and by its place there.
//   - A link shows the host that the browser goes to: the address and the host
//     come from the same reading of what is written.
//   - A part's face is drawn in one svg behind the buttons: o is a rectangle
//     for the line, i the one inside it for the area. A rectangle with
//     data-of belongs to that part and, with data-by, to that task.
//   - After a change of size the page is drawn once, 150 ms after the last
//     event. In a narrow window a change of the height alone draws nothing:
//     a phone does that when its address bar goes away.
//   - The place of the info pane at the foot of a narrow window is kept free
//     at the end of the page and when the page scrolls to a step. The pane is
//     as high as its content, and at most 46vh as in the style, so the place
//     follows a change of the window's height with nothing drawn.
//   - apart puts a space between elements, and rows between lines where the
//     text has one: a copy of the page and what a screen reader says need it,
//     and the layout does not show it.
//   - goal is what the plan is to achieve, "" without one. It stands where the
//     first sentence of about is without it. Only a goal breaks inside a word
//     there: that sentence is left as it was, so that no box moves.
//   - The help says only what can be on this page: the data tells which lines
//     it has. Its shapes come from the functions that draw them elsewhere.
//     helping is whether it is open; the class on the root hides what it lies
//     over, so that the focus cannot go there. It is made once, outside of
//     app, and stays when the page is drawn again. Esc closes it first.
//   - The help is in English or Korean, the rest of the page in English.
//     told keeps both texts of an element and speak puts one of them in, so
//     a change of the language leaves the elements, and what is unfolded or
//     has the focus, as they are.
//   - folded is what the reader picked with the button after the theme, kept
//     in the browser. bare is whether the map is seen without its list now: in
//     a wide window, and not on the board. The class on the root says it to the
//     style sheet, which leaves of the list the name and the buttons, as a row
//     over the map, and the info pane, over the map at the bottom right. No
//     element has another parent for it but the buttons.
//   - Without the list reveal scrolls the map by the least that brings what is
//     between two heights into sight over the pane: for showStep the box of the
//     step with its number, or the number alone when both do not fit; for clear
//     what has the focus. With a scenario open the step comes first, but when
//     the focus has closed the help, it is where the reader has just gone.
//   - The pane over the map is scrolled as before while it is about the same
//     thing, which paneOf names: when the page is drawn again, or for another
//     step. Its lines may break elsewhere then, so clear also looks into it.
//     The room after the map is kept free of what the browser scrolls to, too:
//     Tab brings no box under the pane.
//   - seek is the button for a thing that can be seen; without the list there
//     may be none, and then the button that brings it back has the focus.
//   - The help over a map or a board closes when the focus goes to what it
//     covers whole. The left sides tell: main and the board are as high as the
//     help, so this is right also before they have scrolled there.
//   - With a progress file the page has a second view: board.ts has its
//     code, and also puts in the calls of it. Without one nothing of it is
//     in the page.
import { BOARD, BOARD_HELP } from "./board.js";
import MAP_TOOLS from "./map.js?text";

export const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

// The strokes of the digits 0 to 9, 100 high; map.ts has their widths.
const DIGITS = [
  "M30 9C43 9 51 18 51 31V69C51 82 43 91 30 91C17 91 9 82 9 69V31C9 18 17 9 30 9Z",
  "M9 26L30 9V91",
  "M9 31C9 17 18 9 30 9C43 9 51 18 51 31C51 42 45 49 37 58L9 91H51",
  "M10 9H49L28 41C43 41 51 51 51 65C51 81 42 91 29 91C19 91 11 86 9 75",
  "M34 9L9 69H54M42 48V91",
  "M48 9H15L12 45C17 41 23 39 29 39C43 39 51 49 51 64C51 81 42 91 29 91C19 91 11 86 9 76",
  "M39 9L14 49C11 54 9 60 9 66C9 81 18 91 30 91C42 91 51 81 51 66C51 52 42 43 30 43C23 43 17 46 13 51",
  "M9 9H48L23 91",
  "M30 9C41 9 48 16 48 27C48 38 41 46 30 46C19 46 12 38 12 27C12 16 19 9 30 9ZM30 46C43 46 51 55 51 68C51 82 43 91 30 91C17 91 9 82 9 68C9 55 17 46 30 46Z",
  "M21 91L46 51C49 46 51 40 51 34C51 19 42 9 30 9C18 9 9 19 9 34C9 48 18 57 30 57C37 57 43 54 47 49",
];

export const viewer = (themeButton: string, board: boolean) => {
  const also = (text: string) => (board ? text : "");
  return `
(() => {
  const pen = document.createElement("canvas").getContext("2d");
  const textWidth = (text, size, weight) => {
    pen.font = weight + " " + size + 'px ${FONT}';
    return pen.measureText(text).width;
  };
  const { place, face, headline, count, numberWidth, checkHeight, sharedStart, weightOf, headOf } = (${MAP_TOOLS})(textWidth);
  const DIGITS = ${JSON.stringify(DIGITS)};
  const app = document.getElementById("app");
  const tools = document.getElementById("tools");
  const page = document.documentElement;
  const html = (name, parent) => parent.appendChild(document.createElement(name));
${themeButton}

  const data = JSON.parse(document.getElementById("codeplan-data").textContent);
  const plan = data.plan;
  const by = (list) => list.reduce((all, x) => ((all[x.id] = x), all), Object.create(null));
  const called = (x) => x.name || x.id;
  const names = Object.create(null);
  for (const x of (plan.externals || []).concat(plan.parts)) names[x.id] = called(x);
  const fill = (text) => (text || "").replace(/\\{([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\\}/g, (all, id) => names[id] || all);
  const sentences = (text) => text.split(/(?<=\\.)\\s+/).filter((s) => s);

  const found = by(data.tasks);
  const tasks = (plan.tasks || [])
    .filter((t) => found[t.id])
    .map((t) => ({ ...found[t.id], name: called(t), status: t.status, doing: t.status === "doing", makes: new Set(t.makes).size, links: t.links }))
    .sort((a, b) => (a.number || 1e9) - (b.number || 1e9));
  const measured = by(data.measure.parts);
  const states = by(data.parts);
  const parts = plan.parts.map((p) => {
    const mine = tasks.filter((t) => t.marks.includes(p.id));
    return {
      ...measured[p.id],
      name: called(p),
      about: fill(p.about),
      planned: !!p.planned,
      state: tasks.length ? states[p.id].state : "",
      tasks: mine,
      open: mine.filter((t) => t.number),
      uses: [...new Set((p.uses || []).map((u) => u.to))].filter((id) => id !== p.id),
      usedBy: [],
      links: p.links,
    };
  });
  const things = { part: by(parts), task: by(tasks), scenario: by((plan.scenarios || []).map((s) => ({ ...s, name: called(s), steps: s.steps || [] }))) };
  const part = things.part;
  const scenarios = Object.values(things.scenario);
  const zones = data.zones.filter((z) => z.name);
  for (const p of parts) for (const id of p.uses) if (part[id]) part[id].usedBy.push(p.id);
  for (const z of data.zones) {
    const start = sharedStart(z.parts.map((id) => names[id]));
    for (const id of z.parts) part[id].start = start;
  }
  for (const p of parts) {
    const say = (verb, ids) => {
      const list = ids.map((id) => names[id].slice(part[id] ? part[id].start.length : 0));
      const all = ids.length > 3 ? ids.length + (ids.every((id) => part[id]) ? " parts" : " parts and externals") : list.join(", ").replace(/, ([^,]*)$/, " and $1");
      return ids.length ? [verb + " " + all + "."] : [];
    };
    p.counts = p.planned ? ["planned"] : [count(p.lines, "line") + ", " + count(p.files, "file"), count(p.lines, "line"), count(p.lines, "line").split(" ")[0]];
    p.sentences = sentences(p.about).concat(say("Used by", p.usedBy), say("Uses", p.uses));
  }
  const title = plan.name || "codeplan";
  document.title = title;
  const goal = fill(plan.goal).trim();

  const NOTHING = { kind: "", id: "", step: 1 };
  let chosen = NOTHING;
  let at;
  let drawn = [];

  function readFragment() {
    const said = Object.create(null);
    for (const piece of location.hash.slice(1).split("&")) {
      const i = piece.indexOf("=");
      try {
        if (i > 0) said[decodeURIComponent(piece.slice(0, i))] = decodeURIComponent(piece.slice(i + 1));
      } catch (e) {}
    }
    const kind = ["scenario", "task", "part"${also(', "stage"')}].find((k) => k in said);
    const thing = kind && things[kind][said[kind]];
    if (location.hash.length < 2) chosen = NOTHING;
    else if (thing) {
      const step = /^[0-9]+$/.test(said.step) ? parseInt(said.step, 10) : 0;
      chosen = { kind, id: thing.id, step: thing.steps && step >= 1 && step <= thing.steps.length ? step : 1 };
    }
${also(`    if (location.hash.length < 2 || thing || said.view) view = said.view === "board" ? "board" : "map";\n`)}  }
  function writeFragment() {
    const { kind, id, step } = chosen;
    const steps = kind === "scenario" && things.scenario[id].steps.length ? "&step=" + step : "";
    history.replaceState(null, "", kind ? "#" + kind + "=" + id + steps${also(` + (view === "board" ? "&view=board" : "")`)} : ${also(`view === "board" ? "#view=board" : `)}location.pathname + location.search);
  }

  const el = (tag, attrs, ...kids) => {
    const svg = /^(svg|g|rect|path)$/.test(tag);
    const e = document.createElementNS("http://www.w3.org/" + (svg ? "2000/svg" : "1999/xhtml"), tag);
    if (typeof attrs === "string") attrs = { class: attrs };
    for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    e.append(...kids.flat(9).filter((x) => x || x === 0));
    return e;
  };
  const pair = (n, text) => [el("b", null, n), " " + text];
  const counted = (n, one) => pair(...count(n, one).split(" "));
  const px = (n) => +n.toFixed(1) + "px";
  const put = (x, y, more = "") => "left:" + px(x) + ";top:" + px(y) + ";" + more;
  const letters = (size, high) => "font-size:" + px(size) + ";line-height:" + high;
  const apart = (...items) => items.flat(9).filter((x) => x).flatMap((x, i) => (i ? [" ", x] : [x]));
  const rows = (lines, text) => lines.map((line) => {
    text = text.slice(line.length);
    const space = /^\\s/.test(text);
    text = text.trimStart();
    return [el("span", null, line), space && " "];
  });
  const word = (t) => (t.doing ? "now" : "next");
  const box = (name, x, y, w, h, round, more) => el("rect", { class: name, x: +x.toFixed(1), y: +y.toFixed(1), width: +Math.max(0, w).toFixed(1), height: +Math.max(0, h).toFixed(1), rx: round, ...more });

  function digits(t, high, more) {
    const line = Math.max(1.7, high * 0.034) * (100 / high);
    const paths = [];
    for (const name of t.doing ? ["a"] : ["a", "b"]) {
      let x = 0;
      for (const d of String(t.number)) {
        paths.push(el("path", { class: name, "stroke-width": (name === "a" ? 17.5 : Math.max(0, 17.5 - 2 * line)).toFixed(1), transform: "translate(" + x + " 0)", d: DIGITS[d] }));
        x += numberWidth(d, 100) + 5;
      }
    }
    return el("svg", { class: "num " + word(t), "data-colour": t.colour, ...more, width: +numberWidth(t.number, high).toFixed(1), height: high, viewBox: "0 0 " + numberWidth(t.number, 100) + " 100", "aria-hidden": "true" }, paths);
  }
  const badge = (t, w, h, high) => el("span", { class: "badge " + word(t), "data-colour": t.colour, style: "width:" + w + "px;height:" + h + "px" }, digits(t, high)${also(", stop(t)")});
  const where = (t) => t.marks.map((id) => names[id]).join(", ") || "no place on the map";
  const inside = (t, all) => (all === 1 && t.marks.length ? "in " : "") + where(t);

  function faces() {
    const under = [];
    const over = [];
    for (const p of parts) {
      const { x, y, w, h } = at.get(p.id);
      const { cells } = p.face;
      const several = cells.length > 1;
      const one = several ? null : p.open[0];
      const high = several ? cells[0].y - 3 : h;
      const rect = (to, name, t, ...size) => to.push(box(name, ...size, { "data-of": p.id, "data-by": t && t.id, "data-colour": t && t.colour }));
      const face = (to, name, t, line, x, y, w, h, round) => {
        rect(to, "o " + name, t, x, y, w, h, 4);
        rect(to, "i " + name, t, x + line, y + line, w - 2 * line, h - 2 * line, round);
      };
      const name = (p.state || "outside") + (p.planned ? " planned" : "");
      if (several) {
        face(under, "band " + name, null, 2, x, y, w, h, 2);
        over.push(box("gap", x, y + high, w, h - high, 0));
      } else {
        const line = p.state === "next" ? 2 : 1;
        face(under, name, one, line, x, y, w, h, 4 - line);
      }
      if (p.planned) {
        const d = p.state === "now" ? 2.5 : 1;
        rect(several ? over : under, "dash " + name + (several ? " band" : ""), one, x + d, y + d, w - 2 * d, high - 2 * d, 3);
      }
      if (several) cells.forEach((c, i) => face(over, word(p.open[i]), p.open[i], p.open[i].doing ? 1 : 2, x + c.x, y + c.y, c.w, c.h, 2));
    }
    return under.concat(over);
  }

  function card(p) {
    const { x, y, w, h } = at.get(p.id);
    const f = p.face;
    const check = checkHeight(h);
    const said = [p.name, p.state === "outside" ? "outside the plan" : p.state, ...p.open.map((t) => "Task " + t.number + ", " + t.name${also(" + t.stuck")}), p.counts[0]];
    return el("button", {
      type: "button", class: "card" + (f.cells.length > 1 ? " several" : ""), title: f.cut ? p.name : null,
      "data-part": p.id, "data-state": p.state || null, "data-planned": p.planned ? "true" : null,
      "aria-label": said.filter((s) => s).join(". "), style: put(x, y, "width:" + w + "px;height:" + h + "px"),
    },
    apart(el("span", { class: "name", style: put(f.name.x, f.name.y, letters(f.name.size, 1.14)) }, f.start && el("i", { style: letters(f.startSize, 1.2) }, f.start), rows(f.name.lines, p.name.slice(f.start.length))),
    f.counts && el("span", { class: "counts", style: put(f.counts.x, f.counts.y, letters(f.counts.size, 1.2)) }, f.counts.lines),
    f.about && el("span", { class: "about", style: put(f.about.x, f.about.y, letters(f.about.size, 1.32)) }, rows(f.about.lines, p.sentences.join(" "))),
    f.cells.map((c, i) => {
      const t = p.open[i];
      const title = f.titles[i];
      const mine = { "data-by": t.id };
      return [
        f.words && el("span", { class: "word " + word(t), ...mine, style: put(c.numberX, c.numberY - 15) }, word(t)),
        digits(t, f.numberHeight, { ...mine, "data-number": t.number, "data-for": t.id, style: put(c.numberX, c.numberY) }),
${also("        stopAt(t, c, f),\n")}        title && el("span", { class: "title " + word(t), ...mine, style: put(title.x, title.y, letters(title.size, 1.18)) }, title.word && [el("small", null, word(t)), " "], rows(title.lines, t.name)),
      ];
    }),
    p.state === "done" && el("svg", { class: "check", "data-role": "check", width: +(check * 1.25).toFixed(1), height: +check.toFixed(1), viewBox: "0 0 25 20", style: "right:" + f.pad + "px;bottom:" + f.pad + "px", "aria-hidden": "true" }, el("path", { d: "M3 11l6 6L22 3" })),
    el("span", "steps")));
  }

  function zoneName(z, r, head) {
    const lines = count(z.lines, "line");
    const room = r.w - 18;
    const width = (size) => textWidth(z.name, size, 600) + z.name.length * size * 0.13 + 16 + textWidth(lines, 12, 500);
    let size = head * 0.62;
    while (size > 11 && width(size) > room) size = Math.max(11, size - 0.5);
    return el("div", { class: "zone-name", title: width(size) > room + 16 ? z.name : null, style: put(r.x + 10, r.y + (head - size) / 2 + 1, "font-size:" + px(size) + ";max-width:" + room + "px") }, apart(el("span", null, z.name), el("small", null, lines)));
  }

  const taskRow = (t) =>
    el("button", { type: "button", class: t.number ? "row" : "row done", "data-task": t.id, "aria-label": "Task " + (t.number ? t.number + ", " : "") + t.status${also(" + t.stuck")} + ": " + t.name + ". " + where(t) },
      t.number && badge(t, 46, 32, 22), el("span", null, apart(el("b", null, t.name), t.number && el("small", null, where(t)))));

  function heads(doing, h) {
    const wide = Math.round(h.badge * 1.3);
    return el("div", h.stacked ? "heads stacked" : "heads", apart(
      doing.length > 1 && el("p", { style: h.lead ? "width:" + h.lead + "px" : null }, el("b", null, doing.length), " ", el("span", null, "tasks doing")),
      el("div", { style: "grid-template-columns:" + h.widths.map((w) => w + "px").join(" ") }, apart(h.items.map(({ name, where: at, cut }, i) => {
        const t = doing[i];
        return el("button", { type: "button", class: "row head", "data-task": t.id, title: cut ? t.name : null, "aria-label": "Task " + t.number + ", doing${also('" + t.stuck + "')}: " + t.name + ". " + where(t), style: "grid-template-columns:" + wide + "px minmax(0,1fr);gap:" + h.gap + "px" },
          badge(t, wide, h.badge, Math.round(h.badge * 0.7)),
          el("span", null, apart(el("b", { style: letters(h.size, 1.15) }, rows(name, t.name)), at.length > 0 && el("small", { style: letters(h.whereSize, 1.25) }, rows(at, inside(t, doing.length))))));
      })))));
  }

  const sample = (state) =>
    el("svg", { class: "sample", viewBox: "0 0 22 16", "aria-hidden": "true" }, box("o " + state, 0, 0, 22, 16, 3),
      state === "next" && box("i next", 2.4, 2.4, 17.2, 11.2, 1), state === "outside" && box("i outside", 1.2, 1.2, 19.6, 13.6, 2),
      state === "done" && el("path", { class: "check", d: "M6.5 8.3l3 3 6-6.5" }));

  const linksOf = (tag, from, list = []) => list.length > 0 && [
    el(tag, null, "Links"),
    el("ul", "links", apart(list.map(({ name, url }, i) => {
      const { href, host } = new URL(url);
      return el("li", null, el("a", { href, title: url, target: "_blank", rel: "noopener noreferrer", "data-link": from + " " + i },
        name.trim() ? [el("bdi", null, name), " ", el("bdi", "host", host)] : el("bdi", null, href)));
    })))];
  const keys = (e, link = e.getAttribute("data-link")) => {
    if (link) return '[data-link="' + link + '"]';
${also(`    const row = e.closest("[data-of-stage]");\n    if (row) return '[data-of-stage="' + row.getAttribute("data-of-stage") + '"] button';\n`)}    for (const k of ["part", "task", "scenario", "go", "go-task", "at", "role"${also(', "open", "item", "jump"')}]) {
      const value = e.getAttribute("data-" + k);
      if (value) return "button[data-" + k + '="' + value + '"]';
    }
    return e.parentNode && e.parentNode.tagName === "DETAILS" ? 'details[data-list="' + e.parentNode.getAttribute("data-list") + '"] > summary' : "";
  };
  const helpButton = el("button", { type: "button", class: "help-button", "data-role": "help", title: "Help", "aria-label": "Help", "aria-expanded": "false", "aria-controls": "help" }, "?");
  let helping = false;
  const foldButton = el("button", { type: "button", "data-role": "fold" });
  tools.append(" ", foldButton);
  let folded = false;
  let paneOf;
  try {
    folded = localStorage.getItem("codeplan-list") === "hidden";
  } catch (e) {}
  const bare = () => folded && innerWidth >= 1366${also(' && view === "map"')};
  const foldNow = (yes) => {
    page.classList.toggle("folded", yes);
    foldButton.textContent = folded ? "Show list" : "Hide list";
    foldButton.setAttribute("aria-expanded", !folded);
  };
  foldButton.addEventListener("click", () => {
    folded = !folded;
    try {
      if (folded) localStorage.setItem("codeplan-list", "hidden");
      else localStorage.removeItem("codeplan-list");
    } catch (e) {}
    focusOn(foldButton);
    kept(draw);
  });
  const shown = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === "visible";
  const seek = (key) => (bare() ? [...app.querySelectorAll(key), foldButton].find(shown) : app.querySelector(key));
  function focusOn(e) {
    if (e) e.focus({ preventScroll: true });
  }
  function kept(change) {
    const had = document.activeElement;
    const key = had && app.contains(had) ? keys(had) : "";
    const nth = key ? [...app.querySelectorAll(key)].indexOf(had) : 0;
    const read = (app.querySelector(".info") || {}).scrollTop;
    const was = paneOf;
${also('    const row = key && keys(had, "");\n')}    change();
    if (bare() && read && was === paneOf) app.querySelector(".info").scrollTop = read;
    if (!key || document.activeElement === had) return;
    const now = app.querySelectorAll(key);
    const next = bare() || had === foldButton ? [now[nth], ...now, foldButton, themeButton].find(shown) : now[nth] || now[0]${also(" || (row && app.querySelector(row))")};
    focusOn(next && next.disabled ? app.querySelector('[data-role="prev"]:enabled, [data-role="next"]:enabled') : next);
    if (helping && document.activeElement === document.body) focusOn(help);
  }
${also(BOARD)}
  const around = (r, kind, id) => box("ring", r.x - 3, r.y - 3, r.w + 6, r.h + 6, 6, { "data-ring": kind, "data-for": id });
  const picture = (kind) => {
    const planned = kind === "planned" ? " planned" : "";
    return el("svg", { class: "picture", viewBox: "0 0 69 45" }, box("o outside" + planned, 9, 9, 51, 27, 4), box("i outside", 10, 10, 49, 25, 3),
      planned ? box("dash outside", 10, 10, 49, 25, 3) : kind && around({ x: 9, y: 9, w: 51, h: 27 }, kind));
  };
  const words = [];
  const told = (e, english, korean) => {
    words.push([e, english, korean]);
    return e;
  };
  const named = (text) => [el("b", null, text.split(":")[0] + ":"), text.slice(text.indexOf(":") + 1)];
  const line = (english, korean, shape) => (shape
    ? el("li", "shaped", el("span", { class: "shape", "aria-hidden": "true" }, shape), " ", told(el("span"), named(english), named(korean)))
    : told(el("li"), english, korean));
  const topic = (english, korean, ...lines) => [told(el("h3"), english, korean), el("ul", null, apart(lines))];
  const tasked = tasks.length > 0;
  const numbered = tasks.find((t) => t.number);
  const later = parts.some((p) => p.planned);
  const related = parts.some((p) => p.usedBy.length);
  const foldLine = line("Hide list gives the map the whole width. The details of what you click are then at the bottom right.", "Hide list를 누르면 목록이 접히고 지도가 넓어집니다. 그때 누른 것의 설명은 오른쪽 아래에 나옵니다.");
  const mapHelp = [
    tasked && topic("The numbers over the map", "지도 위의 숫자",
      line("The first group counts tasks. The group with the small boxes (now, next, done, outside) counts parts.", "첫 묶음은 작업(task)의 수입니다. 작은 네모가 붙은 묶음(now, next, done, outside)은 부분(part)의 수입니다.")${also(`,
      line("Items are the smaller pieces of work on the board, so their numbers are not the same.", "현황판은 더 작은 단위인 일(item)을 세므로 수가 다릅니다.")`)}),
    topic("A box is a part of the code", "상자 하나는 코드의 한 부분(part)",
      line("A part with more lines has a larger box, but only roughly. Compare the line counts.", "줄 수가 많은 부분일수록 상자가 대체로 큽니다. 정확히 비교하려면 줄 수를 보세요."),
      tasked && [
        line("now: a task on this part is being done. The box has the colour of the task.", "now: 이 부분에 하는 중인 작업이 있습니다. 상자는 그 작업의 색입니다.", sample("now")),
        line("next: at least one task on this part is still to do, and none is being done.", "next: 이 부분에 아직 할 작업이 하나 이상 있고, 하는 중인 작업은 없습니다.", sample("next")),
        line("done: all tasks on this part are done.", "done: 이 부분의 작업이 모두 끝났습니다.", sample("done")),
        line("outside: no task is on this part.", "outside: 이 부분에는 작업이 없습니다.", sample("outside")),
      ],
      later && line("planned: the code of this part is not there yet.", "planned: 이 부분의 코드는 아직 없습니다.", picture("planned")),
      numbered && line("Large number: the task, with the same number as in the list. A box with several open tasks has a tile for each. Two tasks can have the same colour, so go by the number.", "큰 숫자: 작업의 번호이고 목록의 번호와 같습니다. 끝나지 않은 작업이 여럿이면 상자가 작업마다 칸으로 나뉩니다. 색이 같은 작업이 있을 수 있으니 번호로 구분하세요.", badge({ ...numbered${also(', stuck: ""')} }, 40, 28, 19))${also(`,
      tasks.some((t) => t.stuck) && line("stuck: none of the work that is left in this task can go on. Click the task to see why.", "stuck: 이 작업에 남은 일 가운데 진행할 수 있는 것이 하나도 없습니다. 작업을 누르면 까닭이 보입니다.", cell("blocked"))`)}),
    topic("When you click a box", "상자를 눌렀을 때",
      line("Thick ring: the part you clicked.", "굵은 테두리: 누른 부분입니다.", picture("chosen")),
      related && [
        line("Uses: a solid ring is around each part it uses.", "Uses: 누른 부분이 쓰는 부분마다 실선 테두리가 있습니다.", picture("uses")),
        line("Used by: a dashed ring is around each part that uses it. When both are true, the ring is solid.", "Used by: 누른 부분을 쓰는 부분마다 점선 테두리가 있습니다. 서로 쓰는 부분이면 실선입니다.", picture("used-by")),
      ],
      line("Faded: a box that has lost its colour has nothing to do with what you clicked.", "흐린 상자: 색이 빠진 상자는 누른 것과 관계가 없습니다.", picture()),
      later && related && line("A dashed line inside a box means planned. A dashed ring outside a box means used by.", "상자 안쪽의 점선은 planned이고, 상자 바깥쪽의 점선 테두리는 Used by입니다."),
      tasked && line("Click a task to see its parts.", "작업을 누르면 그 작업의 부분이 보입니다."),
      scenarios.length > 0 && line("Click a scenario to go through its steps.", "시나리오를 누르면 그 과정을 순서대로 하나씩 볼 수 있습니다."),
      [plan, ...parts, ...tasks].some((x) => x.links && x.links.length) && line("Click a link to open it in a new tab.", "링크를 누르면 새 탭에서 열립니다."),
      line("Click the same thing again, or press Esc, to end. While this help is open, Esc closes the help first.", "누른 것을 다시 누르거나 Esc를 누르면 선택이 풀립니다. 도움말이 열려 있을 때 Esc를 누르면 도움말이 먼저 닫힙니다."), foldLine),
  ];
  const closeHelp = told(el("button", { type: "button", "data-role": "close-help" }), "Close", "닫기");
  const languageButton = told(el("button", { type: "button", "data-role": "help-language" }), "한국어", "English");
  const help = el("section", { id: "help", tabindex: "-1" },
    el("div", "head", apart(told(el("h2"), "Help", "도움말"), languageButton, closeHelp))${board ? "" : ", apart(mapHelp)"});
${board ? BOARD_HELP : `  tools.prepend(helpButton, " ");
  app.before(help);
`}  let inKorean = typeof navigator !== "undefined" && /^ko(-|$)/i.test(navigator.language);
  try {
    const picked = localStorage.getItem("codeplan-help-language");
    if (picked === "ko" || picked === "en") inKorean = picked === "ko";
  } catch (e) {}
  function speak() {
    for (const [e, english, korean] of words) e.replaceChildren(...[inKorean ? korean : english].flat());
    help.setAttribute("lang", inKorean ? "ko" : "en");
    help.setAttribute("aria-label", help.querySelector("h2").textContent);
    languageButton.setAttribute("lang", inKorean ? "en" : "ko");
  }
  speak();
  languageButton.addEventListener("click", () => {
    inKorean = !inKorean;
    speak();
    try {
      localStorage.setItem("codeplan-help-language", inKorean ? "ko" : "en");
    } catch (e) {}
  });
  function turnHelp(yes, to = yes ? help : helpButton) {
    helping = yes;
    page.classList.toggle("helped", yes);
    helpButton.setAttribute("aria-expanded", yes);
${also("    if (yes) sortHelp();\n")}    help.scrollTop = 0;
    keepFree();
    focusOn(to);
    if (yes || !bare()) return;
    if (to === helpButton) showStep();
    else clear(true);
  }
  helpButton.addEventListener("click", () => turnHelp(!helping));
  app.addEventListener("focusin", ({ target }) => {
    if (helping && (${board ? 'bare() ? target.closest("main") : view === "board" && innerWidth >= 1366' : 'bare() && target.closest("main")'}) && target.getBoundingClientRect().left >= help.getBoundingClientRect().left) turnHelp(false, target);
  });
  closeHelp.addEventListener("click", () => turnHelp(false));

  function draw() {
    const narrow = innerWidth < 1366;
    const tiny = innerWidth < 482;
    const plain = tasks.length === 0;
    const having = (status) => tasks.filter((t) => t.status === status);
    const doing = having("doing");
    const todo = having("todo");
    const done = having("done");
    const open = new Set([...app.querySelectorAll("details[open]")].map((d) => d.getAttribute("data-list")));
    const scrolled = [...app.children].map((e) => e.scrollTop);
    const down = scrollY;
    drawn = [innerWidth, innerHeight];
    foldNow(!narrow && folded);
    flag(foldLine, "hidden", narrow);

    const beside = doing.length > 0 && !narrow;
    const about = fill(plan.about).trim();
    const lead = goal || sentences(about)[0] || "";
    const first = el("p", { class: goal ? "goal set" : "goal", title: lead }, lead);
    const top = el("div", "top", apart(el("h1", { title }, title), first, (beside || narrow || !folded) && tools));
    const some = Math.min(tasks.length, tiny ? 4 : 8);
    const room = narrow ? Math.max(84, Math.ceil(some / (tiny ? 1 : 2)) * 37 - 5 + (tiny && some > 1 ? 28 : 0)) : 70;
    const slot = plain ? top : el("div", { class: "slot", "data-role": "headline", style: "height:" + (room + (narrow ? 72 : 0)) + "px" }, !beside && top);

    const held = parts.filter((p) => p.state !== "outside").length;
    const summary = el("div", { class: "summary", "data-role": "summary" }, apart(plain
      ? [[parts.length, "part"], [zones.length, "zone"], [data.measure.lines, "line"], [data.measure.files, "file"]].map(([n, one]) => el("span", null, counted(n, one)))
      : [
        el("span", "tasks", apart(doing.length < 2 && el("span", null, pair(doing.length, "doing")), el("span", null, pair(todo.length, "to do")), el("span", null, pair(done.length, "done")), !tiny && el("i", null, count(tasks.length, "task")))),
        el("span", null, pair(held + " of " + parts.length, count(parts.length, "part").split(" ")[1] + " in the plan")),
        el("span", "states", apart(["now", "next", "done", "outside"].map((s) => el("span", null, sample(s), pair(parts.filter((p) => p.state === s).length, s)))${also(', tasks.some((t) => t.stuck && t.marks.length) && el("span", "key", el("span", null, el("i", "cell blocked"), "stuck"))')})),
      ]));

    const away = tasks.filter((t) => t.number && !t.marks.length);
    const few = away.slice(0, narrow ? 8 : 4);
    const orphans = data.orphans.length;
    const counts = [
      !plain && el("span", null, count(data.measure.lines, "line") + ", " + count(data.measure.files, "file")),
      orphans > 0 && el("span", null, count(orphans, "orphan file") + ": no part owns " + (orphans === 1 ? "it" : "them")),
      data.unwatched > 0 && el("span", null, count(data.unwatched, "unwatched file") + ": code outside the watch set"),
      few.length > 0 && el("span", "away", apart("Not on the map", few.map((t) => el("button", { type: "button", "data-task": t.id, title: t.name, "aria-label": "Task " + t.number + ": " + t.name${also(" + t.stuck")} + ", no place on the map" }, badge(t, 30, 20, 14))), away.length > few.length && "and " + (away.length - few.length) + " more")),
    ].filter((x) => x);

    const map = el("div", { class: "map", role: "group", "aria-label": "Map", "data-role": "map" });
    const main = el("main", null, apart(slot, summary, map, counts.length > 0 && el("div", { class: "under", "data-role": "counts" }, apart(counts))));
    const aside = el("aside");
    app.className = (narrow ? "narrow" : "wide") + (plain ? " plain" : " tasked") + (doing.length ? " busy" : "");
    app.replaceChildren(...apart(main, aside${also(", ...board(open)")}));
${also("    measure(narrow, aside);\n")}    const W = main.clientWidth - (narrow ? 32 : 34);

    let rest = [];
    if (doing.length) {
      const h = headline(doing.map((t) => ({ name: t.name, where: inside(t, doing.length) })), W, room, narrow ? 4 : 0);
      slot.prepend(heads(doing, h), " ");
      rest = doing.slice(h.items.length);
      if (narrow) {
        const used = first.getBoundingClientRect().top - top.getBoundingClientRect().top;
        first.setAttribute("style", "-webkit-line-clamp:" + Math.max(1, Math.min(2, Math.floor((72 - used) / 18.9))));
      }
    }
    const heading = (text) => el("h3", null, text);
    const more = (goal ? about : about !== lead) && el("p", "about-plan", about);
    aside.append(...apart(
      beside ? top : !narrow && folded && tools, el("div", { class: "pane", "aria-live": "polite" }),
      !plain && [
        rest.length > 0 && [heading(rest.length + " more doing"), rest.map(taskRow)],
        !doing.length && heading("0 doing"),
        heading(todo.length + " to do"), todo.map(taskRow),
        el("details", { "data-list": "done", open: open.has("done") ? "" : null }, apart(el("summary", null, done.length + " done"), done.map(taskRow))),
      ],
      plain && [
        more,
        zones.length > 0 && [heading("Structure"), zones.map((z, i) => el("div", { class: "structure", "data-colour": (i % 4) + 1 }, el("i"), apart(el("span", null, el("b", null, z.name), ", " + count(z.parts.length, "part")), el("span", null, count(z.lines, "line")))))],
      ],
      scenarios.length > 0 && [heading(count(scenarios.length, "scenario")), scenarios.map((s) => [
        el("button", { type: "button", class: "scenario", "data-scenario": s.id }, s.name),
        plain && el("ol", "told", apart(s.steps.map((x, i) => el("li", null, apart(el("span", "stamp", i + 1), el("span", null, el("b", null, names[x.at]), " " + fill(x.does))))))),
      ])],
      !plain && more && [heading("About"), more],
      linksOf("h3", "plan", plan.links),
    ));

    if (parts.length === 0) map.append(el("p", null, "This plan has no parts."), el("svg", { width: 0, height: 0 }, el("g", "rings")));
    else {
      const units = parts.reduce((s, p) => s + weightOf(p.lines), 0);
      const head = headOf({ zones });
      const free = innerHeight - (folded ? 40 : 0) - (map.getBoundingClientRect().top - main.getBoundingClientRect().top) - (plain ? 14 : 5) - (counts.length ? 23 : 0);
      const H0 = narrow ? Math.max(innerHeight * 0.7, units * 8200 / W + zones.length * (head + 24)) : Math.max(Math.floor(free), units * 7600 / W);
      const places = place({ zones: data.zones, parts: parts.map((p) => ({ id: p.id, name: p.name, lines: p.lines, planned: p.planned, tasks: p.tasks.length })), tasks: tasks.length, W, H0: Math.round(H0), wide: !narrow });
      at = places.parts;
      for (const p of parts) {
        const { w, h } = at.get(p.id);
        p.face = face(p, p.start, w, h, p.open, p.state === "done", narrow ? 18 : 21, p);
      }
      const zoneAreas = data.zones.map((z, i) => ({ z, r: places.zones[i] })).filter(({ z }) => z.name);
      map.style.height = places.H + "px";
      map.append(
        el("svg", { width: W, height: places.H, "aria-hidden": "true" },
          zoneAreas.map(({ z, r }, i) => box("zone", r.x, r.y, r.w, r.h, 6, { "data-zone": z.name, "data-colour": plain ? (i % 4) + 1 : null })),
          faces(), el("g", "rings")),
        ...apart(zoneAreas.map(({ z, r }) => zoneName(z, r, head)), data.zones.map((z) => z.parts.map((id) => card(part[id])))));
    }
    show(open);
${also("    dress();\n")}    [...app.children].forEach((e, i) => { e.scrollTop = scrolled[i] || 0; });
    scrollTo(0, down);
    toStep();
  }

  function info(open) {
    const thing = things[chosen.kind][chosen.id];
    const button = (attrs, text) => el("button", { type: "button", ...attrs }, text);
    const outside = () => el("small", null, "outside the repository");
    const link = (id) => (part[id] ? button({ class: "link", "data-go": id }, names[id]) : [names[id] + " ", outside()]);
    const list = (key, head, items, ring) => {
      if (!items.length) return null;
      const lines = el("ul", null, apart(items.map((x) => el("li", null, x))));
      const top = heading(head, key);
      if (ring) top.append(" ", el("small", null, ring + " ring on the map"));
      return items.length > 6 && key ? el("details", { "data-list": key, open: open && open.has(key) ? "" : null }, apart(el("summary", null, top), lines)) : [top, lines];
    };
    const heading = (text, key) => el("h4", key && key !== "missing" ? key : null, text);
    let head = thing.name;
    let body;
    if (chosen.kind === "part") {
      const n = [counted(thing.lines, "line"), ", ", counted(thing.files, "file")];
      body = [
        el("p", null, thing.planned ? [el("b", null, "planned"), thing.files ? [", ", n] : " (no files yet)"] : n, thing.state && ", " + (thing.state === "outside" ? "outside the plan" : thing.state)),
        thing.about && el("p", null, thing.about),
        list("uses", "Uses " + thing.uses.length, thing.uses.map(link), thing.uses.some((id) => part[id]) && "solid"),
        list("used-by", "Used by " + thing.usedBy.length, thing.usedBy.map(link), thing.usedBy.some((id) => !thing.uses.includes(id)) && "dashed"),
        list("", count(thing.tasks.length, "task"), thing.tasks.map((t) => [button({ class: "link", "data-go-task": t.id }, (t.number ? t.number + ". " : "") + t.name), " ", el("small", null, t.status${also(" + t.stuck")})])),
      ];
    } else if (chosen.kind === "task") {
      if (thing.number) head = thing.number + ". " + head;
      body = [
        el("p", null, (thing.status === "todo" ? "to do" : thing.status) + (thing.makes ? ", " + (thing.makes - thing.missing.length) + " of " + count(thing.makes, "file") : "")),
${also('        list("stuck", "Stuck: nothing left can go on", blame(thing)),\n')}        list("missing", count(thing.missing.length, "file") + " not there yet", thing.missing.map((path) => el("span", null, path))),
        list("", count(thing.marks.length, "part"), thing.marks.map(link)) || el("p", null, "no place on the map"),
      ];
    } else {
      const { steps } = thing;
      const now = steps[chosen.step - 1];
      const off = (yes) => (yes ? "" : null);
      body = !now ? el("p", null, "This scenario has no steps") : [
        el("div", "walk", apart(
          button({ "data-role": "prev", title: "Previous step (Left arrow key)", disabled: off(chosen.step === 1) }, "Previous"),
          button({ "data-role": "next", title: "Next step (Right arrow key). Esc ends the walk-through.", disabled: off(chosen.step === steps.length) }, "Next"))),
        el("p", { class: "step", "data-role": "step" }, el("b", null, chosen.step + "/" + steps.length + " " + names[now.at] + ":"), " " + fill(now.does)),
        !part[now.at] && el("p", null, outside()),
        el("ol", null, apart(steps.map((s, i) => el("li", null, el("button", { type: "button", "data-at": i + 1, "aria-current": i + 1 === chosen.step ? "step" : null }, apart(el("span", "stamp", i + 1), el("span", null, names[s.at], !part[s.at] && [" ", outside()]))))))),
      ];
    }
    if (chosen.kind !== "scenario") body.push(linksOf("h4", chosen.kind + " " + thing.id, thing.links)${also(', list("", "Stages", stagesOf(thing))')});
    return el("div", { class: "info", role: "region", "aria-label": "Details", "data-role": "info" }, apart(el("div", "head", apart(el("h2", null, head), button({ "data-role": "close" }, "Close"))), body));
  }

  const flag = (e, name, yes) => (yes ? e.setAttribute(name, "") : e.removeAttribute(name));
  function hot(e) {
    const button = ${also("(")}!chosen.kind${also(' || chosen.kind === "stage")')} && e && e.closest("[data-part], [data-task]");
    const p = button && part[button.getAttribute("data-part")];
    const t = button && things.task[button.getAttribute("data-task")];
    for (const row of app.querySelectorAll("[data-task]")) flag(row, "data-hot", p && p.open.some((x) => x.id === row.getAttribute("data-task")));
    for (const box of app.querySelectorAll(".card")) flag(box, "data-hot", t && t.marks.includes(box.getAttribute("data-part")));
  }

  function stamps(ids) {
    const cards = [...app.querySelectorAll(".card")];
    const texts = !ids.length ? [] : [...cards.flatMap((c) => [...c.children].filter((e) => !e.matches(".steps"))), ...app.querySelectorAll(".zone-name > *")].map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (const card of cards) {
      const row = card.querySelector(".steps");
      const mine = ids.flatMap((id, i) => (id === card.getAttribute("data-part") ? [i + 1] : []));
      const box = card.getBoundingClientRect();
      const lines = [];
      let used = Infinity;
      let wide = 0;
      for (const k of mine) {
        const more = 3 + Math.max(26, textWidth(String(k), 15, 700) + 10);
        if (used + more > box.width) {
          lines.push([]);
          used = -3;
        }
        lines[lines.length - 1].push(k);
        used += more;
        wide = Math.max(wide, used);
      }
      row.replaceChildren(...apart(lines.map((line) => el("span", null, apart(line.map((k) => el("span", { class: "stamp", "data-at": k, "aria-current": k === chosen.step ? "step" : null }, k)))))));
      if (!mine.length) continue;
      const tall = lines.length * 27 - 3;
      const low = box.height + 13 - tall;
      const places = ["right", "left"].flatMap((side) => [[6, low + 4], [6, low], [-9, low + 4], [-9, low], [6, -13], [-9, -13]].map(([out, y]) => {
        const left = box.left + (side === "left" ? out : box.width - out - wide);
        const a = { left, right: left + wide, top: box.top + y, bottom: box.top + y + tall };
        const cost = texts.reduce((sum, { e, r }) => sum + (a.left < r.right && a.right > r.left ? Math.max(0, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)) : 0) * (e.parentNode === card ? 1 : 1000), 0);
        return { style: side + ":" + out + "px;top:" + px(y) + ";justify-items:" + (side === "left" ? "start" : "end"), r: a, cost };
      }));
      const best = places.sort((a, b) => a.cost - b.cost)[0];
      row.setAttribute("style", best.style);
      texts.push({ e: row, r: best.r });
    }
  }

  function show(open) {
    const { kind, id } = ${also('chosen.kind === "stage" ? NOTHING : ')}chosen;
    const thing = kind && things[kind][id];
    const steps = kind === "scenario" ? thing.steps : [];
    const now = steps.length ? steps[chosen.step - 1].at : "";
    const uses = kind === "part" ? thing.uses.filter((x) => part[x]) : [];
    const lit = new Set(kind === "part" ? [id, ...uses, ...thing.usedBy] : kind === "task" ? thing.marks : steps.map((s) => s.at));
    const on = (p, t) => !kind || (lit.has(p) && (kind !== "task" || !t || t === id || !thing.number));
    hot();
    for (const e of app.querySelectorAll("[data-of]")) flag(e, "data-off", !on(e.getAttribute("data-of"), e.getAttribute("data-by")));
    for (const e of app.querySelectorAll(".card")) {
      const p = part[e.getAttribute("data-part")];
      flag(e, "data-active", kind && lit.has(p.id));
      flag(e, "data-off", !on(p.id, p.open.length === 1 ? p.open[0].id : ""));
      e.setAttribute("aria-pressed", kind === "part" && id === p.id);
      for (const n of e.querySelectorAll("[data-by]")) flag(n, "data-off", !on(p.id, n.getAttribute("data-by")));
    }
    stamps(steps.map((s) => s.at));
    const ring = (kind, ids) => ids.filter((x) => part[x]).map((x) => around(at.get(x), kind, x));
    app.querySelector(".rings").replaceChildren(...ring("uses", uses), ...ring("used-by", kind === "part" ? thing.usedBy.filter((x) => !uses.includes(x)) : []),
      ...ring("chosen", kind === "part" ? [id] : []), ...ring("task", kind === "task" ? thing.marks : []), ...ring("step", now ? [now] : []));
    for (const e of app.querySelectorAll("[data-task]")) {
      const t = e.getAttribute("data-task");
      flag(e, "data-off", kind === "part" ? !thing.tasks.some((x) => x.id === t) : kind === "task" && t !== id);
      e.setAttribute("aria-pressed", kind === "task" && t === id);
    }
    for (const e of app.querySelectorAll("[data-scenario]")) e.setAttribute("aria-pressed", kind === "scenario" && e.getAttribute("data-scenario") === id);
    if (kind === "task" && thing.status === "done") app.querySelector('[data-list="done"]').setAttribute("open", "");
    const pane = app.querySelector(".pane");
    pane.replaceChildren(...(kind ? [info(open)] : []));
    paneOf = kind && kind + " " + id;
${also("    light();\n")}    keepFree();
  }
  function keepFree() {
    const pane = app.querySelector(".info");
    const high = pane ? "min(46vh, " + (pane.scrollHeight + pane.offsetHeight - pane.clientHeight) + "px)" : "";
    const low = innerWidth >= 1366 ? "" : helping ? "46vh" : high;
    const { style } = app.querySelector("main");
    style.paddingBottom = style.scrollPaddingBottom = bare() && high && !helping ? "calc(" + high + " + 20px)" : "";
    app.style.paddingBottom = low;
    page.style.scrollPaddingBottom = low;
  }
  function reveal(top, bottom, low, inside = app.querySelector("main")) {
    const high = inside.getBoundingClientRect().top;
    if (bottom - top > low - high || top < high) inside.scrollTop += Math.floor(top - high);
    else if (bottom > low) inside.scrollTop += Math.ceil(bottom - low);
  }
  function showStep() {
    const number = app.querySelector(".steps [aria-current]");
    if (!number) return;
    const pane = !helping && app.querySelector(".info");
    const low = pane ? pane.getBoundingClientRect().top : innerHeight;
    const [n, box] = [number, number.closest(".card")].map((e) => e.getBoundingClientRect());
    const top = Math.min(n.top, box.top);
    const bottom = Math.max(n.bottom, box.bottom);
    if (bottom - top > low - app.querySelector("main").getBoundingClientRect().top) reveal(n.top, n.bottom, low);
    else reveal(top, bottom, low);
  }
  function toStep() {
${also("    if (settled()) return;\n")}    if (bare()) return showStep();
    const steps = chosen.kind === "scenario" ? things.scenario[chosen.id].steps : [];
    const now = steps.length ? app.querySelector('.card[data-part="' + steps[chosen.step - 1].at + '"]') : null;
    if (now) now.scrollIntoView({ block: "nearest" });
  }
  function clear(first) {
    if (!bare()) return;
    const e = document.activeElement;
    const pane = !helping && app.querySelector(".info");
    const r = e.getBoundingClientRect();
    if (pane && pane.contains(e)) return reveal(r.top - 8, r.bottom + 8, innerHeight, pane);
    if ((chosen.kind === "scenario" && !first) || !app.querySelector("main").contains(e)) return;
    const p = pane && pane.getBoundingClientRect();
    reveal(r.top, r.bottom, p && r.right > p.left ? p.top : innerHeight);
  }
  function choose(kind, id, step = 1) {
    const other = chosen.kind !== kind || chosen.id !== id;
    chosen = kind ? { kind, id, step } : NOTHING;
    writeFragment();
    kept(show);
    if (other && kind && innerWidth >= 1366) app.${board ? 'querySelector("aside")' : "lastChild"}.scrollTop = 0;
    toStep();
  }
  function end() {
    const { kind, id } = chosen;
    if (!kind${also(' || (kind === "stage" && view === "map")')}) return;
    choose("");
    focusOn(seek(${also(`(view === "board" ? ".board " : "") + `)}"button[data-" + kind + '="' + id + '"]'));
    clear();
  }
  function step(by) {
    const to = chosen.step + by;
    if (chosen.kind === "scenario" && to >= 1 && to <= things.scenario[chosen.id].steps.length) choose("scenario", chosen.id, to);
    clear();
  }

  app.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const said = (k) => button.getAttribute("data-" + k);
    for (const kind of ["part", "task", "scenario"${also(', "stage"')}]) {
      const id = said(kind);
      if (id) {
        chosen.kind === kind && chosen.id === id ? choose("") : choose(kind, id);
        return clear();
      }
    }
    for (const [k, kind] of [["go", "part"], ["go-task", "task"]]) {
      const id = said(k);
      if (id) {
        choose(kind, id);
        focusOn(seek("button[data-" + kind + '="' + id + '"]'));
        return clear();
      }
    }
    if (said("at")) step(said("at") - chosen.step);
    if (said("role") === "prev") step(-1);
    if (said("role") === "next") step(1);
    if (said("role") === "close") end();
  });
  app.addEventListener("toggle", keepFree, true);
  app.addEventListener("pointerover", (event) => hot(event.target));
  app.addEventListener("pointerleave", () => hot());
  app.addEventListener("focusin", (event) => hot(event.target.matches(":focus-visible") ? event.target : null));
  app.addEventListener("focusout", () => hot());
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") helping ? turnHelp(false) : end();
    else if (${also(`view === "map" && `)}chosen.kind === "scenario" && /^Arrow(Left|Right)$/.test(event.key)) {
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  let timer;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (innerWidth !== drawn[0] || (innerWidth >= 1366 && innerHeight !== drawn[1])) {
        kept(draw);
        clear();
      }
${also("      else relift();\n")}    }, 150);
  });
  window.addEventListener("hashchange", () => {
    const { kind, id, step } = chosen;
    readFragment();
${also("    turn();\n")}    if (chosen.kind === kind && chosen.id === id && chosen.step === step) return;
    kept(show);
    toStep();
    clear();
  });
  readFragment();
  draw();
})();
`;
};
