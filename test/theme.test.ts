import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { run } from "../src/cli.js";
import { FRAME, PAGE_COLOURS, THEMES } from "../src/page.js";
import { lines, makeRepo, type Tree } from "./helpers.js";
import { openViewer } from "./viewer-dom.js";

const TOKENS = [
  "--cp-bg", "--cp-text", "--cp-text-dim", "--cp-part-fill", "--cp-part-line", "--cp-ext-fill", "--cp-ext-line",
  "--cp-zone-fill", "--cp-zone-line", "--cp-zone-title", "--cp-part-side", "--cp-edge", "--cp-connector", "--cp-active",
  "--cp-control-fill", "--cp-control-line", "--cp-control-text",
];
// The colours of the page alone, and the pairs that are seen together.
const OWN_TOKENS = [
  "page", "panel", "ink", "dim", "line", "done", "on-task", "task-1", "task-2", "task-3", "task-4",
  "pale-1", "pale-2", "pale-3", "pale-4", "task-none", "pale-none",
].map((k) => `--cp-${k}`);
const PAGE_TOKENS = [...TOKENS, ...OWN_TOKENS];
const COLOURS = [1, 2, 3, 4];
const TEXT_PAIRS = [
  ...["ink", "dim"].flatMap((k) => ["page", "panel", "done"].map((on) => [k, on])),
  ["panel", "ink"],
  ...COLOURS.flatMap((c) => [["on-task", `task-${c}`], ["ink", `pale-${c}`]]),
];
const LINE_PAIRS = [
  ...COLOURS.flatMap((c) => [[`task-${c}`, "panel"], [`task-${c}`, "done"], [`task-${c}`, `pale-${c}`], ["dim", `pale-${c}`]]),
  ["dim", "panel"], ["dim", "done"], ["task-none", "pale-none"], ["task-none", "page"], ["line", "panel"], ["line", "page"], ["ink", "panel"],
];

// WCAG 2 relative luminance and contrast ratio.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

const K5: Tree = {
  "package.json": lines(1),
  "src/cart/add.ts": lines(3),
  "src/cart/total.ts": lines(2),
  "src/pay/charge.ts": lines(4),
  "src/pay/charge.test.ts": lines(1),
  "src/admin/panel.ts": lines(6),
};
const SIMPLE = {
  format: 1, name: "mall", about: "",
  parts: [
    { id: "cart", name: "Cart", zone: "store", about: "", paths: ["src/cart/**"] },
    { id: "pay", name: "Pay", zone: "store", about: "", paths: ["src/pay/**"] },
    { id: "admin", name: "Admin", about: "", paths: ["src/admin/**"] },
  ],
};
const WALK = {
  format: 1, name: "mall", about: "",
  parts: [
    { id: "cart", name: "Cart", zone: "store", about: "", paths: ["src/cart/**"], uses: [{ to: "pay" }] },
    { id: "pay", name: "Pay", zone: "store", about: "", paths: ["src/pay/**"], uses: [{ to: "ledger" }] },
    { id: "admin", name: "Admin", about: "", paths: ["src/admin/**"] },
  ],
  externals: [{ id: "ledger", name: "Ledger", about: "" }],
  scenarios: [{
    id: "buy", name: "사기",
    steps: [
      { at: "cart", does: "장바구니를 연다" }, { at: "pay", does: "{cart}에서 값을 받아 {ledger}에 적는다" },
      { at: "pay", does: "영수증을 만든다" }, { at: "cart", does: "돌아간다" }, { at: "ledger", does: "기록을 남긴다" },
    ],
  }],
};

function pageFile(plan: unknown): string {
  const repo = makeRepo({ ...K5, "docs/codeplan/plan.json": JSON.stringify(plan) });
  const out = run(["update"], repo);
  expect(out.code, out.stderr).toBe(0);
  return join(repo, "docs/codeplan/codeplan.html");
}

