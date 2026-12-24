import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { run } from "../src/cli.js";
import { lines, makeRepo, type Tree } from "./helpers.js";
import { openViewer, type Viewer } from "./viewer-dom.js";

// The viewer code is run in node:vm against a stand-in document.
const K5: Tree = {
  "package.json": lines(1),
  "src/cart/add.ts": lines(3),
  "src/cart/total.ts": lines(2),
  "src/pay/charge.ts": lines(4),
  "src/pay/charge.test.ts": lines(1),
  "src/admin/panel.ts": lines(6),
};
const PAGE = "docs/codeplan/codeplan.html";

const WALK_PLAN = {
  format: 1,
  name: "mall",
  about: "",
  parts: [
    { id: "cart", name: "Cart", zone: "store", about: "", paths: ["src/cart/**"], uses: [{ to: "pay" }] },
    { id: "pay", name: "Pay", zone: "store", about: "", paths: ["src/pay/**"], uses: [{ to: "ledger" }] },
    { id: "admin", name: "Admin", about: "", paths: ["src/admin/**"] },
  ],
  externals: [{ id: "ledger", name: "Ledger", about: "" }],
  scenarios: [
    {
      id: "buy",
      name: "사기",
      steps: [
        { at: "cart", does: "장바구니를 연다" },
        { at: "pay", does: "{cart}에서 값을 받아 {ledger}에 적는다 {nope}" },
        { at: "pay", does: "영수증을 만든다" },
        { at: "cart", does: "돌아간다" },
        { at: "ledger", does: "기록을 남긴다" },
      ],
    },
    { id: "empty", name: "빈 것", steps: [] },
  ],
};

function pageFor(plan: unknown): string {
  const repo = makeRepo({ ...K5, "docs/codeplan/plan.json": JSON.stringify(plan) });
  const out = run(["update"], repo);
  expect(out.code, out.stderr).toBe(0);
  return join(repo, PAGE);
}

const closed = { step: "", active: [], rings: [], pressed: [], hash: "", disabled: null };
const BUY = '[data-scenario="buy"]';
const STEP2 = "2/5 Pay: Cart에서 값을 받아 Ledger에 적는다 {nope}";
// What the page shows of a step: its text, the ring and the numbers on the map.
const seen = (v: Viewer) => ({ ...v.state(), numbers: v.all(".card [data-at]").map((e) => `${e.closest("button")!.getAttribute("data-part")} ${e.textContent}${e.hasAttribute("aria-current") ? "*" : ""}`) });

