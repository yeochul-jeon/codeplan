// Command line: `check`, `update`, `draft`, `summary`, `snapshot`, `report`,
// `history`, `stamps` and `help`.
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { SettingsError, readConfig, type Config } from "./config.js";
import { DraftError, draft } from "./draft.js";
import { historyHtml, readRecords } from "./history.js";
import { importFacts } from "./imports.js";
import { jsFacts } from "./jsimports.js";
import { lineTotal } from "./lines.js";
import { isPlainFile, measure, ownersIfMade, unownedTest, type Measurement } from "./measure.js";
import { planPath, readPlanFile, type PlanFile, type PlanPart } from "./plan.js";
import { readSnapshot, reportText, snapshotText, takeSnapshot, type PageState, type Snapshot } from "./report.js";
import { mapData } from "./mapdata.js";
import { PAGE_MARK, pageHtml } from "./page.js";
import { diagnoseProgress, progressPath, taskStates } from "./progress.js";
import { cachedLines, judge } from "./stamp.js";
import { mermaidText, summaryText } from "./summary.js";
import { diagnosePlan, diagnostic, evidenceItems, isObj, planTasks, preparePlan, type Diagnostic, type EvidenceItem, type PlanTask, type Status } from "./validate.js";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export type CheckResult =
  | { kind: "error"; message: string }
  | {
      kind: "measured";
      config: Config;
      // The plan file's JSON value, or null when there is no plan file.
      plan: unknown;
      // The parts that were measured, in plan order.
      measured: PlanPart[];
      measurement: Measurement;
      diagnostics: Diagnostic[];
      // The tasks of the plan, with which of their files are there.
      tasks: PlanTask[];
      // Parts left out of measurement; when any, orphans are not listed.
      excluded: number;
      // The JS and TS files read and the import paths not resolved, or null
      // when JS and TS imports are not judged.
      jsImports: { files: number; notResolved: number } | null;
      // The evidence entries with a stamp, in plan order.
      stamped: EvidenceItem[];
      // The page as update would write it now, or null when update would
      // not write (no plan, an error diagnostic, a contested file).
      page: { path: string; bytes: Buffer | null; current: boolean; state: PageState };
    };

const USAGE = `Usage: node codeplan.mjs <command> [--repo <dir>] [options]
       node codeplan.mjs history <records-dir>

Commands:
  check   Measure the repository against its plan and report files no part
          owns, files two parts own equally, code outside the watch set,
          problems in the plan, and a viewer page that update would change.
          Writes nothing.
  update  Write the viewer page (codeplan.html under home by default) from
          the plan and the code.
  draft   Read the repository and print a first plan.json and codeplan.json
          as one JSON document on standard output. Writes nothing.
  summary Print the plan as Markdown on standard output: the parts with
          their counts, uses, externals, scenarios, tasks and a mermaid
          diagram.
          Writes nothing and does not read the viewer page.
  snapshot Print what check finds as JSON on standard output: the config
          used, each part's counts, which pattern owns each file, the
          problem lists and the findings. Writes nothing.
  report  Print the state of the plan as Markdown for a pull request. With
          --base, also what changed since that snapshot. Writes nothing and
          always exits with 0 when it printed; check is what fails CI.
  history Print the records in a directory as one HTML file on standard
          output: a table of the parts that changed from each record to
          the next. A record is a file that holds what snapshot printed.
          Takes the directory and no option, and reads no repository.
          Writes nothing.
  stamps  Print each evidence entry as one JSON line with its state, a
          line and that line's stamp. Writes nothing.
  help    Show this text.

When progress.json is beside plan.json, the status of a task is counted from
the items of its stages. An error in it stops what an error in the plan
stops; draft, history and stamps do not read it.

Options:
  --repo <dir>        Repository to read (default: the current directory).

Check options:
  --no-page           Do not compare the page. The page place is not read.

Summary options:
  --mermaid           Print only the mermaid diagram.

Report options:
  --base <file>       A snapshot of the tree to compare with, made by the
                      snapshot command.

Draft options:
  --max-parts <n>     Most parts to propose (default 16).
  --parts-by-name <n> Also make a part from the first word of file names
                      in layer directories, when n or more files start
                      with that word.
  --language <name>   Language rules to use: js or java. Repeat for both.
  --root <dir>        Source root to use instead of the language rules.
                      Repeat for more than one.

Exit codes for check: 0 no problems, 1 problems or warnings,
2 an error in the plan, the config or plan file cannot be read, or the page
place holds something that is not a codeplan page.
Exit codes for update: 0 written, already current, or no plan file;
1 contested files (nothing written); 2 as for check.
Exit codes for draft: 0 printed, 2 an option, the config or the repository
cannot be used.
Exit codes for summary: 0 printed (warnings, orphans, contested and
unwatched files do not change it); 2 an error in the plan, no plan file, or
the config or plan file cannot be read.
Exit codes for snapshot and report: 0 printed; 2 the config cannot be used,
the plan file is not JSON, or the --base file cannot be used.
Exit codes for history: 0 printed (skipped files do not change it); 2 not
one directory given, an option given, the directory cannot be read, or no
file in it is a snapshot.
Exit codes for stamps: 0 printed; 2 as for snapshot, or no plan file.
Exit code 3 for any command: an unexpected error, in one line. Set
CODEPLAN_STACK to print its stack too.
`;

