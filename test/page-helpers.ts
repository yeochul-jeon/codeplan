import {
  cpSync,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  utimesSync,
  lutimesSync,
} from "node:fs";
import { hostname } from "node:os";
import { basename, join } from "node:path";
import { expect } from "vitest";
import { check, run } from "../src/cli.js";
import { tempDir } from "./helpers.js";
import { openViewer } from "./viewer-dom.js";

export const MARK = "<!doctype html><!-- codeplan page -->";
const OPEN = '<script type="application/json" id="codeplan-data">';

export interface Block {
  format: number;
  plan: {
    name?: unknown;
    parts: { id: string; name: string; zone?: string; planned?: unknown; uses?: { to: string }[] }[];
    externals?: { id: string; name: string }[];
    scenarios?: { id: string; steps: { at: string }[] }[];
  } & Record<string, unknown>;
  measure: { parts: { id: string; files: number; lines: number }[]; files: number; lines: number };
  orphans: string[];
  unwatched: number;
  tasks: { id: string; number: number | null; colour: number | null; marks: string[]; missing: string[] }[];
  parts: { id: string; state: "now" | "next" | "done" | "outside" }[];
  zones: { name: string; lines: number; parts: string[] }[];
}

export function readBlock(page: string): { block: Block; raw: string } {
  const at = page.indexOf(OPEN);
  const start = at + OPEN.length;
  const raw = page.slice(start, page.indexOf("</script>", start));
  return { block: JSON.parse(raw) as Block, raw };
}

const keysOf = (o: object) => Object.keys(o);

// What every written page must be.
export function expectPage(repo: string, pagePath: string): Block {
  const page = readFileSync(join(repo, pagePath), "utf8");
  expect(page.startsWith(MARK)).toBe(true);
  expect(page.includes("\r")).toBe(false);
  expect(page.split(OPEN).length - 1).toBe(1);
  const { block, raw } = readBlock(page);
  expect(raw).not.toMatch(/[<>&\u2028\u2029]/);
  for (const m of raw.matchAll(/\\u([0-9a-fA-F]{4})/g)) {
    if (["003c", "003e", "0026", "2028", "2029"].includes(m[1]!.toLowerCase())) expect(m[1]).toBe(m[1]!.toLowerCase());
  }
  expect(keysOf(block)).toEqual(["format", "plan", "measure", "orphans", "unwatched", "tasks", "parts", "zones"]);
  expect(block.format).toBe(3);
  expect(keysOf(block.measure)).toEqual(["parts", "files", "lines"]);
  for (const p of block.measure.parts) expect(keysOf(p)).toEqual(["id", "files", "lines"]);

  const result = check(repo);
  if (result.kind !== "measured") throw new Error(result.message);
  const planText = readFileSync(join(repo, result.config.home, "plan.json"), "utf8");
  expect(JSON.stringify(block.plan)).toBe(JSON.stringify(JSON.parse(planText)));
  expect(block.measure.parts.map((p) => p.id)).toEqual(block.plan.parts.map((p) => p.id));
  expect(block.measure.parts).toEqual(result.measurement.parts);
  expect(block.measure.files).toBe(block.measure.parts.reduce((s, p) => s + p.files, 0));
  expect(block.measure.lines).toBe(block.measure.parts.reduce((s, p) => s + p.lines, 0));
  expect(block.orphans).toEqual(result.measurement.orphans);
  expect(block.unwatched).toBe(result.measurement.unwatched.length);
  // Each part once, in its zone, and each zone with the lines of its parts.
  const ids = block.plan.parts.map((p) => p.id);
  for (const t of block.tasks) expect(keysOf(t)).toEqual(["id", "number", "colour", "marks", "missing"]);
  expect(block.parts.map((p) => [keysOf(p), p.id])).toEqual(ids.map((id) => [["id", "state"], id]));
  expect(block.zones.flatMap((z) => z.parts).sort()).toEqual([...ids].sort());
  for (const z of block.zones) {
    expect(keysOf(z)).toEqual(["name", "lines", "parts"]);
    const inside = block.plan.parts.filter((p) => (p.zone ?? "") === z.name).map((p) => p.id);
    expect([...z.parts].sort(), z.name).toEqual(inside.sort());
    expect(z.lines, z.name).toBe(block.measure.parts.reduce((s, p) => s + (z.parts.includes(p.id) ? p.lines : 0), 0));
  }
  expect(block.zones.map((z) => z.lines)).toEqual(block.zones.map((z) => z.lines).sort((a, b) => b - a));
  // The page opens and has a button for each part; no other element of the
  // map can be used.
  const v = openViewer(join(repo, pagePath));
  expect(v.all("[data-part]").map((e) => e.getAttribute("data-part")).sort()).toEqual([...ids].sort());
  const map = v.one('[data-role="map"]').all();
  expect(map.filter((e) => e.listeners.size > 0 || e.hasAttribute("tabindex"))).toEqual([]);
  expect(map.filter((e) => e.name === "button")).toHaveLength(ids.length);

  const outside = page.replace(raw, "");
  for (const net of [/(?:src|href)\s*=\s*["']?\s*\/\//i, /url\(\s*["']?\/\//i, /@import/i, /<link[^>]*stylesheet/i, /fetch\(/, /XMLHttpRequest/]) {
    expect(outside).not.toMatch(net);
  }
  expect(page).not.toContain(repo);
  expect(page).not.toContain(basename(repo));
  if (hostname().length >= 4) expect(page).not.toContain(hostname());
  return block;
}

export interface PlaceState {
  kind: "absent" | "file" | "dir" | "link";
  bytes?: string;
  list?: string[];
  target?: string;
  mtime?: number;
  ino?: number;
}

export function placeState(path: string): PlaceState {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return { kind: "absent" };
  if (stat.isSymbolicLink()) return { kind: "link", target: readlinkSync(path), mtime: stat.mtimeMs, ino: stat.ino };
  if (stat.isDirectory()) return { kind: "dir", list: readdirSync(path).sort(), mtime: stat.mtimeMs, ino: stat.ino };
  return { kind: "file", bytes: readFileSync(path, "latin1"), mtime: stat.mtimeMs, ino: stat.ino };
}

// Sets the place's modification time into the past, so a write shows.
export function agePlace(path: string): void {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return;
  const past = new Date("2001-02-03T04:05:06Z");
  if (stat.isSymbolicLink()) lutimesSync(path, past, past);
  else utimesSync(path, past, past);
}

// The whole repository tree with bytes and modification times.
export function treeState(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string, prefix: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      const stat = lstatSync(full);
      const key = `${prefix}${name}`;
      if (stat.isSymbolicLink()) out[key] = `link ${readlinkSync(full)} ${stat.mtimeMs}`;
      else if (stat.isDirectory()) {
        out[key] = `dir ${stat.mtimeMs}`;
        walk(full, `${key}/`);
      } else out[key] = `file ${stat.mtimeMs} ${readFileSync(full, "latin1")}`;
    }
  };
  walk(root, "");
  return out;
}

// The page made from a copy of the tree, without the page, in a directory
// with another name and depth.
export function pageFromCopy(repo: string, pagePath: string): string {
  const copy = join(tempDir(), "deeper", "another-name");
  cpSync(repo, copy, { recursive: true, verbatimSymlinks: true });
  rmSync(join(copy, pagePath), { force: true, recursive: true });
  const out = run(["update"], copy);
  expect(out.code, out.stderr).toBe(0);
  expect(existsSync(join(copy, pagePath))).toBe(true);
  return readFileSync(join(copy, pagePath), "latin1");
}
