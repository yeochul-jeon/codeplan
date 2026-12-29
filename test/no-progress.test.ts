// A repository without a progress file: every output is what the bundle of
// e2e37b1 gave. The file with the outputs says how it was made. The pages are
// new since then; they are fixed here, and nothing of the board is in them.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { makeRepo, type Tree } from "./helpers.js";
import { openViewer } from "./viewer-dom.js";

interface Run {
  args: string[];
  code: number;
  stdout: string;
  stderr: string;
}
const OLD = JSON.parse(readFileSync(join(import.meta.dirname, "old-output/e2e37b1-no-progress.json"), "utf8")) as {
  repos: Record<string, { files: Tree; runs: Run[] }>;
};
const bundle = join(import.meta.dirname, "..", "skill/codeplan/codeplan.mjs");
const sha = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");

// Each page of this version. A change of the map, of its help or of its
// styles changes them; a change of the board does not.
const PAGES: Record<string, string> = {
  bare: "8d5382707e8a1aabba41b0aa0f2cfb8e529932f6456772e121e1675caf92e7f4",
  quiet: "e690ee9c1c5b9f270f0a3f84c2864d249d8e4d779c4f9d88dbd679013e9af48e",
  noisy: "35ff6f1e877683e44620475d5c4021a89677661df7433333abbaf1f68c1bfc49",
};

describe("what stays as in e2e37b1 without a progress file", () => {
  for (const [name, { files, runs }] of Object.entries(OLD.repos)) {
    test(`${name}: the output and exit code of each command, and the page of this version`, () => {
      const repo = makeRepo(files);
      for (const want of runs) {
        const out = spawnSync(process.execPath, [bundle, ...want.args], { cwd: repo, encoding: "utf8" });
        const stdout = want.stdout.startsWith("sha256 ") ? `sha256 ${sha(out.stdout)}` : out.stdout;
        expect({ args: want.args, code: out.status, stdout, stderr: out.stderr }).toEqual(want);
      }
      const page = readFileSync(join(repo, "docs/codeplan/codeplan.html"), "utf8");
      expect(page).not.toMatch(/\bBoard\b|\bstuck\b|\bBlocked\b|\bWaiting\b|data-view/);
      // The word is in the code too, so it is looked for in what is shown.
      const { body } = openViewer(join(repo, "docs/codeplan/codeplan.html")).doc;
      expect(body.children.filter((e) => e.name !== "script").map((e) => e.textContent).join(" ")).not.toMatch(/\bitems?\b/i);
      expect(sha(page)).toBe(PAGES[name]);
    });
  }
});

test("the bundle is no larger than 300,000 bytes", () => {
  expect(statSync(bundle).size).toBeLessThanOrEqual(300_000);
});