describe("walking through a scenario", () => {
  const page = () => pageFor(WALK_PLAN);

  test("opening without a fragment shows nothing walked", () => {
    const v = openViewer(page());
    expect(v.state()).toMatchObject(closed);
    expect(v.texts("[data-scenario]")).toEqual(["사기", "빈 것"]);
    expect(v.texts("aside h3")).toEqual(["Structure", "2 scenarios"]);
    expect(v.all('[data-role="info"], [data-at], [data-role="prev"], [data-role="next"]')).toEqual([]);
  });

  test("steps forward and back with the button and the arrow keys; Esc ends", () => {
    const v = openViewer(page(), "#scenario=buy&step=1");
    const lit = { active: ["cart", "pay"], pressed: ["scenario buy"] };
    expect(seen(v)).toMatchObject({ ...lit, step: "1/5 Cart: 장바구니를 연다", rings: ["step cart"], hash: "#scenario=buy&step=1", numbers: ["cart 1*", "cart 4", "pay 2", "pay 3"] });
    for (const role of ["prev", "next"]) expect(v.one(`[data-role="${role}"]`).getAttribute("title")).toMatch(/arrow key/);
    v.click('[data-role="next"]');
    expect(seen(v)).toMatchObject({ ...lit, step: STEP2, rings: ["step pay"], hash: "#scenario=buy&step=2", history: 1, numbers: ["cart 1", "cart 4", "pay 2*", "pay 3"] });
    v.press("ArrowRight");
    expect(v.state()).toMatchObject({ step: "3/5 Pay: 영수증을 만든다", rings: ["step pay"], hash: "#scenario=buy&step=3" });
    v.press("ArrowRight");
    expect(v.state()).toMatchObject({ step: "4/5 Cart: 돌아간다", rings: ["step cart"], hash: "#scenario=buy&step=4" });
    v.press("ArrowRight");
    const last = { step: "5/5 Ledger: 기록을 남긴다", rings: [], hash: "#scenario=buy&step=5", disabled: [false, true] };
    expect(v.state()).toMatchObject(last);
    v.press("ArrowRight");
    expect(v.state()).toMatchObject({ ...last, history: 1 });
    v.press("ArrowLeft");
    expect(v.state()).toMatchObject({ step: "4/5 Cart: 돌아간다", rings: ["step cart"] });

    // The keys work wherever the focus is; the focus goes to the scenario.
    v.one('[data-task], [data-part="admin"]').focus();
    v.press("Escape");
    expect(v.state()).toMatchObject({ ...closed, history: 1 });
    expect(v.doc.activeElement).toBe(v.one(BUY));
  });

  test("back at the first step does nothing; the chosen scenario again ends the walk", () => {
    const v = openViewer(page(), "#scenario=buy&step=1");
    v.press("ArrowLeft");
    expect(v.state()).toMatchObject({ step: "1/5 Cart: 장바구니를 연다", rings: ["step cart"], hash: "#scenario=buy&step=1", disabled: [true, false] });
    v.click(BUY);
    expect(v.state()).toMatchObject(closed);
  });

  test("the button of a scenario opens the first step and keeps the focus", () => {
    const v = openViewer(page());
    v.click(BUY);
    expect(v.state()).toMatchObject({ step: "1/5 Cart: 장바구니를 연다", rings: ["step cart"], hash: "#scenario=buy&step=1", history: 1 });
    expect(v.doc.activeElement).toBe(v.one(BUY));
    const w = openViewer(page());
    w.click('[data-scenario="empty"]');
    expect(w.state()).toMatchObject({ step: "", active: [], rings: [], hash: "#scenario=empty", pressed: ["scenario empty"], disabled: null, history: 1 });
    expect(w.one('[data-role="info"]').textContent).toBe("빈 것 Close This scenario has no steps");
  });

  test.each([
    ["#scenario=buy", "1/5 Cart: 장바구니를 연다"],
    ["#scenario=buy&step=5", "5/5 Ledger: 기록을 남긴다"],
    ["#scenario=buy&step=9", "1/5 Cart: 장바구니를 연다"],
    ["#scenario=buy&step=0", "1/5 Cart: 장바구니를 연다"],
    ["#scenario=buy&step=abc", "1/5 Cart: 장바구니를 연다"],
    ["#scenario=buy&step=2.5", "1/5 Cart: 장바구니를 연다"],
    ["#scenario=buy&step=-2", "1/5 Cart: 장바구니를 연다"],
    ["#scenario=buy&step=02", STEP2],
  ] as [string, string][])("the fragment %s", (hash, step) => {
    const v = openViewer(page(), hash);
    // Opening moves no focus and leaves the fragment as it was written.
    expect(v.state()).toMatchObject({ step, pressed: ["scenario buy"], hash });
    expect(v.doc.activeElement).toBe(v.doc.body);
  });

  test("an unknown scenario id opens nothing; a scenario without steps says so", () => {
    // An unknown id is ignored: nothing opens and the fragment is left as it is.
    expect(openViewer(page(), "#scenario=nope&step=2").state()).toMatchObject({ ...closed, hash: "#scenario=nope&step=2" });
    const v = openViewer(page(), "#scenario=empty&step=2");
    expect(v.state()).toMatchObject({ active: [], pressed: ["scenario empty"], step: "", disabled: null });
    expect(v.one('[data-role="info"]').textContent).toContain("This scenario has no steps");
  });

  test("the frame has nothing that moves on its own", () => {
    const html = readFileSync(page(), "utf8");
    const outside = html.slice(0, html.indexOf('id="codeplan-data"')) + html.slice(html.indexOf("</script>"));
    expect(outside).not.toMatch(/@keyframes|animation|transition|<animate|requestAnimationFrame|setInterval|stroke-dashoffset|scroll-behavior|smooth/);
    expect(outside.match(/setTimeout/g)).toHaveLength(1);
    expect(outside.match(/scrollIntoView/g)).toHaveLength(1);
  });

  test("plan text stays text", () => {
    const evil = '<img src=x onerror="window.__pwn=1">';
    const v = openViewer(
      pageFor({
        format: 1,
        name: "<b>Shop</b>",
        about: evil,
        parts: [
          { id: "cart", name: "<i>Cart</i>", zone: "</script><b>z</b>", about: `<b>굵게</b> ${evil}`, paths: ["src/cart/**"] },
          { id: "pay", name: "Pay", about: "", paths: ["src/pay/**"], uses: [{ to: "cart" }] },
          { id: "admin", name: "Admin", about: "", paths: ["src/admin/**"] },
        ],
        scenarios: [
          { id: "s", name: "<i>s</i>", steps: [{ at: "cart", does: `<b>굵게</b> ${evil}` }, { at: "cart", does: "&amp; 그대로 </script>" }] },
        ],
        tasks: [{ id: "t", name: `<u>t</u> ${evil}`, status: "doing", parts: ["cart"] }],
      }),
      "#scenario=s&step=1",
    );
    expect(v.state().step).toBe(`1/2 <i>Cart</i>: <b>굵게</b> ${evil}`);
    v.press("ArrowRight");
    expect(v.state().step).toBe("2/2 <i>Cart</i>: &amp; 그대로 </script>");
    expect(v.doc.title).toBe("<b>Shop</b>");
    expect([v.texts("h1"), v.texts(".goal"), v.texts(".zone-name span"), v.texts("[data-scenario]"), v.all(".row").map((e) => e.getAttribute("aria-label"))]).toEqual([["<b>Shop</b>"], [evil], ["</script><b>z</b>"], ["<i>s</i>"], [`Task 1, doing: <u>t</u> ${evil}. <i>Cart</i>`]]);
    v.click('[data-part="cart"]');
    expect(v.one('[data-role="info"]').textContent).toContain(`<b>굵게</b> ${evil}`);
    const made = v.app.all().map((e) => e.name);
    for (const name of ["img", "u", "script"]) expect(made).not.toContain(name);
    expect(v.all("b").flatMap((e) => e.children.map((c) => c.name)).filter((n) => n !== "#text" && n !== "span")).toEqual([]);
  });
});