const LIST_LIMIT = 30;

// The commands and options the command line takes.
export const COMMANDS = ["check", "update", "draft", "summary", "snapshot", "report", "history", "stamps", "help"];
export const OPTIONS = ["--repo", "--no-page", "--max-parts", "--parts-by-name", "--language", "--root", "--mermaid", "--base"];

// What is at the page place: nothing, a codeplan page, or something else.
function pagePlace(repo: string, page: string): { kind: "absent" } | { kind: "page"; bytes: Buffer } | { kind: "other"; what: string } {
  // The directories on the way must be real directories (or not exist yet):
  // the page is never written through a symbolic link.
  const segments = page.split("/");
  for (let i = 1; i < segments.length; i++) {
    const dir = lstatSync(join(repo, ...segments.slice(0, i)), { throwIfNoEntry: false });
    if (dir === undefined) break;
    if (dir.isSymbolicLink()) return { kind: "other", what: "a path through a symbolic link" };
    if (!dir.isDirectory()) return { kind: "other", what: "a path that passes through a file" };
  }
  const stat = lstatSync(join(repo, page), { throwIfNoEntry: false });
  if (stat === undefined) return { kind: "absent" };
  if (stat.isSymbolicLink()) return { kind: "other", what: "a symbolic link" };
  if (!stat.isFile()) return { kind: "other", what: stat.isDirectory() ? "a directory" : "not a regular file" };
  const bytes = readFileSync(join(repo, page));
  if (!bytes.subarray(0, PAGE_MARK.length).equals(Buffer.from(PAGE_MARK))) {
    return { kind: "other", what: "a file that does not start with the codeplan page mark" };
  }
  return { kind: "page", bytes };
}

