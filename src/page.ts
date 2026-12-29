// The viewer page: the whole file is made here. The frame (HTML, CSS and
// viewer code) is part of codeplan.mjs, so a new frame makes old pages
// outdated.
import { BOARD_STYLE } from "./board.js";
import type { MapData } from "./mapdata.js";
import { FONT, viewer } from "./viewer.js";

export const PAGE_MARK = "<!doctype html><!-- codeplan page -->";
const BLOCK_OPEN = '<script type="application/json" id="codeplan-data">';

export interface PageData {
  format: 3;
  plan: unknown;
  measure: { parts: { id: string; files: number; lines: number }[]; files: number; lines: number };
  orphans: string[];
  unwatched: number;
  tasks: MapData["tasks"];
  parts: MapData["parts"];
  zones: MapData["zones"];
  // The value of the progress file, when there is one.
  progress?: unknown;
}

// JSON for the data block: `<`, `>`, `&`, U+2028 and U+2029 written as
// \u escapes with lowercase hex, so no closing tag can appear inside.
export function blockJson(data: PageData): string {
  return JSON.stringify(data).replace(
    /[<>&\u2028\u2029]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

// The colour themes. Every colour on the page is one of these tokens; the
// values here are written into the CSS only as token definitions.
export const THEMES = {
  light: {
    "--cp-bg": "#fbfaf7",
    "--cp-text": "#1d2433",
    "--cp-text-dim": "#4f5869",
    "--cp-part-fill": "#ffffff",
    "--cp-part-line": "#5d6b82",
    "--cp-ext-fill": "#eef3f8",
    "--cp-ext-line": "#5f6f86",
    "--cp-zone-fill": "#efece4",
    "--cp-zone-line": "#857c66",
    "--cp-zone-title": "#4a4436",
    "--cp-part-side": "#dfe5ee",
    "--cp-edge": "#5b6170",
    "--cp-connector": "#8a6a1f",
    "--cp-active": "#b5400f",
    "--cp-control-fill": "#ffffff",
    "--cp-control-line": "#6b7486",
    "--cp-control-text": "#1d2433",
  },
  dark: {
    "--cp-bg": "#14171d",
    "--cp-text": "#e7e9ee",
    "--cp-text-dim": "#a9b0bd",
    "--cp-part-fill": "#1e232c",
    "--cp-part-line": "#8d9ab0",
    "--cp-ext-fill": "#1b2530",
    "--cp-ext-line": "#8fa3ba",
    "--cp-zone-fill": "#22211d",
    "--cp-zone-line": "#9a9079",
    "--cp-zone-title": "#d8cfb8",
    "--cp-part-side": "#2c3441",
    "--cp-edge": "#9aa1ae",
    "--cp-connector": "#d0a650",
    "--cp-active": "#f08a4b",
    "--cp-control-fill": "#1e232c",
    "--cp-control-line": "#8d96a6",
    "--cp-control-text": "#e7e9ee",
  },
};

const tokens = (theme: Record<string, string>) =>
  Object.entries(theme)
    .map(([k, v]) => `${k}: ${v};`)
    .join(" ");

// The token definitions, shared with the history file. Auto follows
// prefers-color-scheme; data-theme on <html> picks one.
export const THEME_STYLE = `:root { color-scheme: light dark; ${tokens(THEMES.light)} }
@media (prefers-color-scheme: dark) { :root:not([data-theme]) { ${tokens(THEMES.dark)} } }
:root[data-theme="light"] { color-scheme: light; ${tokens(THEMES.light)} }
:root[data-theme="dark"] { color-scheme: dark; ${tokens(THEMES.dark)} }`;

// The colours of the page: the page alone uses them, so the history file and
// THEME_STYLE do not have them. task-1 to task-4 are the colours of tasks,
// pale-1 to pale-4 the same colours for a task that is not started and for
// the zones of a plan without tasks; none is for a task with no part.
const PAGE_KEYS = "page panel ink dim line done on-task task-1 task-2 task-3 task-4 pale-1 pale-2 pale-3 pale-4 task-none pale-none".split(" ");
const pageColours = (values: string) => Object.fromEntries(values.split(" ").map((v, i) => [`--cp-${PAGE_KEYS[i]}`, `#${v}`]));
export const PAGE_COLOURS = {
  light: pageColours("d9e2de f8faf9 12201c 4e5d58 72807b dfe7e4 ffffff b5350f 1d4f9e 176548 83296e fbe6df e3ebf8 ddf0e6 f5e3f0 4d5a56 e8edeb"),
  dark: pageColours("0b1211 18221f e9f1ee a5b3ae 6c7b76 26332f 0b1211 ff9d75 82b7ff 66d3a0 f0a0dc 3b2821 1d2b40 1a3429 38253a a5b3ae 27332f"),
};

// The rules that need the colour of a task: colour is an attribute selector,
// "" for a task with no part.
const taskRules = (colour: string, key: string) => `
.now${colour} { fill: var(--cp-task-${key}); }
.o.next${colour} { fill: var(--cp-task-${key}); }
.i.next${colour}, .o.next.planned${colour} { fill: var(--cp-pale-${key}); }
.dash.next${colour}, .num.next${colour} .a { stroke: var(--cp-task-${key}); }
.num.next${colour} .b { stroke: var(--cp-pale-${key}); }
.badge.now${colour} { background: var(--cp-task-${key}); }
.badge.next${colour} { background: var(--cp-pale-${key}); box-shadow: inset 0 0 0 2px var(--cp-task-${key}); }`;
// Every colour is a token. In a wide window the page is two columns that
// scroll each on its own; in a narrow one it is one column and the info pane
// is at the foot of the window. What is over the map has a height that does
// not depend on the status of a task, but for the summary of a narrow window:
// its states go to a line of their own when their numbers leave no room. They
// may reach into the padding at the right, as far as the window goes, and
// below 482 they have 50 for two lines of 26, and more for a third.
const STYLE = `
${THEME_STYLE}
:root { ${tokens(PAGE_COLOURS.light)} }
@media (prefers-color-scheme: dark) { :root:not([data-theme]) { ${tokens(PAGE_COLOURS.dark)} } }
:root[data-theme="light"] { ${tokens(PAGE_COLOURS.light)} }
:root[data-theme="dark"] { ${tokens(PAGE_COLOURS.dark)} }
* { box-sizing: border-box; }
body { margin: 0; background: var(--cp-page); color: var(--cp-ink); font: 14px/1.35 ${FONT}; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; text-align: left; cursor: pointer; }
h1, h2, h3, h4, p, ul, ol { margin: 0; padding: 0; list-style: none; }
i { font-style: normal; }
:focus-visible { outline: 3px solid var(--cp-ink); outline-offset: 2px; z-index: 2; }

.wide { display: grid; grid-template-columns: minmax(0, 1fr) 368px; height: 100vh; }
@media (max-width: 1439px) { .wide { grid-template-columns: minmax(0, 1fr) 294px; } }
.wide main, .wide aside { overflow: auto; }
.wide main, html:has(.narrow) { scrollbar-gutter: stable; }
main { padding: 14px 16px; }
.wide main { padding: 14px 16px 12px 18px; }
.tasked main { padding-top: 7px; padding-bottom: 0; }
aside { padding: 14px 16px 16px; background: var(--cp-panel); }

.top { display: flex; align-items: baseline; gap: 16px; }
.narrow .top, aside .top { flex-wrap: wrap; row-gap: 4px; }
h1 { font-size: 25px; line-height: 1.15; font-weight: 700; letter-spacing: -.01em; overflow-wrap: anywhere; }
.narrow h1, aside h1 { flex: 1; }
.goal { flex: 1; min-width: 0; font-size: 15px; }
.goal.set { overflow-wrap: anywhere; }
.wide main .goal { min-width: 260px; }
.narrow .goal, aside .goal { order: 3; flex-basis: 100%; }
.plain .goal { font-size: 18px; font-weight: 600; }
.busy h1 { font-size: 16px; }
.busy .goal { font-size: 14px; color: var(--cp-dim); }
.wide aside .top { margin: 0 -16px; padding: 0 16px 14px; border-bottom: 1px solid var(--cp-line); }
.wide .pane { margin: 0 -16px; }
.wide.tasked aside > :is(h3, details) { margin-top: 16px; }
#tools button, .walk button, .head [data-role] { border: 1px solid var(--cp-line); border-radius: 4px; padding: 3px 9px; font-size: 13px; }
.help-button { flex: none; min-width: 30px; padding: 3px 0; border: 1px solid var(--cp-line); font-size: 13px; font-weight: 700; line-height: 20px; text-align: center; }
#tools { white-space: nowrap; }
.narrow [data-role="fold"] { display: none; }
.wide.plain main .top { position: relative; }
.wide.plain main [data-role="fold"] { position: absolute; right: 0; top: calc(100% + 5px); }
.wide aside h1 { flex: 1 1 auto; max-width: 100%; overflow-wrap: break-word; }
.wide aside #tools { margin-left: auto; }
#tools .help-button { margin-right: 3px; padding: 3px 0; line-height: inherit; }
.help-button[aria-expanded="true"] { background: var(--cp-ink); color: var(--cp-panel); }
.folded .wide { grid-template: 40px minmax(0, 1fr) / minmax(0, 1fr); }
.folded main { grid-area: 2 / 1; }
.folded .wide aside { display: contents; }
.folded aside > :not(.top, #tools, .pane) { display: none; }
.folded aside > :is(.top, #tools) { grid-area: 1 / 1; display: flex; flex-wrap: nowrap; align-items: center; margin: 0; padding: 0 18px; border: 0; background: var(--cp-panel); }
.folded aside > #tools { gap: 4px; }
.folded aside .top #tools { margin: 0; }
.folded .wide .pane { position: absolute; margin: 0; }
.folded aside .top > :is(h1, .goal) { flex: 0 1 auto; order: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.folded .wide aside .top > h1 { flex: none; max-width: 40%; }
.wide .slot { display: flex; align-items: center; }
.slot .top { flex: 1; }
.slot :is(h1, .goal) { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }
.slot h1 { -webkit-line-clamp: 2; }
.slot .goal { -webkit-line-clamp: 3; }
.narrow .slot .top { height: 100%; align-content: center; }
.narrow:not(.busy) .slot h1 { font-size: 30px; }
.narrow:not(.busy) .slot .goal { font-size: 19px; }
.narrow.busy .slot .top { height: 72px; align-content: start; }
.heads { flex: 1; display: flex; align-items: center; min-width: 0; }
.narrow .heads { height: calc(100% - 72px); align-items: start; }
.heads.stacked { display: block; }
.heads p { flex: none; display: flex; align-items: center; gap: 7px; font-size: 19px; font-weight: 600; }
.heads p b { font-size: 54px; line-height: 1; letter-spacing: -.02em; }
.heads p span { width: min-content; line-height: 1.2; }
.stacked p { height: 28px; align-items: baseline; }
.stacked p span { width: auto; }
.stacked p b { font-size: 28px; }
.heads > div { display: grid; gap: 5px 18px; align-items: center; }
.row.head { min-height: 0; margin: 0; padding: 0; }
.head :is(b, small) > span { display: block; white-space: nowrap; }
.row.head small { color: var(--cp-ink); }
.row.head[aria-pressed="true"] { box-shadow: none; outline: 2px solid var(--cp-ink); outline-offset: 2px; }

.summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; margin: 7px 0 9px; white-space: nowrap; }
.summary b { font-size: 19px; font-variant-numeric: tabular-nums; }
.tasked .summary { box-sizing: content-box; flex-wrap: nowrap; height: 24px; margin: 12px -16px; padding: 4px 16px; line-height: 24px; background: var(--cp-panel); }
.wide.tasked .summary { margin-left: -18px; padding-left: 18px; }
.tasks { display: flex; align-items: baseline; font-size: 16px; margin-right: 18px; }
.tasks b { font-size: 22px; }
.tasks > * { margin-right: 9px; }
.tasks i { font-size: 14px; color: var(--cp-dim); }
.states { display: flex; gap: 0 16px; }
.sample { width: 22px; height: 16px; margin-right: 7px; vertical-align: -2px; }
.narrow.tasked .summary { flex-wrap: wrap; height: auto; gap: 0 16px; padding-right: 0; }
.narrow .tasks { flex: 1 1 100%; height: 28px; }
.narrow .states { flex-wrap: wrap; align-content: start; min-height: 26px; }
@media (max-width: 481px) {
  .narrow.tasked .summary { display: grid; grid-template: 28px 24px auto / 1fr; padding-right: 16px; }
  .narrow .states { gap: 0 14px; min-height: 52px; margin-bottom: -2px; }
}

.map { position: relative; }
.map > svg { position: absolute; left: 0; top: 0; }
.zone, .i.outside, .gap { fill: var(--cp-panel); }
${[1, 2, 3, 4].map((c) => `.zone[data-colour="${c}"] { fill: var(--cp-pale-${c}); }`).join("\n")}
.zone-name { position: absolute; display: flex; align-items: baseline; white-space: nowrap; font-weight: 600; letter-spacing: .13em; line-height: 1; }
.zone-name span { overflow: hidden; text-overflow: ellipsis; padding: 3px 0; margin: -3px 0; }
.zone-name small { flex: none; margin-left: .7em; font-size: 12px; font-weight: 500; letter-spacing: 0; color: var(--cp-dim); }
.plain .zone-name small { color: var(--cp-ink); }

.o.outside { fill: var(--cp-line); }
.plain .o.outside { fill: var(--cp-dim); }
.o.done, .i.done { fill: var(--cp-done); }
.o.planned:is(.outside, .done) { fill: var(--cp-panel); }
${taskRules("", "none")}
${[1, 2, 3, 4].map((c) => taskRules(`[data-colour="${c}"]`, String(c))).join("")}
.num path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.num.now path { stroke: var(--cp-on-task); }
.o.band.now, .i.band.now, .sample .now, .sample .o.next { fill: var(--cp-ink); }
.o.band.next { fill: var(--cp-dim); }
.i.band.next, .o.band.next.planned, .sample .i.next { fill: var(--cp-panel); }
.dash { fill: none; stroke: var(--cp-dim); stroke-width: 2; stroke-dasharray: 6 4; }
.dash.now { fill: none; stroke: var(--cp-on-task); }
.dash.band.next { stroke: var(--cp-dim); }
.dash.band.now { stroke: var(--cp-panel); }
.ring { fill: none; stroke: var(--cp-ink); stroke-width: 2.5; }
.ring[data-ring="used-by"] { stroke-dasharray: 7 5; }
.ring:is([data-ring="chosen"], [data-ring="step"]) { stroke-width: 5; }

.card { position: absolute; border-radius: 4px; }
.card > * { position: absolute; white-space: nowrap; }
.card .name { font-weight: 700; }
.card .name i { display: block; font-weight: 500; }
.card :is(.name, .about, .title) > span, .title small { display: block; }
.card:is([data-state="outside"], [data-state="done"]) { color: var(--cp-dim); }
.card:is([data-state="outside"], [data-state="done"]) .name { font-weight: 600; }
.card[data-state="now"], .word.now, .title.now { color: var(--cp-on-task); }
.card[data-state="now"].several { color: var(--cp-panel); }
.word.next, .title.next { color: var(--cp-ink); }
.word, .title small { font-size: 11px; line-height: 14px; font-weight: 600; }
.title { font-weight: 700; }
.check { fill: none; stroke: var(--cp-dim); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
.sample .check { stroke-width: 2.2; }
.steps { display: grid; gap: 3px; }
.steps > span { display: flex; gap: 3px; align-items: center; height: 24px; }
.stamp { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 5px; border-radius: 11px; background: var(--cp-panel); color: var(--cp-ink); box-shadow: inset 0 0 0 1.5px var(--cp-ink); font-size: 13px; font-weight: 700; }
[aria-current] .stamp, .stamp[aria-current] { background: var(--cp-ink); color: var(--cp-panel); }
.card .stamp[aria-current] { min-width: 26px; height: 24px; border-radius: 12px; font-size: 15px; }

.map .o[data-off] { fill: var(--cp-line) !important; }
.map .i[data-off] { fill: var(--cp-panel) !important; }
.map .dash[data-off], .map .num[data-off] path { stroke: var(--cp-line) !important; }
.map .num.next[data-off] .b { stroke: var(--cp-panel) !important; }
.map .card[data-off], .map [data-by][data-off] { color: var(--cp-dim) !important; }
.map .card[data-active]:not([data-state="now"]) { color: var(--cp-ink); }

.card[data-hot]::after { content: ""; position: absolute; inset: -4px; border: 3px solid var(--cp-ink); border-radius: 6px; }

.under { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 22px; margin-top: 3px; font-size: 13px; line-height: 20px; }
.wide .under { flex-wrap: nowrap; height: 20px; white-space: nowrap; }
.away { display: flex; align-items: center; gap: 7px; }
.narrow .away { flex-wrap: wrap; }
.badge { flex: none; display: grid; place-items: center; border-radius: 4px; }
.under .badge { border-radius: 3px; }

h3, summary { font-size: 17px; font-weight: 700; margin: 14px 0 5px; }
summary { cursor: pointer; }
.row { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 10px; align-items: center; width: 100%; min-height: 36px; padding: 2px 6px 2px 0; border-radius: 4px; line-height: 1.2; overflow-wrap: anywhere; }
aside .row + .row { margin-top: 1px; }
.row :is(b, small) { display: block; }
.row small { font-size: 12px; line-height: 1.25; color: var(--cp-dim); }
.row.done { grid-template-columns: 1fr; min-height: 0; padding: 3px 6px; }
.row.done b { font-weight: 500; }
.row[aria-pressed="true"], .scenario[aria-pressed="true"] { background: var(--cp-done); }
.row[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--cp-ink); }
.row[data-hot] { background: var(--cp-done); }
.row[data-off] b { font-weight: 500; color: var(--cp-dim); }
.scenario { display: block; width: 100%; padding: 4px 6px; border-radius: 4px; }
.scenario[aria-pressed="true"] { font-weight: 700; }
.scenario, .link { text-decoration: underline; text-decoration-color: var(--cp-line); text-underline-offset: 3px; overflow-wrap: anywhere; }

.about-plan, .links { overflow-wrap: anywhere; }
.links li { margin-top: 3px; }
.links a { color: var(--cp-ink); text-underline-offset: 3px; }
.links .host { color: var(--cp-dim); }
.plain .about-plan { font-size: 21px; line-height: 1.3; font-weight: 600; }
.plain h3 { margin-top: 22px; }
.structure { display: grid; grid-template-columns: 14px 1fr auto; gap: 9px; align-items: baseline; margin: 5px 0; overflow-wrap: anywhere; }
.structure i { width: 14px; height: 14px; border-radius: 3px; align-self: center; }
${[1, 2, 3, 4].map((c) => `.structure[data-colour="${c}"] i { background: var(--cp-pale-${c}); box-shadow: inset 0 0 0 2px var(--cp-task-${c}); }`).join("\n")}
.told { margin: 4px 0 12px 6px; }
.told li { display: grid; grid-template-columns: auto 1fr; gap: 8px; align-items: start; padding: 5px 0; border-top: 1px solid var(--cp-done); overflow-wrap: anywhere; }

.info { overflow-wrap: anywhere; }
.wide .info { padding: 14px 16px 16px; border-bottom: 1px solid var(--cp-line); }
.wide .pane:first-child .info { padding-top: 0; }
.wide.plain .info { margin-bottom: 16px; }
.info .head { display: flex; gap: 12px; justify-content: space-between; align-items: start; }
.info .head button { white-space: nowrap; }
.info h2 { font-size: 20px; line-height: 1.2; }
.info p { margin-top: 6px; }
.info h4, .info summary { font-size: 13px; margin: 10px 0 0; }
.info summary h4 { display: inline; }
.info li { margin-top: 3px; }
.info small { color: var(--cp-dim); }
.info h4 small { margin-left: 8px; font-size: 12px; font-weight: 400; }
.uses::before, .used-by::before { content: ""; display: inline-block; width: 22px; margin-right: 7px; border-top: 3px solid var(--cp-ink); vertical-align: 4px; }
.used-by::before { border-top-style: dashed; }
.walk { display: flex; gap: 8px; margin-top: 8px; }
.walk button { padding: 4px 14px; font-size: 14px; }
.walk button:disabled { color: var(--cp-dim); border-style: dotted; cursor: default; }
.step { font-size: 16px; }
.info ol { margin-top: 10px; }
.info li button[data-at] { display: grid; grid-template-columns: auto 1fr; gap: 8px; align-items: center; width: 100%; padding: 2px 6px 2px 0; border-radius: 4px; }
.info [aria-current] { background: var(--cp-done); font-weight: 700; }
:is(.narrow, .folded) .info { position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; max-height: 46vh; overflow: auto; padding: 14px 16px; background: var(--cp-panel); border-top: 3px solid var(--cp-ink); }
.folded .wide .info { left: auto; width: 368px; margin: 0; border-bottom: 0; border-left: 1px solid var(--cp-line); }
@media (max-width: 1439px) { .folded .wide .info { width: 294px; } }

#help { display: none; position: fixed; z-index: 5; right: 0; bottom: 0; width: 368px; height: 100vh; overflow: auto; padding: 0 16px 16px; border-top: 1px solid var(--cp-line); background: var(--cp-panel); font-size: 13px; overflow-wrap: anywhere; }
.helped #help { display: block; }
.helped:not(.folded) .wide aside, .helped :is(.narrow, .wide) .info { visibility: hidden; }
@media (max-width: 1439px) { #help { width: 294px; } }
@media (max-width: 1365px) { #help { width: 100%; height: auto; max-height: 46vh; border-top: 3px solid var(--cp-ink); } }
.folded #help { height: calc(100vh - 40px); }
#help:focus-visible { outline-offset: -3px; }
#help .head { position: sticky; top: 0; z-index: 1; display: flex; gap: 8px; align-items: center; margin: 0 -16px; padding: 10px 16px 8px; white-space: nowrap; background: var(--cp-panel); }
#help[lang="ko"] { word-break: keep-all; }
#help h2 { flex: 1; font-size: 20px; line-height: 1.2; }
#help h3 { margin: 14px 0 4px; font-size: 14px; }
#help li { margin: 6px 0; }
#help .shaped { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 10px; align-items: start; }
.shape { display: grid; justify-items: center; }
.shape .sample { width: 30px; height: 22px; margin: 0; }
.picture { width: 46px; height: 30px; }
`;

// Applies a stored theme before the body is drawn.
export const EARLY = `try { var t = localStorage.getItem("codeplan-theme"); if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t); } catch (e) {}`;

// The theme button: auto, then light, then dark, then auto again. It is
// made by the script that holds this text, in the element with id "tools",
// with that script's html() function.
export const THEME_BUTTON = `  var root = document.documentElement;
  var themeButton = html("button", document.getElementById("tools"));
  themeButton.type = "button";
  themeButton.setAttribute("data-role", "theme");
  themeButton.title = "Colour theme: auto follows the system setting";
  function themeNow() {
    var t = root.getAttribute("data-theme");
    return t === "light" || t === "dark" ? t : "auto";
  }
  themeButton.textContent = themeNow();
  themeButton.addEventListener("click", function () {
    var next = { auto: "light", light: "dark", dark: "auto" }[themeNow()];
    if (next === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", next);
    themeButton.textContent = next;
    try {
      if (next === "auto") localStorage.removeItem("codeplan-theme");
      else localStorage.setItem("codeplan-theme", next);
    } catch (e) {}
  });`;

// With a progress file the page has the board too.
const frameOf = (board: boolean) => ({
  head:
    `${PAGE_MARK}\n<html lang="en">\n<head>\n<meta charset="utf-8">\n` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
    `<title>codeplan</title>\n<style>${STYLE}${board ? BOARD_STYLE : ""}</style>\n<script>${EARLY}</script>\n</head>\n<body>\n` +
    `<div id="tools"></div>\n<div id="app"></div>\n`,
  tail: `\n<script>${viewer(THEME_BUTTON, board)}</script>\n</body>\n</html>\n`,
});
export const FRAME = frameOf(false);

export function pageHtml(data: PageData, frame = data.progress === undefined ? FRAME : frameOf(true)): string {
  return frame.head + BLOCK_OPEN + blockJson(data) + "</script>" + frame.tail;
}