describe("walking through: more cases", () => {
  const plan = (parts: unknown[], externals: unknown[], scenarios: unknown[]) => ({ format: 1, name: "mall", about: "", parts, externals, scenarios });
  const cart = (extra: object = {}) => ({ id: "cart", name: "Cart", zone: "store", about: "", paths: ["src/cart/**"], ...extra });
  const pay = (extra: object = {}) => ({ id: "pay", name: "Pay", zone: "store", about: "", paths: ["src/pay/**"], ...extra });
  const admin = { id: "admin", name: "Admin", about: "", paths: ["src/admin/**"] };

  test("the list of the steps goes to a step, and Close ends the walk", () => {
    const v = openViewer(pageFor(WALK_PLAN), "#scenario=buy&step=2");
    expect(v.all(".info [data-at]").map((e) => [e.getAttribute("data-at"), e.children[1]!.textContent, e.getAttribute("aria-current")])).toEqual([
      ["1", "Cart", null], ["2", "Pay", "step"], ["3", "Pay", null], ["4", "Cart", null], ["5", "Ledger outside the repository", null],
    ]);
    v.click('.info [data-at="4"]');
    expect(v.state()).toMatchObject({ step: "4/5 Cart: 돌아간다", hash: "#scenario=buy&step=4" });
    expect(v.doc.activeElement).toBe(v.one('.info [data-at="4"]'));
    v.click('[data-role="close"]');
    expect(v.state()).toMatchObject({ ...closed, history: 1 });
    expect(v.doc.activeElement).toBe(v.one(BUY));
  });

  test("empty names show ids", () => {
    const page = pageFor(plan([cart({ name: "", uses: [{ to: "ledger" }] }), pay(), admin], [{ id: "ledger", name: "", about: "" }], [
      { id: "trip", name: "", steps: [{ at: "cart", does: "{ledger}에 적는다" }, { at: "ledger", does: "{cart}에서 받는다" }] },
    ]));
    const first = openViewer(page);
    expect(first.state()).toMatchObject(closed);
    expect(first.texts("[data-scenario]")).toEqual(["trip"]);
    expect(first.card("cart").querySelector(".name")!.textContent).toBe("cart");
    const v = openViewer(page, "#scenario=trip&step=1");
    expect(v.state()).toMatchObject({ step: "1/2 cart: ledger에 적는다", rings: ["step cart"] });
    v.press("ArrowRight");
    expect(v.state()).toMatchObject({ step: "2/2 ledger: cart에서 받는다", rings: [] });
  });

  test("a step at an external has no ring and says that it is outside the repository", () => {
    const page = pageFor(plan([cart(), pay(), admin], [{ id: "ledger", name: "Ledger", about: "" }], [
      { id: "back", name: "되돌림", steps: [{ at: "ledger", does: "알린다" }, { at: "admin", does: "본다" }] },
    ]));
    const v = openViewer(page, "#scenario=back&step=1");
    expect(v.state()).toMatchObject({ step: "1/2 Ledger: 알린다", active: ["admin"], rings: [] });
    expect(v.texts(".info > p")).toEqual(["1/2 Ledger: 알린다", "outside the repository"]);
    v.press("ArrowRight");
    expect(v.state()).toMatchObject({ step: "2/2 Admin: 본다", active: ["admin"], rings: ["step admin"] });
    expect(v.texts(".info > p")).toEqual(["2/2 Admin: 본다"]);
  });

  test.each([
    ["1", "1/5 Cart: 장바구니를 연다", [true, false]],
    ["3", "3/5 Pay: 영수증을 만든다", [false, false]],
    ["5", "5/5 Ledger: 기록을 남긴다", [false, true]],
  ] as [string, string, [boolean, boolean]][])("buttons at step %s", (k, step, disabled) => {
    expect(openViewer(pageFor(WALK_PLAN), `#scenario=buy&step=${k}`).state()).toMatchObject({ step, disabled });
  });

  test("a button that can no longer be used gives the focus to the other", () => {
    const v = openViewer(pageFor(WALK_PLAN), "#scenario=buy&step=4");
    v.click('[data-role="next"]');
    expect(v.doc.activeElement).toBe(v.one('[data-role="prev"]'));
    for (let k = 4; k > 1; k--) {
      v.click('[data-role="prev"]');
      expect(v.doc.activeElement).toBe(v.one('[data-role="prev"]'));
    }
    v.click('[data-role="prev"]');
    expect(v.state().step).toMatch(/^1\/5 /);
    expect(v.doc.activeElement).toBe(v.one('[data-role="next"]'));
  });
});