// `page` says what to do about the page place: "compare" (check and update;
// something that is not a codeplan page there is an error), "skip" (summary
// and check --no-page:
// the place is not read) or "note" (snapshot and report: something else
// there is noted as a foreign page).
export function check(repo: string, page: "compare" | "skip" | "note" = "compare"): CheckResult {
  const read = readInputs(repo);
  if (typeof read === "string") return { kind: "error", message: read };
  const { config, file } = read;
  const place = page === "skip" ? { kind: "absent" as const } : pagePlace(repo, config.page);
  if (place.kind === "other" && page === "compare") {
    return {
      kind: "error",
      message:
        `${config.page} is ${place.what}, not a codeplan page; it was left as it is. ` +
        "Move it away, or set page in codeplan.json to another file under home",
    };
  }
  const notCompared = {
    path: config.page,
    bytes: null,
    current: false,
    state: place.kind === "other" ? ("foreign" as const) : ("not-checked" as const),
  };
  if (file.kind === "missing") {
    const plan = planPath(config.home);
    const measurement = measure(repo, config, []);
    const diagnostics = [diagnostic("no-plan", "plan", `${plan} not found, so every watched file is an orphan`)];
    // No part owns a file, so no JS or TS file is read.
    const jsImports = config.languages.includes("js") ? { files: 0, notResolved: 0 } : null;
    return { kind: "measured", config, plan: null, measured: [], measurement, diagnostics, tasks: [], excluded: 0, jsImports, stamped: [], page: notCompared };
  }
  const progressFile = readPlanFile(repo, progressPath(config.home));
  if (progressFile.kind === "not-json") return { kind: "error", message: progressFile.message };
  const prepared = preparePlan(file.value);
  const measurement = measure(repo, config, prepared.parts);
  const isFile = (path: string) => isPlainFile(repo, path);
  // The progress file is checked first: the statuses are counted from it, and
  // the findings on the tasks go by them.
  const progress = progressFile.kind === "json" ? progressFile.value : undefined;
  const listed = isObj(file.value) && (!("tasks" in file.value) || Array.isArray(file.value.tasks));
  const inProgress = progress === undefined ? [] : diagnoseProgress(progress, listed ? new Set(planTasks(prepared, isFile).map((t) => t.id)) : null);
  const broken = inProgress.some((d) => d.severity === "error");
  const states: Map<string, Status> = progress === undefined || broken ? new Map() : taskStates(progress);
  const tasks = planTasks(prepared, isFile, states);
  // The line counts of evidence files that are not measured, each read once.
  const otherLines = new Map<string, number | null>();
  // A file of stamped evidence: one read for its count and lines.
  const stampedItems = evidenceItems(prepared).filter((item) => item.form?.stamp);
  const stamped = new Set(stampedItems.map((item) => item.form!.path));
  const stampLines = cachedLines(repo);
  const judged = prepared.excluded === 0 && measurement.contested.length === 0;
  const js = judged && config.languages.includes("js") ? jsFacts(repo, measurement.owners, measurement.js, isFile) : null;
  const diagnostics = diagnosePlan(prepared, {
    repo,
    isFile,
    unowned: unownedTest(config, prepared.parts),
    files: new Map(measurement.parts.map((p) => [p.id, p.files])),
    owners: measurement.owners,
    stampLines,
    lineCount: (path) => {
      if (stamped.has(path)) return stampLines(path)?.stamps.length ?? null;
      // A measured file was read when it was measured.
      const measuredLines = measurement.lines.get(path);
      if (measuredLines !== undefined) return measuredLines;
      if (!otherLines.has(path)) {
        let count: number | null = null;
        try {
          if (isPlainFile(repo, path)) count = lineTotal(readFileSync(join(repo, path)));
        } catch {
          count = null;
        }
        otherLines.set(path, count);
      }
      return otherLines.get(path)!;
    },
    imports:
      judged && config.languages.includes("java") ? importFacts(measurement.owners, measurement.java) : null,
    js,
    progress: progress === undefined ? undefined : { broken, states },
  }).concat(inProgress);
  const result = {
    kind: "measured" as const,
    config,
    plan: file.value,
    measured: prepared.parts,
    measurement,
    diagnostics,
    tasks,
    excluded: prepared.excluded,
    jsImports: js === null ? null : { files: js.files, notResolved: js.notResolved },
    stamped: stampedItems,
  };
  if (
    page === "skip" ||
    place.kind === "other" ||
    diagnostics.some((d) => d.severity === "error") ||
    measurement.contested.length > 0
  ) {
    return { ...result, page: notCompared };
  }
  const bytes = Buffer.from(pageFor(config, withStates(file.value, states), measurement, tasks, progress), "utf8");
  const current = place.kind === "page" && place.bytes.equals(bytes);
  const state = place.kind === "absent" ? "missing" : current ? "ok" : "outdated";
  return { ...result, page: { path: config.page, bytes, current, state } };
}

