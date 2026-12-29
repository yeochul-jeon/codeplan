// A small stand-in for the browser, enough to run the page's viewer code in
// node:vm: elements with attributes, children, text, events and focus,
// selectors, a location hash and a history that replaceState does not grow,
// a window with a size, a clock that the test moves, and a width for each
// text. It does not lay anything out: the few sizes the viewer asks for come
// from the size of the window.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { readBlock, type Block } from "./page-helpers.js";

// ---- selectors: compounds of a tag, classes, attributes, :enabled,
// :is(...) and :not(...), joined by spaces or ">", in a list with commas.
function splitOutside(text: string, at: RegExp): string[] {
  const out = [""];
  let depth = 0;
  for (const c of text) {
    if ("([".includes(c)) depth++;
    if (")]".includes(c)) depth--;
    if (depth === 0 && at.test(c)) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim());
}
const PIECE = /^(?:([a-z][a-z0-9]*|\*)|\.([a-z-]+)|#([a-z-]+)|\[([a-z-]+)(?:="([^"]*)")?\]|:(is|not)\(([^)]*)\)|:([a-z-]+))/;
type Score = [number, number, number];
const higher = (a: Score, b: Score) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
// The specificity of a compound, whether an element matches it or not.
function specificity(text: string): Score {
  const score: Score = [0, 0, 0];
  while (text) {
    const m = PIECE.exec(text);
    if (!m) throw new Error(`selector: ${text}`);
    text = text.slice(m[0].length);
    if (m[6]) strongest(m[7]!).forEach((n, i) => (score[i]! += n));
    else if (m[1] !== "*") score[m[1] ? 2 : m[3] ? 0 : 1]!++;
  }
  return score;
}
// What :is() and :not() count for: the highest of all in them, also of one
// that the element does not match.
const strongest = (inner: string): Score => splitOutside(inner, /,/).map(specificity).sort(higher).at(-1)!;
// The specificity of a compound that matches, or null.
function compound(el: El, text: string): Score | null {
  const score: Score = [0, 0, 0];
  while (text) {
    const m = PIECE.exec(text);
    if (!m) throw new Error(`selector: ${text}`);
    text = text.slice(m[0].length);
    const [, tag, cls, id, attr, value, kind, inner, pseudo] = m;
    if (tag) {
      if (tag !== "*" && tag !== el.name) return null;
      if (tag !== "*") score[2]++;
    } else if (cls) {
      if (!(el.getAttribute("class") ?? "").split(" ").includes(cls)) return null;
      score[1]++;
    } else if (id) {
      if (el.getAttribute("id") !== id) return null;
      score[0]++;
    } else if (attr) {
      if (!el.hasAttribute(attr) || (value !== undefined && el.getAttribute(attr) !== value)) return null;
      score[1]++;
    } else if (kind) {
      if (splitOutside(inner!, /,/).some((s) => compound(el, s)) !== (kind === "is")) return null;
      strongest(inner!).forEach((n, i) => (score[i]! += n));
    } else {
      if (pseudo === "focus-visible" ? !(el.doc.byKeyboard && el.doc.activeElement === el) : pseudo === "enabled" ? el.disabled : pseudo === "disabled" ? !el.disabled : pseudo === "root" ? el.name !== "html" : pseudo === "first-child" ? el.parentNode?.children[0] !== el : true) return null;
      score[1]++;
    }
  }
  return score;
}
export function matchScore(el: El, selector: string): Score | null {
  let best: Score | null = null;
  for (const one of splitOutside(selector, /,/)) {
    if (one.includes("::")) continue;
    // a + b: b right after a.
    const next = /^(.*\S)\s*\+\s*(\S+)$/.exec(one);
    if (next) {
      const own = compound(el, next[2]!);
      const beside = el.parentNode?.children;
      const before = own && beside?.[beside.indexOf(el) - 1];
      const its = before ? matchScore(before, next[1]!) : null;
      const both: Score | null = own && its && [own[0] + its[0], own[1] + its[1], own[2] + its[2]];
      if (both && (!best || higher(both, best) > 0)) best = both;
      continue;
    }
    const steps = splitOutside(one.replace(/\s*>\s*/g, " >"), / /).filter((s) => s);
    const last = steps.pop()!;
    let score = compound(el, last.replace(/^>/, ""));
    let close = last.startsWith(">");
    let up: El | null = el.parentNode;
    while (score && steps.length > 0) {
      const step = steps.pop()!;
      const want = step.replace(/^>/, "");
      let found: Score | null = null;
      while (up && !found) {
        found = compound(up, want);
        if (!found && close) break;
        up = up.parentNode;
      }
      score = found && [score[0] + found[0], score[1] + found[1], score[2] + found[2]];
      close = step.startsWith(">");
    }
    if (score && (!best || higher(score, best) > 0)) best = score;
  }
  return best;
}

export class El {
  attrs = new Map<string, string>();
  // Elements and texts; children has the elements alone, as in a browser.
  childNodes: El[] = [];
  parentNode: El | null = null;
  own = "";
  type = "";
  title = "";
  style: Record<string, string> = {};
  listeners = new Map<string, ((event: unknown) => void)[]>();
  private down = 0;
  constructor(
    readonly name: string,
    readonly doc: FakeDocument,
  ) {}
  get children() {
    return this.childNodes.filter((c) => c.name !== "#text");
  }
  get tagName() {
    return this.name.toUpperCase();
  }
  // The text of an element that a document made includes its children's; one
  // that a test made by hand has only its own.
  made = false;
  get textContent(): string {
    return this.own + (this.made ? this.childNodes.map((c) => c.textContent).join("") : "");
  }
  set textContent(text: string) {
    if (this.made) this.replaceChildren();
    this.own = String(text);
  }
  get className() {
    return this.attrs.get("class") ?? "";
  }
  set className(text: string) {
    this.attrs.set("class", text);
  }
  classList = {
    toggle: (name: string, on: boolean) => {
      const others = this.className.split(" ").filter((c) => c && c !== name);
      this.className = [...others, ...(on ? [name] : [])].join(" ");
    },
  };
  get disabled() {
    return this.attrs.has("disabled");
  }
  set disabled(yes: boolean) {
    if (yes) this.attrs.set("disabled", "");
    else this.attrs.delete("disabled");
  }
  setAttribute(k: string, v: unknown) {
    this.attrs.set(k, String(v));
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  remove() {
    this.leave();
  }
  private leave() {
    if (!this.parentNode) return;
    // The focus does not stay on an element that is taken out.
    if (this.doc.activeElement && this.contains(this.doc.activeElement)) this.doc.activeElement = this.doc.body;
    this.parentNode.childNodes = this.parentNode.childNodes.filter((c) => c !== this);
    this.parentNode = null;
  }
  appendChild(c: El) {
    c.leave();
    c.parentNode = this;
    this.childNodes.push(c);
    return c;
  }
  append(...items: (El | string | number)[]) {
    for (const item of items) {
      if (item instanceof El) this.appendChild(item);
      else {
        const text = new El("#text", this.doc);
        text.own = String(item);
        this.appendChild(text);
      }
    }
  }
  replaceChildren(...items: (El | string)[]) {
    for (const c of [...this.childNodes]) c.leave();
    // A page with nothing in it is at its top.
    if (this.getAttribute("id") === "app") this.doc.emptied();
    this.append(...items);
  }
  get firstChild(): El | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): El | null {
    return this.childNodes.at(-1) ?? null;
  }
  contains(other: El): boolean {
    return this.all().includes(other);
  }
  closest(selector: string): El | null {
    return matchScore(this, selector) ? this : (this.parentNode?.closest(selector) ?? null);
  }
  matches(selector: string) {
    return matchScore(this, selector) !== null;
  }
  // Puts an element just before this one.
  before(other: El) {
    this.parentNode!.appendChild(other);
    const list = this.parentNode!.childNodes;
    list.splice(list.indexOf(this), 0, list.pop()!);
  }
  cloneNode(_deep: true): El {
    const copy = Object.assign(new El(this.name, this.doc), { made: this.made, own: this.own });
    copy.attrs = new Map(this.attrs);
    copy.append(...this.childNodes.map((c) => c.cloneNode(true)));
    return copy;
  }
  prepend(...items: (El | string)[]) {
    const before = this.childNodes;
    this.childNodes = [];
    this.append(...items);
    this.childNodes.push(...before);
  }
  querySelectorAll(selector: string): El[] {
    return this.all().filter((e) => e !== this && e.name !== "#text" && matchScore(e, selector));
  }
  querySelector(selector: string): El | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  addEventListener(type: string, fn: (event: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  // The event goes up from the element it is sent to.
  dispatch(type: string, event: object = {}) {
    const full = { target: this, ...event };
    for (let e: El | null = this; e; e = e.parentNode) for (const fn of e.listeners.get(type) ?? []) fn(full);
  }
  // A click of the user: a button or a link takes the focus, one that is disabled or
  // hidden with visibility nothing.
  click() {
    if (this.disabled || visibility(this) === "hidden") return;
    if (this.name === "button" || this.name === "a") this.focus();
    this.dispatch("click");
  }
  // Whether the style sheet leaves it and all around it a place.
  get shown(): boolean {
    if (this.hasAttribute("hidden")) return false;
    // Few rules hide something, so those are asked first.
    const hides = this.doc.rules.some((r) => r.value === "none" && this.matches(r.selector));
    return !(hides && won(this.doc.rules, this, "display") === "none") && (this.parentNode ? this.parentNode.shown : this === this.doc.documentElement);
  }
  // The text of what is shown.
  get seenText(): string {
    if (this.name === "#text") return this.own;
    return this.shown ? this.own + this.childNodes.map((c) => c.seenText).join("") : "";
  }
  getClientRects() {
    return this.shown ? [this.getBoundingClientRect()] : [];
  }
  // As in a browser, what is not shown does not take the focus.
  focus(options?: { preventScroll?: boolean }) {
    if (this.disabled || !this.shown || visibility(this) === "hidden") return;
    const before = this.doc.activeElement;
    this.doc.activeElement = this;
    if (this.doc.activeElement !== before) {
      if (before && before !== this.doc.body) before.dispatch("focusout");
      this.dispatch("focusin");
    }
    this.doc.focused.push({ el: this, preventScroll: options?.preventScroll === true });
  }
  scrollIntoView(options: unknown) {
    this.doc.scrolls.push({ part: this.getAttribute("data-part"), stage: this.closest("[data-of-stage]")?.getAttribute("data-of-stage") ?? undefined, group: this.getAttribute("data-group") ?? (this.matches(".decide") ? "decide" : undefined), options });
  }
  getBoundingClientRect() {
    // What is not shown has no size and no place.
    const { x, y, w, h } = this.shown ? boxOf(this) : { x: 0, y: 0, w: 0, h: 0 };
    return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
  }
  // As in a browser, what is not shown, or has no box of its own, is not
  // scrolled. The info pane over the map ends with its content.
  private get scrolls() {
    return this.shown && !(this.name === "aside" && this.doc.bare);
  }
  get scrollTop() {
    return this.scrolls ? this.down : 0;
  }
  set scrollTop(to: number) {
    if (!this.scrolls) return;
    const end = this.doc.bare && this.matches(".info") ? this.doc.contentHeight + 3 - boxOf(this).h : Infinity;
    this.down = Math.max(0, Math.min(to, end));
  }
  get clientWidth() {
    return this.shown ? this.doc.widthOf(this) : 0;
  }
  // The info pane: 340 of content in 200, with a line of 3 over it. The row of
  // buttons: 88 with the short summary in it, 40 without.
  get offsetHeight() {
    if (!this.shown) return 0;
    if (this.getAttribute("id") === "bar") return this.querySelector(".glance")!.shown ? 88 : 40;
    return 200;
  }
  get clientHeight() {
    return this.shown ? 197 : 0;
  }
  get scrollHeight() {
    return this.shown ? this.doc.contentHeight : 0;
  }
  // A canvas, for the widths of texts.
  getContext() {
    return this.doc.pen;
  }
  // Plan text must never be parsed as HTML.
  set innerHTML(_html: string) {
    throw new Error("innerHTML was set");
  }
  set outerHTML(_html: string) {
    throw new Error("outerHTML was set");
  }
  insertAdjacentHTML(): void {
    throw new Error("insertAdjacentHTML was called");
  }
  all(): El[] {
    return [this, ...this.childNodes.flatMap((c) => c.all())];
  }
}

// The width of a text: the same for every character of a kind.
export function fakeWidth(text: string, size: number, weight: number): number {
  let width = 0;
  for (const c of text) width += size * (c.codePointAt(0)! < 0x1100 ? 0.5 : 1);
  return weight >= 700 ? width * 1.06 : width;
}

export class FakeDocument {
  title = "codeplan";
  activeElement: El | null = null;
  body: El;
  documentElement: El;
  byId = new Map<string, El>();
  listeners = new Map<string, ((event: unknown) => void)[]>();
  // Each call of scrollIntoView, and each focus given.
  scrolls: { part: string | null; stage?: string; group?: string; options: unknown }[] = [];
  // How far the page is scrolled.
  scrolled = () => 0;
  // Whether the focus was moved with the keyboard: then it is seen.
  byKeyboard = false;
  focused: { el: El; preventScroll: boolean }[] = [];
  // How often a text was measured that is not a number alone. A layout
  // measures names, so it cannot leave this as it was; the numbers of the
  // steps are measured when a scenario is chosen.
  measured = 0;
  // The rules of the page's style sheet that say what is shown.
  rules: Rules = [];
  // What the viewer asks of the window's layout.
  widthOf: (el: El) => number = () => 0;
  topOf: (el: El) => number = () => 0;
  // Where the help begins, and what a test puts at a place of its own.
  helpAt = () => 0;
  lefts = new Map<El, number>();
  // The window, and whether the map is seen without the list beside it: then
  // what is in the window has its real place there (see bareBox).
  size = () => ({ width: 0, height: 0 });
  get bare() {
    return this.documentElement.matches(".folded");
  }
  contentHeight = 340;
  emptied = () => {};
  pen = {
    font: "",
    measureText: (text: string) => {
      if (!/^\d+$/.test(text)) this.measured++;
      const m = /^(\d+) ([\d.]+)px "Avenir Next", "Segoe UI", system-ui, sans-serif$/.exec(this.pen.font);
      if (!m) throw new Error(`font: ${this.pen.font}`);
      return { width: this.width(text, Number(m[2]), Number(m[1])) };
    },
  };
  constructor(readonly width: typeof fakeWidth = fakeWidth) {
    this.body = new El("body", this);
    this.documentElement = new El("html", this);
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }
  getElementById(id: string) {
    return this.byId.get(id) ?? null;
  }
  createElementNS(_ns: string, name: string) {
    return Object.assign(new El(name, this), { made: true });
  }
  createElement(name: string) {
    return this.createElementNS("", name);
  }
  addEventListener(type: string, fn: (event: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
}

export interface Viewer {
  doc: FakeDocument;
  app: El;
  location: { hash: string; pathname: string; search: string };
  history: { length: number; replaceState(state: unknown, title: string, url: string): void };
  storage: Storage;
  block: Block;
  // The first element for a selector; it must be there.
  one(selector: string): El;
  all(selector: string): El[];
  texts(selector: string): string[];
  card(part: string): El;
  click(selector: string): void;
  press(key: string, modifiers?: { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }): void;
  // The fragment changes from outside (address bar, a link): hashchange.
  navigate(hash: string): void;
  // The window changes size; nothing is drawn until the clock moves.
  resize(width: number, height: number): void;
  wait(ms: number): void;
  // Where the page is scrolled to.
  scroll: { y: number };
  // left, top, width and height of each part's button.
  places(): Record<string, [number, number, number, number]>;
  theme(): { attr: string | null; text: string; button: El };
  // data-theme on <html> after the first script alone, before the viewer ran.
  themeBeforeViewer: string | null;
  // The first script sits before <body>.
  headScriptBeforeBody: boolean;
  // What is chosen, as the page shows it.
  state(): {
    step: string;
    active: string[];
    rings: string[];
    pressed: string[];
    hash: string;
    history: number;
    // Previous and Next: whether each cannot be used; null with no buttons.
    disabled: [boolean, boolean] | null;
  };
}

// A localStorage stand-in: a map, or one that throws on every use.
export type Storage = Map<string, string> | "throws";

// A number of a style attribute in px.
export const styleOf = (el: El, name: string): number => {
  const m = new RegExp(`(?:^|;)${name}:(-?[\\d.]+)(?:px)?(?:;|$)`).exec(el.getAttribute("style") ?? "");
  if (!m) throw new Error(`no ${name} in ${el.getAttribute("style")}`);
  return Number(m[1]);
};

export function openViewer(
  pageFile: string,
  hash = "",
  storage: Storage = new Map(),
  size: { width: number; height: number } = { width: 1440, height: 900 },
  width: typeof fakeWidth = fakeWidth,
  // The day on which the page is opened; today when it is left out.
  day?: string,
  // navigator.language; without it there is no navigator.
  language?: string | null,
): Viewer {
  const page = readFileSync(pageFile, "utf8");
  const { block, raw } = readBlock(page);
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
  // The early theme script in the head, then the viewer at the end.
  if (scripts.length !== 2) throw new Error(`expected two scripts, found ${scripts.length}`);
  const doc = new FakeDocument(width);
  doc.rules = rulesOf(page).filter((r) => r.name === "display" || r.name === "visibility");
  for (const id of ["tools", "app", "codeplan-data"]) {
    const el = new El(id === "codeplan-data" ? "script" : "div", doc);
    if (id !== "codeplan-data" && !page.includes(`<div id="${id}"></div>`)) throw new Error(`no ${id}`);
    el.made = true;
    el.setAttribute("id", id);
    doc.byId.set(id, el);
    doc.body.appendChild(el);
  }
  const app = doc.byId.get("app")!;
  doc.byId.get("codeplan-data")!.textContent = raw;
  const location = { hash, pathname: "/repo/docs/codeplan/codeplan.html", search: "" };
  const history = {
    length: 1,
    replaceState(_state: unknown, _title: string, url: string) {
      location.hash = url.startsWith("#") ? url : "";
    },
  };
  const windowListeners = new Map<string, (() => void)[]>();
  const window = {
    addEventListener(type: string, fn: () => void) {
      windowListeners.set(type, [...(windowListeners.get(type) ?? []), fn]);
    },
  };
  const fail = () => {
    throw new Error("SecurityError");
  };
  const localStorage =
    storage === "throws"
      ? { getItem: fail, setItem: fail, removeItem: fail }
      : {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => void storage.set(k, String(v)),
          removeItem: (k: string) => void storage.delete(k),
        };
  // The clock: what waits, by its number.
  let now = 0;
  let last = 0;
  const waiting = new Map<number, { at: number; fn: () => void }>();
  const scroll = { y: 0 };
  doc.emptied = () => void (scroll.y = 0);
  doc.scrolled = () => scroll.y;
  const context = {
    document: doc, window, location, history, localStorage, URL,
    ...(language !== undefined && { navigator: { language: language ?? undefined } }),
    getComputedStyle: (el: El) => ({ visibility: visibility(el) }),
    innerWidth: size.width, innerHeight: size.height,
    get scrollY() {
      return scroll.y;
    },
    scrollTo: (_x: number, y: number) => void (scroll.y = y),
    setTimeout: (fn: () => void, ms: number) => (waiting.set(++last, { at: now + ms, fn }), last),
    clearTimeout: (id: number) => void waiting.delete(id),
    ...(day !== undefined && {
      Date: class extends Date {
        constructor(...args: [] | [string | number]) {
          super(args[0] ?? `${day}T12:00:00`);
        }
      },
    }),
  };
  const wide = () => context.innerWidth >= 1366;
  doc.size = () => ({ width: context.innerWidth, height: context.innerHeight });
  doc.widthOf = (el) => (el.name === "main" ? context.innerWidth - (wide() && !doc.bare ? (context.innerWidth >= 1440 ? 368 : 294) : 0) : 0);
  doc.helpAt = () => (wide() ? context.innerWidth - 368 : 0);
  // The map is under the line of the headline and the summary.
  doc.topOf = (el) => (el.getAttribute("data-role") === "map" ? 108 : 0);
  // The head script runs alone first; what it leaves is kept for tests.
  runInNewContext(scripts[0]!, context);
  const themeBeforeViewer = doc.documentElement.getAttribute("data-theme");
  const headScriptBeforeBody = page.indexOf(`<script>${scripts[0]}</script>`) < page.indexOf("<body>");
  runInNewContext(scripts[1]!, context);
  const all = (selector: string) => app.querySelectorAll(selector);
  const one = (selector: string) => {
    const el = all(selector)[0];
    if (!el) throw new Error(`nothing for ${selector}`);
    return el;
  };
  return {
    doc, app, scroll, location, history, storage, block, themeBeforeViewer, headScriptBeforeBody, all, one,
    texts: (selector) => all(selector).map((e) => e.textContent),
    card: (part) => one(`button[data-part="${part}"]`),
    click: (selector) => one(selector).click(),
    press(key, modifiers = {}) {
      for (const fn of doc.listeners.get("keydown") ?? []) fn({ key, ...modifiers, preventDefault() {} });
    },
    navigate(to) {
      location.hash = to;
      for (const fn of windowListeners.get("hashchange") ?? []) fn();
    },
    resize(w, h) {
      context.innerWidth = w;
      context.innerHeight = h;
      for (const fn of windowListeners.get("resize") ?? []) fn();
    },
    wait(ms) {
      now += ms;
      for (const [id, { at, fn }] of [...waiting]) {
        if (at > now) continue;
        waiting.delete(id);
        fn();
      }
    },
    places: () =>
      Object.fromEntries(all("[data-part]").map((e) => [e.getAttribute("data-part")!, ["left", "top", "width", "height"].map((k) => styleOf(e, k)) as [number, number, number, number]])),
    theme() {
      const button = doc.byId.get("tools")!.children.find((c) => c.getAttribute("data-role") === "theme")!;
      return { attr: doc.documentElement.getAttribute("data-theme"), text: button.textContent, button };
    },
    state() {
      const buttons = ["prev", "next"].map((role) => all(`[data-role="${role}"]`)[0]);
      return {
        step: all('[data-role="step"]')[0]?.textContent ?? "",
        active: all("[data-active]").map((e) => e.getAttribute("data-part")!).sort(),
        rings: all("[data-ring]").map((e) => `${e.getAttribute("data-ring")} ${e.getAttribute("data-for")}`),
        pressed: [...new Set(all('[aria-pressed="true"]').map((e) => ["part", "task", "scenario", "stage"].flatMap((k) => (e.hasAttribute(`data-${k}`) ? [`${k} ${e.getAttribute(`data-${k}`)}`] : []))[0]!))],
        hash: location.hash,
        history: history.length,
        disabled: buttons[0] && buttons[1] ? [buttons[0].disabled, buttons[1].disabled] : null,
      };
    },
  };
}

// ---- the style sheet of a page: the value that wins for an element, without
// what it gets from its parents. Rules inside @media are left out.
export type Rules = { selector: string; name: string; value: string }[];
export function rulesOf(page: string): Rules {
  const css = page.slice(page.indexOf("<style>") + 7, page.indexOf("</style>")).replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, "");
  return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].flatMap((m) =>
    m[2]!.split(";").filter((d) => d.includes(":")).map((d) => ({ selector: m[1]!.trim(), name: d.slice(0, d.indexOf(":")).trim(), value: d.slice(d.indexOf(":") + 1).trim() })),
  );
}
export function won(rules: Rules, el: El, name: string): string | undefined {
  let best: { score: Score; strong: boolean; value: string } | null = null;
  for (const rule of rules) {
    if (rule.name !== name) continue;
    const score = matchScore(el, rule.selector);
    const strong = rule.value.endsWith("!important");
    if (!score || (best && (best.strong !== strong ? best.strong : higher(score, best.score) < 0))) continue;
    best = { score, strong, value: rule.value.replace(/\s*!important$/, "") };
  }
  return best?.value;
}
// The same, from the nearest element that has a value.
export function inherited(rules: Rules, el: El | null, name: string): string | undefined {
  const own = el ? won(rules, el, name) : undefined;
  return el && (own === undefined || own === "inherit") ? inherited(rules, el.parentNode, name) : own;
}

const visibility = (el: El) => inherited(el.doc.rules, el, "visibility") ?? "visible";

// The place of an element on the page, for those that the viewer asks for: a
// part's button, what is in it, a zone's name and the map itself.
type Box = { x: number; y: number; w: number; h: number };
function boxOf(el: El): Box {
  return (el.doc.bare && bareBox(el)) || plainBox(el);
}
// Without the list: main under a line of 40, the map 108 lower and moved by
// what main is scrolled, the info pane and what is in it, and the help at the
// right.
function bareBox(el: El): Box | null {
  const { width, height } = el.doc.size();
  const side = width >= 1440 ? 368 : 294;
  if (el.name === "main") return { x: 0, y: 40, w: width, h: height - 40 };
  if (el.matches("#help")) return { x: width - side, y: 40, w: side, h: height - 40 };
  if (el.matches(".info")) {
    const h = Math.min(height * 0.46, el.doc.contentHeight + 3);
    return { x: width - side, y: height - h, w: side, h };
  }
  // What takes the focus in the pane: one under the other, as high as fits.
  const pane = el.closest(".info");
  if (pane) {
    const [at, all] = [boxOf(pane), pane.querySelectorAll("button, summary, a")];
    const h = el.doc.contentHeight / all.length;
    return { x: at.x + 16, y: at.y + 3 + all.indexOf(el) * h - pane.scrollTop, w: 200, h };
  }
  const main = el.closest("main");
  if (!main) return null;
  const head = el.closest('[data-role="headline"] .row');
  if (head) return { x: 18, y: 47 - main.scrollTop, w: 400, h: 60 };
  const map = el.closest('[data-role="map"]');
  if (!map) return null;
  const at = { x: 18, y: 148 - main.scrollTop };
  if (el === map) return { ...at, w: width - 34, h: Number.parseFloat(map.style["height"] ?? "0") };
  // The number of a step, in the first row of its box.
  const row = el.closest(".steps");
  if (row) {
    const card = boxOf(row.closest(".card")!);
    const [, side, out, top] = /^(left|right):(-?[\d.]+)px;top:(-?[\d.]+)px/.exec(row.getAttribute("style")!)!;
    return { x: side === "left" ? card.x + Number(out) : card.x + card.w - Number(out) - 26, y: card.y + Number(top), w: 26, h: 24 };
  }
  const own = plainBox(el);
  // What is in a box has its place from that of the box, which has moved.
  return el.closest(".card") && !el.matches(".card") ? own : { ...own, x: own.x + at.x, y: own.y + at.y };
}
function plainBox(el: El): Box {
  const left = el.matches("#help") ? el.doc.helpAt() : el.doc.lefts.get(el);
  if (left !== undefined) return { x: left, y: 60, w: 368, h: 40 };
  // The rows of the board: 40 each, and 20 more for each item when open.
  const row = el.closest("[data-of-stage]");
  if (row) {
    const high = (r: El) => 40 + 20 * r.querySelectorAll("li").length;
    const before = row.parentNode!.children.slice(0, row.parentNode!.children.indexOf(row));
    const board = row.closest(".board")!;
    return { x: 18, y: 200 + before.reduce((sum, r) => sum + high(r), 0) - board.scrollTop - el.doc.scrolled(), w: 1000, h: el === row ? high(row) : 40 };
  }
  // Over them the heading, lower by what stands beside the figures.
  if (el.matches(".scale")) {
    const board = el.closest(".board")!;
    return { x: 18, y: 160 + (board.matches(".far") ? 100 : 0) + (board.matches(".asks") ? 40 : 0) - board.scrollTop - el.doc.scrolled(), w: 1000, h: 40 };
  }
  // Under them the groups, side by side, and what is to be decided: at their
  // right in a wide window, else 400 lower.
  const under = el.closest("[data-group], .decide");
  if (under) {
    const board = under.closest(".board")!;
    const rows = board.querySelectorAll("[data-of-stage]").reduce((sum, r) => sum + 40 + 20 * r.querySelectorAll("li").length, 0);
    const lower = under.matches(".decide") && !el.closest("#app")!.matches(".wide") ? 400 : 0;
    return { x: 18, y: 240 + rows + lower - board.scrollTop - el.doc.scrolled(), w: 200, h: 200 };
  }
  const map = el.closest('[data-role="map"]');
  if (!map || el === map) return { x: 0, y: el.doc.topOf(el), w: 0, h: 0 };
  const card = el.closest(".card");
  if (card === el) return { x: styleOf(el, "left"), y: styleOf(el, "top"), w: styleOf(el, "width"), h: styleOf(el, "height") };
  if (card) {
    const own = shownOf(card, el);
    const at = boxOf(card);
    const x = Math.min(...own.map((t) => t.x));
    const y = Math.min(...own.map((t) => t.y));
    return { x: at.x + x, y: at.y + y, w: Math.max(...own.map((t) => t.x + t.w)) - x, h: Math.max(...own.map((t) => t.y + t.h)) - y };
  }
  // The name of a zone and its lines, one after the other.
  const label = el.parentNode!;
  const [name, lines] = label.children;
  const size = styleOf(label, "font-size");
  const wide = Math.min(el.doc.width(name!.textContent, size, 600) + name!.textContent.length * size * 0.13, styleOf(label, "max-width"));
  const x = styleOf(label, "left") + (el === lines ? wide + size * 0.7 : 0);
  return { x, y: styleOf(label, "top"), w: el === lines ? el.doc.width(el.textContent, 12, 500) : wide, h: size };
}

// ---- the texts of a part's button, as boxes in it

export interface Shown {
  what: string;
  // The task it belongs to; "" for what belongs to the part.
  by: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
const WEIGHTS: Record<string, number> = { name: 700, counts: 500, about: 500, title: 700, word: 600 };

// Every line of text, number and check of a part's button, with the place
// and the size its style gives it and the width the document measures.
export const shownIn = (card: El): Shown[] => card.children.flatMap((el) => shownOf(card, el));
function shownOf(card: El, el: El): Shown[] {
  const [w, h] = [styleOf(card, "width"), styleOf(card, "height")];
  const out: Shown[] = [];
  {
    const kind = (el.getAttribute("class") ?? "").split(" ")[0]!;
    const by = el.getAttribute("data-by") ?? "";
    if (kind === "steps") return [];
    // The mark of a task that is stuck, over the corner of its rectangle.
    if (kind === "stop") return [{ what: "stop", by, x: styleOf(el, "left"), y: styleOf(el, "top"), w: styleOf(el, "width"), h: styleOf(el, "height") }];
    if (el.name === "svg") {
      const size = { w: Number(el.getAttribute("width")), h: Number(el.getAttribute("height")) };
      const at = kind === "check" ? { x: w - styleOf(el, "right") - size.w, y: h - styleOf(el, "bottom") - size.h } : { x: styleOf(el, "left"), y: styleOf(el, "top") };
      return [{ what: kind, by, ...at, ...size }];
    }
    let y = styleOf(el, "top");
    const size = kind === "word" ? 11 : styleOf(el, "font-size");
    const high = kind === "word" ? 14 : styleOf(el, "line-height") * size;
    const lines = el.children.filter((c) => c.name !== "#text");
    for (const line of lines.length > 0 ? lines : [el]) {
      const own = line.name === "i" ? styleOf(line, "font-size") : line.name === "small" ? 11 : size;
      const weight = line.name === "i" ? 500 : line.name === "small" ? 600 : WEIGHTS[kind]!;
      const tall = line.name === "i" ? own * styleOf(line, "line-height") : line.name === "small" ? 14 : high;
      out.push({ what: `${kind} ${line.textContent}`, by, x: styleOf(el, "left"), y, w: card.doc.width(line.textContent, own, weight), h: tall });
      y += tall;
    }
  }
  return out;
}

// What is out of the button and what is over something else, as sentences.
// slack: line boxes are higher than their letters, so two may share this much.
export function clashes(card: El, slack = 1.5): string[] {
  const [w, h] = [styleOf(card, "width"), styleOf(card, "height")];
  const all = shownIn(card);
  const out: string[] = [];
  all.forEach((a, i) => {
    if (a.x < 0 || a.y < 0 || a.x + a.w > w + 0.1 || a.y + a.h > h + slack) out.push(`${a.what} is out of the box`);
    for (const b of all.slice(i + 1)) {
      if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > slack) out.push(`${a.what} is over ${b.what}`);
    }
  });
  return out;
}
