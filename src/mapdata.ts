// What the map shows of a plan and does not depend on the window: the number,
// the colour and the parts of each task, the state of each part, and the
// order of the zones. It comes from the plan file and the measurement alone.
import { byCodeUnit, type Measurement } from "./measure.js";
import type { PlanTask } from "./validate.js";

export interface MapTask {
  id: string;
  // The open tasks count from 1: the doing ones in plan order, then the todo
  // ones. Null for a done task.
  number: number | null;
  // 1 to 4; null for a task with no part.
  colour: number | null;
  marks: string[];
  missing: string[];
}

export interface MapData {
  tasks: MapTask[];
  parts: { id: string; state: "now" | "next" | "done" | "outside" }[];
  // The largest first. The parts without a zone are one group with the name "".
  zones: { name: string; lines: number; parts: string[] }[];
}

// parts: the parts of the plan, in plan order. ownersIfMade: the parts that
// would own a file made at a path, null when it would not be watched.
export function mapData(
  parts: { id: string; zone?: string }[],
  m: Measurement,
  tasks: PlanTask[],
  ownersIfMade: (path: string) => string[] | null,
): MapData {
  const lines = new Map(m.parts.map((p) => [p.id, p.lines]));
  const marks = tasks.map((task) => {
    const marked = new Set<string | null | undefined>(task.parts);
    for (const path of task.makes) {
      if (!task.missing.includes(path)) marked.add(m.owners.get(path));
      else {
        // Two parts would own it equally: it gives no part.
        const owners = ownersIfMade(path) ?? [];
        if (owners.length === 1) marked.add(owners[0]);
      }
    }
    return parts.map((p) => p.id).filter((id) => marked.has(id));
  });

  const open = ["doing", "todo"].flatMap((status) => tasks.filter((t) => t.status === status));
  const colours = coloursOf(marks);
  const has = (id: string, status: string) => tasks.some((t, i) => t.status === status && marks[i]!.includes(id));

  const zones = new Map<string, string[]>();
  for (const p of parts) zones.set(p.zone ?? "", [...(zones.get(p.zone ?? "") ?? []), p.id]);

  return {
    tasks: tasks.map((task, i) => ({
      id: task.id,
      number: open.includes(task) ? open.indexOf(task) + 1 : null,
      colour: colours[i]!,
      marks: marks[i]!,
      missing: task.missing,
    })),
    parts: parts.map(({ id }) => ({
      id,
      state: has(id, "doing") ? "now" : has(id, "todo") ? "next" : has(id, "done") ? "done" : "outside",
    })),
    // The sort is stable: equal zones stay in the order they first come.
    zones: [...zones]
      .map(([name, ids]) => ({
        name,
        lines: ids.reduce((s, id) => s + lines.get(id)!, 0),
        parts: ids.sort((a, b) => lines.get(b)! - lines.get(a)! || byCodeUnit(a, b)),
      }))
      .sort((a, b) => b.lines - a.lines),
  };
}

// A colour for each task, in plan order, from the parts alone: the colour
// that the earlier tasks on the same parts used longest ago or not at all,
// then the one used by the fewest tasks, then the lowest. So the status of a
// task changes no colour.
function coloursOf(marks: string[][]): (number | null)[] {
  const used = [0, 0, 0, 0];
  const colours: (number | null)[] = [];
  for (const ids of marks) {
    if (ids.length === 0) {
      colours.push(null);
      continue;
    }
    const last = [-1, -1, -1, -1];
    colours.forEach((c, i) => {
      if (c !== null && marks[i]!.some((id) => ids.includes(id))) last[c - 1] = i;
    });
    const c = [0, 1, 2, 3].sort((a, b) => last[a]! - last[b]! || used[a]! - used[b]! || a - b)[0]!;
    used[c]!++;
    colours.push(c + 1);
  }
  return colours;
}