function stamps(repo: string): RunResult {
  const read = readInputs(repo);
  const message = typeof read === "string" ? read : read.file.kind === "json" ? null : `${planPath(read.config.home)} not found`;
  if (message !== null) return { code: 2, stdout: "", stderr: `codeplan: ${message}\n` };
  const file = (read as { file: { value: unknown } }).file;
  const lines = cachedLines(repo);
  let stdout = "";
  for (const item of evidenceItems(preparePlan(file.value))) {
    const e = item.form;
    if (e === null) continue;
    const found = judge(e, { count: (path) => lines(path)?.stamps.length ?? null, lines });
    const stamp = found.state === "no-stamp" ? lines(e.path)!.stamps[e.line - 1]! : found.stamp;
    // Keys in this order: at, part, to, evidence, state, line, stamp.
    stdout += `${JSON.stringify({ ...item, form: undefined, ...found, stamp })}\n`;
  }
  return { code: 0, stdout, stderr: "" };
}

// The config and the plan file, or why they cannot be used.
function readInputs(repo: string): { config: Config; file: Exclude<PlanFile, { kind: "not-json" }> } | string {
  let config: Config;
  try {
    config = readConfig(repo);
  } catch (e) {
    if (e instanceof SettingsError) return e.message;
    throw e;
  }
  const file = readPlanFile(repo, planPath(config.home));
  return file.kind === "not-json" ? file.message : { config, file };
}

// The plan with the counted statuses, as the page gets it.
function withStates(plan: unknown, states: Map<string, Status>): unknown {
  if (states.size === 0) return plan;
  const { tasks } = plan as { tasks: { id: string }[] };
  return { ...(plan as object), tasks: tasks.map((t) => (states.has(t.id) ? { ...t, status: states.get(t.id) } : t)) };
}

// The page for a plan with no error diagnostic: every part is an object
// with a proper id, name and paths, and was measured, in plan order.
function pageFor(config: Config, plan: unknown, m: Measurement, tasks: PlanTask[], progress: unknown): string {
  const { parts: planParts } = plan as { parts: PlanPart[] };
  const parts = m.parts.map((p) => ({ id: p.id, files: p.files, lines: p.lines }));
  return pageHtml({
    format: 3,
    plan,
    measure: {
      parts,
      files: parts.reduce((s, p) => s + p.files, 0),
      lines: parts.reduce((s, p) => s + p.lines, 0),
    },
    orphans: m.orphans,
    unwatched: m.unwatched.length,
    ...mapData(planParts, m, tasks, ownersIfMade(config, planParts)),
    ...(progress !== undefined && { progress }),
  });
}

function update(repo: string): RunResult {
  const result = check(repo);
  if (result.kind === "error") return { code: 2, stdout: "", stderr: `codeplan: ${result.message}\n` };
  const { config, diagnostics, measurement: m, page } = result;
  const plan = planPath(config.home);
  if (diagnostics.some((d) => d.code === "no-plan")) {
    return { code: 0, stdout: `update: ${plan} not found, so no page was written\n`, stderr: "" };
  }
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    let stderr = "";
    for (const d of errors) stderr += `${d.at}: ${d.code} [${d.severity}] ${d.message}\n`;
    // The place does not tell the file: plan.json can have a key "progress".
    const inProgress = errors.filter((d) => d.code.startsWith("progress-")).length;
    const files = [...(inProgress < errors.length ? [plan] : []), ...(inProgress > 0 ? [progressPath(config.home)] : [])].join(" and ");
    const have = inProgress === 0 ? "the plan has" : `${files} ${inProgress < errors.length ? "have" : "has"}`;
    stderr += `update: ${have} errors, so ${page.path} was not written\n  fix: correct ${files}, then run update again\n`;
    return { code: 2, stdout: "", stderr };
  }
  if (m.contested.length > 0) {
    const stderr =
      listSection(
        "contested files: two or more parts own them with equally strong patterns",
        "give one part a pattern with a longer fixed prefix, or remove the overlap",
        m.contested.map((c) => `${c.path} (${c.parts.join(", ")})`),
      ) + `update: contested files, so ${page.path} was not written\n`;
    return { code: 1, stdout: "", stderr };
  }
  if (page.current) return { code: 0, stdout: `update: ${page.path} is up to date\n`, stderr: "" };
  // A new file beside the page, renamed over it: a link that appears at the
  // page place, or a hard link to a file elsewhere, is replaced, not written
  // through.
  const target = join(repo, page.path);
  let temp: string | null = null;
  try {
    mkdirSync(dirname(target), { recursive: true });
    // A name no file has: created exclusively, so an existing file or link
    // under that name is never opened.
    for (let n = 0; temp === null; n++) {
      const name = join(dirname(target), `.${basename(target)}.${process.pid}.${n}.tmp`);
      try {
        const fd = openSync(name, "wx");
        temp = name;
        try {
          writeSync(fd, page.bytes!);
        } finally {
          closeSync(fd);
        }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST" || temp !== null) throw e;
      }
    }
    renameSync(temp, target);
  } catch (e) {
    if (temp !== null) rmSync(temp, { force: true });
    return { code: 2, stdout: "", stderr: `codeplan: cannot write ${page.path}: ${(e as Error).message}\n` };
  }
  return { code: 0, stdout: `update: wrote ${page.path}\n`, stderr: "" };
}

