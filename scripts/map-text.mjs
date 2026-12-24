// Gives a module the text of the layout function of src/map.ts:
//   import MAP_TOOLS from "./map.js?text"
// The page holds this text. It is made from map.ts alone, not taken from the
// bundle: there esbuild renames what has the name of something in another
// module, and the page would change although the map does not. The build and
// the tests both use this file, so they make the same page.
// A new version of esbuild can print the function in another way, and then
// every page is outdated: the version is fixed in package.json.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const MAP = join(dirname(fileURLToPath(import.meta.url)), "../src/map.ts");

export function mapText() {
  const { code } = transformSync(readFileSync(MAP, "utf8"), { loader: "ts", format: "esm", target: "node22" });
  const text = /^(function mapTools\([\s\S]*?\n\})$/m.exec(code);
  if (!text) throw new Error("no function mapTools in src/map.ts");
  return text[1];
}

const NAME = /\/map\.js\?text$/;

export const forEsbuild = {
  name: "map-text",
  setup(build) {
    build.onResolve({ filter: NAME }, () => ({ path: "src/map.ts", namespace: "map-text" }));
    build.onLoad({ filter: /./, namespace: "map-text" }, () => ({ contents: mapText(), loader: "text" }));
  },
};

export const forVite = {
  name: "map-text",
  enforce: "pre",
  resolveId: (id) => (NAME.test(id) ? "\0map-text" : null),
  load: (id) => (id === "\0map-text" ? `export default ${JSON.stringify(mapText())};` : null),
};
