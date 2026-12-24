// Reading <home>/plan.json and the progress file beside it. The fields are
// checked in validate.ts and progress.ts.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface PlanPart {
  id: string;
  paths: string[];
  planned?: boolean;
}

export type PlanFile =
  | { kind: "missing" }
  | { kind: "not-json"; message: string }
  | { kind: "json"; value: unknown };

export function planPath(home: string): string {
  return `${home}/plan.json`;
}

export function readPlanFile(repo: string, relative: string): PlanFile {
  const file = join(repo, relative);
  if (!existsSync(file)) return { kind: "missing" };
  try {
    return { kind: "json", value: JSON.parse(readFileSync(file, "utf8")) };
  } catch (e) {
    return { kind: "not-json", message: `${relative} is not valid JSON: ${(e as Error).message}` };
  }
}