const FIXES: Record<string, string> = {
  "bad-shape": "give the field at that place the type and form of the plan format, or remove an unknown key",
  "repeated-id": "give each part, external, scenario and task an id of its own",
  "no-paths": "give the part at least one pattern in paths",
  "unknown-target": "name an existing part or external, or add it; the parts of a task name parts only",
  "empty-part": "correct the part's paths so they match files, or remove the part",
  "planned-has-files":
    "remove planned from the part now that it has code; if the files are not its code, correct the part's paths",
  "start-missing": "point start at a file in the repository",
  "start-elsewhere": "point start at a file this part measures",
  "self-use": "remove the use of the part itself",
  "repeated-use": "keep one use for each target",
  "unused-external": "name the external in a use or a step, or remove it",
  "short-scenario": "give the scenario two steps or more",
  "gap-in-scenario": "add a use between the two steps' parts, or a step between them",
  "unknown-reference": "write the id of an existing part or external in the braces",
  "task-done-missing": "make the files that are not there, take them out of makes, or set the status the task has now",
  "task-todo-has-files": "nothing has to change; if the files are not what this task makes, correct makes",
  "task-path-unowned": "add a pattern for the path to a part's paths, or correct the path in makes",
  "evidence-not-read": "write the evidence as a path from the repository root, a colon and a line number of 1 or more",
  "evidence-no-file": "write the path of a file that is in the repository, or remove the evidence",
  "evidence-no-line": "write the line that shows the use as the file is now, or remove the evidence",
  "evidence-stamp-elsewhere":
    "read the line the stamps command gives and write its number only if it still shows the use; the same stamp only means the same text",
  "evidence-stamp-differs":
    "read the line: if it still shows the use, write the stamp the stamps command gives; if not, write another line, remove the evidence or correct the use",
  "import-without-use":
    "add a use of that part to this part's uses; nothing has to change if the plan is not to show that use",
  "use-without-import":
    "nothing has to change if the part uses the other without an import line; remove the use if it is no longer there",
  "import-needs-check":
    "look at the import path in the file: add a use of that part if the code uses it; nothing has to change if the import is commented out or is only text",
  "tsconfig-not-read":
    "make the config valid JSON (comments and trailing commas are allowed), or correct the path in extends",
  "tsconfig-references-not-followed":
    "nothing has to change if no import path uses an alias of the referenced configs; otherwise write those paths or baseUrl in this config too",
  "progress-shape":
    "give the field at that place in progress.json the type and form of the progress format, or remove an unknown key",
  "progress-repeated-id": "give each stage, item and question in progress.json an id of its own",
  "progress-unknown-id": "name an existing item in after and blocks, and a task of the plan in task; or remove the id",
  "progress-loop": "take entries out of after until these items can be put in an order",
  "task-status-differs": "remove the status of the task from the plan file: its items give it",
};

