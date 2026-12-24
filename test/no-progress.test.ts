// A repository without a progress file: every output is what the bundle of
// e2e37b1 gave. The file with the outputs says how it was made.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { makeRepo, type Tree } from "./helpers.js";

interface Run {
  args: string[];
  code: number;
  stdout: string;
  stderr: string;
}
const OLD = JSON.parse(readFileSync(join(import.meta.dirname, "old-output/e2e37b1-no-progress.json"), "utf8")) as {
  repos: Record<string, { files: Tree; page: string; runs: Run[] }>;
};
const bundle = join(import.meta.dirname, "..", "skill/codeplan/codeplan.mjs");
const sha = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");

describe("what stays as in e2e37b1 without a progress file", () => {
  for (const [name, { files, page, runs }] of Object.entries(OLD.repos)) {
    test(`${name}: the page, and the output and exit code of each command`, () => {
      const repo = makeRepo(files);
      for (const want of runs) {
        const out = spawnSync(process.execPath, [bundle, ...want.args], { cwd: repo, encoding: "utf8" });
        const stdout = want.stdout.startsWith("sha256 ") ? `sha256 ${sha(out.stdout)}` : out.stdout;
        expect({ args: want.args, code: out.status, stdout, stderr: out.stderr }).toEqual(want);
      }
      expect(sha(readFileSync(join(repo, "docs/codeplan/codeplan.html")))).toBe(page);
    });
  }
});

test("the bundle is no larger than 269,000 bytes", () => {
  expect(statSync(bundle).size).toBeLessThanOrEqual(269_000);
});
