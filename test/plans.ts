// Pages made from data alone, without a repository: for many made-up plans
// and for exact counts.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { mapData } from "../src/mapdata.js";
import type { Measurement } from "../src/measure.js";
import { pageHtml } from "../src/page.js";
import type { PlanTask } from "../src/validate.js";
import { tempDir } from "./helpers.js";

export interface Link {
  name: string;
  url: string;
}
export interface MadePart {
  id: string;
  name: string;
  zone?: string;
  about?: string;
  planned?: boolean;
  lines: number;
  files: number;
  uses?: string[];
  links?: Link[];
}
export interface MadeTask {
  id: string;
  name: string;
  status: "todo" | "doing" | "done";
  parts: string[];
  // The files the task makes; those in missing are not there.
  makes?: string[];
  missing?: string[];
  links?: Link[];
}
export interface Made {
  name?: string;
  about?: string;
  goal?: string;
  parts: MadePart[];
  tasks?: MadeTask[];
  externals?: { id: string; name: string }[];
  scenarios?: { id: string; name: string; steps: { at: string; does: string }[] }[];
  links?: Link[];
  orphans?: number;
  unwatched?: number;
  // The value of a progress file. The statuses in tasks are not counted from it.
  progress?: unknown;
}

export function pageOfData(made: Made): string {
  const tasks = made.tasks ?? [];
  const m = { parts: made.parts.map(({ id, files, lines }) => ({ id, files, lines })), owners: new Map() } as unknown as Measurement;
  const sum = (k: "files" | "lines") => made.parts.reduce((s, p) => s + p[k], 0);
  const plan = {
    format: 1,
    name: made.name ?? "made up",
    about: made.about ?? "",
    ...(made.goal !== undefined && { goal: made.goal }),
    parts: made.parts.map(({ lines: _, files: __, uses, ...p }) => ({ about: "", ...p, paths: [`src/${p.id}/**`], uses: (uses ?? []).map((to) => ({ to })) })),
    externals: made.externals ?? [],
    scenarios: made.scenarios ?? [],
    tasks: tasks.map(({ missing: _, ...t }) => t),
    ...(made.links !== undefined && { links: made.links }),
  };
  const read = tasks.map((t) => ({ id: t.id, status: t.status, parts: t.parts, makes: t.makes ?? [], missing: t.missing ?? [] })) as unknown as PlanTask[];
  const file = join(tempDir(), "page.html");
  writeFileSync(file, pageHtml({
    format: 3,
    plan,
    measure: { parts: m.parts, files: sum("files"), lines: sum("lines") },
    orphans: Array.from({ length: made.orphans ?? 0 }, (_, i) => `src/o${i}.ts`),
    unwatched: made.unwatched ?? 0,
    ...mapData(plan.parts, m, read, () => null),
    ...(made.progress !== undefined && { progress: made.progress }),
  }));
  return file;
}

export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const WORDS = ["order", "pay", "stock", "gateway", "report", "주문", "정산", "configuration", "a", "x-ray", "user profile", "src/api"];
const ZONES = ["web", "", "core services", "배치 작업", "infra", "a zone with a rather long name", "data", "tools"];

// Every sixth plan has no tasks.
export function madeUpPlan(seed: number): Made {
  const r = random(seed);
  const below = (n: number) => Math.floor(r() * n);
  const words = (most: number) => Array.from({ length: 1 + below(most) }, () => WORDS[below(WORDS.length)]).join(r() < 0.5 ? " " : "-");
  const zones = ZONES.slice(0, 1 + below(ZONES.length));
  const ids = Array.from({ length: 1 + below(seed % 5 === 0 ? 50 : 25) }, (_, i) => `p${i}`);
  const externals = Array.from({ length: below(4) }, (_, i) => ({ id: `x${i}`, name: words(3) }));
  const places = [...ids, ...externals.map((x) => x.id)];
  const some = (list: string[], most: number) => [...new Set(Array.from({ length: below(most + 1) }, () => list[below(list.length)]!))];
  return {
    name: words(3),
    about: "One sentence. Another one about {p0}.",
    parts: ids.map((id) => ({
      id,
      name: r() < 0.04 ? "x".repeat(20 + below(26)) : words(4),
      zone: zones[below(zones.length)],
      about: Array.from({ length: below(4) }, () => `Keeps the ${words(4)} of {p0}.`).join(" "),
      planned: r() < 0.1,
      lines: r() < 0.3 ? below(100) : Math.floor(100 * 4 ** (r() * 4)),
      files: below(300),
      uses: some(places, 6),
    })),
    externals,
    scenarios: Array.from({ length: below(3) }, (_, i) => ({ id: `s${i}`, name: words(3), steps: Array.from({ length: below(7) }, () => ({ at: places[below(places.length)]!, does: words(5) })) })),
    tasks: seed % 6 === 0 ? [] : Array.from({ length: 1 + below(14) }, (_, i) => ({
      id: `t${i}`,
      name: words(6),
      status: (["doing", "todo", "done"] as const)[below(3)]!,
      parts: some(ids, 4),
    })),
    orphans: below(3),
    unwatched: below(3),
  };
}
