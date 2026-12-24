// The progress file, <home>/progress.json: its findings, and the status of a
// task counted from the items of its stages. The places start with
// "progress"; the order is that of plan.json's findings (see validate.ts).
import { arrayOf, diagnostic, fieldChecks, isObj, validId, type Diagnostic, type Obj, type Status } from "./validate.js";

const KNOWN = {
  progress: ["format", "source", "stages", "questions", "note"],
  stage: ["id", "name", "task", "start", "end", "items", "note"],
  item: ["id", "name", "status", "after", "waits", "note"],
  question: ["id", "text", "who", "by", "blocks", "note"],
};
const STATUSES = ["todo", "doing", "blocked", "done"];
const LOOP_IDS = 5;

export const progressPath = (home: string) => `${home}/progress.json`;

const isDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d$/.test(v)) return false;
  const time = Date.parse(v);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(v);
};

// taskIds: the tasks a stage can name; null when the plan file has no list
// of tasks, and then what `task` names is not looked up.
export function diagnoseProgress(raw: unknown, taskIds: Set<string> | null): Diagnostic[] {
  const out: Diagnostic[] = [];
  const emit = (code: string, at: string, message: string) => out.push(diagnostic(code, at, message));
  const bad = (at: string, message: string) => emit("progress-shape", at, message);
  const { missing, string, rest, id } = fieldChecks("progress-shape", "progress-repeated-id", emit);
  if (!isObj(raw)) {
    bad("progress", "the progress must be a JSON object");
    return out;
  }

  // The items that can be named, and what uses an id again, in the order of
  // the file: a stage, its items, the next stage, then the questions.
  const items = new Map<string, Obj>();
  const repeated = new Set<Obj>();
  const seen = new Set<string>();
  const take = (value: unknown): value is Obj & { id: string } => {
    if (!isObj(value) || !validId(value.id)) return false;
    if (seen.has(value.id)) repeated.add(value);
    seen.add(value.id);
    return !repeated.has(value);
  };
  // False when a list that can hold items is broken: ids are not looked up.
  let listed = Array.isArray(raw.stages);
  for (const stage of arrayOf(raw.stages)) {
    take(stage);
    if (!isObj(stage)) continue;
    if (!Array.isArray(stage.items)) listed = false;
    for (const item of arrayOf(stage.items)) if (take(item)) items.set(item.id, item);
  }
  for (const question of arrayOf(raw.questions)) take(question);

  const list = (obj: Obj, key: string, at: string, who: string, kind: string, check: (item: Obj, at: string, who: string) => void) => {
    if (!Array.isArray(obj[key])) return bad(at, `${who}\`${key}\` must be an array`);
    obj[key].forEach((item: unknown, i) => {
      const place = `${at}[${i}]`;
      if (isObj(item)) check(item, place, id(item, place, kind, repeated.has(item)));
      else bad(place, `${who}${kind === "item" ? "an" : "a"} ${kind} must be an object`);
    });
  };
  const date = (obj: Obj, key: string, at: string, who: string) => {
    if (key in obj && !isDate(obj[key])) bad(`${at}.${key}`, `${who}\`${key}\` must be a date written as YYYY-MM-DD`);
  };
  const itemIds = (obj: Obj, key: string, at: string, who: string) => {
    if (!(key in obj)) return;
    if (!Array.isArray(obj[key])) return bad(`${at}.${key}`, `${who}\`${key}\` must be an array of item ids`);
    const named = new Set<unknown>();
    obj[key].forEach((to: unknown, i) => {
      if (!validId(to)) bad(`${at}.${key}[${i}]`, `${who}an entry of \`${key}\` must be an id`);
      else if (listed && !repeated.has(obj) && !named.has(to) && !items.has(to)) {
        emit("progress-unknown-id", `${at}.${key}[${i}]`, `${who}"${to}" is not an item`);
      }
      named.add(to);
    });
  };

  if (raw.format !== 1) bad("progress.format", "`format` must be 1");
  string(raw, "source", "progress.source", "", false);
  const loop = loopIds(items);
  if (loop.length > 0) {
    const more = loop.length - LOOP_IDS;
    emit("progress-loop", "progress.stages", `no order of these items keeps every \`after\`: ${loop.slice(0, LOOP_IDS).join(", ")}${more > 0 ? ` and ${more} more` : ""}`);
  }
  if (!("stages" in raw)) missing("progress.stages", "", "stages");
  else {
    list(raw, "stages", "progress.stages", "", "stage", (stage, at, who) => {
      string(stage, "name", `${at}.name`, who, true);
      if ("task" in stage) {
        if (!validId(stage.task)) bad(`${at}.task`, `${who}\`task\` must be an id`);
        else if (taskIds && !repeated.has(stage) && !taskIds.has(stage.task)) {
          emit("progress-unknown-id", `${at}.task`, `${who}"${stage.task}" is not a task of the plan`);
        }
      }
      const together = (key: string, other: string) => {
        if (!(key in stage) && other in stage) bad(`${at}.${key}`, `${who}\`start\` and \`end\` go together`);
        date(stage, key, at, who);
      };
      together("start", "end");
      together("end", "start");
      if (isDate(stage.start) && isDate(stage.end) && stage.end < stage.start) bad(`${at}.end`, `${who}\`end\` is before \`start\``);
      if (!("items" in stage)) missing(`${at}.items`, who, "items");
      else {
        list(stage, "items", `${at}.items`, who, "item", (item, at, who) => {
          string(item, "name", `${at}.name`, who, true);
          if (!("status" in item)) missing(`${at}.status`, who, "status");
          else if (!STATUSES.includes(item.status as string)) bad(`${at}.status`, `${who}\`status\` must be todo, doing, blocked or done`);
          itemIds(item, "after", at, who);
          string(item, "waits", `${at}.waits`, who, false);
          rest(item, at, who, KNOWN.item);
        });
      }
      rest(stage, at, who, KNOWN.stage);
    });
  }
  if ("questions" in raw) {
    list(raw, "questions", "progress.questions", "", "question", (question, at, who) => {
      string(question, "text", `${at}.text`, who, true);
      string(question, "who", `${at}.who`, who, false);
      date(question, "by", at, who);
      itemIds(question, "blocks", at, who);
      rest(question, at, who, KNOWN.question);
    });
  }
  rest(raw, "progress", "", KNOWN.progress);
  return out;
}