const fixFor = (code: string, plan: string): string =>
  code === "no-plan" ? `create ${plan} and give each part the paths it owns` : FIXES[code]!;

// The findings in the plan file, then one fix line for each code.
function findingLines(diagnostics: Diagnostic[], plan: string): string {
  let text = "";
  for (const d of diagnostics) text += `${d.at}: ${d.code} [${d.severity}] ${d.message}\n`;
  for (const code of new Set(diagnostics.map((d) => d.code))) text += `  fix: ${code}: ${fixFor(code, plan)}\n`;
  return text;
}

// What check finds in `repo`, as a snapshot; a RunResult when the config or
// the plan file cannot be read.
function snapshotOf(repo: string): Snapshot | RunResult {
  const result = check(repo, "note");
  if (result.kind === "error") return { code: 2, stdout: "", stderr: `codeplan: ${result.message}\n` };
  const plan = planPath(result.config.home);
  return takeSnapshot({
    config: result.config,
    hasPlan: result.plan !== null,
    measured: result.measured,
    measurement: result.measurement,
    diagnostics: result.diagnostics,
    tasks: result.tasks,
    excluded: result.excluded,
    jsImports: result.jsImports,
    stamped: result.stamped,
    pageState: result.page.state,
    fix: (code) => fixFor(code, plan),
  });
}

function snapshot(repo: string): RunResult {
  const taken = snapshotOf(repo);
  return "snapshot" in taken ? { code: 0, stdout: snapshotText(taken), stderr: "" } : taken;
}

function report(repo: string, baseFile: string | undefined): RunResult {
  let base: Snapshot | null = null;
  if (baseFile !== undefined) {
    try {
      let text: string;
      try {
        text = readFileSync(baseFile, "utf8");
      } catch {
        throw new Error("it cannot be read");
      }
      base = readSnapshot(text);
    } catch (e) {
      return { code: 2, stdout: "", stderr: `codeplan: the --base file ${baseFile} cannot be used: ${(e as Error).message}\n` };
    }
  }
  const head = snapshotOf(repo);
  return "snapshot" in head ? { code: 0, stdout: reportText(head, base), stderr: "" } : head;
}

// False also when the path cannot be looked at (a name too long, no
// permission).
function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

// history reads a records directory and nothing else. Its errors are one
// line, without the usage text.
function history(args: readonly string[], cwd: string): RunResult {
  const fail = (message: string, stderr = ""): RunResult => ({ code: 2, stdout: "", stderr: `${stderr}codeplan: ${message}\n` });
  const option = args.find((arg) => arg.startsWith("-"));
  if (option !== undefined) return fail(`history takes no options, and ${option} was given`);
  if (args.length !== 1) return fail("history takes one records directory");
  const dir = resolve(cwd, args[0]!);
  if (!isDirectory(dir)) return fail(`records directory not found: ${dir}`);
  let read: ReturnType<typeof readRecords>;
  try {
    read = readRecords(dir);
  } catch (e) {
    return fail(`the records directory ${dir} cannot be read: ${(e as Error).message}`);
  }
  const stderr = read.skipped.map((s) => `history: skipped ${s.file}: ${s.reason}\n`).join("");
  if (!read.records.some((r) => r.snapshot !== null)) return fail(`no file in ${dir} is a snapshot`, stderr);
  return { code: 0, stdout: historyHtml(read.records, read.skipped), stderr };
}

function summary(repo: string, mermaid: boolean): RunResult {
  const result = check(repo, "skip");
  if (result.kind === "error") return { code: 2, stdout: "", stderr: `codeplan: ${result.message}\n` };
  const stderr = findingLines(result.diagnostics, planPath(result.config.home));
  if (result.plan === null || result.diagnostics.some((d) => d.severity === "error")) {
    return { code: 2, stdout: "", stderr };
  }
  const stdout = mermaid ? mermaidText(result.plan) : summaryText(result.plan, result.measurement, result.tasks);
  return { code: 0, stdout, stderr };
}