describe("walking through: keys with modifiers, fragment changes", () => {
  test("arrow keys and Esc with Alt, Ctrl or Meta are left to the browser", () => {
    const v = openViewer(pageFor(WALK_PLAN), "#scenario=buy&step=2");
    for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      v.press("ArrowRight", mod);
      v.press("ArrowLeft", mod);
      v.press("Escape", mod);
      expect(v.state()).toMatchObject({ step: STEP2, hash: "#scenario=buy&step=2" });
    }
  });

  test("a fragment that changes after opening opens again; no fragment ends; an unknown id is ignored", () => {
    const v = openViewer(pageFor(WALK_PLAN));
    v.navigate("#scenario=buy&step=4");
    expect(v.state()).toMatchObject({ step: "4/5 Cart: 돌아간다", rings: ["step cart"], pressed: ["scenario buy"], history: 1 });
    // Opened from the fragment: the fragment is left as written.
    v.navigate("#scenario=buy&step=02");
    expect(v.state()).toMatchObject({ step: STEP2, hash: "#scenario=buy&step=02" });
    expect(openViewer(pageFor(WALK_PLAN), "#scenario=buy&step=9").state()).toMatchObject({ step: "1/5 Cart: 장바구니를 연다", hash: "#scenario=buy&step=9" });
    v.navigate("#scenario=buy&step=4");
    v.navigate("#scenario=nope&step=1");
    expect(v.state()).toMatchObject({ step: "4/5 Cart: 돌아간다", pressed: ["scenario buy"] });
    v.navigate("#scenario=empty");
    expect(v.state()).toMatchObject({ active: [], pressed: ["scenario empty"], hash: "#scenario=empty" });
    v.navigate("");
    expect(v.state()).toMatchObject({ ...closed, history: 1 });
  });
});