// The items that are in no order that keeps every `after`: take away what has
// nothing before it, then what had only that before it, and see what is left.
function loopIds(items: Map<string, Obj>): string[] {
  const before = new Map([...items].map(([id, item]) => [id, new Set(arrayOf(item.after).filter((to) => items.has(to as string)) as string[])]));
  const next = new Map<string, string[]>();
  for (const [id, ids] of before) {
    for (const to of ids) {
      if (!next.has(to)) next.set(to, []);
      next.get(to)!.push(id);
    }
  }
  const free = [...before.keys()].filter((id) => before.get(id)!.size === 0);
  for (const id of free) {
    before.delete(id);
    for (const to of next.get(id) ?? []) {
      before.get(to)!.delete(id);
      if (before.get(to)!.size === 0) free.push(to);
    }
  }
  return [...before.keys()];
}

// The status of each task that stages with items name, from the items of all
// its stages together. The file has no error finding.
export function taskStates(raw: unknown): Map<string, Status> {
  const found = new Map<string, string[]>();
  for (const { task, items } of (raw as { stages: { task?: string; items: { status: string }[] }[] }).stages) {
    if (task === undefined || items.length === 0) continue;
    if (!found.has(task)) found.set(task, []);
    for (const item of items) found.get(task)!.push(item.status);
  }
  const stateOf = (list: string[]) =>
    list.every((s) => s === "done") ? "done" : list.some((s) => s === "done" || s === "doing") ? "doing" : "todo";
  return new Map([...found].map(([task, list]) => [task, stateOf(list)]));
}