function listSection(title: string, fix: string, items: string[]): string {
  if (items.length === 0) return "";
  const shown = items.slice(0, LIST_LIMIT).map((i) => `  ${i}\n`);
  const rest = items.length - LIST_LIMIT;
  const more = rest > 0 ? `  ... and ${rest} more\n` : "";
  return `${title} (${items.length})\n  fix: ${fix}\n${shown.join("")}${more}`;
}

// `noPage`: the page was not compared, and a line before the last says so.
function checkReport(result: CheckResult & { kind: "measured" }, noPage: boolean): RunResult {
  const { config, measurement: m, diagnostics, excluded } = result;
  const plan = planPath(config.home);
  let stdout = `languages: ${config.languages.join(", ")}\n`;
  stdout += `watched files: ${m.watchedFiles}\n`;
  for (const p of m.parts) stdout += `part ${p.id}: ${p.files} files, ${p.lines} lines\n`;

  let stderr = "";
  const orphans = excluded > 0 ? [] : m.orphans;
  if (excluded > 0) {
    stderr +=
      `measurement incomplete: ${excluded} parts are not measured, so orphan files are not listed\n` +
      `  fix: correct the errors in ${plan} below\n`;
  }
  stderr += listSection(
    "orphan files: no part owns them",
    `add a pattern to a part's paths in ${plan}, or list them under skip in codeplan.json`,
    orphans,
  );
  stderr += listSection(
    "contested files: two or more parts own them with equally strong patterns",
    "give one part a pattern with a longer fixed prefix, or remove the overlap",
    m.contested.map((c) => `${c.path} (${c.parts.join(", ")})`),
  );
  stderr += listSection(
    "unwatched files: code outside the watch set",
    "add a pattern for them under watch, or under skip, in codeplan.json",
    m.unwatched,
  );
  const outdated = result.page.bytes !== null && !result.page.current;
  if (outdated) {
    stderr +=
      `page outdated: ${result.page.path} differs from the page update would write now\n` +
      `  fix: run update\n`;
  }
  stderr += findingLines(diagnostics, plan);

  const errors = diagnostics.filter((d) => d.severity === "error").length;
  const warnings = diagnostics.filter((d) => d.severity === "warning").length;
  const problems = orphans.length + m.contested.length + m.unwatched.length;
  if (noPage) stdout += "page: not compared\n";
  if (problems === 0 && errors === 0 && warnings === 0 && excluded === 0 && !outdated) {
    stdout += "check: ok\n";
    return { code: 0, stdout, stderr };
  }
  stdout +=
    `check: ${excluded > 0 ? "measurement incomplete" : `${orphans.length} orphan`}, ` +
    `${m.contested.length} contested, ${m.unwatched.length} unwatched, ` +
    `${errors} errors, ${warnings} warnings${outdated ? ", page outdated" : ""}\n`;
  return { code: errors > 0 ? 2 : 1, stdout, stderr };
}