describe("theme tokens", () => {
  test("seventeen opaque tokens of its own in each theme beside the shared seventeen, every pair above its contrast", () => {
    const mins: string[] = [];
    for (const name of ["light", "dark"] as const) {
      const own: Record<string, string> = PAGE_COLOURS[name];
      expect(Object.keys(THEMES[name])).toEqual(TOKENS);
      expect(Object.keys(own)).toEqual(OWN_TOKENS);
      for (const value of [...Object.values(THEMES[name]), ...Object.values(own)]) expect(value).toMatch(/^#[0-9a-f]{6}$/);
      const least = (pairs: string[][], limit: number) =>
        Math.min(...pairs.map(([a, b]) => {
          const got = contrast(own[`--cp-${a}`]!, own[`--cp-${b}`]!);
          expect(got, `${name} ${a}/${b}`).toBeGreaterThanOrEqual(limit);
          return got;
        }));
      mins.push(`${name}: text ${least(TEXT_PAIRS, 4.5).toFixed(2)}, lines ${least(LINE_PAIRS, 3).toFixed(2)}`);
    }
    console.log(`lowest contrast: ${mins.join("; ")}`);
    expect(JSON.stringify(PAGE_COLOURS.light)).not.toBe(JSON.stringify(PAGE_COLOURS.dark));
  });

  test("the frame keeps colours in token definitions and has no theme state", () => {
    const html = readFileSync(pageFile(WALK), "utf8");
    const at = html.indexOf('<script type="application/json"');
    const frame = html.slice(0, at) + html.slice(html.indexOf("</script>", at));
    const css = frame.slice(frame.indexOf("<style>") + 7, frame.indexOf("</style>"));

    const defined = [...css.matchAll(/(--cp-[a-z0-9-]+)\s*:/g)].map((m) => m[1]!);
    expect([...new Set(defined)].sort()).toEqual([...PAGE_TOKENS].sort());
    expect([...frame.matchAll(/--cp-[a-z0-9-]+/g)].map((m) => m[0]).every((t) => PAGE_TOKENS.includes(t))).toBe(true);
    const uses = [...frame.matchAll(/var\(([^)]*)\)/g)].map((m) => m[1]!.trim());
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(PAGE_TOKENS, u).toContain(u);
    // The page draws with its own colours; the shared ones are only defined.
    expect([...new Set(uses)].sort()).toEqual([...OWN_TOKENS].sort());

    const withoutDefs = frame.replace(/--cp-[a-z0-9-]+\s*:\s*[^;]+;/g, "");
    expect(withoutDefs).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/);
    for (const m of withoutDefs.matchAll(/(?:^|[;{\s])(fill|stroke|color|background(?:-color)?|border(?:-color)?)\s*:\s*([^;}]+)/g)) {
      const value = m[2]!.replace("!important", "").replace(/var\(--cp-[a-z0-9-]+\)/g, "").replace(/\b(none|0|transparent|currentColor|inherit|solid|dashed|\d+(\.\d+)?px)\b/g, "").trim();
      expect(value, `${m[1]}: ${m[2]}`).toBe("");
    }
    expect(frame).not.toMatch(/transition/);
    expect(frame).not.toMatch(/setInterval|requestAnimationFrame/);
    expect(html).toMatch(/<html lang="en">/);
    expect(html.slice(0, html.indexOf("<html")) + html.slice(html.indexOf("<html"), html.indexOf(">", html.indexOf("<html")))).not.toContain("data-theme");
    expect(html.indexOf("codeplan-theme")).toBeGreaterThan(0);
    expect(html.indexOf("codeplan-theme")).toBeLessThan(html.indexOf("<body>"));

    for (const rule of [
      /:root \{ color-scheme: light dark;/,
      /:root\[data-theme="light"\] \{ color-scheme: light;/,
      /:root\[data-theme="dark"\] \{ color-scheme: dark;/,
      /@media \(prefers-color-scheme: dark\) \{ :root:not\(\[data-theme\]\)/,
    ]) {
      expect(css).toMatch(rule);
    }
    expect(FRAME.head).toContain('<div id="tools"></div>');
  });
});

describe("the theme button", () => {
  test("cycles auto, light, dark, auto and stores light or dark only", () => {
    const storage = new Map<string, string>();
    const v = openViewer(pageFile(SIMPLE), "", storage);
    expect(v.theme()).toMatchObject({ attr: null, text: "auto" });
    expect(storage.has("codeplan-theme")).toBe(false);
    for (const [attr, text, stored] of [["light", "light", "light"], ["dark", "dark", "dark"], [null, "auto", undefined]] as const) {
      v.theme().button.dispatch("click");
      expect(v.theme()).toMatchObject({ attr, text });
      expect(storage.get("codeplan-theme")).toBe(stored);
      expect(v.location.hash).toBe("");
      expect(v.history.length).toBe(1);
    }
  });

  test("a stored theme applies from the head script; other values read as auto and stay", () => {
    for (const stored of ["dark", "light"]) {
      const v = openViewer(pageFile(SIMPLE), "", new Map([["codeplan-theme", stored]]));
      // Applied by the script before <body>, before the viewer runs.
      expect(v.headScriptBeforeBody).toBe(true);
      expect(v.themeBeforeViewer).toBe(stored);
      expect(v.theme()).toMatchObject({ attr: stored, text: stored });
    }
    expect(openViewer(pageFile(SIMPLE), "", new Map([["codeplan-theme", "blue"]])).themeBeforeViewer).toBe(null);
    const blue = new Map([["codeplan-theme", "blue"]]);
    const b = openViewer(pageFile(SIMPLE), "", blue);
    expect(b.theme()).toMatchObject({ attr: null, text: "auto" });
    expect(blue.get("codeplan-theme")).toBe("blue");
    b.theme().button.dispatch("click");
    expect(blue.get("codeplan-theme")).toBe("light");
    const auto = new Map([["codeplan-theme", "auto"]]);
    const a = openViewer(pageFile(SIMPLE), "", auto);
    expect(auto.get("codeplan-theme")).toBe("auto");
    for (let i = 0; i < 3; i++) a.theme().button.dispatch("click");
    expect(a.theme()).toMatchObject({ attr: null, text: "auto" });
    expect(auto.has("codeplan-theme")).toBe(false);
  });

  test("a storage that throws: the page opens in auto and the button still works", () => {
    const v = openViewer(pageFile(SIMPLE), "", "throws");
    expect(v.theme()).toMatchObject({ attr: null, text: "auto" });
    for (const [text, attr] of [["light", "light"], ["dark", "dark"], ["auto", null]] as const) {
      v.theme().button.dispatch("click");
      expect(v.theme()).toMatchObject({ text, attr });
    }
  });

  test("the walk-through stays as it is across theme changes; keys work with focus on the theme button", () => {
    const v = openViewer(pageFile(WALK), "#scenario=buy&step=2");
    const at = () => v.state();
    const before = at();
    expect(before).toMatchObject({ step: "2/5 Pay: Cart에서 값을 받아 Ledger에 적는다", rings: ["step pay"], hash: "#scenario=buy&step=2" });
    for (let i = 0; i < 3; i++) {
      v.theme().button.dispatch("click");
      expect(at()).toEqual(before);
    }
    v.theme().button.focus();
    v.press("ArrowRight");
    expect(v.state()).toMatchObject({ step: "3/5 Pay: 영수증을 만든다", rings: ["step pay"], hash: "#scenario=buy&step=3" });
    expect(v.doc.activeElement).toBe(v.theme().button);
    v.press("ArrowLeft");
    expect(v.state()).toMatchObject({ step: "2/5 Pay: Cart에서 값을 받아 Ledger에 적는다", rings: ["step pay"], hash: "#scenario=buy&step=2" });
    v.press("Escape");
    expect(v.state()).toMatchObject({ step: "", hash: "" });
  });

  test("pages without scenarios or parts still have one theme button, beside the name of the plan", () => {
    for (const plan of [SIMPLE, { format: 1, name: "empty", about: "", parts: [] }]) {
      const v = openViewer(pageFile(plan));
      expect(v.all("[data-scenario]")).toEqual([]);
      expect(v.all('[data-role="theme"]')).toHaveLength(1);
      expect(v.theme().button.closest(".top")!.querySelector("h1")!.textContent).toBe(plan.name);
      v.theme().button.dispatch("click");
      expect(v.theme().text).toBe("light");
    }
  });
});