export function run(argv: readonly string[], cwd: string): RunResult {
  const usageError = (message: string): RunResult => ({
    code: 2,
    stdout: "",
    stderr: `codeplan: ${message}\n\n${USAGE}`,
  });
  if (argv[0] === "history") return history(argv.slice(1), cwd);
  let command: string | undefined;
  let repo = cwd;
  let maxParts: string | undefined;
  let partsByName: string | undefined;
  const languages: string[] = [];
  const roots: string[] = [];
  const draftFlags: string[] = [];
  let mermaid = false;
  let noPage = false;
  let base: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--repo") {
      const value = argv[++i];
      if (value === undefined) return usageError("--repo needs a directory");
      repo = resolve(cwd, value);
    } else if (arg === "--mermaid") {
      mermaid = true;
    } else if (arg === "--no-page") {
      noPage = true;
    } else if (arg === "--base") {
      const value = argv[++i];
      if (value === undefined) return usageError("--base needs a file");
      base = resolve(cwd, value);
    } else if (OPTIONS.includes(arg)) {
      const value = argv[++i];
      if (value === undefined) return usageError(`${arg} needs a value`);
      draftFlags.push(arg);
      if (arg === "--max-parts") maxParts = value;
      else if (arg === "--parts-by-name") {
        if (partsByName !== undefined) return usageError("--parts-by-name is given more than once");
        partsByName = value;
      }
      else if (arg === "--language") languages.push(value);
      else roots.push(value);
    } else if (arg.startsWith("-")) {
      return usageError(`unknown option ${arg}`);
    } else if (command === undefined) {
      command = arg;
    } else if (command !== "history") {
      return usageError(`unexpected argument ${arg}`);
    }
  }
  // history after an option: the option is the error.
  if (command === "history") return history(argv, cwd);
  if (command === "help") return { code: 0, stdout: USAGE, stderr: "" };
  if (command === undefined || !COMMANDS.includes(command)) {
    return usageError(command === undefined ? "no command given" : `unknown command ${command}`);
  }
  if (command !== "draft" && draftFlags.length > 0) {
    return usageError(`${draftFlags[0]} is an option of draft only`);
  }
  if (command !== "summary" && mermaid) return usageError("--mermaid is an option of summary only");
  if (command !== "report" && base !== undefined) return usageError("--base is an option of report only");
  if (command !== "check" && noPage) return usageError("--no-page is an option of check only");
  if (maxParts !== undefined && !/^[0-9]+$/.test(maxParts)) {
    return usageError(`--max-parts needs a whole number of 1 or more, not "${maxParts}"`);
  }
  const parts = maxParts === undefined ? 16 : Number(maxParts);
  if (parts < 1) return usageError(`--max-parts needs a whole number of 1 or more, not "${maxParts}"`);
  if (partsByName !== undefined && !/^[0-9]*[1-9][0-9]*$/.test(partsByName)) {
    return usageError(`--parts-by-name needs a whole number of 1 or more, not "${partsByName}"`);
  }
  if (!isDirectory(repo)) {
    return { code: 2, stdout: "", stderr: `codeplan: repository not found: ${repo}\n` };
  }
  if (command === "draft") {
    try {
      const out = draft(repo, {
        maxParts: parts,
        partsByName: partsByName === undefined ? null : Number(partsByName),
        languages: languages.length > 0 ? languages : null,
        roots: roots.length > 0 ? roots : null,
      });
      return { code: 0, stdout: `${JSON.stringify(out, null, 2)}\n`, stderr: "" };
    } catch (e) {
      if (e instanceof SettingsError || e instanceof DraftError) {
        return { code: 2, stdout: "", stderr: `codeplan: ${e.message}\n` };
      }
      throw e;
    }
  }
  if (command === "update") return update(repo);
  if (command === "summary") return summary(repo, mermaid);
  if (command === "snapshot") return snapshot(repo);
  if (command === "report") return report(repo, base);
  if (command === "stamps") return stamps(repo);
  const result = check(repo, noPage ? "skip" : "compare");
  if (result.kind === "error") {
    return { code: 2, stdout: "", stderr: `codeplan: ${result.message}\n` };
  }
  return checkReport(result, noPage);
}

// The entry point: an error that nothing above expected, thrown while the
// working directory is read or the command runs, gives exit code 3 and one
// line (control characters made spaces); the stack follows when
// CODEPLAN_STACK is set.
export function main(argv: readonly string[], cwd: () => string, env: NodeJS.ProcessEnv, command = run): RunResult {
  try {
    return command(argv, cwd());
  } catch (e) {
    let text = "";
    try {
      text = e instanceof Error && typeof e.message === "string" ? e.message : String(e);
    } catch {}
    const stack = env.CODEPLAN_STACK && typeof (e as Error | null)?.stack === "string" ? `${(e as Error).stack}\n` : "";
    return { code: 3, stdout: "", stderr: `codeplan: unexpected error: ${text.replace(/[\0-\x1f\x7f\x85\u2028\u2029]/g, " ")}\n${stack}` };
  }
}
