// src/cli.ts
import { closeSync, lstatSync as lstatSync5, mkdirSync, openSync, readFileSync as readFileSync8, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { basename, dirname, join as join8, resolve } from "node:path";

// src/config.ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// src/glob.ts
var REGEX_SPECIAL = /[\\^$.|+()[\]{}*?]/g;
function escapeRegex(text) {
  return text.replace(REGEX_SPECIAL, "\\$&");
}
function closeOfSet(pattern, start) {
  return pattern.indexOf("]", start + 2);
}
function closeOfBrace(pattern, start) {
  let depth = 0;
  for (let i = start; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "[") {
      const end = closeOfSet(pattern, i);
      if (end !== -1) i = end;
    } else if (c === "{") {
      depth++;
    } else if (c === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}
function splitAlternatives(body) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "[") {
      const end = closeOfSet(body, i);
      if (end !== -1) i = end;
    } else if (c === "{") {
      depth++;
    } else if (c === "}") {
      depth--;
    } else if (c === "," && depth === 0) {
      parts.push(body.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(body.slice(from));
  return parts;
}
function setToRegex(content) {
  if (content.length === 1) return escapeRegex(content);
  let negate = false;
  let body = content;
  if (body[0] === "!" || body[0] === "^") {
    negate = true;
    body = body.slice(1);
  }
  const inner = body.replace(/[\\\]\[^]/g, "\\$&");
  return negate ? `[^/${inner}]` : `[${inner}]`;
}
var SEGMENT = "(?!\\.)[^/]*";
function toRegexSource(pattern, startsSegment = true) {
  let out = "";
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    const atSegmentStart = i === 0 ? startsSegment : pattern[i - 1] === "/";
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        const next = pattern[i + 2];
        if (atSegmentStart && next === "/") {
          out += `(?:${SEGMENT}/)*`;
          i += 3;
          continue;
        }
        if (atSegmentStart && next === void 0) {
          out += `${SEGMENT}(?:/${SEGMENT})*`;
          i += 2;
          continue;
        }
        out += atSegmentStart ? SEGMENT : "[^/]*";
        i += 2;
        continue;
      }
      out += atSegmentStart ? SEGMENT : "[^/]*";
      i++;
    } else if (c === "?") {
      out += atSegmentStart ? "[^/.]" : "[^/]";
      i++;
    } else if (c === "[") {
      const end = closeOfSet(pattern, i);
      if (end === -1) {
        out += escapeRegex(c);
        i++;
      } else {
        out += setToRegex(pattern.slice(i + 1, end));
        i = end + 1;
      }
    } else if (c === "{") {
      const end = closeOfBrace(pattern, i);
      if (end === -1) {
        out += escapeRegex(c);
        i++;
      } else {
        const alternatives = splitAlternatives(pattern.slice(i + 1, end));
        const inner = alternatives.map((a) => toRegexSource(a, atSegmentStart));
        out += `(?:${inner.join("|")})`;
        i = end + 1;
      }
    } else {
      out += escapeRegex(c);
      i++;
    }
  }
  return out;
}
function compileGlob(pattern) {
  return new RegExp(`^${toRegexSource(pattern)}$`);
}
function fixedHead(pattern) {
  let out = "";
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === "*" || c === "?") return out;
    if (c === "{") {
      if (closeOfBrace(pattern, i) !== -1) return out;
    } else if (c === "[") {
      const end = closeOfSet(pattern, i);
      if (end !== -1) {
        if (end !== i + 2) return out;
        out += pattern[i + 1];
        i = end + 1;
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}
function strength(pattern) {
  return fixedHead(pattern).length;
}
var GlobSet = class {
  regexes;
  constructor(patterns) {
    this.regexes = patterns.map(compileGlob);
  }
  matches(path) {
    return this.regexes.some((r) => r.test(path));
  }
};

// src/config.ts
var LANGUAGES = {
  js: {
    detect: ["package.json"],
    codeExts: ["astro", "cjs", "js", "jsx", "mjs", "svelte", "ts", "tsx", "vue"],
    dependencyDirs: ["node_modules"],
    buildOutputDirs: ["dist", "build", ".next", ".nuxt", ".svelte-kit", "out", "coverage"],
    mainRootGlobs: [],
    testRootGlobs: [],
    testPatterns: ["**/test/**", "**/tests/**", "**/__tests__/**", "**/*.test.*", "**/*.spec.*"],
    mapperPatterns: []
  },
  java: {
    detect: ["pom.xml", "build.gradle", "build.gradle.kts"],
    codeExts: ["java", "kt"],
    dependencyDirs: [],
    buildOutputDirs: ["target", "build", "out", ".gradle"],
    mainRootGlobs: ["**/src/main/java", "**/src/main/kotlin"],
    testRootGlobs: ["**/src/test/java", "**/src/test/kotlin"],
    testPatterns: ["**/src/test/**"],
    mapperPatterns: [
      "**/src/main/resources/**/mapper/**/*.xml",
      "**/src/main/resources/**/*Mapper.xml"
    ]
  }
};
var LANGUAGE_NAMES = Object.keys(LANGUAGES).sort();
var SettingsError = class extends Error {
};
var KEYS = ["languages", "watch", "skip", "roots", "tests", "home", "page"];
var CONFIG_FILE = "codeplan.json";
function detectLanguages(repo) {
  const found = LANGUAGE_NAMES.filter(
    (name) => LANGUAGES[name].detect.some((file) => existsSync(join(repo, file)))
  );
  return found.length > 0 ? found : ["js"];
}
function stringArray(raw, key) {
  const value = raw[key];
  if (value === void 0) return void 0;
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    throw new SettingsError(`\`${key}\` must be an array of strings`);
  }
  return value;
}
function isPathForm(path) {
  return !path.includes("\\") && path.split("/").every((s) => s !== "" && s !== "." && s !== "..");
}
function isUnder(path, dir) {
  return path.startsWith(dir + "/");
}
function readConfig(repo) {
  const file = join(repo, CONFIG_FILE);
  let raw = {};
  if (existsSync(file)) {
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      throw new SettingsError(`${CONFIG_FILE} is not valid JSON: ${e.message}`);
    }
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new SettingsError(`${CONFIG_FILE} must hold a JSON object`);
  }
  const obj = raw;
  for (const key of Object.keys(obj)) {
    if (!KEYS.includes(key)) {
      throw new SettingsError(`unknown key \`${key}\`; known keys: ${KEYS.join(", ")}`);
    }
  }
  let languages;
  const languageList = stringArray(obj, "languages");
  if (languageList === void 0) {
    languages = detectLanguages(repo);
  } else {
    if (languageList.length === 0) throw new SettingsError("`languages` must not be empty");
    for (const name of languageList) {
      if (!LANGUAGE_NAMES.includes(name)) {
        throw new SettingsError(
          `\`languages\` has unknown language "${name}"; known: ${LANGUAGE_NAMES.join(", ")}`
        );
      }
    }
    if (new Set(languageList).size !== languageList.length) {
      throw new SettingsError("`languages` lists a language more than once");
    }
    languages = [...languageList].sort();
  }
  if (obj.tests !== void 0 && typeof obj.tests !== "boolean") {
    throw new SettingsError("`tests` must be true or false");
  }
  const tests = obj.tests === true;
  for (const key of ["home", "page"]) {
    if (obj[key] !== void 0 && typeof obj[key] !== "string") {
      throw new SettingsError(`\`${key}\` must be a string`);
    }
  }
  const home = obj.home ?? "docs/codeplan";
  if (!isPathForm(home)) {
    throw new SettingsError(
      `\`home\` "${home}" must be a directory inside the repository, written as parts joined by "/" with no empty, "." or ".." part and no backslash`
    );
  }
  const page = obj.page ?? `${home}/codeplan.html`;
  if (!isPathForm(page)) {
    throw new SettingsError(
      `\`page\` "${page}" must be a path inside the repository, written as parts joined by "/" with no empty, "." or ".." part and no backslash`
    );
  }
  if (!isUnder(page, home)) {
    throw new SettingsError(`\`page\` "${page}" must be under home "${home}"`);
  }
  const watch = stringArray(obj, "watch") ?? null;
  for (const pattern of watch ?? []) {
    const prefix = fixedHead(pattern);
    if (prefix === home || isUnder(prefix, home)) {
      throw new SettingsError(`\`watch\` pattern "${pattern}" starts inside home "${home}"`);
    }
  }
  const roots = stringArray(obj, "roots") ?? languages.flatMap((l) => [
    ...LANGUAGES[l].mainRootGlobs,
    ...tests ? LANGUAGES[l].testRootGlobs : []
  ]);
  return {
    languages,
    watch,
    skip: stringArray(obj, "skip") ?? [],
    roots,
    tests,
    home,
    page
  };
}

// src/draft.ts
import { existsSync as existsSync2, lstatSync as lstatSync2, readFileSync as readFileSync4 } from "node:fs";
import { join as join4 } from "node:path";

// src/lines.ts
function lineTotal(bytes) {
  let count2 = 0;
  for (const b of bytes) if (b === 10) count2++;
  if (bytes.length > 0 && bytes[bytes.length - 1] !== 10) count2++;
  return count2;
}

// src/measure.ts
import { lstatSync, readdirSync, readFileSync as readFileSync3 } from "node:fs";
import { join as join3 } from "node:path";

// src/imports.ts
var PIECE = String.raw`[\p{L}_$][\p{L}\p{N}_$]*`;
var NAME = String.raw`${PIECE}(?:\.${PIECE})*`;
var PACKAGE_LINE = new RegExp(String.raw`^[ \t]*package[ \t]+(${NAME})[ \t]*;`, "u");
var IMPORT_LINE = new RegExp(String.raw`^[ \t]*import[ \t]+(static[ \t]+)?(${NAME})(\.\*)?[ \t]*;`, "u");
function javaFile(text) {
  let pack = null;
  const imports = [];
  for (const line of text.split("\n")) {
    if (pack === null) pack = PACKAGE_LINE.exec(line)?.[1] ?? null;
    const found = IMPORT_LINE.exec(line);
    if (found !== null) imports.push({ name: found[2], isStatic: found[1] !== void 0, all: found[3] !== void 0 });
  }
  return { package: pack, imports };
}
function importFacts(owners, java) {
  const byName = /* @__PURE__ */ new Map();
  const byPackage = /* @__PURE__ */ new Map();
  const packages = /* @__PURE__ */ new Map();
  for (const [path, file] of java) {
    const base = path.slice(path.lastIndexOf("/") + 1, -".java".length);
    const name = file.package === null ? base : `${file.package}.${base}`;
    byName.set(name, byName.has(name) ? null : path);
    const owner = owners.get(path);
    const set = packages.get(owner) ?? /* @__PURE__ */ new Set();
    packages.set(owner, set);
    if (file.package !== null) {
      set.add(file.package);
      byPackage.set(file.package, [...byPackage.get(file.package) ?? [], path]);
    }
  }
  const typeFile = (name) => {
    for (let n = name; ; n = n.slice(0, n.lastIndexOf("."))) {
      if (byName.has(n)) return byName.get(n);
      if (!n.includes(".")) return null;
    }
  };
  const pairs = /* @__PURE__ */ new Map();
  const possible = /* @__PURE__ */ new Map();
  for (const [path, file] of java) {
    const from = owners.get(path);
    for (const found of file.imports) {
      const inPackage = !found.isStatic && found.all ? byPackage.get(found.name) : void 0;
      if (inPackage !== void 0) {
        const set = possible.get(from) ?? /* @__PURE__ */ new Set();
        possible.set(from, set);
        for (const other of inPackage) set.add(owners.get(other));
        continue;
      }
      const target = typeFile(found.name);
      if (target === null) continue;
      const to = owners.get(target);
      if (to === from) continue;
      const row = pairs.get(from) ?? /* @__PURE__ */ new Map();
      pairs.set(from, row);
      if (!row.has(to)) row.set(to, path);
    }
  }
  return { pairs, possible, packages };
}

// src/jsimports.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { join as join2, posix } from "node:path";
var JS_READ = [".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"];
var isJsRead = (path) => JS_READ.some((ext) => path.endsWith(ext));
var byCodeUnit = (a, b) => a < b ? -1 : a > b ? 1 : 0;
var isTs = (path) => path.endsWith(".ts") || path.endsWith(".tsx");
var REGEX_AFTER = /* @__PURE__ */ new Set([
  ..."(,=:[!&|?{};+-*%<>~^",
  ..."return typeof case do else in of new delete void throw yield await instanceof".split(" ")
]);
var isWordChar = (c) => /[A-Za-z0-9_$]/.test(c);
var isLineEnd = (c) => c === "\n" || c === "\r";
var LITERAL = "\0";
function erased(text) {
  const out = text.split("");
  const n = text.length;
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (!isLineEnd(out[k])) out[k] = " ";
  };
  let prev = "";
  let before = "";
  const push = (token) => {
    before = prev;
    prev = token;
  };
  const template = (start) => {
    for (let k = start; k < n; k++) {
      const c = text[k];
      if (c === "\\") k++;
      else if (c === "`") {
        blank(start, k);
        return { end: k + 1, closed: true };
      } else if (c === "$" && text[k + 1] === "{") {
        blank(start, k);
        return { end: k + 2, closed: false };
      }
    }
    blank(start, n);
    return { end: n, closed: true };
  };
  const braces = [];
  const enterTemplate = (start) => {
    const found = template(start);
    if (found.closed) push(LITERAL);
    else {
      braces.push(0);
      push("{");
    }
    return found.end;
  };
  let i = 0;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (/\s/.test(c)) {
      i++;
    } else if (c === "/" && next === "/") {
      let k = i;
      while (k < n && !isLineEnd(text[k])) k++;
      blank(i, k);
      i = k;
    } else if (c === "/" && next === "*") {
      const close = text.indexOf("*/", i + 2);
      const k = close < 0 ? n : close + 2;
      blank(i, k);
      i = k;
    } else if (c === "'" || c === '"') {
      let k = i + 1;
      while (k < n && text[k] !== c && !isLineEnd(text[k])) k += text[k] === "\\" ? 2 : 1;
      const end = Math.min(k, n);
      const modulePlace = prev === "from" || prev === "import" || prev === "(" && (before === "import" || before === "require");
      if (!modulePlace) blank(i + 1, end);
      i = end < n && text[end] === c ? end + 1 : end;
      push(LITERAL);
    } else if (c === "`") {
      i = enterTemplate(i + 1);
    } else if (c === "}" && braces.length > 0 && braces[braces.length - 1] === 0) {
      braces.pop();
      i = enterTemplate(i + 1);
    } else if (c === "/" && text[i - 1] !== "<" && next !== ">" && (prev === "" || REGEX_AFTER.has(prev))) {
      let k = i + 1;
      let inClass = false;
      let closed = false;
      while (k < n && !isLineEnd(text[k])) {
        const e = text[k];
        if (e === "\\") {
          k += k + 1 < n && !isLineEnd(text[k + 1]) ? 2 : 1;
          continue;
        }
        if (inClass) {
          if (e === "]") inClass = false;
        } else if (e === "[") inClass = true;
        else if (e === "/") {
          closed = true;
          break;
        }
        k++;
      }
      blank(i + 1, k);
      i = closed ? k + 1 : k;
      push(LITERAL);
    } else if (isWordChar(c)) {
      let k = i;
      while (k < n && isWordChar(text[k])) k++;
      push(text.slice(i, k));
      i = k;
    } else {
      if (braces.length > 0) {
        if (c === "{") braces[braces.length - 1]++;
        else if (c === "}") braces[braces.length - 1]--;
      }
      push(c);
      i++;
    }
  }
  return out.join("");
}
var STATIC = /(?<![.\w$])(?:import|export)\s+(?:type\s+)?[\w*$\s{},]*?\s*from\s*(['"])([^'"\n]+)\1/g;
var SIDE = /(?<![.\w$])import\s*(['"])([^'"\n]+)\1/g;
var DYN = /(?<![.\w$])import\s*\(\s*(['"])([^'"\n]+)\1\s*[,)]/g;
var REQ = /(?<![.\w$])require\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
var REQ_TS = /(?<![.\w$])import\s+[\w$]+\s*=\s*require\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
function pathsFound(text, ts) {
  const out = [];
  for (const expression of [STATIC, SIDE, DYN, ts ? REQ_TS : REQ]) {
    for (const match of text.matchAll(expression)) out.push({ path: match[2], at: match.index });
  }
  return out;
}
function fileImports(text, ts) {
  const read = pathsFound(erased(text), ts);
  const left = /* @__PURE__ */ new Map();
  for (const f of read) left.set(f.path, (left.get(f.path) ?? 0) + 1);
  const firstAt = /* @__PURE__ */ new Map();
  const extra = /* @__PURE__ */ new Set();
  for (const f of pathsFound(text, ts)) {
    firstAt.set(f.path, Math.min(firstAt.get(f.path) ?? f.at, f.at));
    const count2 = left.get(f.path) ?? 0;
    if (count2 > 0) left.set(f.path, count2 - 1);
    else extra.add(f.path);
  }
  const onlyWritten = [...extra].map((path) => ({ path, at: firstAt.get(path) })).sort((a, b) => a.at - b.at);
  return { read, onlyWritten };
}
var STRING = String.raw`"(?:\\.|[^"\\])*"`;
var COMMENT = new RegExp(String.raw`${STRING}|//[^\n\r]*|/\*[\s\S]*?(?:\*/|$)`, "g");
var LAST_COMMA = new RegExp(String.raw`${STRING}|,(?=\s*[}\]])`, "g");
function parseConfigJson(text) {
  const plain2 = text.replace(COMMENT, (m) => m[0] === '"' ? m : " ").replace(LAST_COMMA, (m) => m[0] === '"' ? m : "");
  try {
    return JSON.parse(plain2);
  } catch {
    return void 0;
  }
}
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isOutside = (path) => /^(\.\.(\/|$)|\/)/.test(path);
function jsFacts(repo, owners, texts, isFile) {
  const fileCache = /* @__PURE__ */ new Map();
  const fileThere = (path) => {
    if (isOutside(path)) return false;
    if (!fileCache.has(path)) fileCache.set(path, isFile(path));
    return fileCache.get(path);
  };
  const reasons = /* @__PURE__ */ new Map();
  const note = (path, reason) => {
    if (!reasons.has(path)) reasons.set(path, reason);
  };
  const references = /* @__PURE__ */ new Set();
  const parsed = /* @__PURE__ */ new Map();
  const read = (path) => {
    if (!parsed.has(path)) {
      let value;
      try {
        value = parseConfigJson(readFileSync2(join2(repo, path), "utf8"));
      } catch {
        value = void 0;
      }
      parsed.set(path, isObj(value) ? value : void 0);
    }
    return parsed.get(path);
  };
  const load = (path, line) => {
    const value = read(path);
    if (value === void 0) {
      note(path, "it is not JSON");
      return null;
    }
    const dir = posix.dirname(path);
    let aliases = {};
    const written = typeof value.extends === "string" ? [value.extends] : Array.isArray(value.extends) ? value.extends : [];
    for (const target of written) {
      if (typeof target !== "string" || !(target.startsWith("./") || target.startsWith("../"))) continue;
      let file = posix.join(dir, target);
      if (!fileThere(file) && !file.endsWith(".json") && fileThere(`${file}.json`)) file = `${file}.json`;
      if (!fileThere(file)) {
        note(path, `extends ${JSON.stringify(target)} is not a file`);
        continue;
      }
      if (line.includes(file)) continue;
      const parent = load(file, [...line, file]);
      if (parent !== null) aliases = { ...aliases, ...parent };
    }
    const options = isObj(value.compilerOptions) ? value.compilerOptions : {};
    if (typeof options.baseUrl === "string") aliases = { ...aliases, baseUrl: posix.join(dir, options.baseUrl) };
    if (isObj(options.paths)) {
      const entries = Object.entries(options.paths).filter(([, values]) => Array.isArray(values)).map(([key, values]) => [key, values.filter((v) => typeof v === "string")]);
      aliases = { ...aliases, paths: { entries, dir } };
    }
    return aliases;
  };
  const configOf2 = /* @__PURE__ */ new Map();
  const configFor = (dir) => {
    if (configOf2.has(dir)) return configOf2.get(dir);
    const place = (name) => dir === "." ? name : `${dir}/${name}`;
    let aliases;
    const file = [place("tsconfig.json"), place("jsconfig.json")].find(fileThere);
    if (file !== void 0) {
      aliases = load(file, [file]);
      const value = read(file);
      if (aliases !== null && Array.isArray(value?.references) && value.references.length > 0 && aliases.baseUrl === void 0 && aliases.paths === void 0) {
        references.add(file);
      }
    } else aliases = dir === "." ? null : configFor(posix.dirname(dir));
    configOf2.set(dir, aliases);
    return aliases;
  };
  const fileFor = (path) => {
    const tries = [];
    if (path.endsWith(".js")) tries.push(...[".ts", ".tsx", ".d.ts"].map((e) => path.slice(0, -3) + e));
    else if (path.endsWith(".jsx")) tries.push(...[".tsx", ".d.ts"].map((e) => path.slice(0, -4) + e));
    const exts = [".ts", ".tsx", ".d.ts", ".js", ".jsx"];
    tries.push(path, ...exts.map((e) => path + e), ...exts.map((e) => posix.join(path, `index${e}`)));
    return tries.map((p2) => posix.normalize(p2)).find(fileThere) ?? null;
  };
  const resolve2 = (from, path) => {
    if (/^\.\.?(\/|$)/.test(path)) {
      return fileFor(posix.join(posix.dirname(from), path)) ?? "missing";
    }
    const aliases = configFor(posix.dirname(from));
    if (aliases === null || path.startsWith("/")) return null;
    if (aliases.paths !== void 0) {
      let key = aliases.paths.entries.find(([k]) => !k.includes("*") && k === path);
      let star = "";
      if (key === void 0) {
        let longest = -1;
        for (const entry of aliases.paths.entries) {
          const parts = entry[0].split("*");
          if (parts.length !== 2) continue;
          const [head, tail] = parts;
          if (path.length < head.length + tail.length || !path.startsWith(head) || !path.endsWith(tail)) continue;
          if (head.length > longest) {
            longest = head.length;
            key = entry;
            star = path.slice(head.length, path.length - tail.length);
          }
        }
      }
      if (key !== void 0) {
        const base = aliases.baseUrl ?? aliases.paths.dir;
        for (const value of key[1]) {
          if (value.startsWith("/")) continue;
          const found = fileFor(posix.join(base, key[0].includes("*") ? value.replace("*", star) : value));
          if (found !== null) return found;
        }
        return "missing";
      }
    }
    if (aliases.baseUrl !== void 0) return fileFor(posix.join(aliases.baseUrl, path));
    return null;
  };
  let notResolved = 0;
  const pairs = /* @__PURE__ */ new Map();
  const onlyWritten = /* @__PURE__ */ new Map();
  const ownerOf = (file) => file === null || file === "missing" ? null : owners.get(file) ?? null;
  const add = (map, from, to, value) => {
    if (to === null || to === from) return;
    const row = map.get(from) ?? /* @__PURE__ */ new Map();
    map.set(from, row);
    if (!row.has(to)) row.set(to, value);
  };
  for (const [file, text] of texts) {
    const from = owners.get(file);
    configFor(posix.dirname(file));
    const found = fileImports(text, isTs(file));
    const counted = /* @__PURE__ */ new Set();
    for (const f of found.read) {
      const target = resolve2(file, f.path);
      if (target === "missing" && !counted.has(f.path)) {
        counted.add(f.path);
        notResolved++;
      }
      add(pairs, from, ownerOf(target), file);
    }
    for (const f of found.onlyWritten) add(onlyWritten, from, ownerOf(resolve2(file, f.path)), { file, path: f.path });
  }
  const configs = [
    ...[...reasons.keys()].sort(byCodeUnit).map((path) => ({
      code: "tsconfig-not-read",
      path,
      message: `${path} is not read: ${reasons.get(path)}`
    })),
    ...[...references].sort(byCodeUnit).map((path) => ({
      code: "tsconfig-references-not-followed",
      path,
      message: `${path} has references, which are not followed, and no paths or baseUrl, so aliases in the referenced configs are not used`
    }))
  ];
  return { files: texts.size, notResolved, pairs, onlyWritten, configs };
}

// src/measure.ts
var byCodeUnit2 = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function listFiles(repo, prunedDirs) {
  const out = [];
  const visit = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = prefix + entry.name;
      if (entry.isDirectory()) {
        if (!prunedDirs.has(entry.name)) visit(join3(dir, entry.name), path + "/");
      } else if (entry.isFile()) {
        out.push(path);
      }
    }
  };
  visit(repo, "");
  return out.sort(byCodeUnit2);
}
function extensionOf(path) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1);
}
function hasDotSegment(path) {
  return path.split("/").some((s) => s.startsWith("."));
}
var Rules = class {
  constructor(config) {
    this.config = config;
    const rules = config.languages.map((l) => LANGUAGES[l]);
    this.prunedDirs = /* @__PURE__ */ new Set([".git", ...rules.flatMap((r) => r.dependencyDirs)]);
    this.buildOutputDirs = new Set(rules.flatMap((r) => r.buildOutputDirs));
    this.codeExtSet = new Set(rules.flatMap((r) => r.codeExts));
    this.roots = new GlobSet(config.roots);
    this.mappers = new GlobSet(rules.flatMap((r) => r.mapperPatterns));
    this.userWatch = config.watch === null ? null : new GlobSet(config.watch);
    this.skip = new GlobSet(config.skip);
    this.testRules = rules.map((r) => ({
      codeExts: new Set(r.codeExts),
      patterns: new GlobSet(r.testPatterns)
    }));
    this.javaTests = config.languages.includes("java") ? new GlobSet(LANGUAGES.java.testPatterns) : null;
  }
  config;
  prunedDirs;
  buildOutputDirs;
  codeExtSet;
  roots;
  mappers;
  userWatch;
  skip;
  testRules;
  javaTests;
  // A directory prefix of `path` (its first `n` segments) is a source root.
  rootEndsBefore(segments, n) {
    for (let j = 1; j <= n; j++) {
      if (this.roots.matches(segments.slice(0, j).join("/"))) return true;
    }
    return false;
  }
  underRoot(path) {
    const segments = path.split("/");
    return this.rootEndsBefore(segments, segments.length - 1);
  }
  // A build-output directory name comes before any source-root prefix.
  inBuildOutput(path) {
    const segments = path.split("/");
    for (let i = 0; i < segments.length - 1; i++) {
      if (this.buildOutputDirs.has(segments[i]) && !this.rootEndsBefore(segments, i)) {
        return true;
      }
    }
    return false;
  }
  matchesMapperGlob(path) {
    return this.mappers.matches(path);
  }
  // Test patterns apply to each language's own code extensions; mapper XML
  // takes only the java test patterns.
  isTest(path) {
    const ext = extensionOf(path);
    if (this.testRules.some((t) => t.codeExts.has(ext) && t.patterns.matches(path))) {
      return true;
    }
    return this.javaTests !== null && this.matchesMapperGlob(path) && this.javaTests.matches(path);
  }
  inDefaultWatch(path) {
    if (hasDotSegment(path) || this.inBuildOutput(path)) return false;
    const ext = extensionOf(path);
    const { languages } = this.config;
    if (languages.includes("js") && LANGUAGES.js.codeExts.includes(ext)) return true;
    if (languages.includes("java")) {
      if (LANGUAGES.java.codeExts.includes(ext) && this.underRoot(path)) return true;
      if (this.matchesMapperGlob(path)) return true;
    }
    return false;
  }
  // Not watched for a reason the config states: skip, home, or a test file.
  excluded(path) {
    return this.skip.matches(path) || isUnder(path, this.config.home) || !this.config.tests && this.isTest(path);
  }
  isWatched(path) {
    const inWatch = this.userWatch ? this.userWatch.matches(path) : this.inDefaultWatch(path);
    return inWatch && !this.excluded(path);
  }
  // Code the language rules recognise but the watch set does not hold.
  isUnwatched(path) {
    if (hasDotSegment(path) || this.inBuildOutput(path)) return false;
    if (!this.codeExtSet.has(extensionOf(path)) && !this.matchesMapperGlob(path)) return false;
    return !this.isWatched(path) && !this.excluded(path);
  }
};
function isPlainFile(repo, path) {
  const segments = path.split("/");
  try {
    for (let i = 1; i <= segments.length; i++) {
      const stat = lstatSync(join3(repo, ...segments.slice(0, i)), { throwIfNoEntry: false });
      if (stat === void 0 || stat.isSymbolicLink()) return false;
      if (i === segments.length) return stat.isFile();
      if (!stat.isDirectory()) return false;
    }
  } catch {
    return false;
  }
  return false;
}
function strongestIn(plan) {
  const patterns = plan.flatMap(
    (part) => part.paths.map((p2) => ({ id: part.id, pattern: p2, regex: compileGlob(p2), strength: strength(p2) }))
  );
  return (path) => {
    let best = -1;
    let matched = /* @__PURE__ */ new Map();
    for (const p2 of patterns) {
      if (!p2.regex.test(path)) continue;
      if (p2.strength > best) {
        best = p2.strength;
        matched = /* @__PURE__ */ new Map([[p2.id, p2.pattern]]);
      } else if (p2.strength === best && !matched.has(p2.id)) {
        matched.set(p2.id, p2.pattern);
      }
    }
    return matched;
  };
}
function ownersIfMade(config, plan) {
  const rules = new Rules(config);
  const strongest = strongestIn(plan);
  return (path) => {
    const dirs = path.split("/").slice(0, -1);
    if (dirs.some((d) => rules.prunedDirs.has(d)) || !rules.isWatched(path)) return null;
    return [...strongest(path).keys()];
  };
}
function unownedTest(config, plan) {
  const owners = ownersIfMade(config, plan);
  return (path) => owners(path)?.length === 0;
}
function measure(repo, config, plan) {
  const rules = new Rules(config);
  const files = listFiles(repo, rules.prunedDirs);
  const strongest = strongestIn(plan);
  const totals = new Map(plan.map((p2) => [p2.id, { files: 0, lines: 0 }]));
  const orphans = [];
  const contested = [];
  const unwatched = [];
  const owners = /* @__PURE__ */ new Map();
  const wonBy = /* @__PURE__ */ new Map();
  const lines = /* @__PURE__ */ new Map();
  const java = /* @__PURE__ */ new Map();
  const js = /* @__PURE__ */ new Map();
  let watchedFiles = 0;
  for (const path of files) {
    if (!rules.isWatched(path)) {
      if (rules.isUnwatched(path)) unwatched.push(path);
      continue;
    }
    watchedFiles++;
    const matched = strongest(path);
    if (matched.size === 0) {
      orphans.push(path);
      owners.set(path, null);
      continue;
    }
    const ids = [...matched.keys()].sort(byCodeUnit2);
    if (ids.length > 1) contested.push({ path, parts: ids });
    owners.set(path, ids[0]);
    wonBy.set(path, matched.get(ids[0]));
    const total = totals.get(ids[0]);
    total.files++;
    const bytes = readFileSync3(join3(repo, path));
    lines.set(path, lineTotal(bytes));
    total.lines += lines.get(path);
    if (path.endsWith(".java")) java.set(path, javaFile(bytes.toString("utf8")));
    if (isJsRead(path) && ids.length === 1) js.set(path, bytes.toString("utf8"));
  }
  return {
    parts: plan.map((p2) => ({ id: p2.id, ...totals.get(p2.id) })),
    orphans,
    contested,
    unwatched,
    watchedFiles,
    owners,
    wonBy,
    lines,
    java,
    js
  };
}

// src/draft.ts
var DraftError = class extends Error {
};
var BUILD_MARKERS = /* @__PURE__ */ new Set(["pom.xml", "build.gradle", "build.gradle.kts"]);
var MAIN_ROOTS = ["src/main/java", "src/main/kotlin"];
var TEST_ROOTS = ["src/test/java", "src/test/kotlin"];
var ROOT_FORM = /^(?:(.*)\/)?src\/(?:main|test)\/(?:java|kotlin)$/;
var MAPPER_RELATIVE = new GlobSet(["**/mapper/**/*.xml", "**/*Mapper.xml"]);
var MAPPER_NS_ATTR = /<mapper\b[^>]*?\bnamespace\s*=\s*(?:"([^"]*)"|'([^']*)')/;
var LAYER_NAMES = /* @__PURE__ */ new Set([
  "controller",
  "dao",
  "domain",
  "dto",
  "entity",
  "mapper",
  "model",
  "repository",
  "service",
  "vo"
]);
var FIRST_WORD = /^[A-Z][a-z0-9]+/;
var segs = (p2) => p2 === "" ? [] : p2.split("/");
var dirOf = (p2) => {
  const i = p2.lastIndexOf("/");
  return i < 0 ? "" : p2.slice(0, i);
};
var baseOf = (p2) => p2.slice(p2.lastIndexOf("/") + 1);
var stem = (name) => {
  const i = name.lastIndexOf(".");
  return i <= 0 ? name : name.slice(0, i);
};
var joinPath = (a, b) => a === "" ? b : b === "" ? a : `${a}/${b}`;
var isAncestor = (dir, path) => dir === "" ? path !== "" : isUnder(path, dir);
var strip = (path, dir) => dir === "" ? path : path.slice(dir.length + 1);
var sorted = (items) => [...new Set(items)].sort(byCodeUnit2);
function asGlobLiteral(path) {
  return path.replace(/[*?[{]/g, (c) => `[${c}]`);
}
function normalizeId(text) {
  const id = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return id === "" ? "top" : id;
}
function isRealDir(repo, path) {
  try {
    return lstatSync2(join4(repo, path), { throwIfNoEntry: false })?.isDirectory() ?? false;
  } catch {
    return false;
  }
}
function newPart(kind, fields2 = {}) {
  return {
    kind,
    module: null,
    common: false,
    modulePart: false,
    path: "",
    files: [],
    received: false,
    moduleContent: false,
    dirPattern: false,
    exactPaths: false,
    topDirs: /* @__PURE__ */ new Set(),
    alive: true,
    forward: null,
    id: "",
    mapperFiles: [],
    extra: [],
    ...fields2
  };
}
var linesOf = (files) => files.reduce((sum, f) => sum + f.lines, 0);
var moduleName = (m) => m.path === "" ? "." : m.path;
var layerOf = (f) => f.module !== null && f.root !== null && ["java", "kt"].includes(extensionOf(f.path)) ? segs(dirOf(strip(f.rel, f.module.commonPackage))).find((s) => LAYER_NAMES.has(s)) : void 0;
function compareParts(a, b) {
  if (a.kind !== b.kind) return a.kind - b.kind;
  if (a.kind === 1) {
    const byModule = byCodeUnit2(moduleName(a.module), moduleName(b.module));
    if (byModule !== 0) return byModule;
  }
  return byCodeUnit2(a.path, b.path);
}
function readRawConfig(repo) {
  const file = join4(repo, CONFIG_FILE);
  return existsSync2(file) ? JSON.parse(readFileSync4(file, "utf8")) : {};
}
function checkRoot(repo, root, where) {
  const parts = root.split("/").filter((s) => s !== "" && s !== ".");
  if (root.startsWith("/") || parts.length === 0 || parts.includes("..")) {
    throw new DraftError(`${where} "${root}" is not a directory inside the repository`);
  }
  const path = parts.join("/");
  if (!isRealDir(repo, path)) {
    throw new DraftError(`${where} "${root}" is not a directory inside the repository`);
  }
  return path;
}
function literalRoot(value) {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === "[" && value[i + 2] === "]") {
      out += value[i + 1];
      i += 2;
    } else if ("*?[{".includes(c)) {
      throw new DraftError(
        `roots in ${CONFIG_FILE} "${value}" is a glob; draft reads each root as one directory and does not expand globs, because it does not look at build files for given roots`
      );
    } else {
      out += c;
    }
  }
  return out;
}
function checkRoots(repo, values, where, read) {
  const roots = values.map((v) => checkRoot(repo, read(v), where));
  const repeated = roots.find((r, i) => roots.indexOf(r) !== i);
  if (repeated !== void 0) throw new DraftError(`${where} names "${repeated}" more than once`);
  return sorted(roots);
}
function chooseLanguages(repo, options, config, raw) {
  if (options.languages !== null) {
    const known = Object.keys(LANGUAGES);
    for (const name of options.languages) {
      if (!known.includes(name)) {
        throw new DraftError(`unknown language "${name}"; known: ${known.sort().join(", ")}`);
      }
    }
    if (new Set(options.languages).size !== options.languages.length) {
      throw new DraftError("--language names a language more than once");
    }
    return { languages: sorted(options.languages), source: "command line" };
  }
  if (raw.languages !== void 0) return { languages: config.languages, source: "codeplan.json" };
  const detected = Object.keys(LANGUAGES).filter((l) => LANGUAGES[l].detect.some((f) => existsSync2(join4(repo, f)))).sort(byCodeUnit2);
  if (detected.length > 0) return { languages: detected, source: "detected" };
  return { languages: ["js"], source: "default" };
}
function findModules(repo, files, given, tests, rules) {
  const make = (path, roots, resources) => ({
    path,
    roots: sorted(roots),
    resources,
    code: [],
    mappers: [],
    commonPackage: "",
    start: null
  });
  if (given !== null) {
    const perDir = /* @__PURE__ */ new Map();
    for (const root of given) {
      const match = ROOT_FORM.exec(root);
      const dir = match ? match[1] ?? "" : root;
      const entry = perDir.get(dir) ?? { roots: [], dForm: false };
      entry.roots.push(root);
      entry.dForm ||= match !== null;
      perDir.set(dir, entry);
    }
    return sorted(perDir.keys()).map((dir) => {
      const { roots, dForm } = perDir.get(dir);
      const resources = joinPath(dir, "src/main/resources");
      return make(dir, roots, dForm && isRealDir(repo, resources) ? resources : null);
    });
  }
  const candidates = sorted(files.filter((f) => BUILD_MARKERS.has(baseOf(f))).map(dirOf));
  const modules = [];
  for (const dir of candidates) {
    if (hasDotSegment(dir)) continue;
    if (dir !== "" && rules.inBuildOutput(`${dir}/x`)) continue;
    const rootNames = tests ? [...MAIN_ROOTS, ...TEST_ROOTS] : MAIN_ROOTS;
    const roots = rootNames.map((r) => joinPath(dir, r)).filter((r) => isRealDir(repo, r));
    const resourcesPath = joinPath(dir, "src/main/resources");
    const resources = isRealDir(repo, resourcesPath) ? resourcesPath : null;
    const hasMapper = resources !== null && files.some((f) => isUnder(f, resources) && isMapperXml(repo, f, strip(f, resources)) !== null);
    if (roots.length === 0 && !hasMapper) continue;
    modules.push(make(dir, roots, resources));
  }
  return modules;
}
var namespaces = /* @__PURE__ */ new Map();
function readNamespace(repo, path) {
  const key = join4(repo, path);
  if (!namespaces.has(key)) {
    const match = MAPPER_NS_ATTR.exec(readFileSync4(key, "utf8"));
    const value = match ? match[1] ?? match[2] ?? "" : "";
    namespaces.set(key, value.trim() === "" ? null : value.trim());
  }
  return namespaces.get(key);
}
function isMapperXml(repo, path, rel) {
  if (extensionOf(path) !== "xml" || hasDotSegment(rel)) return null;
  const namespace = readNamespace(repo, path);
  if (MAPPER_RELATIVE.matches(rel)) return { outsidePattern: false, namespace };
  return namespace === null ? null : { outsidePattern: true, namespace };
}
function commonPackage(rels) {
  let cp = "";
  for (; ; ) {
    let hasFile = false;
    const subdirs = /* @__PURE__ */ new Set();
    for (const rel of rels) {
      const rest = segs(strip(rel, cp));
      if (rest.length === 1) hasFile = true;
      else subdirs.add(rest[0]);
    }
    if (hasFile || subdirs.size !== 1) return cp;
    cp = joinPath(cp, [...subdirs][0]);
  }
}
var keysAtDepth = (dirs) => (d) => new Set(dirs.map((dir) => segs(dir).slice(0, d).join("/")));
function startDepth(at, maxParts) {
  let depth = 1;
  for (; ; ) {
    const current = at(depth);
    const next = at(depth + 1);
    const same = next.size === current.size && [...next].every((k) => current.has(k));
    if (next.size > maxParts || same) return depth;
    depth++;
  }
}
function groupAtDepth(items, dirOfItem, depth) {
  const groups = /* @__PURE__ */ new Map();
  for (const item of items) {
    const key = segs(dirOfItem(item)).slice(0, depth).join("/");
    groups.set(key, [...groups.get(key) ?? [], item]);
  }
  return groups;
}
function draft(repo, options) {
  namespaces.clear();
  const config = readConfig(repo);
  const raw = readRawConfig(repo);
  const { maxParts } = options;
  const { languages, source: languageSource } = chooseLanguages(repo, options, config, raw);
  let given = null;
  let rootSource;
  if (options.roots !== null) {
    given = checkRoots(repo, options.roots, "--root", (r) => r);
    rootSource = "command line";
  } else if (raw.roots !== void 0) {
    given = checkRoots(repo, config.roots, `roots in ${CONFIG_FILE}`, literalRoot);
    rootSource = "codeplan.json";
  }
  const java = languages.includes("java");
  const codeExts = sorted(languages.flatMap((l) => LANGUAGES[l].codeExts));
  const codeExtSet = new Set(codeExts);
  const languageRoots = languages.flatMap((l) => [
    ...LANGUAGES[l].mainRootGlobs,
    ...config.tests ? LANGUAGES[l].testRootGlobs : []
  ]);
  const rules = new Rules({
    ...config,
    languages,
    watch: null,
    roots: given !== null ? given.map(asGlobLiteral) : languageRoots
  });
  const all = listFiles(repo, rules.prunedDirs);
  const modules = java ? findModules(repo, all, given, config.tests, rules) : [];
  const moduleCount = modules.length;
  const many = moduleCount > maxParts;
  const rootIndex = modules.flatMap((m) => m.roots.map((root) => ({ root, module: m }))).sort((a, b) => b.root.length - a.root.length);
  const resourcesIndex = modules.filter((m) => m.resources !== null).sort((a, b) => b.resources.length - a.resources.length);
  const languageRootWatch = many && given === null ? languageRoots.flatMap((r) => codeExts.map((e) => `${r}/**/*.${e}`)) : [];
  const languageRootSet = new GlobSet(languageRootWatch);
  const lineCount = (path) => lineTotal(readFileSync4(join4(repo, path)));
  const collected = [];
  const outside = [];
  for (const path of all) {
    const ext = extensionOf(path);
    const inRoot = codeExtSet.has(ext) ? rootIndex.find((r) => isUnder(path, r.root)) : void 0;
    if (inRoot) {
      const rel = strip(path, inRoot.root);
      if (hasDotSegment(rel) || rules.excluded(path)) continue;
      const rec = {
        path,
        lines: lineCount(path),
        module: inRoot.module,
        root: inRoot.root,
        rel,
        namespace: null,
        outsidePattern: false
      };
      inRoot.module.code.push(rec);
      collected.push(rec);
      continue;
    }
    const inResources = resourcesIndex.find((m) => isUnder(path, m.resources));
    if (inResources) {
      const rel = strip(path, inResources.resources);
      const mapper = isMapperXml(repo, path, rel);
      if (mapper !== null) {
        if (rules.excluded(path)) continue;
        const rec = {
          path,
          lines: lineCount(path),
          module: inResources,
          root: null,
          rel,
          ...mapper
        };
        inResources.mappers.push(rec);
        collected.push(rec);
        continue;
      }
    }
    const byDefault = rules.isWatched(path) || rules.isUnwatched(path);
    if (byDefault || languageRootSet.matches(path) && !rules.excluded(path)) {
      const rec = {
        path,
        lines: lineCount(path),
        module: null,
        root: null,
        rel: path,
        namespace: null,
        outsidePattern: false
      };
      outside.push(rec);
      collected.push(rec);
    }
  }
  const underGiven = (path) => given !== null && given.some((r) => isUnder(path, r));
  const fromBuildOutput = collected.filter(
    (f) => rules.inBuildOutput(f.path) && !underGiven(f.path)
  ).length;
  for (const m of modules) m.commonPackage = commonPackage(m.code.map((f) => f.rel));
  const nameParts = [];
  const byName = /* @__PURE__ */ new Map();
  if (options.partsByName !== null) {
    const perWord = /* @__PURE__ */ new Map();
    for (const f of modules.flatMap((m) => m.code)) {
      const layer = layerOf(f);
      const word = FIRST_WORD.exec(baseOf(f.path))?.[0];
      if (layer === void 0 || word === void 0) continue;
      const entry = perWord.get(word) ?? { files: [], layers: /* @__PURE__ */ new Set() };
      entry.files.push(f);
      entry.layers.add(layer);
      perWord.set(word, entry);
    }
    const patterns = [];
    for (const word of sorted(perWord.keys())) {
      const { files, layers } = perWord.get(word);
      if (files.length < options.partsByName || layers.size < 2) continue;
      const part = newPart(3, {
        path: word,
        extra: sorted(files.map((f) => `${asGlobLiteral(dirOf(f.path))}/${word}*`))
      });
      nameParts.push(part);
      for (const p2 of part.extra) patterns.push({ part, regex: compileGlob(p2), strength: strength(p2) });
    }
    patterns.sort((a, b) => b.strength - a.strength);
    for (const f of [...modules.flatMap((m) => m.code), ...outside]) {
      const part = patterns.find((p2) => p2.regex.test(f.path))?.part;
      if (part === void 0) continue;
      part.files.push(f);
      byName.set(f, part);
    }
  }
  const remaining = (files) => files.filter((f) => !byName.has(f));
  const foldLimit = Math.max(1, maxParts - nameParts.length);
  const parts = [];
  const outsideGroup = [];
  if (many) {
    const nonRoot = modules.filter((m) => m.path !== "").sort((a, b) => b.path.length - a.path.length);
    const extraFiles = /* @__PURE__ */ new Map();
    for (const f of remaining(outside)) {
      const home = f.path.includes("/") ? nonRoot.find((m) => isUnder(f.path, m.path)) : void 0;
      if (home) extraFiles.set(home, [...extraFiles.get(home) ?? [], f]);
      else outsideGroup.push(f);
    }
    for (const m of modules) {
      const extra = extraFiles.get(m) ?? [];
      const code = remaining(m.code);
      const onlyMappers = m.code.length === 0 && m.mappers.length > 0;
      if (code.length + extra.length === 0 && !onlyMappers) continue;
      const part = newPart(1, {
        module: m,
        modulePart: true,
        files: [...code, ...extra],
        dirPattern: extra.length > 0
      });
      m.start = part;
      parts.push(part);
    }
  } else {
    outsideGroup.push(...remaining(outside));
    for (const m of modules) {
      if (m.code.length === 0) {
        if (m.mappers.length > 0) {
          const part = newPart(1, { module: m, common: true });
          m.start = part;
          parts.push(part);
        }
        continue;
      }
      const code = remaining(m.code);
      const dirFor = (f) => dirOf(strip(f.rel, m.commonPackage));
      const depth = startDepth(keysAtDepth(code.map(dirFor)), foldLimit);
      for (const [key, files] of groupAtDepth(code, dirFor, depth)) {
        const part = newPart(1, { module: m, common: key === "", path: key, files });
        if (part.common) m.start = part;
        parts.push(part);
      }
    }
  }
  if (outsideGroup.length > 0) {
    const resourcesDirOf = (f) => resourcesIndex.find((m) => isUnder(f.path, m.resources))?.resources ?? null;
    const keyAt = (f, d) => resourcesDirOf(f) ?? segs(dirOf(f.path)).slice(0, d).join("/");
    const depth = startDepth((d) => new Set(outsideGroup.map((f) => keyAt(f, d))), foldLimit);
    const groups = /* @__PURE__ */ new Map();
    for (const f of outsideGroup) {
      const key = keyAt(f, depth);
      groups.set(key, [...groups.get(key) ?? [], f]);
    }
    for (const [key, files] of groups) {
      if (key === "") parts.push(newPart(0, { files }));
      else parts.push(newPart(2, { path: key, files, exactPaths: resourcesDirOf(files[0]) === key }));
    }
  }
  const alive = () => parts.filter((p2) => p2.alive);
  const place = (p2) => p2.modulePart ? p2.module.path : p2.path;
  const levelOf = (p2) => p2.modulePart ? 0 : segs(p2.path).length;
  const topHasAll = (top) => top.moduleContent || moduleCount === 0 && top.received;
  const sameSpace = (a, x) => {
    if (many) return !(a.modulePart && a.module.path === "");
    return x.kind === 1 ? a.kind === 1 && a.module === x.module : a.kind !== 1;
  };
  const covers = (a, x) => {
    if (a.kind === 2) return true;
    if (a.kind === 0) return topHasAll(a) || a.topDirs.has(segs(place(x))[0] ?? "");
    if (a.modulePart) return true;
    return !a.common || a.received;
  };
  const add = (part) => {
    parts.push(part);
    return part;
  };
  const topOrNew = () => alive().find((p2) => p2.kind === 0) ?? add(newPart(0));
  const upperPartOf = (x) => {
    const up = dirOf(place(x));
    if (!many && x.kind === 1) {
      const m = x.module;
      const found = alive().find((p2) => p2.kind === 1 && p2.module === m && p2.path === up);
      if (found) return found;
      const created = add(newPart(1, { module: m, common: up === "", path: up }));
      if (created.common) m.start = created;
      return created;
    }
    if (up === "") return topOrNew();
    return alive().find((p2) => p2.kind !== 0 && sameSpace(p2, x) && place(p2) === up) ?? add(newPart(2, { path: up }));
  };
  const target = (x) => {
    if (x.common) return topOrNew();
    let best = null;
    for (const a of alive()) {
      if (a === x || !sameSpace(a, x) || !isAncestor(place(a), place(x)) || !covers(a, x)) continue;
      if (best === null || place(a).length > place(best).length) best = a;
    }
    return best ?? upperPartOf(x);
  };
  const merge = (x, into) => {
    into.files.push(...x.files);
    into.received = true;
    if (x.kind === 1 || x.moduleContent) into.moduleContent = true;
    if (into.kind === 0 && x.kind === 2) into.topDirs.add(segs(x.path)[0]);
    if (into.modulePart) into.dirPattern = true;
    x.alive = false;
    x.forward = into;
  };
  const eligible = () => {
    const now = alive();
    if (many) {
      const moduleParts = now.filter((p2) => p2.modulePart && p2.module.path !== "");
      const dirs = now.filter((p2) => p2.kind === 2 && (!p2.received || moduleParts.length === 0));
      return [...moduleParts, ...dirs];
    }
    const early = now.filter((p2) => p2.kind === 2 || p2.kind === 1 && !p2.common);
    if (early.length > 0 || moduleCount !== 1) return early;
    return now.filter((p2) => p2.common);
  };
  const foldOrder = (a, b) => linesOf(a.files) - linesOf(b.files) || levelOf(b) - levelOf(a) || compareParts(a, b);
  while (alive().length > foldLimit) {
    const candidates = eligible();
    if (candidates.length === 0) break;
    const x = candidates.sort(foldOrder)[0];
    merge(x, target(x));
  }
  const final = [...alive().sort(compareParts), ...nameParts];
  const notes = [];
  const used = /* @__PURE__ */ new Set();
  for (const p2 of final) {
    let base;
    if (p2.kind === 0) base = "top";
    else if (p2.kind !== 1) base = normalizeId(p2.path);
    else {
      const m = p2.module;
      const name = m.path === "" ? "top" : normalizeId(m.path);
      if (p2.modulePart) base = name;
      else if (moduleCount >= 2) base = p2.common ? name : normalizeId(`${name}-${p2.path}`);
      else if (p2.common) base = m.commonPackage === "" ? name : normalizeId(segs(m.commonPackage).at(-1));
      else base = normalizeId(p2.path);
    }
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    p2.id = id;
  }
  const zoneOf = (p2) => {
    if (moduleCount === 0) return p2.kind === 0 ? void 0 : segs(p2.path)[0];
    if (moduleCount === 1) return void 0;
    if (!many) return p2.kind === 1 ? p2.module.path === "" ? "top" : p2.module.path : void 0;
    if (p2.modulePart) return p2.module.path === "" ? "top" : segs(p2.module.path)[0];
    return p2.kind === 2 ? segs(p2.path)[0] : void 0;
  };
  const resolve2 = (p2) => p2.forward ? resolve2(p2.forward) : p2;
  const ownerOf = /* @__PURE__ */ new Map();
  for (const p2 of final) for (const f of p2.files) ownerOf.set(f.path, p2);
  const codeLines = (p2) => linesOf(p2.files);
  const mappers = {
    namespace: 0,
    fileName: 0,
    package: 0,
    rest: 0,
    restFiles: [],
    outsidePattern: 0
  };
  const underNamePattern = /* @__PURE__ */ new Set();
  for (const m of modules) {
    if (m.mappers.length === 0) continue;
    const packageParts = final.filter((p2) => p2.kind === 1 && !p2.modulePart && p2.module === m).map((p2) => ({ part: p2, pkg: joinPath(m.commonPackage, p2.path) })).filter((x) => x.pkg !== "");
    const found = /* @__PURE__ */ new Map();
    for (const xml of m.mappers) {
      if (xml.outsidePattern) mappers.outsidePattern++;
      if (xml.namespace !== null) {
        const cls = xml.namespace.split(".").join("/");
        const file = m.code.find((f) => f.rel === `${cls}.java` || f.rel === `${cls}.kt`);
        if (file) {
          found.set(xml, ownerOf.get(file.path));
          mappers.namespace++;
          continue;
        }
      }
      const sameName = m.code.filter(
        (f) => ["java", "kt"].includes(extensionOf(f.path)) && stem(baseOf(f.path)) === stem(baseOf(xml.path))
      );
      if (sameName.length === 1) {
        found.set(xml, ownerOf.get(sameName[0].path));
        mappers.fileName++;
        continue;
      }
      const dir = dirOf(xml.rel);
      let byPackage = null;
      for (const x of packageParts) {
        if ((dir === x.pkg || isUnder(dir, x.pkg)) && (!byPackage || x.pkg.length > byPackage.pkg.length)) {
          byPackage = x;
        }
      }
      if (byPackage) {
        found.set(xml, byPackage.part);
        mappers.package++;
      }
    }
    const best = (candidates, counted) => {
      const count2 = (p2) => counted.filter((x) => found.get(x) === p2).length;
      const ranked = [...new Set(candidates)].sort(
        (a, b) => count2(b) - count2(a) || codeLines(b) - codeLines(a) || byCodeUnit2(a.id, b.id)
      );
      return ranked[0] ?? null;
    };
    const fromNames = () => {
      const count2 = (p2) => m.mappers.filter((x) => found.get(x) === p2).length;
      const lines = (p2) => linesOf(m.code.filter((f) => byName.get(f) === p2));
      return [...new Set(m.code.map((f) => byName.get(f)))].sort(
        (a, b) => count2(b) - count2(a) || lines(b) - lines(a) || byCodeUnit2(a.path, b.path)
      )[0];
    };
    const representative = m.start !== null ? resolve2(m.start) : best(remaining(m.code).map((f) => ownerOf.get(f.path)), m.mappers) ?? fromNames();
    const perDir = /* @__PURE__ */ new Map();
    for (const xml of m.mappers) {
      const dir = dirOf(xml.rel);
      perDir.set(dir, [...perDir.get(dir) ?? [], xml]);
    }
    const take = (part, xml) => {
      part.mapperFiles.push(xml);
      if (!found.has(xml)) {
        mappers.rest++;
        mappers.restFiles.push(xml.path);
      }
    };
    for (const dir of sorted(perDir.keys())) {
      const xmls = perDir.get(dir);
      if (dir === "") {
        for (const xml of xmls) {
          const owner = found.get(xml) ?? representative;
          owner.extra.push(asGlobLiteral(xml.path));
          take(owner, xml);
        }
        continue;
      }
      const taken = xmls.filter((x) => found.has(x));
      const holder = best(taken.map((x) => found.get(x)), taken) ?? representative;
      holder.extra.push(`${asGlobLiteral(joinPath(m.resources, dir))}/*.xml`);
      for (const xml of xmls) {
        const owner = found.get(xml) ?? holder;
        if (owner !== holder) owner.extra.push(asGlobLiteral(xml.path));
        if (owner !== holder && holder.kind === 3) underNamePattern.add(asGlobLiteral(xml.path));
        take(owner, xml);
      }
    }
    const prefix = m.path === "" ? "" : `${asGlobLiteral(m.path)}/`;
    representative.extra.push(
      `${prefix}src/main/resources/**/mapper/**/*.xml`,
      `${prefix}src/main/resources/**/*Mapper.xml`
    );
  }
  mappers.restFiles.sort(byCodeUnit2);
  const pathsOf = (p2) => {
    const globsUnderRoots = (files, pkg) => sorted(files.filter((f) => f.root !== null).map((f) => f.root)).map(
      (root) => `${asGlobLiteral(joinPath(root, pkg))}/**`
    );
    let own;
    if (p2.kind === 0) {
      own = topHasAll(p2) ? ["**"] : [
        ...[...p2.topDirs].map((d) => `${asGlobLiteral(d)}/**`),
        ...p2.files.filter((f) => !f.path.includes("/")).map((f) => asGlobLiteral(f.path))
      ];
    } else if (p2.kind === 2) {
      own = p2.exactPaths && !p2.received ? p2.files.map((f) => asGlobLiteral(f.path)) : [`${asGlobLiteral(p2.path)}/**`];
    } else if (p2.modulePart) {
      own = p2.dirPattern ? [`${asGlobLiteral(p2.module.path)}/**`] : globsUnderRoots(p2.files, "");
    } else if (p2.kind === 3) {
      own = [];
    } else if (p2.common && !p2.received) {
      own = p2.files.map((f) => asGlobLiteral(f.path));
    } else {
      own = globsUnderRoots(p2.files, joinPath(p2.module.commonPackage, p2.path));
    }
    const all2 = sorted([...own, ...p2.extra]);
    const wide = all2.filter((q) => q === "**" || q.endsWith("/**")).map((q) => q.slice(0, -2));
    return all2.filter(
      (q) => underNamePattern.has(q) || !wide.some((w) => q !== `${w}**` && q.startsWith(w))
    );
  };
  const draftConfig = { languages };
  if (java && collected.length > 0) {
    const watch = [];
    const forRoot = (root) => codeExts.map((e) => `${root}/**/*.${e}`);
    if (moduleCount > 0) {
      if (!many) {
        for (const m of modules) {
          for (const root of sorted(m.code.map((f) => f.root))) watch.push(...forRoot(asGlobLiteral(root)));
        }
      } else if (given !== null) {
        for (const root of given) watch.push(...forRoot(asGlobLiteral(root)));
      } else {
        watch.push(...languageRootWatch);
      }
      for (const m of modules) {
        if (m.mappers.length === 0) continue;
        const prefix = m.path === "" ? "" : `${asGlobLiteral(m.path)}/`;
        watch.push(
          `${prefix}src/main/resources/**/mapper/**/*.xml`,
          `${prefix}src/main/resources/**/*Mapper.xml`
        );
        const outsidePattern = m.mappers.filter((x) => x.outsidePattern);
        for (const dir of sorted(outsidePattern.map((x) => dirOf(x.path)))) {
          const others = all.some((f) => {
            if (dirOf(f) !== dir || extensionOf(f) !== "xml" || baseOf(f).startsWith(".")) return false;
            return isMapperXml(repo, f, strip(f, m.resources)) === null;
          });
          if (others) {
            for (const x of outsidePattern) if (dirOf(x.path) === dir) watch.push(asGlobLiteral(x.path));
          } else {
            watch.push(`${asGlobLiteral(dir)}/*.xml`);
          }
        }
      }
    }
    for (const f of outside) watch.push(asGlobLiteral(f.path));
    draftConfig.watch = sorted(watch);
    if (outside.length > 0) {
      notes.push({
        code: "exact-paths",
        files: outside.length,
        message: `${outside.length} files outside modules are listed in config.watch by exact path; a directory pattern can replace them`
      });
    }
  }
  if (given !== null) draftConfig.roots = sorted(given.map(asGlobLiteral));
  if (java && moduleCount === 1) {
    notes.push({ code: "no-zones", message: "one module, so no zone is proposed" });
  }
  if (final.length > maxParts) {
    const noFold = many ? "the root module part cannot fold" : "parts do not fold across modules";
    notes.push({
      code: "over-max-parts",
      parts: final.length,
      maxParts,
      message: `${final.length} parts, more than the maximum ${maxParts}: ` + (nameParts.length === 0 ? noFold : `--parts-by-name made ${nameParts.length} of them` + (final.length - nameParts.length > foldLimit ? `, and ${noFold}` : ""))
    });
  }
  if (many) {
    const remaining2 = final.filter((p2) => p2.modulePart).length;
    notes.push({
      code: "modules",
      modules: moduleCount,
      notRemaining: moduleCount - remaining2,
      message: `${moduleCount} modules; ${moduleCount - remaining2} of them do not remain as module parts`
    });
  }
  const javaCode = modules.flatMap(
    (m) => m.code.filter((f) => ["java", "kt"].includes(extensionOf(f.path))).map((f) => ({ f, m }))
  );
  const layerFiles = javaCode.filter(({ f }) => layerOf(f) !== void 0).length;
  if (javaCode.length > 0 && layerFiles * 2 >= javaCode.length) {
    notes.push({
      code: "layers",
      layerFiles,
      files: javaCode.length,
      message: `${layerFiles} of ${javaCode.length} Java/Kotlin files sit in layer directories (controller, service, ...); parts here follow packages, not layers`
    });
  }
  if (options.partsByName !== null && nameParts.length > 0) {
    const files = nameParts.reduce((sum, p2) => sum + p2.files.length + p2.mapperFiles.length, 0);
    notes.push({
      code: "parts-by-name",
      parts: nameParts.length,
      files,
      message: `${nameParts.length} parts come from the first word of file names in layer directories; they hold ${files} files`
    });
  } else if (options.partsByName !== null) {
    notes.push({
      code: "no-parts-by-name",
      message: `no part comes from file names: no first word of a file name has ${options.partsByName} or more files under two or more of these names: ${[...LAYER_NAMES].join(", ")}`
    });
  }
  if (fromBuildOutput > 0) {
    notes.push({
      code: "build-output",
      files: fromBuildOutput,
      message: `${fromBuildOutput} files under build-output directory names are measured because config.watch reaches them`
    });
  }
  const draftParts = final.map((p2) => {
    const zone = zoneOf(p2);
    return {
      id: p2.id,
      name: p2.kind === 3 ? p2.path : p2.id,
      ...zone === void 0 ? {} : { zone },
      about: "",
      paths: pathsOf(p2)
    };
  });
  const measured = final.map((p2) => ({
    id: p2.id,
    files: p2.files.length + p2.mapperFiles.length,
    lines: linesOf(p2.files) + linesOf(p2.mapperFiles)
  }));
  const result2 = {
    plan: { format: 1, name: "", about: "", parts: draftParts, externals: [], scenarios: [] },
    config: draftConfig,
    measure: {
      parts: measured,
      files: measured.reduce((s, p2) => s + p2.files, 0),
      lines: measured.reduce((s, p2) => s + p2.lines, 0)
    },
    sources: { languages: languageSource, ...rootSource ? { roots: rootSource } : {} },
    notes
  };
  const javaFiles = java || languageSource === "command line" || languageSource === "codeplan.json" ? 0 : all.filter(
    (p2) => ["java", "kt"].includes(extensionOf(p2)) && !rules.excluded(p2) && !rules.inBuildOutput(p2)
  ).length;
  if (javaFiles > result2.measure.files) {
    notes.push({
      code: "unmeasured-java",
      files: javaFiles,
      message: `${javaFiles} .java and .kt files are not measured (${result2.measure.files} files are); for Java, run draft with --language java and --root for each source root`
    });
  }
  if (java) {
    result2.modules = sorted(modules.map(moduleName));
    result2.mappers = mappers;
  }
  return result2;
}

// src/history.ts
import { lstatSync as lstatSync4, readdirSync as readdirSync2, readFileSync as readFileSync6 } from "node:fs";

// src/board.ts
var BOARD = `
  let view = "map";
  let seen = "";
  let due = "";
  let quiet;
  let aim = "";
  let fresh;
  let opener;
  let like = "";
  let tall = 0;
  let stood = 0;
  let mapped;
  let read;
  const downs = {};
  const { source, questions = [] } = data.progress;
  const clock = new Date();
  const two = (n) => String(n).padStart(2, "0");
  const today = clock.getFullYear() + "-" + two(clock.getMonth() + 1) + "-" + two(clock.getDate());
  const when = (q) => q.by || "9999-99";
  const asked = questions.map((q) => ({ ...q, name: q.text || q.id })).sort((a, b) => (when(a) > when(b)) - (when(a) < when(b)));
  const answer = Object.create(null);
  for (const q of asked) for (const id of q.blocks || []) answer[id] = answer[id] || q;
  const WORDS = { done: "done", doing: "doing", blocked: "blocked", todo: "to do" };
  const KINDS = Object.keys(WORDS);
  const tally = (items) => {
    const n = { done: 0, doing: 0, blocked: 0, todo: 0, waiting: 0, all: items.length };
    for (const x of items) {
      n[x.status]++;
      if (x.waiting) n.waiting++;
    }
    return n;
  };
  const stages = data.progress.stages.map((s) => {
    const stage = { ...s, name: called(s), t: things.task[s.task] || { marks: [] } };
    stage.items = s.items.map((x) => ({ ...x, name: called(x), stage, waiting: x.status === "todo" && !!(x.waits || answer[x.id]) }));
    const n = (stage.n = tally(stage.items));
    stage.ended = n.all > 0 && n.done === n.all;
    stage.begun = !stage.ended && n.done + n.doing > 0;
    stage.open = s.openEnd && s.end && !stage.ended;
    stage.late = stage.ended || !s.end ? "" : s.end < today ? "Late" : !stage.begun && s.start < today ? "Late start" : "";
    return stage;
  });
  const items = stages.flatMap((s) => s.items);
  const item = by(items);
  const next = Object.create(null);
  for (const x of items) for (const id of x.after || []) (next[id] = next[id] || []).push(x);
  const held = (x) => x.status === "blocked" || x.waiting;
  const caught = new Set(items.filter(held));
  for (const x of caught) for (const y of next[x.id] || []) if (y.status === "todo") caught.add(y);
  const left = (t) => items.filter((x) => x.stage.task === t.id && x.status !== "done");
  for (const t of tasks) t.stuck = left(t).length > 0 && left(t).every((x) => caught.has(x)) ? ", stuck" : "";
  const stop = (t, more) => t.stuck && el("i", { class: "stop", "aria-hidden": "true", ...more });
  const stopAt = (t, c, { cells }) => {
    const [size, out, up] = cells.length < 2 ? [14, 4, 4] : [12, 1, c.y === cells[0].y ? 5 : 1];
    return stop(t, { "data-by": t.id, style: put(c.x + c.w - size + out, c.y - up, "width:" + size + "px;height:" + size + "px") });
  };
  const why = (x, name) => (x.waits ? "Waits for: " + x.waits : answer[x.id] ? "Waits for an answer: " + name(answer[x.id]) : "");
  function blame(t) {
    const seen = new Set(t.stuck ? left(t) : []);
    for (const x of seen) if (!held(x)) for (const id of x.after) if (caught.has(item[id])) seen.add(item[id]);
    return items.filter((x) => seen.has(x) && held(x)).map((x) => [x.name, " ", el("small", "why", (x.stage.task === t.id ? "" : "Comes first, in " + x.stage.name + ". ") + (why(x, (q) => q.name) || "Blocked"))]);
  }
  things.stage = by(stages.filter((s) => !s.task));
  const total = tally(items);
  const dated = (day) => "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[day.slice(5, 7) - 1] + "\\u00a0" + +day.slice(8) + (day.slice(0, 4) === today.slice(0, 4) ? "" : ",\\u00a0" + day.slice(0, 4));
  const last = stages.filter((s) => s.end && !s.ended).map((s) => s.end).sort().pop();
  const orLater = "or\\u00a0later";
  const unsure = last && stages.some((s) => s.open || (!s.end && !s.ended));
  const cell = (status, more, ...kids) => el("i", { class: "cell " + status, ...more }, kids);
  const figure = (k) => [k !== "waiting" && cell(k), counted(total[k], "item"), " " + k];
  const rest = () => [
    el("span", null, counted(total.done, "")[0], " of ", counted(total.all, "item"), " done"),
    last && el("span", null, "Planned end ", el("b", null, dated(last)), unsure && " " + orLater)];
  const bar = el("div", { id: "bar" }, apart(
    el("div", { class: "views", role: "group", "aria-label": "View" }, ["Map", "Board"].map((name) => el("button", { type: "button", "data-view": name.toLowerCase() }, name))),
    helpButton,
    el("div", "glance", apart(["doing", "blocked"].map((k) => total[k] > 0 && el("span", null, figure(k))), rest()))));
  app.before(bar);
  const go = (to) => {
    if (to === view) return;
    view = to;
    writeFragment();
    turn();
  };
  for (const e of [bar, app]) e.addEventListener("click", (event) => {
    quiet = event.target.closest(".stage");
    const button = event.target.closest("[data-view], [data-open], [data-item], [data-jump]");
    if (!button) return;
    const said = (k) => button.getAttribute("data-" + k);
    if (said("jump")) {
      const to = app.querySelector(said("jump") === "decide" ? ".decide" : '[data-group="' + said("jump") + '"]');
      to.scrollIntoView({ block: "nearest" });
      return focusOn(to.querySelector("button") || to);
    }
    const s = said("item") ? item[said("item")].stage : stages.find((s) => s.id === said("open"));
    if (s) {
      aim = s.id;
      choose(s.task ? "task" : "stage", s.task || s.id);
    }
    go(s ? "board" : said("view"));
  });

  function measure(narrow, aside) {
    bar.className = narrow ? "" : "right";
    const high = bar.offsetHeight + "px";
    aside.style.marginTop = narrow ? "" : high;
    page.style.scrollPaddingTop = narrow ? high : "";
  }
  function dress() {
    quiet = seen === view;
    seen = view;
    for (const e of [app, bar]) e.classList.toggle("boarded", view === "board");
    for (const b of bar.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", b.getAttribute("data-view") === view);
    foldNow(bare());
    keepFree();
    if (view === "board" && fresh) lift();
  }
  const stands = () => app.querySelector(".scale").getBoundingClientRect().top + scrollY;
  function turn() {
    if (view === seen) return;
    if (seen === "board") stood = stands();
    else [mapped, read] = [drawn, (app.querySelector(".info") || {}).scrollTop];
    const had = document.activeElement;
    downs[seen] = [scrollY, ...[...app.children].map((e) => e.scrollTop)];
    if (view === "board") like = app.contains(had) ? keys((opener = had)) : "";
    const news = due === view;
    dress();
    sortHelp();
    if (news && view === "map") show(new Set([...app.querySelectorAll("details[open]")].map((d) => d.getAttribute("data-list"))));
    const [down, ...tops] = downs[view] || [0];
    if (news) tops[1] = 0;
    [...app.children].forEach((e, i) => { e.scrollTop = tops[i] || 0; });
    scrollTo(0, view === "board" && down ? down + stands() - stood : down);
    if (bare() && !news && read) app.querySelector(".info").scrollTop = read;
    if (news || (bare() && mapped !== drawn)) toStep();
    due = "";
    if (had !== document.body && !shown(had)) focusOn([...(like ? [opener, ...app.querySelectorAll(like)] : []), bar.querySelector('[aria-pressed="true"]')].find(shown));
    clear();
  }
  function settled() {
    const still = quiet;
    quiet = null;
    if (still !== true) due = view === "map" ? "board" : "map";
    if (view === "map") return false;
    const rows = [...app.querySelectorAll('.stage[aria-pressed="true"]')].map((e) => e.parentNode);
    const row = rows.find((e) => e.getAttribute("data-of-stage") === aim) || rows[0];
    if (!still && row) {
      for (const e of [row, row.firstChild]) e.scrollIntoView({ block: "nearest" });
      if (aim) focusOn(row.firstChild);
    }
    aim = "";
    return true;
  }

  const number = (n) => count(n, "").split(" ")[0];
  const of = (k, n) => number(k) + " of " + number(n.all);
  const some = (n, ...kinds) => kinds.filter((k) => n[k]).map((k) => number(n[k]) + " " + k);
  const mark = (s, w, h, high) => (s.t.number ? badge(s.t, w, h, high) : el("span", "mark" + (s.ended ? " ended" : "")));
  const hue = (s) => (s.t.number ? s.t.colour : null);
  const tag = (text) => text && el("em", "tag", text);

  const days = (day) => Date.parse(day) / 864e5;
  const timed = stages.filter((s) => s.end);
  const now = timed.some((s) => !s.ended) ? days(today) : null;
  const from = Math.min(...timed.map((s) => days(s.start)), now ?? Infinity);
  const to = Math.max(...timed.map((s) => days(s.end) + 1), now === null ? 0 : now + 1);
  const share = (n) => ((n / (to - from)) * 100).toFixed(2) + "%";
  const strip = (name, left, width) => el("i", { class: name, style: "left:" + left + (width ? ";width:" + width : "") });
  const span = (name, a, b) => strip(name, share(a - from), share(b - a));
  const nowLine = () => now !== null && strip("today", share(now - from));
  const track = (s) => el("span", "track", !s.end ? [nowLine(), el("span", "none", "No dates")]
    : [s.late === "Late" && span("over", days(s.end) + 1, now), span("bar" + (s.ended ? " ended" : s.begun ? " begun" : "") + (s.open ? " open" : ""), days(s.start), days(s.end) + 1), nowLine()]);
  // The months from the last to the first, without those too near the next.
  function months(room) {
    const names = [];
    const day = new Date((to - 1) * 864e5);
    let next = to;
    for (day.setUTCDate(1); next > from; day.setUTCMonth(day.getUTCMonth() - 1)) {
      const at = Math.max(from, day / 864e5);
      if (((next - at) / (to - from)) * room >= 32) {
        names.unshift(el("i", { style: "left:" + share(at - from) }, dated(day.toISOString().slice(0, 10)).slice(0, 3)));
        next = at;
      }
      if (at === from) break;
    }
    return el("span", { class: "track months", "aria-hidden": "true" }, nowLine(), names, now !== null && el("b", { style: "left:clamp(42px," + share(now - from) + ",100% - 42px)" }, "Today, " + dated(today)));
  }

  function stageRow(s, fits) {
    const { n } = s;
    const place = !s.task ? "Not linked to the map" : s.t.marks.length ? where(s.t) : "No place on the map";
    const more = some(n, "doing", "blocked", "waiting").join(", ");
    const cells = fits(n.all);
    const dates = s.end ? dated(s.start) + "\\u00a0– " + dated(s.end) : "";
    return el("li", { "data-of-stage": s.id, "data-colour": hue(s), class: s.ended ? "ended" : null },
      el("button", { type: "button", class: "stage", [s.task ? "data-task" : "data-stage"]: s.task || s.id, "aria-label": [s.name, place, n.all ? of(n.done, n) + " done" : "No items yet", more, timed.length > 0 && (dates || "No dates") + (s.open ? " " + orLater : ""), s.late].filter((x) => x).join(". ") }, apart(
        mark(s, 40, 28, 19),
        el("span", "name", apart(el("b", null, s.name), el("small", null, place))),
        !n.all ? el("span", "none", "No items yet")
          : el("span", { class: cells ? "cells" : "ratio", "aria-hidden": "true" }, KINDS.filter((k) => n[k]).map((k) => (cells
            ? s.items.filter((x) => x.status === k).map((x) => cell(k, { title: x.name + " (" + WORDS[k] + ")" }))
            : cell(k, { style: "flex-grow:" + n[k], title: number(n[k]) + " " + WORDS[k] }, number(n[k]))))),
        el("span", "count", n.all > 0 && apart(el("b", null, of(n.done, n)), el("small", null, more.replace(/(\\d) /g, "$1\\u00a0")))),
        timed.length > 0 && [el("span", "dates", apart(dates, s.open ? el("span", null, apart(orLater, tag(s.late))) : tag(s.late))), track(s)])));
  }
  function detail(s, first) {
    const map = first && s.t.marks.length > 0 && app.querySelector("main .map > svg").cloneNode(true);
    if (map) {
      map.setAttribute("viewBox", "0 0 " + map.getAttribute("width") + " " + map.getAttribute("height"));
      for (const k of ["width", "height"]) map.removeAttribute(k);
      map.querySelector(".rings").removeAttribute("class");
      for (const e of map.querySelectorAll("*")) for (const k of ["of", "by", "for", "zone", "ring"]) e.removeAttribute("data-" + k);
    }
    const links = first && linksOf("h3", "task " + s.task, s.t.links);
    return el("div", "detail", apart(
      map && el("button", { type: "button", "data-view": "map" }, el("span", "map", map), el("b", null, "Show on the map")),
      el("div", null, apart(s.items.length > 0 && el("ul", "items", apart(s.items.map((x) => el("li", null, cell(x.status, { "aria-hidden": "true" }), el("span", null, apart(el("b", null, x.name), x.waits && el("small", null, "Waits for: " + x.waits), el("span", "said", "(" + WORDS[x.status] + ")"))))))), links))));
  }
  const entry = (x, brief) => el("li", null, el("button", { type: "button", class: brief ? "brief" : "entry", "data-item": x.id, "data-colour": hue(x.stage), title: brief ? x.name : null }, apart(
    mark(x.stage, 30, 20, 14),
    brief ? el("b", null, x.name) : el("span", null, apart(
      el("b", null, x.name),
      x.status !== "doing" && why(x, String) && el("span", "why", why(x, (q) => q.who || q.name)),
      el("small", null, x.stage.name))))));
  const five = (key, list, open) => [
    el("ul", null, apart(list.slice(0, 5))),
    list.length > 5 && el("details", { "data-list": key, open: open.has(key) ? "" : null }, apart(el("summary", null, number(list.length - 5) + " more"), el("ul", null, apart(list.slice(5)))))];
  const whose = (q) => (q.who || q.by) && el("span", "asked", apart([q.who, q.by && "by " + dated(q.by)].filter((x) => x).join(", "), tag(q.by < today && "Overdue")));
  const having = (status) => items.filter((x) => x.status === status);
  const groups = [
    ["doing", "Doing", having("doing")],
    ["blocked", "Blocked", having("blocked")],
    ["waiting", "Waiting", having("todo").filter((x) => x.waiting)],
    ["todo", "Can start", having("todo").filter((x) => !x.waiting && (x.after || []).every((id) => item[id].status === "done"))],
  ].filter(([, , list]) => list.length);
  const jump = (k, ...text) => el("button", { type: "button", "data-jump": k, title: "Go to the list" }, text);

  function board(open) {
    const W = innerWidth - 51;
    const wide = innerWidth >= 1366;
    const some = timed.length > 0;
    const room = Math.floor(wide ? W * (some ? 0.26 : 0.5) : some && innerWidth >= 620 ? W * 0.44 : W - 54);
    const fits = (n) => 3 * Math.floor((room + 3) / 13) >= n;
    const most = Math.max(1, ...stages.map((s) => s.n.all).filter(fits));
    const cellWidth = Math.max(10, Math.min(24, Math.floor((room + 3) / most) - 3));
    const bars = stages.filter((s) => !fits(s.n.all)).map(({ n }) => KINDS.reduce((sum, k) => sum + (n[k] ? (k === "done" || k === "blocked" ? 28 : 13) + 8 * number(n[k]).length : 0), -3));
    const cells = Math.min(room, Math.max(bars.length ? 169 : 120, ...bars, most * (cellWidth + 3)));
    fresh = true;
    flag(barLine, "hidden", !bars.length);
    return [goal ? el("div", "aim", apart(el("h1", { title }, title), el("p", { title: goal }, goal))) : el("h1", { title }, title), el("div", { class: "board" + (some ? " dated" : ""), style: "--cell:" + cellWidth + "px;--cells:" + cells + "px" }, apart(
      el("div", "figures", apart(
        groups.map(([k, , list]) => (k === "doing" || k === "blocked") && el("div", "lead", apart(jump(k, figure(k)), el("ul", null, apart(list.slice(0, 3).map((x) => entry(x, true))))))),
        el("div", "rest", apart(total.waiting > 0 && jump("waiting", figure("waiting")), rest())),
        asked.length > 0 && el("div", "ask", apart(jump("decide", pair(number(asked.length), "to decide")), el("p", null, apart(el("b", null, asked[0].name), whose(asked[0]))))))),
      el("section", { "aria-label": "Stages" }, apart(
        el("div", "scale", apart(el("h2", null, count(stages.length, "stage")), el("span", "legend", apart(KINDS.filter((k) => total[k]).map((k) => el("span", null, cell(k), WORDS[k])))),
          some && months(wide ? ((W - cells - 390) * 5) / 9 : innerWidth < 620 ? W : W * 0.56 - 64))),
        el("ul", null, apart(stages.map((s) => stageRow(s, fits)))))),
      el("div", "below", apart(
        el("section", { class: "now", "aria-label": "Now" }, apart(el("h2", null, "Now"), groups.length
          ? el("div", "groups", apart(groups.map(([k, name, list], i) => el("div", { "data-group": k, class: i < 2 && total.doing && total.blocked ? null : "broad" }, apart(
            el("h3", null, cell(k === "waiting" ? "todo" : k), name + (k === "todo" ? " " + number(list.length) : "")), five(k, list.map((x) => entry(x)), open))))))
          : el("p", null, !total.all ? "No items yet" : total.done === total.all ? "All done" : "Nothing can start yet"))),
        asked.length > 0 && el("section", { class: "decide", tabindex: "-1", "aria-label": "To decide" }, apart(
          el("h2", null, "To decide " + number(asked.length)),
          five("questions", asked.map((q) => el("li", "question", apart(el("b", null, q.name), whose(q), (q.blocks || []).length > 0 && el("small", null, "Holds up: " + [...new Set(q.blocks)].map((id) => item[id].name).join("; "))))), open))))),
      plan.links && plan.links.length > 0 && el("section", { "aria-label": "Links" }, apart(linksOf("h2", "plan", plan.links))),
      source && el("p", "source", "Progress data: " + source)))];
  }
  function lift() {
    fresh = false;
    tall = innerHeight;
    const sheet = app.querySelector(".board");
    for (const name of ["far", "asks"]) sheet.classList.toggle(name, false);
    const down = innerWidth < 1366 ? scrollY : sheet.scrollTop;
    // Twice, because what one adds can push the other out.
    for (const [name, to] of [["far", "[data-group]"], ["asks", ".decide"], ["far", "[data-group]"]]) {
      const e = sheet.querySelector(to);
      if (e && e.getBoundingClientRect().top + down + Math.min(120, e.offsetHeight) > innerHeight) sheet.classList.toggle(name, true);
    }
  }
  function relift() {
    if (Math.abs(innerHeight - tall) <= 120) return;
    fresh = true;
    if (view === "map") return;
    const had = document.activeElement;
    lift();
    if (had !== document.body && !shown(had)) focusOn([...app.querySelectorAll(keys(had)), app.querySelector(".decide")].find(shown));
  }
  function light() {
    const { kind, id } = chosen;
    const top = () => quiet.getBoundingClientRect().top;
    const before = quiet && top();
    const lit = (s) => (kind === "stage" ? s.id === id : kind === "task" && s.task === id);
    const off = (s) => !lit(s) && (kind === "part" ? !part[id].tasks.some((t) => t.id === s.task) : kind === "task" || kind === "stage");
    for (const e of app.querySelectorAll("[data-item]")) flag(e, "data-off", off(item[e.getAttribute("data-item")].stage));
    let first = true;
    for (const [i, row] of app.querySelectorAll("[data-of-stage]").entries()) {
      const s = stages[i];
      const [head, open] = row.children;
      flag(head, "data-off", off(s));
      for (const k of ["pressed", "expanded"]) head.setAttribute("aria-" + k, lit(s));
      if (open && !lit(s)) open.remove();
      if (lit(s) && !open) row.append(detail(s, first));
      if (lit(s)) first = false;
    }
    if (!quiet) return;
    const by = top() - before;
    if (innerWidth < 1366) scrollTo(0, scrollY + by);
    else app.querySelector(".board").scrollTop += by;
  }
  const stagesOf = (thing) => stages.filter((s) => (thing.tasks || [thing]).some((t) => t.id === s.task)).sort((a, b) => a.ended - b.ended).map(({ id, name, n, ended }) => [
    el("button", { type: "button", class: "link", "data-open": id }, name), " ",
    el("small", null, !n.all ? "No items yet" : ended ? "done" : [of(n.all - n.done, n) + " left", ...some(n, "blocked", "waiting")].join(", ")),
  ]);
`;
var BOARD_HELP = `
  const linked = stages.find((s) => s.t.number);
  const loose = stages.find((s) => !s.t.number && !s.ended);
  const barLine = line("In a long stage, a bar has the numbers instead.", "일이 많은 단계에는 네모 대신 수가 적힌 막대가 있습니다.");
  const samples = (...strips) => el("span", "track", strips);
  const boardHelp = [
    topic("Items", "일(item)",
      line("The board counts items, the smaller pieces of work. The map counts tasks and parts.", "현황판은 더 작은 단위인 일(item)을 셉니다. 지도는 작업(task)과 부분(part)을 셉니다."),
      line("Each row is a stage, and each small square in it is one item.", "한 줄이 단계(stage) 하나이고, 그 안의 작은 네모 하나가 일 하나입니다."),
      barLine,
      line("done: finished.", "done: 끝났습니다.", cell("done")),
      line("doing: being done now.", "doing: 지금 하는 중입니다.", cell("doing")),
      line("blocked: cannot go on now.", "blocked: 지금은 진행할 수 없습니다.", cell("blocked")),
      line("to do: not begun.", "to do: 아직 시작하지 않았습니다.", cell("todo")),
      linked && line("Number: the task of this stage, as on the map.", "숫자: 이 단계가 속한 작업의 번호이고 지도의 번호와 같습니다.", mark({ t: { ...linked.t, stuck: "" } }, 40, 28, 19)),
      loose && line("Dot: a stage that is not linked to an open task.", "점: 끝나지 않은 작업에 연결되어 있지 않은 단계입니다.", mark(loose))),
    timed.length > 0 && topic("Dates", "날짜",
      line("Bar: from the first day of the stage to the last. It is filled when the stage has begun, an outline when it has not, and grey when it is done.", "막대: 단계의 첫날부터 마지막 날까지입니다. 시작했으면 채워져 있고, 시작 전이면 테두리만 있고, 끝났으면 회색입니다.", samples(strip("bar begun", 0, "100%"))),
      now !== null && line("Line: today.", "세로선: 오늘입니다.", samples(strip("today", "50%"))),
      line("Late: the last day has passed and the stage is not done. The dashed line goes on to today.", "Late: 마지막 날이 지났는데 단계가 끝나지 않았습니다. 점선이 오늘까지 이어집니다.", samples(strip("over", "50%", "50%"), strip("bar begun", 0, "50%"))),
      line("Late start: the first day has passed and nothing has begun.", "Late start: 첫날이 지났는데 아무 일도 시작하지 않았습니다.", tag("Late start")),
      stages.some((s) => s.open) && line("Striped end: some of the work in the stage has no date yet, so it can end later.", "줄무늬가 있는 끝: 단계에 아직 날짜가 없는 일이 있어, 막대의 끝보다 늦게 끝날 수 있습니다.", samples(strip("bar begun open", 0, "100%"))),
      last && line("Planned end is the latest last day of the stages that are not done. Somebody wrote that date. It is not a forecast.", "Planned end는 끝나지 않은 단계들의 마지막 날 가운데 가장 늦은 날입니다. 누군가 적어 둔 날짜이고 예측이 아닙니다."),
      unsure && line("“Or later” means that some of the work that is left has no date yet.", "or later는 남은 일 가운데 아직 날짜가 없는 것이 있다는 뜻입니다.")),
    topic("Now", "지금(Now)",
      line("Doing: being done now.", "Doing: 지금 하는 중입니다.", cell("doing")),
      line("Blocked: somebody wrote that it cannot go on.", "Blocked: 진행할 수 없다고 적어 둔 일입니다.", cell("blocked")),
      line("Waiting: not begun, and waits for a reply or an answer.", "Waiting: 시작하지 않았고 회신이나 답을 기다립니다.", cell("todo")),
      line("Can start: not begun, and nothing holds it up.", "Can start: 아직 시작하지 않았고, 막는 것이 없어 바로 시작할 수 있습니다.", cell("todo")),
      line("An item that only has to come after another one is not here. Click its stage to see it.", "다른 일이 먼저 끝나기만 하면 되는 일은 여기에 없습니다. 그 일이 속한 단계를 누르면 보입니다."),
      line("Blocked is about one item. Stuck is about a whole task: none of the work that is left in it can go on. A stuck task has the blocked mark at the corner of its number.", "Blocked는 일 하나의 상태입니다. stuck은 작업 전체의 상태로, 남은 일 가운데 진행할 수 있는 것이 하나도 없다는 뜻입니다. stuck인 작업은 번호의 모서리에 blocked 표시가 있습니다.")),
    asked.length > 0 && topic("To decide", "정할 것(To decide)",
      line("Questions that somebody has to answer, the earliest date first. “Holds up” names the items that wait for the answer. Overdue: the date has passed.", "누군가 답해야 하는 질문을 날짜가 이른 것부터 보여 줍니다. Holds up은 그 답을 기다리는 일입니다. Overdue는 날짜가 지났다는 뜻입니다.")),
  ];
  const [aboutMap, aboutBoard] = [["The map", "지도", mapHelp], ["The board", "현황판", boardHelp]].map(([english, korean, topics]) => el("details", null, apart(told(el("summary"), english, korean), topics)));
  bar.append(help);
  function sortHelp() {
    const had = document.activeElement;
    const [first, second] = view === "board" ? [aboutBoard, aboutMap] : [aboutMap, aboutBoard];
    help.append(first, second);
    flag(first, "open", true);
    flag(second, "open", false);
    help.scrollTop = 0;
    if (help.contains(had)) focusOn(shown(had) ? had : help);
  }
`;
var BOARD_STYLE = `
#bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; padding: 6px 16px; position: sticky; top: 0; z-index: 4; background: var(--cp-page); }
#bar.right { position: fixed; right: 0; width: 368px; background: var(--cp-panel); }
#bar.right.boarded { background: var(--cp-page); }
@media (max-width: 1439px) { #bar.right { width: 294px; } }
.wide aside { padding-top: 0; }
.folded aside > :is(.top, #tools) { padding-right: 384px; }
@media (max-width: 1439px) { .folded aside > :is(.top, #tools) { padding-right: 310px; } }
.wide .pane:first-child { border-top: 1px solid var(--cp-line); }
.wide .pane:first-child .info { padding-top: 14px; }
.wide.plain .pane { margin-bottom: 16px; }
.views { flex: none; display: flex; font-size: 13px; }
.views button { padding: 3px 13px; border: 1px solid var(--cp-line); font-weight: 600; line-height: 20px; }
.views button:first-child { border-radius: 4px 0 0 4px; border-right: 0; }
.views button:last-child { border-radius: 0 4px 4px 0; border-left: 0; }
.views [aria-pressed="true"] { background: var(--cp-ink); border-color: var(--cp-ink); color: var(--cp-panel); }
#bar .help-button { margin-left: -12px; border-radius: 4px; }
#bar #help { position: absolute; top: 100%; height: calc(100vh - 100%); --own: var(--cp-ink); --pale: var(--cp-panel); }
#bar.boarded #help { width: 368px; border-left: 1px solid var(--cp-line); }
@media (max-width: 1365px) { #bar #help, #bar.boarded #help { position: fixed; top: auto; width: 100%; height: auto; border-left: 0; } }
#help summary { margin: 8px 0 4px; }
#help details + details { margin-top: 16px; border-top: 1px solid var(--cp-line); }
#help .mark { width: 40px; }
#help .track { width: 46px; }
#help .today { top: 0; bottom: 0; }
#help .tag { white-space: normal; text-align: center; }
.glance, .figures, .rest, .legend { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 16px; font-size: 13px; }
.cell { flex: none; display: inline-block; position: relative; width: 14px; height: 14px; border-radius: 2px; background: var(--own, var(--cp-ink)); }
:is(.glance, .figures, .legend, h3, .key) .cell { margin-right: 6px; vertical-align: -2px; }
.cell.todo { background: var(--pale, var(--cp-panel)); box-shadow: inset 0 0 0 1.5px var(--own, var(--cp-ink)); }
.cell.blocked, .stop { background: linear-gradient(var(--cp-panel), var(--cp-panel)) 50% / calc(100% - 4px) 25% no-repeat var(--cp-ink); }
.stop { position: absolute; border-radius: 2px; box-shadow: 0 0 0 1.5px var(--cp-panel); }
.map .stop[data-off] { background-color: var(--cp-line); }
.badge { position: relative; }
.badge .stop { right: -4px; top: -4px; width: 12px; height: 12px; }
.head .stop { right: -2px; }
.states:has(.key) { flex: 1 1 auto; align-items: baseline; min-width: 0; }
.key { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-content: start; width: 0; min-width: 0; height: 24px; margin-left: -16px; overflow: hidden; }
.key::before { content: "\\200b"; }
.key span { margin-left: 16px; }
.narrow .key span { margin-right: 16px; }
@media (max-width: 481px) {
  .states:has(.key) { overflow: hidden; }
  .key { flex: 0 1 auto; width: auto; margin-bottom: -24px; }
  .narrow .key span { margin-right: 0; }
}
.cell.done { background: var(--cp-done); }
.cell.done::after, .mark.ended::after { content: ""; position: absolute; inset: 0 0 3px; margin: auto; width: 6px; height: 9px; border: solid var(--cp-dim); border-width: 0 1.8px 1.8px 0; transform: rotate(42deg); }
.cells .cell::after { width: min(6px, calc(var(--cell) * .42)); height: min(9px, calc(var(--cell) * .7)); }
.mark { position: relative; height: 20px; }
.mark::after { content: ""; position: absolute; left: 16px; top: 6px; width: 8px; height: 8px; border-radius: 4px; background: var(--cp-line); }
.mark.ended::after { border-radius: 0; background: none; transform: rotate(42deg) scale(1.5); }
:is(.boarded, .folded) .glance, .boarded > :is(main, aside), #app:not(.boarded) > :is(h1, .aim, .board), .narrow > h1, .narrow .aim h1 { display: none; }
.wide.boarded { grid-template-rows: 40px minmax(0, 1fr); }
.wide > :is(h1, .aim) { padding: 0 18px; font-size: 15px; line-height: 40px; }
.wide > .aim { display: flex; gap: 16px; }
.aim h1 { flex: none; max-width: 60%; font-size: inherit; line-height: inherit; }
.narrow > .aim { padding: 8px 18px 2px; font-size: 15px; overflow-wrap: anywhere; }
.wide > h1, .wide .aim > *, .brief b, .narrow .ask p b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.board { padding: 4px 8px 16px; background: var(--cp-page); overflow-wrap: anywhere; --own: var(--cp-task-none); --pale: var(--cp-pale-none); }
.wide > .board { grid-column: 1 / -1; overflow: auto; }
${[1, 2, 3, 4].map((c) => `.board [data-colour="${c}"] { --own: var(--cp-task-${c}); --pale: var(--cp-pale-${c}); }`).join("\n")}
.board :is(.figures, section) { padding: 7px 10px 8px; border-radius: 6px; background: var(--cp-panel); }
.wide .dated > section { padding-top: 17px; }
.board small { display: block; font-size: 12px; line-height: 1.25; color: var(--cp-dim); }
.board h2 { font-size: 17px; line-height: 1.2; }
.board h3 { margin: 9px 0 4px; font-size: 15px; }
.tag { display: inline-block; padding: 0 6px; border-radius: 3px; background: var(--cp-ink); color: var(--cp-panel); font-size: 12px; font-style: normal; font-weight: 700; line-height: 16px; white-space: nowrap; }
.figures, .rest { gap: 2px 34px; font-size: 16px; }
.figures { margin-bottom: 8px; }
:is(.figures, .legend, h3) .cell { --own: var(--cp-ink); --pale: var(--cp-panel); }
.rest b, .figures button[data-jump] b { font-size: 24px; line-height: 1; }
.figures button[data-jump] { flex: none; border-radius: 4px; white-space: nowrap; }
.lead > button { font-size: 19px; font-weight: 600; }
.figures .lead > button b { font-size: 48px; }
.figures .cell { width: 26px; height: 26px; margin-right: 9px; vertical-align: 2px; }
.board:not(.far) .lead ul, .board:not(.asks) .ask { display: none; }
.far .lead { flex: 1 1 340px; display: flex; align-items: center; gap: 16px; min-width: 0; }
.wide .far .rest, .wide .far .rest > * { display: block; }
.narrow .far :is(.lead, .rest) { flex-basis: 100%; }
.narrow .far .lead > button { min-width: 190px; }
.lead ul { flex: 1; min-width: 0; }
.asks .ask { flex: 1 1 100%; display: flex; align-items: baseline; gap: 4px 16px; min-width: 0; }
.ask p { display: flex; align-items: baseline; gap: 4px 12px; min-width: 0; }
.asked { flex: none; max-width: 100%; }
.asked, .dates, .why, .none { font-size: 13px; }
.stage, .scale { display: grid; grid-template-columns: 40px minmax(0, 1fr) 170px; gap: 4px 12px; align-items: center; width: 100%; }
.wide :is(.stage, .scale) { grid-template-columns: 40px minmax(0, 1fr) var(--cells) 170px; }
.dated :is(.stage, .scale) { grid-template-columns: 40px 44% minmax(90px, 1fr) auto; }
.wide .dated :is(.stage, .scale) { grid-template-columns: 40px minmax(0, 1fr) var(--cells) 170px 120px minmax(0, 1.25fr); }
.scale { align-items: end; padding-bottom: 5px; border-bottom: 2px solid var(--cp-ink); }
.scale h2 { grid-column: span 2; }
.legend { grid-column: 3 / -1; gap: 3px 14px; font-size: 12px; }
.wide .dated .legend { grid-column: 3 / 6; }
.narrow .legend { grid-column: 1 / -1; }
.narrow .dated .legend { grid-area: 2 / 1 / 3 / 3; }
.narrow .months { grid-area: 1 / 3 / 3 / -1; }
.dates { overflow-wrap: normal; }
.dates > :is(.tag, :has(.tag)) { display: table; }
.track { position: relative; align-self: stretch; display: flex; align-items: center; min-height: 20px; }
.track .none { position: relative; padding-right: 8px; background: var(--cp-panel); }
.track i, .months b { position: absolute; }
.bar, .over { top: calc(50% - 6px); min-width: 3px; height: 12px; border-radius: 2px; background: var(--pale); box-shadow: inset 0 0 0 1.5px var(--own); }
.bar.begun { background: var(--own); }
.bar.ended { background: var(--cp-done); box-shadow: inset 0 0 0 1.5px var(--cp-line); }
.bar.open { background-image: repeating-linear-gradient(90deg, var(--own) 0 2px, var(--cp-panel) 2px 4px); background-position: 100%; background-size: 10px; background-repeat: no-repeat; }
.over { top: calc(50% - 1.5px); height: 0; border-top: 3px dashed var(--cp-ink); box-shadow: none; }
.today { top: -6px; bottom: -6px; border-left: 2px solid var(--cp-ink); }
.months { align-self: end; height: 20px; font-size: 12px; color: var(--cp-dim); }
.months i { bottom: 0; }
.months .today { top: auto; bottom: -7px; height: 9px; }
.months b { bottom: 17px; transform: translateX(-50%); color: var(--cp-ink); white-space: nowrap; }
.stage { min-height: 40px; width: calc(100% + 12px); margin: 0 -6px; padding: 3px 6px; border-radius: 4px; overflow-wrap: anywhere; }
.ended .stage { min-height: 28px; padding: 1px 6px; }
.narrow .stage { padding: 7px 6px; }
[data-of-stage] + li { border-top: 1px solid var(--cp-done); }
.stage[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--cp-ink); }
.board [data-off] b { font-weight: 500; color: var(--cp-dim); }
.stage b { font-size: 15px; font-weight: 600; }
.stage .name b { line-height: 1.2; }
.ended .name b { font-weight: 500; }
.ended .name small { display: inline; margin-left: 5px; }
.cells, .ratio { display: flex; gap: 3px; }
.cells { flex-wrap: wrap; }
.cells .cell { width: var(--cell); height: 16px; }
.ratio .cell { flex: 1 1 0; min-width: max-content; height: 20px; padding: 0 5px; white-space: nowrap; font-size: 12px; font-weight: 700; line-height: 20px; }
.ratio :is(.done, .blocked) { padding-left: 20px; }
.ratio .cell::after { left: 7px; right: auto; }
.ratio .doing { color: var(--cp-on-task); }
.ratio .blocked { color: var(--cp-panel); background-size: 11px 25%; background-position: 5px 50%; }
.none { color: var(--cp-dim); }
.narrow :is(.cells, .ratio, .none) { grid-area: 2 / 2 / 3 / -1; }
.narrow .dated :is(.cells, .ratio, .none) { grid-column-end: 3; }
.narrow .stage .track { grid-area: 2 / 3 / 3 / -1; }
.now > p { margin-top: 8px; font-size: 19px; font-weight: 600; }
.below { display: grid; gap: 8px; margin-top: 8px; }
.board > .below + section { margin-top: 8px; padding-top: 7px; }
.decide h2 { padding-bottom: 5px; border-bottom: 2px solid var(--cp-ink); }
.wide .below { grid-template-columns: minmax(0, 3.5fr) minmax(0, 1fr); }
.wide .now:last-child { grid-column: 1 / -1; }
.groups { display: grid; gap: 12px; margin-top: 4px; }
[data-group] { padding: 0 6px 2px; border-radius: 6px; background: var(--cp-page); }
.board [data-group] h3 { margin: 7px 0 5px; }
[data-group] li { padding-bottom: 6px; }
.wide .groups { grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
.narrow .groups { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.narrow .broad { grid-column: 1 / -1; }
.narrow .broad ul { columns: 2; column-gap: 26px; }
.entry, .brief { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 8px; align-items: start; width: 100%; padding: 5px 6px; border-radius: 4px; background: var(--cp-panel); }
.brief { align-items: center; padding: 2px 0; }
.brief b, .ask p b { font-size: 14px; }
:is(.groups, .detail) li { break-inside: avoid; }
.entry b { font-size: 15px; line-height: 1.2; font-weight: 500; }
.question b { line-height: 1.25; }
:is([data-group="doing"], [data-group="blocked"]) .entry:not([data-off]) b { font-weight: 700; }
.entry b, .why, .question > * { display: block; }
[data-item] .mark::after { left: 11px; }
.question { padding: 7px 0; border-bottom: 1px solid var(--cp-done); }
.board details summary { margin: 5px 0; font-size: 13px; }
@media (max-width: 619px) {
  .stage { grid-template-columns: 40px minmax(0, 1fr); }
  .stage .count { grid-area: 3 / 2; }
  .dated .stage { grid-template-columns: 40px minmax(90px, 1fr) auto; }
  .dated .stage .name, .narrow .dated :is(.cells, .ratio, .stage > .none) { grid-column: 2 / -1; }
  .dated .stage .dates { grid-area: 3 / 3; }
  .narrow .dated .stage .track { grid-area: 4 / 1 / 5 / -1; }
  .dated .scale { display: block; }
  .narrow .months { height: 38px; }
  .far .lead, .asks .ask { display: block; }
  .figures .lead > button b { font-size: 36px; }
  .narrow .groups { grid-template-columns: minmax(0, 1fr); }
  .narrow .broad ul { columns: auto; }
  .ask, .ask p { flex-wrap: wrap; }
  .narrow .ask p b { flex: 1 1 100%; }
}
.detail { display: flex; flex-wrap: wrap; align-items: start; gap: 12px 20px; padding: 8px 0 14px 52px; }
.detail button { width: 200px; border-radius: 4px; }
.detail .map svg { position: static; display: block; width: 100%; max-height: 220px; }
.detail .ring { stroke-width: 14; }
.detail .map, .detail button b { display: block; margin-top: 4px; }
.detail button b { text-decoration: underline; text-underline-offset: 3px; }
.detail > div { flex: 1 1 200px; font-size: 13px; }
.items { columns: 3 260px; column-gap: 24px; }
.items li { display: flex; gap: 9px; padding: 2px 0; }
.detail li .cell { margin-top: 2px; }
.detail li b { font-weight: 500; }
.detail h3 { margin-top: 0; font-size: inherit; }
.items + h3 { margin-top: 12px; }
.said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.source { margin-top: 14px; font-size: 12px; color: var(--cp-dim); }
`;

// map-text:src/map.ts
var map_default = 'function mapTools(textWidth) {\n  const GAP = 9;\n  const ZONE_GAP = 13;\n  const PAD = 9;\n  const CELL_GAP = 3;\n  const TRIES = 12;\n  const NOISE = 1e-6;\n  const BREAKS = /[^\\s\\-./_]*[\\-./_]+|[^\\s\\-./_]+\\s*|\\s+/g;\n  const WORDS = /[^\\s-]*-+|[^\\s-]+\\s*|\\s+/g;\n  const DIGIT_WIDTHS = [60, 41, 60, 60, 63, 60, 60, 57, 60, 60];\n  let held = false;\n  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);\n  const count = (n, one) => `${String(n).replace(/\\B(?=(\\d{3})+$)/g, ",")} ${one}${n === 1 ? "" : "s"}`;\n  const numberWidth = (n, height) => {\n    const digits = [...String(n)];\n    return (sum(digits, (d) => DIGIT_WIDTHS[Number(d)]) + (digits.length - 1) * 5) * height / 100;\n  };\n  const weightOf = (lines) => 1 + 0.36 * (lines < 100 ? 0 : Math.floor(Math.log(lines / 100) / Math.log(4)) + 1);\n  const checkHeight = (h) => Math.max(15, Math.min(26, h * 0.24));\n  function wrap(text, size, weight, width, breaks = BREAKS) {\n    const lines = [];\n    let now = "";\n    for (const word of text.match(breaks) ?? []) {\n      if (now && textWidth((now + word).trimEnd(), size, weight) > width) {\n        lines.push(now.trimEnd());\n        now = word;\n      } else now += word;\n      if (textWidth(now.trimEnd(), size, weight) > width) return null;\n    }\n    if (now) lines.push(now.trimEnd());\n    return lines;\n  }\n  function wrapAnywhere(text, size, weight, width) {\n    const lines = [""];\n    for (const c of text) {\n      const last = lines[lines.length - 1];\n      if (last && textWidth(last + c, size, weight) > width) lines.push(c);\n      else lines[lines.length - 1] = last + c;\n    }\n    return lines;\n  }\n  function clip(lines, most, size, weight, width) {\n    if (lines.length <= most) return lines;\n    const end = [...lines[most - 1]];\n    while (end.length > 0 && textWidth(end.join("") + "\\u2026", size, weight) > width) end.pop();\n    return [...lines.slice(0, most - 1), end.join("").trimEnd() + "\\u2026"];\n  }\n  function sharedStart(names) {\n    if (names.length < 3) return "";\n    let start = names[0];\n    for (const name of names) while (!name.startsWith(start)) start = start.slice(0, -1);\n    start = start.slice(0, Math.max(...["-", "/", ".", "_", " "].map((c) => start.lastIndexOf(c))) + 1);\n    return start.length >= 6 && !names.includes(start) ? start : "";\n  }\n  function needOf(part, start) {\n    const rest = part.name.slice(start.length);\n    const words = rest.match(BREAKS) ?? [];\n    const widths = words.flatMap((_, i) => words.slice(i).map((_2, j) => textWidth(words.slice(i, i + j + 1).join("").trimEnd(), 12, 700))).sort((a, b) => a - b);\n    const all = textWidth(rest, 12, 700);\n    const unbroken = words.some((word) => textWidth(word.trimEnd(), 12, 700) > 150);\n    const three = 3 * Math.max(...[...rest].map((c) => textWidth(c, 11, 700)));\n    const known = /* @__PURE__ */ new Map();\n    return {\n      rows: (width) => {\n        if (unbroken) return held && width < three ? 99 : Math.min(4, Math.ceil(all * 1.05 / Math.max(1, width)));\n        const w = Math.floor(width);\n        const at = widths.findIndex((x) => x > w);\n        if (!known.has(at)) known.set(at, wrap(rest, 12, 700, w)?.length ?? 0);\n        return known.get(at);\n      },\n      least: Math.max(start ? textWidth(start, 11, 500) : 0, textWidth(part.planned ? "planned" : count(part.lines, "line"), 11, 500), numberWidth(20, 30)),\n      extra: (start ? 14 : 0) + 27\n    };\n  }\n  function partCost(need, w, h) {\n    const rows = need.rows(w - 14);\n    const short = Math.max(0, need.least + 14 - w);\n    const high = (rows % 99 || 5) * 13.7 + need.extra;\n    const over = Math.max(0, high - h);\n    const low = Math.max(0, high + 38 - h);\n    return (rows ? rows === 99 ? 5e3 : 0 : 200) + short * 20 + over * 20 + low * low * 0.04 + low * 0.5 + Math.log(w / h / 1.45) ** 2;\n  }\n  function split(n, k, cost, limit) {\n    const best = Array.from({ length: k + 1 }, () => Array(n + 1).fill(Infinity));\n    const from = best.map(() => Array(n + 1).fill(0));\n    best[0][0] = 0;\n    for (let i = 0; i < n; i++) {\n      let spent = Infinity;\n      for (let r = Math.max(0, k - n + i); r < k; r++) spent = Math.min(spent, best[r][i]);\n      if (spent === Infinity) continue;\n      for (let j = i + 1; j <= n; j++) {\n        const low = Math.max(0, k - 1 - n + j);\n        const high = Math.min(i, j < n ? k - 2 : k - 1);\n        if (low > high) continue;\n        const c = cost(i, j, spent);\n        for (let r = low; r <= high; r++) {\n          const all = best[r][i] + c;\n          if (all <= limit && all < best[r + 1][j]) {\n            best[r + 1][j] = all;\n            from[r + 1][j] = i;\n          }\n        }\n      }\n    }\n    if (best[k][n] === Infinity) return null;\n    const cuts = [n];\n    for (let r = k; r > 0; r--) cuts.unshift(from[r][cuts[0]]);\n    return { cost: best[k][n], cuts };\n  }\n  function placeParts(items, w, h, limit) {\n    const n = items.length;\n    const total = sum(items, (p) => p.weight);\n    const guess = Math.sqrt(n * 1.45 * h / w);\n    const counts = [];\n    for (let k = 1; k <= n && h - GAP * (k - 1) >= k * 24; k++) counts.push(k);\n    if (counts.length === 0) return { cost: 1e7 };\n    let best = null;\n    for (const k of counts.sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))) {\n      const H = h - GAP * (k - 1);\n      const found = split(n, k, (i, j, spent) => {\n        const W = w - GAP * (j - i - 1);\n        if (W < (j - i) * 24) return 1e6;\n        let row = 0;\n        for (let a = i; a < j; a++) row += items[a].weight;\n        let c = 0;\n        for (let a = i; a < j && spent + c <= limit; a++) c += partCost(items[a].need, W * items[a].weight / row, H * row / total);\n        return c;\n      }, limit);\n      if (found && (!best || found.cost < best.cost || k < best.k)) {\n        best = { ...found, k };\n        limit = found.cost;\n      }\n    }\n    if (!best) return { cost: Infinity };\n    const at = /* @__PURE__ */ new Map();\n    let y = 0;\n    for (let r = 0; r < best.k; r++) {\n      const row = items.slice(best.cuts[r], best.cuts[r + 1]);\n      const weight = sum(row, (p) => p.weight);\n      const W = w - GAP * (row.length - 1);\n      const high = (h - GAP * (best.k - 1)) * weight / total;\n      let x = 0;\n      for (const p of row) {\n        const wide = W * p.weight / weight;\n        at.set(p.id, { x, y, w: wide, h: high });\n        x += wide + GAP;\n      }\n      y += high + GAP;\n    }\n    return { cost: best.cost, at };\n  }\n  const headOf = (input) => input.zones.filter((z) => z.name).length > 5 ? 29 : 40;\n  function shares(length, weights, leasts) {\n    const low = sum(leasts, (x) => x) > length ? [] : leasts;\n    const held2 = [];\n    for (; ; ) {\n      const rest = length - sum(held2, (i) => low[i]);\n      const weight = sum(weights, (w) => w) - sum(held2, (i) => weights[i]);\n      const out = weights.map((w, i) => held2.includes(i) ? low[i] : rest * w / weight);\n      const more = out.flatMap((x, i) => x < low[i] ? [i] : []);\n      if (more.length === 0) return out;\n      held2.push(...more);\n    }\n  }\n  function layOut(input, items, H) {\n    const { W, wide } = input;\n    const head = headOf(input);\n    const zones = input.zones.map((z) => {\n      const list = z.parts.map((id) => items.get(id));\n      const title = textWidth(z.name, 11, 600) + z.name.length * 11 * 0.13 + 16 + textWidth(count(z.lines, "line"), 12, 500) + 2 * PAD;\n      return { list, weight: sum(list, (p) => p.weight), top: z.name ? head : PAD, least: Math.max(60, z.name ? Math.min(W - 1, title) : 0) };\n    });\n    const total = sum(zones, (z) => z.weight);\n    const known = /* @__PURE__ */ new Map();\n    const inside = (i, w, h, limit) => {\n      const key = `${i} ${w.toFixed(1)} ${h.toFixed(1)}`;\n      const old = known.get(key);\n      if (old && (old.at || old.tried >= limit)) return old;\n      const found = { ...placeParts(zones[i].list, w - 2 * PAD, h - zones[i].top - PAD, limit), tried: limit };\n      known.set(key, found);\n      return found;\n    };\n    let best = null;\n    const consider = (rows2, k2) => {\n      const boxes2 = (i, j) => {\n        const run = zones.slice(i, j);\n        const weight = sum(run, (z) => z.weight);\n        if (rows2) {\n          const w2 = W - ZONE_GAP * (run.length - 1);\n          const h2 = H - (ZONE_GAP * (k2 - 1) + k2 * (head + PAD));\n          const high = Math.max(h2 * weight / total + head + PAD, ...run.map((z) => held ? z.top + PAD + 60 : 0));\n          return shares(w2, run.map((z) => z.weight), run.map((z) => held ? z.least : 0)).map((w3) => ({ w: w3, h: high }));\n        }\n        const w = (W - ZONE_GAP * (k2 - 1)) * weight / total;\n        const h = H - ZONE_GAP * (run.length - 1) - sum(run, (z) => z.top + PAD);\n        return shares(h, run.map((z) => z.weight), run.map(() => held ? 60 : 0)).map((h2, n) => ({ w, h: h2 + run[n].top + PAD }));\n      };\n      const limit = best ? best.cost : Infinity;\n      const found = split(zones.length, k2, (i, j, spent) => {\n        const run = boxes2(i, j);\n        const bad = run.map((b, n) => b.w < zones[i + n].least || b.h < 60);\n        if (bad.filter(Boolean).length * 1e6 > limit) return Infinity;\n        return run.reduce((c, b, n) => c + (bad[n] ? 1e6 : spent + c > limit ? 0 : inside(i + n, b.w, b.h, limit - spent - c + 1e-6).cost), 0);\n      }, limit);\n      if (found && (!best || found.cost < best.cost)) best = { ...found, rows: rows2, k: k2, boxes: boxes2 };\n    };\n    for (let k2 = 1; k2 <= Math.min(zones.length, wide && !held ? 6 : zones.length); k2++) {\n      consider(true, k2);\n      if (wide && k2 > 1) consider(false, k2);\n    }\n    const { cuts, rows, k, boxes } = best;\n    const places = { zones: [], parts: /* @__PURE__ */ new Map(), H, rows };\n    const whole = (r) => {\n      const x = Math.round(r.x + NOISE);\n      const y = Math.round(r.y + NOISE);\n      return { x, y, w: Math.round(r.x + r.w + NOISE) - x, h: Math.round(r.y + r.h + NOISE) - y };\n    };\n    let across = 0;\n    for (let r = 0; r < k; r++) {\n      const run = boxes(cuts[r], cuts[r + 1]);\n      let along = 0;\n      run.forEach((box, n) => {\n        const i = cuts[r] + n;\n        const x = rows ? along : across;\n        const y = rows ? across : along;\n        places.zones.push(whole({ x, y, ...box }));\n        for (const [id, q] of inside(i, box.w, box.h, Infinity).at ?? []) {\n          places.parts.set(id, whole({ x: x + PAD + q.x, y: y + zones[i].top + q.y, w: q.w, h: q.h }));\n        }\n        along += (rows ? box.w : box.h) + ZONE_GAP;\n      });\n      across += (rows ? run[0].h : run[0].w) + ZONE_GAP;\n    }\n    if (rows) places.H = Math.max(H, Math.round(across - ZONE_GAP + NOISE));\n    return places;\n  }\n  function stack(input) {\n    const parts = /* @__PURE__ */ new Map();\n    let y = -ZONE_GAP;\n    const zones = input.zones.map((zone) => {\n      const from = y += ZONE_GAP;\n      y += zone.name ? headOf(input) : PAD;\n      for (const id of zone.parts) {\n        parts.set(id, { x: PAD, y, w: Math.max(1, input.W - 2 * PAD), h: 60 });\n        y += 60 + GAP;\n      }\n      return { x: 0, y: from, w: Math.max(1 + 2 * PAD, input.W), h: y - from };\n    });\n    return { zones, parts, H: Math.max(input.H0, y), rows: true };\n  }\n  function place(input, raised = true) {\n    const given = new Map(input.parts.map((p) => [p.id, p]));\n    const items = /* @__PURE__ */ new Map();\n    for (const zone of input.zones) {\n      const list = zone.parts.map((id) => given.get(id));\n      const start = sharedStart(list.map((p) => p.name));\n      for (const p of list) {\n        items.set(p.id, { ...p, start, need: needOf(p, start), weight: weightOf(p.lines) });\n      }\n    }\n    const tried = () => {\n      let H = input.H0;\n      let places = null;\n      for (let i = 0; i < TRIES && !places; i++) {\n        places = layOut(input, items, H);\n        if (places.parts.size < items.size || [...places.zones, ...places.parts.values()].some((r) => r.w <= 0 || r.h <= 0)) places = null;\n        H = Math.ceil(H * 1.1);\n      }\n      places ??= stack(input);\n      if (raised) raise(input, items, places);\n      return places;\n    };\n    const thin = (places) => [...places.parts].filter(([id, { w, h }]) => {\n      const p = items.get(id);\n      const least = input.wide ? 21 : 18;\n      const { name, numberHeight, pad } = face(p, p.start, w, h, numbersOf(input, p), false, least);\n      return p.tasks && numberHeight < least || name.lines.slice(0, -1).some((line) => [...line].length < 3) && !wrap(p.name, name.size, 700, w - 2 * pad);\n    }).length;\n    const first = tried();\n    const many = thin(first);\n    if (!many) return first;\n    held = true;\n    const other = tried();\n    held = false;\n    return thin(other) < many ? other : first;\n  }\n  function face(part, start, w, h, shown, done, least, say, small = false) {\n    const n = shown.length;\n    const several = n > 1;\n    const words = several && w / n >= 34 && new Set(shown.map((t) => t.doing)).size > 1;\n    const pad = w > 210 && h > 110 ? 13 : w > 140 && h > 84 ? 9 : 7;\n    const inner = w - 2 * pad;\n    const top = h >= 84 ? pad - 2 : 4;\n    const word = words ? 14 : 0;\n    const cellPad = several ? Math.round(Math.max(3, Math.min(10, Math.max(4, h * 0.055), (w / n - 28) / 2))) : pad;\n    const low = several || h >= 84 ? cellPad : 4;\n    const under = n === 0 ? pad : several ? 2 * cellPad + 5 + word : low + 2;\n    const biggest = small ? 11 : Math.round(Math.max(12, Math.min(27, Math.sqrt(w * h) / 8.6)));\n    const keep = n > 0 ? Math.max(Math.min(30, h * 0.36), h * 0.4) : done ? checkHeight(h) : 0;\n    let rest = part.name.slice(start.length);\n    let size = 11;\n    let startSize = 0;\n    let lines = null;\n    for (const [below, smallest] of [[keep, 12], [keep && 26, 11], [keep && 20, 11]]) {\n      for (let s = biggest; s >= smallest && !lines; s--) {\n        const wrapped = wrap(rest, s, 700, inner);\n        const above = start ? Math.max(11, Math.min(14, s * 0.72)) : 0;\n        if (!wrapped || start && textWidth(start, above, 500) > inner) continue;\n        if (wrapped.length > (s > 13 ? 2 : 4) || top + above * 1.2 + wrapped.length * s * 1.14 + 15 + below + under > h) continue;\n        lines = wrapped;\n        size = s;\n        startSize = above;\n      }\n    }\n    let cut = "";\n    if (!lines) {\n      if (start && textWidth(start, 11, 500) > inner) {\n        start = "";\n        rest = part.name;\n      }\n      startSize = start ? 11 : 0;\n      const wrapped = wrap(rest, 11, 700, inner);\n      const room = (below) => Math.max(1, Math.floor((h - top - startSize * 1.2 - 15 - under - below) / 12.54));\n      const most = room(n > 0 ? 14 : done ? 12 : 0);\n      lines = wrapped && wrapped.length <= most ? wrapped : clip(wrapped ?? wrapAnywhere(rest, 11, 700, inner), room(n > 0 ? 22 : done ? 12 : 0), 11, 700, inner);\n      if (lines[lines.length - 1]?.endsWith("\\u2026")) cut = wrapped ? "words" : "letters";\n    }\n    const nameHeight = startSize * 1.2 + lines.length * size * 1.14;\n    const countSize = Math.min(13, Math.max(11, size * 0.62));\n    const y = top + nameHeight + 2 + countSize * 1.3;\n    const cellWidth = (t, H) => several ? Math.max(numberWidth(t.number, H), words ? 25 : 0) + 2 * cellPad : numberWidth(t.number, H);\n    let numberHeight = 0;\n    let inLane = n;\n    if (n > 0) {\n      const width = (H) => sum(shown, (t) => cellWidth(t, H)) + CELL_GAP * (n - 1);\n      numberHeight = Math.min(180, h * (w < 190 || w / h > 1.3 ? 0.66 : 0.5), h - y - under);\n      while (numberHeight > 0 && width(numberHeight) > (several ? w : inner)) numberHeight -= 0.5;\n      numberHeight = Math.floor(numberHeight);\n      if (several && numberHeight < least) {\n        for (let k = 2; k <= n; k++) {\n          const each = Math.ceil(n / k);\n          const rows = Math.ceil(n / each);\n          const room = (w - CELL_GAP * (each - 1)) / each;\n          let H = Math.floor((h - y - 5 - CELL_GAP * (rows - 1)) / rows - 2 * cellPad - word);\n          while (H > 0 && shown.some((t) => cellWidth(t, H) > room)) H--;\n          if (H > numberHeight) {\n            numberHeight = H;\n            inLane = each;\n          }\n        }\n      }\n      if (numberHeight < least && size > 11 && !small) {\n        const smaller = face(part, start, w, h, shown, done, least, say, true);\n        if (smaller.numberHeight > numberHeight) return smaller;\n      }\n    }\n    const base = { pad, cut, numberHeight, end: top + nameHeight + 2 + countSize * 1.2 };\n    const name = { x: pad, y: top, size, lines };\n    const plain = { ...base, start, startSize, name, counts: null, words, cells: [], titles: [], about: null };\n    if (!say) return plain;\n    const counts = say.counts.find((text, i, all) => textWidth(text, countSize, 500) <= (i === all.length - 1 ? w - pad - 3 : inner));\n    const cellsAt = (H, above) => {\n      const lanes = Math.ceil(n / inLane);\n      const tall = H + 2 * cellPad + word + above;\n      const even = Math.floor((w - CELL_GAP * (n - 1)) / n);\n      const fit = shown.every((t) => cellWidth(t, H) <= even);\n      const spare = (w - sum(shown, (t) => cellWidth(t, H)) - CELL_GAP * (n - 1)) / n;\n      let next = 0;\n      return shown.map((t, i) => {\n        if (lanes > 1) {\n          const wide2 = (w - CELL_GAP * (inLane - 1)) / inLane;\n          const x2 = i % inLane * (wide2 + CELL_GAP);\n          const top3 = h - (lanes - Math.floor(i / inLane)) * (tall + CELL_GAP) + CELL_GAP;\n          return { x: x2, y: top3, w: wide2, h: tall, numberX: x2 + cellPad, numberY: top3 + cellPad + word };\n        }\n        const x = next;\n        const wide = i === n - 1 ? w - x : fit ? even : Math.round(cellWidth(t, H) + spare);\n        const top2 = several ? h - tall : 0;\n        next += wide + CELL_GAP;\n        return { x, y: top2, w: wide, h: h - top2, numberX: x + cellPad, numberY: h - low - H };\n      });\n    };\n    const LINE = 1.18;\n    const named = (H) => {\n      const all = cellsAt(H, 0);\n      for (let s = Math.min(16, Math.max(12, size * 0.64)); s >= 11; s -= 0.5) {\n        const titles2 = shown.map((t, i) => {\n          const c = all[i];\n          const x = c.numberX + numberWidth(t.number, H) + Math.max(7, H * 0.12);\n          const room = c.x + c.w - cellPad - x;\n          const fits = words || textWidth(t.doing ? "now" : "next", 11, 600) <= room;\n          const lines2 = fits ? wrap(t.name, s, 700, room, WORDS) : null;\n          const high = (lines2?.length ?? 6) * s * LINE + (words ? 0 : 14);\n          return { x, y: h - low - high, size: s, lines: lines2 ?? [], word: !words, high };\n        });\n        if (titles2.every((t) => t.lines.length > 0 && t.lines.length <= 5 && t.high <= H + 2)) return { above: 0, titles: titles2 };\n      }\n      if (several && h > 150) {\n        for (let s = 14; s >= 11.5; s -= 0.5) {\n          const lines2 = shown.map((t, i) => wrap(t.name, s, 700, all[i].w - 2 * cellPad, WORDS));\n          const above = Math.max(...lines2.map((l) => l ? l.length * s * LINE + 7 : Infinity));\n          if (y + CELL_GAP + 4 + above + word + H + 2 * cellPad > h) continue;\n          return { above, titles: lines2.map((l, i) => ({ x: all[i].numberX, y: h - low - H - word - above, size: s, lines: l, word: false })) };\n        }\n      }\n      return null;\n    };\n    let found = null;\n    if (n > 0 && inLane === n && shown.every((t) => t.name)) {\n      const smallest = Math.max(24, numberHeight * (several && h > 150 ? 0.6 : 0.85));\n      for (let H = numberHeight; H >= smallest && !found; H--) {\n        found = named(H);\n        if (found) numberHeight = H;\n      }\n    }\n    const cells = n > 0 ? cellsAt(numberHeight, found?.above ?? 0) : [];\n    const titles = found?.titles ?? [];\n    const describe = (x, from, to) => {\n      const room = w - pad - x;\n      if (room < 98) return null;\n      for (let s = Math.min(15, Math.max(12, size * 0.66)); s >= 12; s--) {\n        const most = Math.min(8, Math.floor((to - from) / (s * 1.32)));\n        let text = "";\n        let fitting = null;\n        for (const sentence of say.sentences) {\n          text = (text + " " + sentence).trim();\n          const wrapped = wrap(text, s, 500, Math.min(room, s * 31), WORDS);\n          if (!wrapped || wrapped.length > most) break;\n          fitting = wrapped;\n        }\n        if (fitting) return { x, y: from, size: s, lines: fitting };\n      }\n      return null;\n    };\n    const floor = several ? cells[0].y - CELL_GAP : n > 0 ? cells[0].numberY : h - (done ? pad + checkHeight(h) - 4 : 4);\n    let about = describe(pad, y + 5, floor - 4);\n    if (!about && titles.length === 1) about = describe(titles[0].x, cells[0].numberY - 2, titles[0].y - 7);\n    return {\n      ...plain,\n      numberHeight,\n      counts: counts === void 0 ? null : { x: pad, y: top + nameHeight + 2, size: countSize, lines: [counts] },\n      cells,\n      titles,\n      about\n    };\n  }\n  const numbersOf = (input, p) => Array.from({ length: input.tasks }, (_, i) => i + 1).sort((a, b) => numberWidth(b, 100) - numberWidth(a, 100)).slice(0, Math.min(p.tasks, 16)).map((number, i) => ({ number, doing: i % 2 === 0 }));\n  function raise(input, items, places) {\n    const { zones, parts: at, rows } = places;\n    const least = input.wide ? 21 : 18;\n    const lacks = (id) => {\n      const p = items.get(id);\n      const { w, h } = at.get(id);\n      const shown = numbersOf(input, p);\n      for (let H = h; H <= h + 240; H += 2) {\n        const all = face(p, p.start, w, H, shown, false, least);\n        if (all.cut === "words" || all.end > H) continue;\n        if (!p.tasks || all.numberHeight >= least && face(p, p.start, w, H, [], true, least).end <= H - all.pad - checkHeight(H) + 2) return H - h;\n      }\n      return 0;\n    };\n    const groups = (list, key) => {\n      const out = /* @__PURE__ */ new Map();\n      for (const x of list) out.set(key(x), [...out.get(key(x)) ?? [], x]);\n      return [...out.values()];\n    };\n    const share = (list, extra) => list.map((x, i) => x + Math.floor(extra * (i + 1) / list.length) - Math.floor(extra * i / list.length));\n    const total = (list) => sum(list, (x) => x);\n    const own = (run) => rows ? Math.max(...run.map((q) => total(q.add))) : sum(run, (q) => total(q.add));\n    for (let turn = 0; turn < 3; turn++) {\n      const state = zones.map((zone, i) => {\n        const lines = groups(input.zones[i].parts, (id) => at.get(id).y);\n        return { zone, lines, add: lines.map((line) => Math.max(...line.map(lacks))) };\n      });\n      const runs = groups(state, ({ zone }) => rows ? zone.y : zone.x);\n      const most = Math.max(...runs.map(own));\n      let down = 0;\n      for (const run of runs) {\n        const extra = rows ? own(run) : most;\n        const shares2 = rows ? run.map(() => extra) : share(run.map((q) => total(q.add)), extra - own(run));\n        let y = down;\n        run.forEach((q, i) => {\n          const add = share(q.add, shares2[i] - total(q.add));\n          let moved = y;\n          q.lines.forEach((line, k) => {\n            for (const id of line) {\n              const r = at.get(id);\n              r.y += moved;\n              r.h += add[k];\n            }\n            moved += add[k];\n          });\n          q.zone.y += y;\n          q.zone.h += total(add);\n          if (!rows) y += total(add);\n        });\n        if (rows) down += extra;\n      }\n      places.H += rows ? down : most;\n    }\n  }\n  function headline(tasks, width, room, under = 0) {\n    const all = tasks.length;\n    const stacked = all > 1 && width < 450;\n    const lead = all === 1 || stacked ? 0 : Math.round(textWidth(String(all), 54, 700) + 76);\n    const most = room - (stacked ? 28 : 0);\n    const W = Math.max(width, 120);\n    const long = (t) => [...t.name].length > 60 || !wrap(t.name, 14, 700, W - lead - 41, WORDS);\n    const fit = (n, size, columns, parts, lines, cutting) => {\n      const badge = Math.round(Math.min(70, Math.max(24, size * (all === 1 ? 1.75 : 1.4))));\n      const gap = Math.round(size * 0.45);\n      const whereSize = Math.max(12, Math.min(18, size * 0.46));\n      const side = Math.round(badge * 1.3) + gap + 4;\n      const free = W - lead - (columns - 1) * 18;\n      const below = under && under + size * 0.11;\n      const deep = Math.ceil(n / columns);\n      if (columns * (side + 1) > free || deep * badge + 5 * (deep - 1) + below > most) return null;\n      const shown = tasks.slice(0, n);\n      const own = Array(columns).fill(0);\n      shown.forEach((t, i) => {\n        const text = Math.max(textWidth(t.name, size, 700), parts ? textWidth(t.where, whereSize, 500) : 0);\n        own[i % columns] = Math.max(own[i % columns], side + Math.ceil(text) + 1);\n      });\n      const spare = (free - sum(own, (x) => x)) / columns;\n      const widths = own.map((x) => Math.floor(spare >= 0 ? x + spare : free / columns));\n      if (widths[0] < side + 60) return null;\n      const items = [];\n      const rows = [];\n      for (const [i, t] of shown.entries()) {\n        const to = widths[i % columns] - side;\n        let name = wrap(t.name, size, 700, to, WORDS);\n        if (cutting) name ??= wrapAnywhere(t.name, size, 700, to);\n        const full = name?.length;\n        if (cutting && (n === 1 || long(t))) name = clip(name, lines, size, 700, to);\n        const where = parts ? wrap(t.where, whereSize, 500, to, WORDS) : [];\n        if (!name || !where || name.length > lines) return null;\n        items.push({ name, where, cut: name.length !== full && name[name.length - 1].endsWith("\\u2026") });\n        const row = Math.floor(i / columns);\n        rows[row] = Math.max(rows[row] ?? 0, badge, name.length * size * 1.15 + where.length * whereSize * 1.25);\n      }\n      const high = sum(rows, (x) => x) + 5 * (rows.length - 1);\n      return high + below <= most ? { stacked, lead, size, whereSize, badge, gap, widths, items } : null;\n    };\n    const across = Math.max(1, Math.floor((W - lead + 18) / 60));\n    for (let n = Math.min(all, across * Math.floor((most + 5) / 29)); n > 0; n--) {\n      const ways = [[true, 2, 14], [false, 2, 14], [false, 9, 14]];\n      if (n > 2) ways.unshift([true, 1, 16], [false, 1, 14]);\n      for (const [parts, lines, smallest] of ways) {\n        for (let size = 40; size >= smallest; size--) {\n          for (let columns = 1; columns <= Math.min(n, across); columns++) {\n            const found = fit(n, size, columns, parts, lines, false);\n            if (found) return found;\n          }\n        }\n      }\n      for (let lines = 9; lines >= (n > 1 ? 2 : 1); lines--) {\n        for (let columns = 1; columns <= Math.min(n, across); columns++) {\n          const found = fit(n, 14, columns, false, lines, true);\n          if (found) return found;\n        }\n      }\n    }\n    return { stacked, lead, size: 14, whereSize: 12, badge: 24, gap: 6, widths: [W - lead], items: [] };\n  }\n  return { place, face, headline, count, numberWidth, checkHeight, sharedStart, weightOf, headOf };\n}';

// src/viewer.ts
var FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
var DIGITS = [
  "M30 9C43 9 51 18 51 31V69C51 82 43 91 30 91C17 91 9 82 9 69V31C9 18 17 9 30 9Z",
  "M9 26L30 9V91",
  "M9 31C9 17 18 9 30 9C43 9 51 18 51 31C51 42 45 49 37 58L9 91H51",
  "M10 9H49L28 41C43 41 51 51 51 65C51 81 42 91 29 91C19 91 11 86 9 75",
  "M34 9L9 69H54M42 48V91",
  "M48 9H15L12 45C17 41 23 39 29 39C43 39 51 49 51 64C51 81 42 91 29 91C19 91 11 86 9 76",
  "M39 9L14 49C11 54 9 60 9 66C9 81 18 91 30 91C42 91 51 81 51 66C51 52 42 43 30 43C23 43 17 46 13 51",
  "M9 9H48L23 91",
  "M30 9C41 9 48 16 48 27C48 38 41 46 30 46C19 46 12 38 12 27C12 16 19 9 30 9ZM30 46C43 46 51 55 51 68C51 82 43 91 30 91C17 91 9 82 9 68C9 55 17 46 30 46Z",
  "M21 91L46 51C49 46 51 40 51 34C51 19 42 9 30 9C18 9 9 19 9 34C9 48 18 57 30 57C37 57 43 54 47 49"
];
var viewer = (themeButton, board) => {
  const also = (text) => board ? text : "";
  return `
(() => {
  const pen = document.createElement("canvas").getContext("2d");
  const textWidth = (text, size, weight) => {
    pen.font = weight + " " + size + 'px ${FONT}';
    return pen.measureText(text).width;
  };
  const { place, face, headline, count, numberWidth, checkHeight, sharedStart, weightOf, headOf } = (${map_default})(textWidth);
  const DIGITS = ${JSON.stringify(DIGITS)};
  const app = document.getElementById("app");
  const tools = document.getElementById("tools");
  const page = document.documentElement;
  const html = (name, parent) => parent.appendChild(document.createElement(name));
${themeButton}

  const data = JSON.parse(document.getElementById("codeplan-data").textContent);
  const plan = data.plan;
  const by = (list) => list.reduce((all, x) => ((all[x.id] = x), all), Object.create(null));
  const called = (x) => x.name || x.id;
  const names = Object.create(null);
  for (const x of (plan.externals || []).concat(plan.parts)) names[x.id] = called(x);
  const fill = (text) => (text || "").replace(/\\{([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\\}/g, (all, id) => names[id] || all);
  const sentences = (text) => text.split(/(?<=\\.)\\s+/).filter((s) => s);

  const found = by(data.tasks);
  const tasks = (plan.tasks || [])
    .filter((t) => found[t.id])
    .map((t) => ({ ...found[t.id], name: called(t), status: t.status, doing: t.status === "doing", makes: new Set(t.makes).size, links: t.links }))
    .sort((a, b) => (a.number || 1e9) - (b.number || 1e9));
  const measured = by(data.measure.parts);
  const states = by(data.parts);
  const parts = plan.parts.map((p) => {
    const mine = tasks.filter((t) => t.marks.includes(p.id));
    return {
      ...measured[p.id],
      name: called(p),
      about: fill(p.about),
      planned: !!p.planned,
      state: tasks.length ? states[p.id].state : "",
      tasks: mine,
      open: mine.filter((t) => t.number),
      uses: [...new Set((p.uses || []).map((u) => u.to))].filter((id) => id !== p.id),
      usedBy: [],
      links: p.links,
    };
  });
  const things = { part: by(parts), task: by(tasks), scenario: by((plan.scenarios || []).map((s) => ({ ...s, name: called(s), steps: s.steps || [] }))) };
  const part = things.part;
  const scenarios = Object.values(things.scenario);
  const zones = data.zones.filter((z) => z.name);
  for (const p of parts) for (const id of p.uses) if (part[id]) part[id].usedBy.push(p.id);
  for (const z of data.zones) {
    const start = sharedStart(z.parts.map((id) => names[id]));
    for (const id of z.parts) part[id].start = start;
  }
  for (const p of parts) {
    const say = (verb, ids) => {
      const list = ids.map((id) => names[id].slice(part[id] ? part[id].start.length : 0));
      const all = ids.length > 3 ? ids.length + (ids.every((id) => part[id]) ? " parts" : " parts and externals") : list.join(", ").replace(/, ([^,]*)$/, " and $1");
      return ids.length ? [verb + " " + all + "."] : [];
    };
    p.counts = p.planned ? ["planned"] : [count(p.lines, "line") + ", " + count(p.files, "file"), count(p.lines, "line"), count(p.lines, "line").split(" ")[0]];
    p.sentences = sentences(p.about).concat(say("Used by", p.usedBy), say("Uses", p.uses));
  }
  const title = plan.name || "codeplan";
  document.title = title;
  const goal = fill(plan.goal).trim();

  const NOTHING = { kind: "", id: "", step: 1 };
  let chosen = NOTHING;
  let at;
  let drawn = [];

  function readFragment() {
    const said = Object.create(null);
    for (const piece of location.hash.slice(1).split("&")) {
      const i = piece.indexOf("=");
      try {
        if (i > 0) said[decodeURIComponent(piece.slice(0, i))] = decodeURIComponent(piece.slice(i + 1));
      } catch (e) {}
    }
    const kind = ["scenario", "task", "part"${also(', "stage"')}].find((k) => k in said);
    const thing = kind && things[kind][said[kind]];
    if (location.hash.length < 2) chosen = NOTHING;
    else if (thing) {
      const step = /^[0-9]+$/.test(said.step) ? parseInt(said.step, 10) : 0;
      chosen = { kind, id: thing.id, step: thing.steps && step >= 1 && step <= thing.steps.length ? step : 1 };
    }
${also(`    if (location.hash.length < 2 || thing || said.view) view = said.view === "board" ? "board" : "map";
`)}  }
  function writeFragment() {
    const { kind, id, step } = chosen;
    const steps = kind === "scenario" && things.scenario[id].steps.length ? "&step=" + step : "";
    history.replaceState(null, "", kind ? "#" + kind + "=" + id + steps${also(` + (view === "board" ? "&view=board" : "")`)} : ${also(`view === "board" ? "#view=board" : `)}location.pathname + location.search);
  }

  const el = (tag, attrs, ...kids) => {
    const svg = /^(svg|g|rect|path)$/.test(tag);
    const e = document.createElementNS("http://www.w3.org/" + (svg ? "2000/svg" : "1999/xhtml"), tag);
    if (typeof attrs === "string") attrs = { class: attrs };
    for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    e.append(...kids.flat(9).filter((x) => x || x === 0));
    return e;
  };
  const pair = (n, text) => [el("b", null, n), " " + text];
  const counted = (n, one) => pair(...count(n, one).split(" "));
  const px = (n) => +n.toFixed(1) + "px";
  const put = (x, y, more = "") => "left:" + px(x) + ";top:" + px(y) + ";" + more;
  const letters = (size, high) => "font-size:" + px(size) + ";line-height:" + high;
  const apart = (...items) => items.flat(9).filter((x) => x).flatMap((x, i) => (i ? [" ", x] : [x]));
  const rows = (lines, text) => lines.map((line) => {
    text = text.slice(line.length);
    const space = /^\\s/.test(text);
    text = text.trimStart();
    return [el("span", null, line), space && " "];
  });
  const word = (t) => (t.doing ? "now" : "next");
  const box = (name, x, y, w, h, round, more) => el("rect", { class: name, x: +x.toFixed(1), y: +y.toFixed(1), width: +Math.max(0, w).toFixed(1), height: +Math.max(0, h).toFixed(1), rx: round, ...more });

  function digits(t, high, more) {
    const line = Math.max(1.7, high * 0.034) * (100 / high);
    const paths = [];
    for (const name of t.doing ? ["a"] : ["a", "b"]) {
      let x = 0;
      for (const d of String(t.number)) {
        paths.push(el("path", { class: name, "stroke-width": (name === "a" ? 17.5 : Math.max(0, 17.5 - 2 * line)).toFixed(1), transform: "translate(" + x + " 0)", d: DIGITS[d] }));
        x += numberWidth(d, 100) + 5;
      }
    }
    return el("svg", { class: "num " + word(t), "data-colour": t.colour, ...more, width: +numberWidth(t.number, high).toFixed(1), height: high, viewBox: "0 0 " + numberWidth(t.number, 100) + " 100", "aria-hidden": "true" }, paths);
  }
  const badge = (t, w, h, high) => el("span", { class: "badge " + word(t), "data-colour": t.colour, style: "width:" + w + "px;height:" + h + "px" }, digits(t, high)${also(", stop(t)")});
  const where = (t) => t.marks.map((id) => names[id]).join(", ") || "no place on the map";
  const inside = (t, all) => (all === 1 && t.marks.length ? "in " : "") + where(t);

  function faces() {
    const under = [];
    const over = [];
    for (const p of parts) {
      const { x, y, w, h } = at.get(p.id);
      const { cells } = p.face;
      const several = cells.length > 1;
      const one = several ? null : p.open[0];
      const high = several ? cells[0].y - 3 : h;
      const rect = (to, name, t, ...size) => to.push(box(name, ...size, { "data-of": p.id, "data-by": t && t.id, "data-colour": t && t.colour }));
      const face = (to, name, t, line, x, y, w, h, round) => {
        rect(to, "o " + name, t, x, y, w, h, 4);
        rect(to, "i " + name, t, x + line, y + line, w - 2 * line, h - 2 * line, round);
      };
      const name = (p.state || "outside") + (p.planned ? " planned" : "");
      if (several) {
        face(under, "band " + name, null, 2, x, y, w, h, 2);
        over.push(box("gap", x, y + high, w, h - high, 0));
      } else {
        const line = p.state === "next" ? 2 : 1;
        face(under, name, one, line, x, y, w, h, 4 - line);
      }
      if (p.planned) {
        const d = p.state === "now" ? 2.5 : 1;
        rect(several ? over : under, "dash " + name + (several ? " band" : ""), one, x + d, y + d, w - 2 * d, high - 2 * d, 3);
      }
      if (several) cells.forEach((c, i) => face(over, word(p.open[i]), p.open[i], p.open[i].doing ? 1 : 2, x + c.x, y + c.y, c.w, c.h, 2));
    }
    return under.concat(over);
  }

  function card(p) {
    const { x, y, w, h } = at.get(p.id);
    const f = p.face;
    const check = checkHeight(h);
    const said = [p.name, p.state === "outside" ? "outside the plan" : p.state, ...p.open.map((t) => "Task " + t.number + ", " + t.name${also(" + t.stuck")}), p.counts[0]];
    return el("button", {
      type: "button", class: "card" + (f.cells.length > 1 ? " several" : ""), title: f.cut ? p.name : null,
      "data-part": p.id, "data-state": p.state || null, "data-planned": p.planned ? "true" : null,
      "aria-label": said.filter((s) => s).join(". "), style: put(x, y, "width:" + w + "px;height:" + h + "px"),
    },
    apart(el("span", { class: "name", style: put(f.name.x, f.name.y, letters(f.name.size, 1.14)) }, f.start && el("i", { style: letters(f.startSize, 1.2) }, f.start), rows(f.name.lines, p.name.slice(f.start.length))),
    f.counts && el("span", { class: "counts", style: put(f.counts.x, f.counts.y, letters(f.counts.size, 1.2)) }, f.counts.lines),
    f.about && el("span", { class: "about", style: put(f.about.x, f.about.y, letters(f.about.size, 1.32)) }, rows(f.about.lines, p.sentences.join(" "))),
    f.cells.map((c, i) => {
      const t = p.open[i];
      const title = f.titles[i];
      const mine = { "data-by": t.id };
      return [
        f.words && el("span", { class: "word " + word(t), ...mine, style: put(c.numberX, c.numberY - 15) }, word(t)),
        digits(t, f.numberHeight, { ...mine, "data-number": t.number, "data-for": t.id, style: put(c.numberX, c.numberY) }),
${also("        stopAt(t, c, f),\n")}        title && el("span", { class: "title " + word(t), ...mine, style: put(title.x, title.y, letters(title.size, 1.18)) }, title.word && [el("small", null, word(t)), " "], rows(title.lines, t.name)),
      ];
    }),
    p.state === "done" && el("svg", { class: "check", "data-role": "check", width: +(check * 1.25).toFixed(1), height: +check.toFixed(1), viewBox: "0 0 25 20", style: "right:" + f.pad + "px;bottom:" + f.pad + "px", "aria-hidden": "true" }, el("path", { d: "M3 11l6 6L22 3" })),
    el("span", "steps")));
  }

  function zoneName(z, r, head) {
    const lines = count(z.lines, "line");
    const room = r.w - 18;
    const width = (size) => textWidth(z.name, size, 600) + z.name.length * size * 0.13 + 16 + textWidth(lines, 12, 500);
    let size = head * 0.62;
    while (size > 11 && width(size) > room) size = Math.max(11, size - 0.5);
    return el("div", { class: "zone-name", title: width(size) > room + 16 ? z.name : null, style: put(r.x + 10, r.y + (head - size) / 2 + 1, "font-size:" + px(size) + ";max-width:" + room + "px") }, apart(el("span", null, z.name), el("small", null, lines)));
  }

  const taskRow = (t) =>
    el("button", { type: "button", class: t.number ? "row" : "row done", "data-task": t.id, "aria-label": "Task " + (t.number ? t.number + ", " : "") + t.status${also(" + t.stuck")} + ": " + t.name + ". " + where(t) },
      t.number && badge(t, 46, 32, 22), el("span", null, apart(el("b", null, t.name), t.number && el("small", null, where(t)))));

  function heads(doing, h) {
    const wide = Math.round(h.badge * 1.3);
    return el("div", h.stacked ? "heads stacked" : "heads", apart(
      doing.length > 1 && el("p", { style: h.lead ? "width:" + h.lead + "px" : null }, el("b", null, doing.length), " ", el("span", null, "tasks doing")),
      el("div", { style: "grid-template-columns:" + h.widths.map((w) => w + "px").join(" ") }, apart(h.items.map(({ name, where: at, cut }, i) => {
        const t = doing[i];
        return el("button", { type: "button", class: "row head", "data-task": t.id, title: cut ? t.name : null, "aria-label": "Task " + t.number + ", doing${also('" + t.stuck + "')}: " + t.name + ". " + where(t), style: "grid-template-columns:" + wide + "px minmax(0,1fr);gap:" + h.gap + "px" },
          badge(t, wide, h.badge, Math.round(h.badge * 0.7)),
          el("span", null, apart(el("b", { style: letters(h.size, 1.15) }, rows(name, t.name)), at.length > 0 && el("small", { style: letters(h.whereSize, 1.25) }, rows(at, inside(t, doing.length))))));
      })))));
  }

  const sample = (state) =>
    el("svg", { class: "sample", viewBox: "0 0 22 16", "aria-hidden": "true" }, box("o " + state, 0, 0, 22, 16, 3),
      state === "next" && box("i next", 2.4, 2.4, 17.2, 11.2, 1), state === "outside" && box("i outside", 1.2, 1.2, 19.6, 13.6, 2),
      state === "done" && el("path", { class: "check", d: "M6.5 8.3l3 3 6-6.5" }));

  const linksOf = (tag, from, list = []) => list.length > 0 && [
    el(tag, null, "Links"),
    el("ul", "links", apart(list.map(({ name, url }, i) => {
      const { href, host } = new URL(url);
      return el("li", null, el("a", { href, title: url, target: "_blank", rel: "noopener noreferrer", "data-link": from + " " + i },
        name.trim() ? [el("bdi", null, name), " ", el("bdi", "host", host)] : el("bdi", null, href)));
    })))];
  const keys = (e, link = e.getAttribute("data-link")) => {
    if (link) return '[data-link="' + link + '"]';
${also(`    const row = e.closest("[data-of-stage]");
    if (row) return '[data-of-stage="' + row.getAttribute("data-of-stage") + '"] button';
`)}    for (const k of ["part", "task", "scenario", "go", "go-task", "at", "role"${also(', "open", "item", "jump"')}]) {
      const value = e.getAttribute("data-" + k);
      if (value) return "button[data-" + k + '="' + value + '"]';
    }
    return e.parentNode && e.parentNode.tagName === "DETAILS" ? 'details[data-list="' + e.parentNode.getAttribute("data-list") + '"] > summary' : "";
  };
  const helpButton = el("button", { type: "button", class: "help-button", "data-role": "help", title: "Help", "aria-label": "Help", "aria-expanded": "false", "aria-controls": "help" }, "?");
  let helping = false;
  const foldButton = el("button", { type: "button", "data-role": "fold" });
  tools.append(" ", foldButton);
  let folded = false;
  let paneOf;
  try {
    folded = localStorage.getItem("codeplan-list") === "hidden";
  } catch (e) {}
  const bare = () => folded && innerWidth >= 1366${also(' && view === "map"')};
  const foldNow = (yes) => {
    page.classList.toggle("folded", yes);
    foldButton.textContent = folded ? "Show list" : "Hide list";
    foldButton.setAttribute("aria-expanded", !folded);
  };
  foldButton.addEventListener("click", () => {
    folded = !folded;
    try {
      if (folded) localStorage.setItem("codeplan-list", "hidden");
      else localStorage.removeItem("codeplan-list");
    } catch (e) {}
    focusOn(foldButton);
    kept(draw);
  });
  const shown = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === "visible";
  const seek = (key) => (bare() ? [...app.querySelectorAll(key), foldButton].find(shown) : app.querySelector(key));
  function focusOn(e) {
    if (e) e.focus({ preventScroll: true });
  }
  function kept(change) {
    const had = document.activeElement;
    const key = had && app.contains(had) ? keys(had) : "";
    const nth = key ? [...app.querySelectorAll(key)].indexOf(had) : 0;
    const read = (app.querySelector(".info") || {}).scrollTop;
    const was = paneOf;
${also('    const row = key && keys(had, "");\n')}    change();
    if (bare() && read && was === paneOf) app.querySelector(".info").scrollTop = read;
    if (!key || document.activeElement === had) return;
    const now = app.querySelectorAll(key);
    const next = bare() || had === foldButton ? [now[nth], ...now, foldButton, themeButton].find(shown) : now[nth] || now[0]${also(" || (row && app.querySelector(row))")};
    focusOn(next && next.disabled ? app.querySelector('[data-role="prev"]:enabled, [data-role="next"]:enabled') : next);
    if (helping && document.activeElement === document.body) focusOn(help);
  }
${also(BOARD)}
  const around = (r, kind, id) => box("ring", r.x - 3, r.y - 3, r.w + 6, r.h + 6, 6, { "data-ring": kind, "data-for": id });
  const picture = (kind) => {
    const planned = kind === "planned" ? " planned" : "";
    return el("svg", { class: "picture", viewBox: "0 0 69 45" }, box("o outside" + planned, 9, 9, 51, 27, 4), box("i outside", 10, 10, 49, 25, 3),
      planned ? box("dash outside", 10, 10, 49, 25, 3) : kind && around({ x: 9, y: 9, w: 51, h: 27 }, kind));
  };
  const words = [];
  const told = (e, english, korean) => {
    words.push([e, english, korean]);
    return e;
  };
  const named = (text) => [el("b", null, text.split(":")[0] + ":"), text.slice(text.indexOf(":") + 1)];
  const line = (english, korean, shape) => (shape
    ? el("li", "shaped", el("span", { class: "shape", "aria-hidden": "true" }, shape), " ", told(el("span"), named(english), named(korean)))
    : told(el("li"), english, korean));
  const topic = (english, korean, ...lines) => [told(el("h3"), english, korean), el("ul", null, apart(lines))];
  const tasked = tasks.length > 0;
  const numbered = tasks.find((t) => t.number);
  const later = parts.some((p) => p.planned);
  const related = parts.some((p) => p.usedBy.length);
  const foldLine = line("Hide list gives the map the whole width. The details of what you click are then at the bottom right.", "Hide list를 누르면 목록이 접히고 지도가 넓어집니다. 그때 누른 것의 설명은 오른쪽 아래에 나옵니다.");
  const mapHelp = [
    tasked && topic("The numbers over the map", "지도 위의 숫자",
      line("The first group counts tasks. The group with the small boxes (now, next, done, outside) counts parts.", "첫 묶음은 작업(task)의 수입니다. 작은 네모가 붙은 묶음(now, next, done, outside)은 부분(part)의 수입니다.")${also(`,
      line("Items are the smaller pieces of work on the board, so their numbers are not the same.", "현황판은 더 작은 단위인 일(item)을 세므로 수가 다릅니다.")`)}),
    topic("A box is a part of the code", "상자 하나는 코드의 한 부분(part)",
      line("A part with more lines has a larger box, but only roughly. Compare the line counts.", "줄 수가 많은 부분일수록 상자가 대체로 큽니다. 정확히 비교하려면 줄 수를 보세요."),
      tasked && [
        line("now: a task on this part is being done. The box has the colour of the task.", "now: 이 부분에 하는 중인 작업이 있습니다. 상자는 그 작업의 색입니다.", sample("now")),
        line("next: at least one task on this part is still to do, and none is being done.", "next: 이 부분에 아직 할 작업이 하나 이상 있고, 하는 중인 작업은 없습니다.", sample("next")),
        line("done: all tasks on this part are done.", "done: 이 부분의 작업이 모두 끝났습니다.", sample("done")),
        line("outside: no task is on this part.", "outside: 이 부분에는 작업이 없습니다.", sample("outside")),
      ],
      later && line("planned: the code of this part is not there yet.", "planned: 이 부분의 코드는 아직 없습니다.", picture("planned")),
      numbered && line("Large number: the task, with the same number as in the list. A box with several open tasks has a tile for each. Two tasks can have the same colour, so go by the number.", "큰 숫자: 작업의 번호이고 목록의 번호와 같습니다. 끝나지 않은 작업이 여럿이면 상자가 작업마다 칸으로 나뉩니다. 색이 같은 작업이 있을 수 있으니 번호로 구분하세요.", badge({ ...numbered${also(', stuck: ""')} }, 40, 28, 19))${also(`,
      tasks.some((t) => t.stuck) && line("stuck: none of the work that is left in this task can go on. Click the task to see why.", "stuck: 이 작업에 남은 일 가운데 진행할 수 있는 것이 하나도 없습니다. 작업을 누르면 까닭이 보입니다.", cell("blocked"))`)}),
    topic("When you click a box", "상자를 눌렀을 때",
      line("Thick ring: the part you clicked.", "굵은 테두리: 누른 부분입니다.", picture("chosen")),
      related && [
        line("Uses: a solid ring is around each part it uses.", "Uses: 누른 부분이 쓰는 부분마다 실선 테두리가 있습니다.", picture("uses")),
        line("Used by: a dashed ring is around each part that uses it. When both are true, the ring is solid.", "Used by: 누른 부분을 쓰는 부분마다 점선 테두리가 있습니다. 서로 쓰는 부분이면 실선입니다.", picture("used-by")),
      ],
      line("Faded: a box that has lost its colour has nothing to do with what you clicked.", "흐린 상자: 색이 빠진 상자는 누른 것과 관계가 없습니다.", picture()),
      later && related && line("A dashed line inside a box means planned. A dashed ring outside a box means used by.", "상자 안쪽의 점선은 planned이고, 상자 바깥쪽의 점선 테두리는 Used by입니다."),
      tasked && line("Click a task to see its parts.", "작업을 누르면 그 작업의 부분이 보입니다."),
      scenarios.length > 0 && line("Click a scenario to go through its steps.", "시나리오를 누르면 그 과정을 순서대로 하나씩 볼 수 있습니다."),
      [plan, ...parts, ...tasks].some((x) => x.links && x.links.length) && line("Click a link to open it in a new tab.", "링크를 누르면 새 탭에서 열립니다."),
      line("Click the same thing again, or press Esc, to end. While this help is open, Esc closes the help first.", "누른 것을 다시 누르거나 Esc를 누르면 선택이 풀립니다. 도움말이 열려 있을 때 Esc를 누르면 도움말이 먼저 닫힙니다."), foldLine),
  ];
  const closeHelp = told(el("button", { type: "button", "data-role": "close-help" }), "Close", "닫기");
  const languageButton = told(el("button", { type: "button", "data-role": "help-language" }), "한국어", "English");
  const help = el("section", { id: "help", tabindex: "-1" },
    el("div", "head", apart(told(el("h2"), "Help", "도움말"), languageButton, closeHelp))${board ? "" : ", apart(mapHelp)"});
${board ? BOARD_HELP : `  tools.prepend(helpButton, " ");
  app.before(help);
`}  let inKorean = typeof navigator !== "undefined" && /^ko(-|$)/i.test(navigator.language);
  try {
    const picked = localStorage.getItem("codeplan-help-language");
    if (picked === "ko" || picked === "en") inKorean = picked === "ko";
  } catch (e) {}
  function speak() {
    for (const [e, english, korean] of words) e.replaceChildren(...[inKorean ? korean : english].flat());
    help.setAttribute("lang", inKorean ? "ko" : "en");
    help.setAttribute("aria-label", help.querySelector("h2").textContent);
    languageButton.setAttribute("lang", inKorean ? "en" : "ko");
  }
  speak();
  languageButton.addEventListener("click", () => {
    inKorean = !inKorean;
    speak();
    try {
      localStorage.setItem("codeplan-help-language", inKorean ? "ko" : "en");
    } catch (e) {}
  });
  function turnHelp(yes, to = yes ? help : helpButton) {
    helping = yes;
    page.classList.toggle("helped", yes);
    helpButton.setAttribute("aria-expanded", yes);
${also("    if (yes) sortHelp();\n")}    help.scrollTop = 0;
    keepFree();
    focusOn(to);
    if (yes || !bare()) return;
    if (to === helpButton) showStep();
    else clear(true);
  }
  helpButton.addEventListener("click", () => turnHelp(!helping));
  app.addEventListener("focusin", ({ target }) => {
    if (helping && (${board ? 'bare() ? target.closest("main") : view === "board" && innerWidth >= 1366' : 'bare() && target.closest("main")'}) && target.getBoundingClientRect().left >= help.getBoundingClientRect().left) turnHelp(false, target);
  });
  closeHelp.addEventListener("click", () => turnHelp(false));

  function draw() {
    const narrow = innerWidth < 1366;
    const tiny = innerWidth < 482;
    const plain = tasks.length === 0;
    const having = (status) => tasks.filter((t) => t.status === status);
    const doing = having("doing");
    const todo = having("todo");
    const done = having("done");
    const open = new Set([...app.querySelectorAll("details[open]")].map((d) => d.getAttribute("data-list")));
    const scrolled = [...app.children].map((e) => e.scrollTop);
    const down = scrollY;
    drawn = [innerWidth, innerHeight];
    foldNow(!narrow && folded);
    flag(foldLine, "hidden", narrow);

    const beside = doing.length > 0 && !narrow;
    const about = fill(plan.about).trim();
    const lead = goal || sentences(about)[0] || "";
    const first = el("p", { class: goal ? "goal set" : "goal", title: lead }, lead);
    const top = el("div", "top", apart(el("h1", { title }, title), first, (beside || narrow || !folded) && tools));
    const some = Math.min(tasks.length, tiny ? 4 : 8);
    const room = narrow ? Math.max(84, Math.ceil(some / (tiny ? 1 : 2)) * 37 - 5 + (tiny && some > 1 ? 28 : 0)) : 70;
    const slot = plain ? top : el("div", { class: "slot", "data-role": "headline", style: "height:" + (room + (narrow ? 72 : 0)) + "px" }, !beside && top);

    const held = parts.filter((p) => p.state !== "outside").length;
    const summary = el("div", { class: "summary", "data-role": "summary" }, apart(plain
      ? [[parts.length, "part"], [zones.length, "zone"], [data.measure.lines, "line"], [data.measure.files, "file"]].map(([n, one]) => el("span", null, counted(n, one)))
      : [
        el("span", "tasks", apart(doing.length < 2 && el("span", null, pair(doing.length, "doing")), el("span", null, pair(todo.length, "to do")), el("span", null, pair(done.length, "done")), !tiny && el("i", null, count(tasks.length, "task")))),
        el("span", null, pair(held + " of " + parts.length, count(parts.length, "part").split(" ")[1] + " in the plan")),
        el("span", "states", apart(["now", "next", "done", "outside"].map((s) => el("span", null, sample(s), pair(parts.filter((p) => p.state === s).length, s)))${also(', tasks.some((t) => t.stuck && t.marks.length) && el("span", "key", el("span", null, el("i", "cell blocked"), "stuck"))')})),
      ]));

    const away = tasks.filter((t) => t.number && !t.marks.length);
    const few = away.slice(0, narrow ? 8 : 4);
    const orphans = data.orphans.length;
    const counts = [
      !plain && el("span", null, count(data.measure.lines, "line") + ", " + count(data.measure.files, "file")),
      orphans > 0 && el("span", null, count(orphans, "orphan file") + ": no part owns " + (orphans === 1 ? "it" : "them")),
      data.unwatched > 0 && el("span", null, count(data.unwatched, "unwatched file") + ": code outside the watch set"),
      few.length > 0 && el("span", "away", apart("Not on the map", few.map((t) => el("button", { type: "button", "data-task": t.id, title: t.name, "aria-label": "Task " + t.number + ": " + t.name${also(" + t.stuck")} + ", no place on the map" }, badge(t, 30, 20, 14))), away.length > few.length && "and " + (away.length - few.length) + " more")),
    ].filter((x) => x);

    const map = el("div", { class: "map", role: "group", "aria-label": "Map", "data-role": "map" });
    const main = el("main", null, apart(slot, summary, map, counts.length > 0 && el("div", { class: "under", "data-role": "counts" }, apart(counts))));
    const aside = el("aside");
    app.className = (narrow ? "narrow" : "wide") + (plain ? " plain" : " tasked") + (doing.length ? " busy" : "");
    app.replaceChildren(...apart(main, aside${also(", ...board(open)")}));
${also("    measure(narrow, aside);\n")}    const W = main.clientWidth - (narrow ? 32 : 34);

    let rest = [];
    if (doing.length) {
      const h = headline(doing.map((t) => ({ name: t.name, where: inside(t, doing.length) })), W, room, narrow ? 4 : 0);
      slot.prepend(heads(doing, h), " ");
      rest = doing.slice(h.items.length);
      if (narrow) {
        const used = first.getBoundingClientRect().top - top.getBoundingClientRect().top;
        first.setAttribute("style", "-webkit-line-clamp:" + Math.max(1, Math.min(2, Math.floor((72 - used) / 18.9))));
      }
    }
    const heading = (text) => el("h3", null, text);
    const more = (goal ? about : about !== lead) && el("p", "about-plan", about);
    aside.append(...apart(
      beside ? top : !narrow && folded && tools, el("div", { class: "pane", "aria-live": "polite" }),
      !plain && [
        rest.length > 0 && [heading(rest.length + " more doing"), rest.map(taskRow)],
        !doing.length && heading("0 doing"),
        heading(todo.length + " to do"), todo.map(taskRow),
        el("details", { "data-list": "done", open: open.has("done") ? "" : null }, apart(el("summary", null, done.length + " done"), done.map(taskRow))),
      ],
      plain && [
        more,
        zones.length > 0 && [heading("Structure"), zones.map((z, i) => el("div", { class: "structure", "data-colour": (i % 4) + 1 }, el("i"), apart(el("span", null, el("b", null, z.name), ", " + count(z.parts.length, "part")), el("span", null, count(z.lines, "line")))))],
      ],
      scenarios.length > 0 && [heading(count(scenarios.length, "scenario")), scenarios.map((s) => [
        el("button", { type: "button", class: "scenario", "data-scenario": s.id }, s.name),
        plain && el("ol", "told", apart(s.steps.map((x, i) => el("li", null, apart(el("span", "stamp", i + 1), el("span", null, el("b", null, names[x.at]), " " + fill(x.does))))))),
      ])],
      !plain && more && [heading("About"), more],
      linksOf("h3", "plan", plan.links),
    ));

    if (parts.length === 0) map.append(el("p", null, "This plan has no parts."), el("svg", { width: 0, height: 0 }, el("g", "rings")));
    else {
      const units = parts.reduce((s, p) => s + weightOf(p.lines), 0);
      const head = headOf({ zones });
      const free = innerHeight - (folded ? 40 : 0) - (map.getBoundingClientRect().top - main.getBoundingClientRect().top) - (plain ? 14 : 5) - (counts.length ? 23 : 0);
      const H0 = narrow ? Math.max(innerHeight * 0.7, units * 8200 / W + zones.length * (head + 24)) : Math.max(Math.floor(free), units * 7600 / W);
      const places = place({ zones: data.zones, parts: parts.map((p) => ({ id: p.id, name: p.name, lines: p.lines, planned: p.planned, tasks: p.tasks.length })), tasks: tasks.length, W, H0: Math.round(H0), wide: !narrow });
      at = places.parts;
      for (const p of parts) {
        const { w, h } = at.get(p.id);
        p.face = face(p, p.start, w, h, p.open, p.state === "done", narrow ? 18 : 21, p);
      }
      const zoneAreas = data.zones.map((z, i) => ({ z, r: places.zones[i] })).filter(({ z }) => z.name);
      map.style.height = places.H + "px";
      map.append(
        el("svg", { width: W, height: places.H, "aria-hidden": "true" },
          zoneAreas.map(({ z, r }, i) => box("zone", r.x, r.y, r.w, r.h, 6, { "data-zone": z.name, "data-colour": plain ? (i % 4) + 1 : null })),
          faces(), el("g", "rings")),
        ...apart(zoneAreas.map(({ z, r }) => zoneName(z, r, head)), data.zones.map((z) => z.parts.map((id) => card(part[id])))));
    }
    show(open);
${also("    dress();\n")}    [...app.children].forEach((e, i) => { e.scrollTop = scrolled[i] || 0; });
    scrollTo(0, down);
    toStep();
  }

  function info(open) {
    const thing = things[chosen.kind][chosen.id];
    const button = (attrs, text) => el("button", { type: "button", ...attrs }, text);
    const outside = () => el("small", null, "outside the repository");
    const link = (id) => (part[id] ? button({ class: "link", "data-go": id }, names[id]) : [names[id] + " ", outside()]);
    const list = (key, head, items, ring) => {
      if (!items.length) return null;
      const lines = el("ul", null, apart(items.map((x) => el("li", null, x))));
      const top = heading(head, key);
      if (ring) top.append(" ", el("small", null, ring + " ring on the map"));
      return items.length > 6 && key ? el("details", { "data-list": key, open: open && open.has(key) ? "" : null }, apart(el("summary", null, top), lines)) : [top, lines];
    };
    const heading = (text, key) => el("h4", key && key !== "missing" ? key : null, text);
    let head = thing.name;
    let body;
    if (chosen.kind === "part") {
      const n = [counted(thing.lines, "line"), ", ", counted(thing.files, "file")];
      body = [
        el("p", null, thing.planned ? [el("b", null, "planned"), thing.files ? [", ", n] : " (no files yet)"] : n, thing.state && ", " + (thing.state === "outside" ? "outside the plan" : thing.state)),
        thing.about && el("p", null, thing.about),
        list("uses", "Uses " + thing.uses.length, thing.uses.map(link), thing.uses.some((id) => part[id]) && "solid"),
        list("used-by", "Used by " + thing.usedBy.length, thing.usedBy.map(link), thing.usedBy.some((id) => !thing.uses.includes(id)) && "dashed"),
        list("", count(thing.tasks.length, "task"), thing.tasks.map((t) => [button({ class: "link", "data-go-task": t.id }, (t.number ? t.number + ". " : "") + t.name), " ", el("small", null, t.status${also(" + t.stuck")})])),
      ];
    } else if (chosen.kind === "task") {
      if (thing.number) head = thing.number + ". " + head;
      body = [
        el("p", null, (thing.status === "todo" ? "to do" : thing.status) + (thing.makes ? ", " + (thing.makes - thing.missing.length) + " of " + count(thing.makes, "file") : "")),
${also('        list("stuck", "Stuck: nothing left can go on", blame(thing)),\n')}        list("missing", count(thing.missing.length, "file") + " not there yet", thing.missing.map((path) => el("span", null, path))),
        list("", count(thing.marks.length, "part"), thing.marks.map(link)) || el("p", null, "no place on the map"),
      ];
    } else {
      const { steps } = thing;
      const now = steps[chosen.step - 1];
      const off = (yes) => (yes ? "" : null);
      body = !now ? el("p", null, "This scenario has no steps") : [
        el("div", "walk", apart(
          button({ "data-role": "prev", title: "Previous step (Left arrow key)", disabled: off(chosen.step === 1) }, "Previous"),
          button({ "data-role": "next", title: "Next step (Right arrow key). Esc ends the walk-through.", disabled: off(chosen.step === steps.length) }, "Next"))),
        el("p", { class: "step", "data-role": "step" }, el("b", null, chosen.step + "/" + steps.length + " " + names[now.at] + ":"), " " + fill(now.does)),
        !part[now.at] && el("p", null, outside()),
        el("ol", null, apart(steps.map((s, i) => el("li", null, el("button", { type: "button", "data-at": i + 1, "aria-current": i + 1 === chosen.step ? "step" : null }, apart(el("span", "stamp", i + 1), el("span", null, names[s.at], !part[s.at] && [" ", outside()]))))))),
      ];
    }
    if (chosen.kind !== "scenario") body.push(linksOf("h4", chosen.kind + " " + thing.id, thing.links)${also(', list("", "Stages", stagesOf(thing))')});
    return el("div", { class: "info", role: "region", "aria-label": "Details", "data-role": "info" }, apart(el("div", "head", apart(el("h2", null, head), button({ "data-role": "close" }, "Close"))), body));
  }

  const flag = (e, name, yes) => (yes ? e.setAttribute(name, "") : e.removeAttribute(name));
  function hot(e) {
    const button = ${also("(")}!chosen.kind${also(' || chosen.kind === "stage")')} && e && e.closest("[data-part], [data-task]");
    const p = button && part[button.getAttribute("data-part")];
    const t = button && things.task[button.getAttribute("data-task")];
    for (const row of app.querySelectorAll("[data-task]")) flag(row, "data-hot", p && p.open.some((x) => x.id === row.getAttribute("data-task")));
    for (const box of app.querySelectorAll(".card")) flag(box, "data-hot", t && t.marks.includes(box.getAttribute("data-part")));
  }

  function stamps(ids) {
    const cards = [...app.querySelectorAll(".card")];
    const texts = !ids.length ? [] : [...cards.flatMap((c) => [...c.children].filter((e) => !e.matches(".steps"))), ...app.querySelectorAll(".zone-name > *")].map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (const card of cards) {
      const row = card.querySelector(".steps");
      const mine = ids.flatMap((id, i) => (id === card.getAttribute("data-part") ? [i + 1] : []));
      const box = card.getBoundingClientRect();
      const lines = [];
      let used = Infinity;
      let wide = 0;
      for (const k of mine) {
        const more = 3 + Math.max(26, textWidth(String(k), 15, 700) + 10);
        if (used + more > box.width) {
          lines.push([]);
          used = -3;
        }
        lines[lines.length - 1].push(k);
        used += more;
        wide = Math.max(wide, used);
      }
      row.replaceChildren(...apart(lines.map((line) => el("span", null, apart(line.map((k) => el("span", { class: "stamp", "data-at": k, "aria-current": k === chosen.step ? "step" : null }, k)))))));
      if (!mine.length) continue;
      const tall = lines.length * 27 - 3;
      const low = box.height + 13 - tall;
      const places = ["right", "left"].flatMap((side) => [[6, low + 4], [6, low], [-9, low + 4], [-9, low], [6, -13], [-9, -13]].map(([out, y]) => {
        const left = box.left + (side === "left" ? out : box.width - out - wide);
        const a = { left, right: left + wide, top: box.top + y, bottom: box.top + y + tall };
        const cost = texts.reduce((sum, { e, r }) => sum + (a.left < r.right && a.right > r.left ? Math.max(0, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)) : 0) * (e.parentNode === card ? 1 : 1000), 0);
        return { style: side + ":" + out + "px;top:" + px(y) + ";justify-items:" + (side === "left" ? "start" : "end"), r: a, cost };
      }));
      const best = places.sort((a, b) => a.cost - b.cost)[0];
      row.setAttribute("style", best.style);
      texts.push({ e: row, r: best.r });
    }
  }

  function show(open) {
    const { kind, id } = ${also('chosen.kind === "stage" ? NOTHING : ')}chosen;
    const thing = kind && things[kind][id];
    const steps = kind === "scenario" ? thing.steps : [];
    const now = steps.length ? steps[chosen.step - 1].at : "";
    const uses = kind === "part" ? thing.uses.filter((x) => part[x]) : [];
    const lit = new Set(kind === "part" ? [id, ...uses, ...thing.usedBy] : kind === "task" ? thing.marks : steps.map((s) => s.at));
    const on = (p, t) => !kind || (lit.has(p) && (kind !== "task" || !t || t === id || !thing.number));
    hot();
    for (const e of app.querySelectorAll("[data-of]")) flag(e, "data-off", !on(e.getAttribute("data-of"), e.getAttribute("data-by")));
    for (const e of app.querySelectorAll(".card")) {
      const p = part[e.getAttribute("data-part")];
      flag(e, "data-active", kind && lit.has(p.id));
      flag(e, "data-off", !on(p.id, p.open.length === 1 ? p.open[0].id : ""));
      e.setAttribute("aria-pressed", kind === "part" && id === p.id);
      for (const n of e.querySelectorAll("[data-by]")) flag(n, "data-off", !on(p.id, n.getAttribute("data-by")));
    }
    stamps(steps.map((s) => s.at));
    const ring = (kind, ids) => ids.filter((x) => part[x]).map((x) => around(at.get(x), kind, x));
    app.querySelector(".rings").replaceChildren(...ring("uses", uses), ...ring("used-by", kind === "part" ? thing.usedBy.filter((x) => !uses.includes(x)) : []),
      ...ring("chosen", kind === "part" ? [id] : []), ...ring("task", kind === "task" ? thing.marks : []), ...ring("step", now ? [now] : []));
    for (const e of app.querySelectorAll("[data-task]")) {
      const t = e.getAttribute("data-task");
      flag(e, "data-off", kind === "part" ? !thing.tasks.some((x) => x.id === t) : kind === "task" && t !== id);
      e.setAttribute("aria-pressed", kind === "task" && t === id);
    }
    for (const e of app.querySelectorAll("[data-scenario]")) e.setAttribute("aria-pressed", kind === "scenario" && e.getAttribute("data-scenario") === id);
    if (kind === "task" && thing.status === "done") app.querySelector('[data-list="done"]').setAttribute("open", "");
    const pane = app.querySelector(".pane");
    pane.replaceChildren(...(kind ? [info(open)] : []));
    paneOf = kind && kind + " " + id;
${also("    light();\n")}    keepFree();
  }
  function keepFree() {
    const pane = app.querySelector(".info");
    const high = pane ? "min(46vh, " + (pane.scrollHeight + pane.offsetHeight - pane.clientHeight) + "px)" : "";
    const low = innerWidth >= 1366 ? "" : helping ? "46vh" : high;
    const { style } = app.querySelector("main");
    style.paddingBottom = style.scrollPaddingBottom = bare() && high && !helping ? "calc(" + high + " + 20px)" : "";
    app.style.paddingBottom = low;
    page.style.scrollPaddingBottom = low;
  }
  function reveal(top, bottom, low, inside = app.querySelector("main")) {
    const high = inside.getBoundingClientRect().top;
    if (bottom - top > low - high || top < high) inside.scrollTop += Math.floor(top - high);
    else if (bottom > low) inside.scrollTop += Math.ceil(bottom - low);
  }
  function showStep() {
    const number = app.querySelector(".steps [aria-current]");
    if (!number) return;
    const pane = !helping && app.querySelector(".info");
    const low = pane ? pane.getBoundingClientRect().top : innerHeight;
    const [n, box] = [number, number.closest(".card")].map((e) => e.getBoundingClientRect());
    const top = Math.min(n.top, box.top);
    const bottom = Math.max(n.bottom, box.bottom);
    if (bottom - top > low - app.querySelector("main").getBoundingClientRect().top) reveal(n.top, n.bottom, low);
    else reveal(top, bottom, low);
  }
  function toStep() {
${also("    if (settled()) return;\n")}    if (bare()) return showStep();
    const steps = chosen.kind === "scenario" ? things.scenario[chosen.id].steps : [];
    const now = steps.length ? app.querySelector('.card[data-part="' + steps[chosen.step - 1].at + '"]') : null;
    if (now) now.scrollIntoView({ block: "nearest" });
  }
  function clear(first) {
    if (!bare()) return;
    const e = document.activeElement;
    const pane = !helping && app.querySelector(".info");
    const r = e.getBoundingClientRect();
    if (pane && pane.contains(e)) return reveal(r.top - 8, r.bottom + 8, innerHeight, pane);
    if ((chosen.kind === "scenario" && !first) || !app.querySelector("main").contains(e)) return;
    const p = pane && pane.getBoundingClientRect();
    reveal(r.top, r.bottom, p && r.right > p.left ? p.top : innerHeight);
  }
  function choose(kind, id, step = 1) {
    const other = chosen.kind !== kind || chosen.id !== id;
    chosen = kind ? { kind, id, step } : NOTHING;
    writeFragment();
    kept(show);
    if (other && kind && innerWidth >= 1366) app.${board ? 'querySelector("aside")' : "lastChild"}.scrollTop = 0;
    toStep();
  }
  function end() {
    const { kind, id } = chosen;
    if (!kind${also(' || (kind === "stage" && view === "map")')}) return;
    choose("");
    focusOn(seek(${also(`(view === "board" ? ".board " : "") + `)}"button[data-" + kind + '="' + id + '"]'));
    clear();
  }
  function step(by) {
    const to = chosen.step + by;
    if (chosen.kind === "scenario" && to >= 1 && to <= things.scenario[chosen.id].steps.length) choose("scenario", chosen.id, to);
    clear();
  }

  app.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const said = (k) => button.getAttribute("data-" + k);
    for (const kind of ["part", "task", "scenario"${also(', "stage"')}]) {
      const id = said(kind);
      if (id) {
        chosen.kind === kind && chosen.id === id ? choose("") : choose(kind, id);
        return clear();
      }
    }
    for (const [k, kind] of [["go", "part"], ["go-task", "task"]]) {
      const id = said(k);
      if (id) {
        choose(kind, id);
        focusOn(seek("button[data-" + kind + '="' + id + '"]'));
        return clear();
      }
    }
    if (said("at")) step(said("at") - chosen.step);
    if (said("role") === "prev") step(-1);
    if (said("role") === "next") step(1);
    if (said("role") === "close") end();
  });
  app.addEventListener("toggle", keepFree, true);
  app.addEventListener("pointerover", (event) => hot(event.target));
  app.addEventListener("pointerleave", () => hot());
  app.addEventListener("focusin", (event) => hot(event.target.matches(":focus-visible") ? event.target : null));
  app.addEventListener("focusout", () => hot());
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") helping ? turnHelp(false) : end();
    else if (${also(`view === "map" && `)}chosen.kind === "scenario" && /^Arrow(Left|Right)$/.test(event.key)) {
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  let timer;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (innerWidth !== drawn[0] || (innerWidth >= 1366 && innerHeight !== drawn[1])) {
        kept(draw);
        clear();
      }
${also("      else relift();\n")}    }, 150);
  });
  window.addEventListener("hashchange", () => {
    const { kind, id, step } = chosen;
    readFragment();
${also("    turn();\n")}    if (chosen.kind === kind && chosen.id === id && chosen.step === step) return;
    kept(show);
    toStep();
    clear();
  });
  readFragment();
  draw();
})();
`;
};

// src/page.ts
var PAGE_MARK = "<!doctype html><!-- codeplan page -->";
var BLOCK_OPEN = '<script type="application/json" id="codeplan-data">';
function blockJson(data) {
  return JSON.stringify(data).replace(
    /[<>&\u2028\u2029]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
}
var THEMES = {
  light: {
    "--cp-bg": "#fbfaf7",
    "--cp-text": "#1d2433",
    "--cp-text-dim": "#4f5869",
    "--cp-part-fill": "#ffffff",
    "--cp-part-line": "#5d6b82",
    "--cp-ext-fill": "#eef3f8",
    "--cp-ext-line": "#5f6f86",
    "--cp-zone-fill": "#efece4",
    "--cp-zone-line": "#857c66",
    "--cp-zone-title": "#4a4436",
    "--cp-part-side": "#dfe5ee",
    "--cp-edge": "#5b6170",
    "--cp-connector": "#8a6a1f",
    "--cp-active": "#b5400f",
    "--cp-control-fill": "#ffffff",
    "--cp-control-line": "#6b7486",
    "--cp-control-text": "#1d2433"
  },
  dark: {
    "--cp-bg": "#14171d",
    "--cp-text": "#e7e9ee",
    "--cp-text-dim": "#a9b0bd",
    "--cp-part-fill": "#1e232c",
    "--cp-part-line": "#8d9ab0",
    "--cp-ext-fill": "#1b2530",
    "--cp-ext-line": "#8fa3ba",
    "--cp-zone-fill": "#22211d",
    "--cp-zone-line": "#9a9079",
    "--cp-zone-title": "#d8cfb8",
    "--cp-part-side": "#2c3441",
    "--cp-edge": "#9aa1ae",
    "--cp-connector": "#d0a650",
    "--cp-active": "#f08a4b",
    "--cp-control-fill": "#1e232c",
    "--cp-control-line": "#8d96a6",
    "--cp-control-text": "#e7e9ee"
  }
};
var tokens = (theme) => Object.entries(theme).map(([k, v]) => `${k}: ${v};`).join(" ");
var THEME_STYLE = `:root { color-scheme: light dark; ${tokens(THEMES.light)} }
@media (prefers-color-scheme: dark) { :root:not([data-theme]) { ${tokens(THEMES.dark)} } }
:root[data-theme="light"] { color-scheme: light; ${tokens(THEMES.light)} }
:root[data-theme="dark"] { color-scheme: dark; ${tokens(THEMES.dark)} }`;
var PAGE_KEYS = "page panel ink dim line done on-task task-1 task-2 task-3 task-4 pale-1 pale-2 pale-3 pale-4 task-none pale-none".split(" ");
var pageColours = (values) => Object.fromEntries(values.split(" ").map((v, i) => [`--cp-${PAGE_KEYS[i]}`, `#${v}`]));
var PAGE_COLOURS = {
  light: pageColours("d9e2de f8faf9 12201c 4e5d58 72807b dfe7e4 ffffff b5350f 1d4f9e 176548 83296e fbe6df e3ebf8 ddf0e6 f5e3f0 4d5a56 e8edeb"),
  dark: pageColours("0b1211 18221f e9f1ee a5b3ae 6c7b76 26332f 0b1211 ff9d75 82b7ff 66d3a0 f0a0dc 3b2821 1d2b40 1a3429 38253a a5b3ae 27332f")
};
var taskRules = (colour, key) => `
.now${colour} { fill: var(--cp-task-${key}); }
.o.next${colour} { fill: var(--cp-task-${key}); }
.i.next${colour}, .o.next.planned${colour} { fill: var(--cp-pale-${key}); }
.dash.next${colour}, .num.next${colour} .a { stroke: var(--cp-task-${key}); }
.num.next${colour} .b { stroke: var(--cp-pale-${key}); }
.badge.now${colour} { background: var(--cp-task-${key}); }
.badge.next${colour} { background: var(--cp-pale-${key}); box-shadow: inset 0 0 0 2px var(--cp-task-${key}); }`;
var STYLE = `
${THEME_STYLE}
:root { ${tokens(PAGE_COLOURS.light)} }
@media (prefers-color-scheme: dark) { :root:not([data-theme]) { ${tokens(PAGE_COLOURS.dark)} } }
:root[data-theme="light"] { ${tokens(PAGE_COLOURS.light)} }
:root[data-theme="dark"] { ${tokens(PAGE_COLOURS.dark)} }
* { box-sizing: border-box; }
body { margin: 0; background: var(--cp-page); color: var(--cp-ink); font: 14px/1.35 ${FONT}; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; text-align: left; cursor: pointer; }
h1, h2, h3, h4, p, ul, ol { margin: 0; padding: 0; list-style: none; }
i { font-style: normal; }
:focus-visible { outline: 3px solid var(--cp-ink); outline-offset: 2px; z-index: 2; }

.wide { display: grid; grid-template-columns: minmax(0, 1fr) 368px; height: 100vh; }
@media (max-width: 1439px) { .wide { grid-template-columns: minmax(0, 1fr) 294px; } }
.wide main, .wide aside { overflow: auto; }
.wide main, html:has(.narrow) { scrollbar-gutter: stable; }
main { padding: 14px 16px; }
.wide main { padding: 14px 16px 12px 18px; }
.tasked main { padding-top: 7px; padding-bottom: 0; }
aside { padding: 14px 16px 16px; background: var(--cp-panel); }

.top { display: flex; align-items: baseline; gap: 16px; }
.narrow .top, aside .top { flex-wrap: wrap; row-gap: 4px; }
h1 { font-size: 25px; line-height: 1.15; font-weight: 700; letter-spacing: -.01em; overflow-wrap: anywhere; }
.narrow h1, aside h1 { flex: 1; }
.goal { flex: 1; min-width: 0; font-size: 15px; }
.goal.set { overflow-wrap: anywhere; }
.wide main .goal { min-width: 260px; }
.narrow .goal, aside .goal { order: 3; flex-basis: 100%; }
.plain .goal { font-size: 18px; font-weight: 600; }
.busy h1 { font-size: 16px; }
.busy .goal { font-size: 14px; color: var(--cp-dim); }
.wide aside .top { margin: 0 -16px; padding: 0 16px 14px; border-bottom: 1px solid var(--cp-line); }
.wide .pane { margin: 0 -16px; }
.wide.tasked aside > :is(h3, details) { margin-top: 16px; }
#tools button, .walk button, .head [data-role] { border: 1px solid var(--cp-line); border-radius: 4px; padding: 3px 9px; font-size: 13px; }
.help-button { flex: none; min-width: 30px; padding: 3px 0; border: 1px solid var(--cp-line); font-size: 13px; font-weight: 700; line-height: 20px; text-align: center; }
#tools { white-space: nowrap; }
.narrow [data-role="fold"] { display: none; }
.wide.plain main .top { position: relative; }
.wide.plain main [data-role="fold"] { position: absolute; right: 0; top: calc(100% + 5px); }
.wide aside h1 { flex: 1 1 auto; max-width: 100%; overflow-wrap: break-word; }
.wide aside #tools { margin-left: auto; }
#tools .help-button { margin-right: 3px; padding: 3px 0; line-height: inherit; }
.help-button[aria-expanded="true"] { background: var(--cp-ink); color: var(--cp-panel); }
.folded .wide { grid-template: 40px minmax(0, 1fr) / minmax(0, 1fr); }
.folded main { grid-area: 2 / 1; }
.folded .wide aside { display: contents; }
.folded aside > :not(.top, #tools, .pane) { display: none; }
.folded aside > :is(.top, #tools) { grid-area: 1 / 1; display: flex; flex-wrap: nowrap; align-items: center; margin: 0; padding: 0 18px; border: 0; background: var(--cp-panel); }
.folded aside > #tools { gap: 4px; }
.folded aside .top #tools { margin: 0; }
.folded .wide .pane { position: absolute; margin: 0; }
.folded aside .top > :is(h1, .goal) { flex: 0 1 auto; order: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.folded .wide aside .top > h1 { flex: none; max-width: 40%; }
.wide .slot { display: flex; align-items: center; }
.slot .top { flex: 1; }
.slot :is(h1, .goal) { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }
.slot h1 { -webkit-line-clamp: 2; }
.slot .goal { -webkit-line-clamp: 3; }
.narrow .slot .top { height: 100%; align-content: center; }
.narrow:not(.busy) .slot h1 { font-size: 30px; }
.narrow:not(.busy) .slot .goal { font-size: 19px; }
.narrow.busy .slot .top { height: 72px; align-content: start; }
.heads { flex: 1; display: flex; align-items: center; min-width: 0; }
.narrow .heads { height: calc(100% - 72px); align-items: start; }
.heads.stacked { display: block; }
.heads p { flex: none; display: flex; align-items: center; gap: 7px; font-size: 19px; font-weight: 600; }
.heads p b { font-size: 54px; line-height: 1; letter-spacing: -.02em; }
.heads p span { width: min-content; line-height: 1.2; }
.stacked p { height: 28px; align-items: baseline; }
.stacked p span { width: auto; }
.stacked p b { font-size: 28px; }
.heads > div { display: grid; gap: 5px 18px; align-items: center; }
.row.head { min-height: 0; margin: 0; padding: 0; }
.head :is(b, small) > span { display: block; white-space: nowrap; }
.row.head small { color: var(--cp-ink); }
.row.head[aria-pressed="true"] { box-shadow: none; outline: 2px solid var(--cp-ink); outline-offset: 2px; }

.summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; margin: 7px 0 9px; white-space: nowrap; }
.summary b { font-size: 19px; font-variant-numeric: tabular-nums; }
.tasked .summary { box-sizing: content-box; flex-wrap: nowrap; height: 24px; margin: 12px -16px; padding: 4px 16px; line-height: 24px; background: var(--cp-panel); }
.wide.tasked .summary { margin-left: -18px; padding-left: 18px; }
.tasks { display: flex; align-items: baseline; font-size: 16px; margin-right: 18px; }
.tasks b { font-size: 22px; }
.tasks > * { margin-right: 9px; }
.tasks i { font-size: 14px; color: var(--cp-dim); }
.states { display: flex; gap: 0 16px; }
.sample { width: 22px; height: 16px; margin-right: 7px; vertical-align: -2px; }
.narrow.tasked .summary { flex-wrap: wrap; height: auto; gap: 0 16px; padding-right: 0; }
.narrow .tasks { flex: 1 1 100%; height: 28px; }
.narrow .states { flex-wrap: wrap; align-content: start; min-height: 26px; }
@media (max-width: 481px) {
  .narrow.tasked .summary { display: grid; grid-template: 28px 24px auto / 1fr; padding-right: 16px; }
  .narrow .states { gap: 0 14px; min-height: 52px; margin-bottom: -2px; }
}

.map { position: relative; }
.map > svg { position: absolute; left: 0; top: 0; }
.zone, .i.outside, .gap { fill: var(--cp-panel); }
${[1, 2, 3, 4].map((c) => `.zone[data-colour="${c}"] { fill: var(--cp-pale-${c}); }`).join("\n")}
.zone-name { position: absolute; display: flex; align-items: baseline; white-space: nowrap; font-weight: 600; letter-spacing: .13em; line-height: 1; }
.zone-name span { overflow: hidden; text-overflow: ellipsis; padding: 3px 0; margin: -3px 0; }
.zone-name small { flex: none; margin-left: .7em; font-size: 12px; font-weight: 500; letter-spacing: 0; color: var(--cp-dim); }
.plain .zone-name small { color: var(--cp-ink); }

.o.outside { fill: var(--cp-line); }
.plain .o.outside { fill: var(--cp-dim); }
.o.done, .i.done { fill: var(--cp-done); }
.o.planned:is(.outside, .done) { fill: var(--cp-panel); }
${taskRules("", "none")}
${[1, 2, 3, 4].map((c) => taskRules(`[data-colour="${c}"]`, String(c))).join("")}
.num path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.num.now path { stroke: var(--cp-on-task); }
.o.band.now, .i.band.now, .sample .now, .sample .o.next { fill: var(--cp-ink); }
.o.band.next { fill: var(--cp-dim); }
.i.band.next, .o.band.next.planned, .sample .i.next { fill: var(--cp-panel); }
.dash { fill: none; stroke: var(--cp-dim); stroke-width: 2; stroke-dasharray: 6 4; }
.dash.now { fill: none; stroke: var(--cp-on-task); }
.dash.band.next { stroke: var(--cp-dim); }
.dash.band.now { stroke: var(--cp-panel); }
.ring { fill: none; stroke: var(--cp-ink); stroke-width: 2.5; }
.ring[data-ring="used-by"] { stroke-dasharray: 7 5; }
.ring:is([data-ring="chosen"], [data-ring="step"]) { stroke-width: 5; }

.card { position: absolute; border-radius: 4px; }
.card > * { position: absolute; white-space: nowrap; }
.card .name { font-weight: 700; }
.card .name i { display: block; font-weight: 500; }
.card :is(.name, .about, .title) > span, .title small { display: block; }
.card:is([data-state="outside"], [data-state="done"]) { color: var(--cp-dim); }
.card:is([data-state="outside"], [data-state="done"]) .name { font-weight: 600; }
.card[data-state="now"], .word.now, .title.now { color: var(--cp-on-task); }
.card[data-state="now"].several { color: var(--cp-panel); }
.word.next, .title.next { color: var(--cp-ink); }
.word, .title small { font-size: 11px; line-height: 14px; font-weight: 600; }
.title { font-weight: 700; }
.check { fill: none; stroke: var(--cp-dim); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
.sample .check { stroke-width: 2.2; }
.steps { display: grid; gap: 3px; }
.steps > span { display: flex; gap: 3px; align-items: center; height: 24px; }
.stamp { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 5px; border-radius: 11px; background: var(--cp-panel); color: var(--cp-ink); box-shadow: inset 0 0 0 1.5px var(--cp-ink); font-size: 13px; font-weight: 700; }
[aria-current] .stamp, .stamp[aria-current] { background: var(--cp-ink); color: var(--cp-panel); }
.card .stamp[aria-current] { min-width: 26px; height: 24px; border-radius: 12px; font-size: 15px; }

.map .o[data-off] { fill: var(--cp-line) !important; }
.map .i[data-off] { fill: var(--cp-panel) !important; }
.map .dash[data-off], .map .num[data-off] path { stroke: var(--cp-line) !important; }
.map .num.next[data-off] .b { stroke: var(--cp-panel) !important; }
.map .card[data-off], .map [data-by][data-off] { color: var(--cp-dim) !important; }
.map .card[data-active]:not([data-state="now"]) { color: var(--cp-ink); }

.card[data-hot]::after { content: ""; position: absolute; inset: -4px; border: 3px solid var(--cp-ink); border-radius: 6px; }

.under { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 22px; margin-top: 3px; font-size: 13px; line-height: 20px; }
.wide .under { flex-wrap: nowrap; height: 20px; white-space: nowrap; }
.away { display: flex; align-items: center; gap: 7px; }
.narrow .away { flex-wrap: wrap; }
.badge { flex: none; display: grid; place-items: center; border-radius: 4px; }
.under .badge { border-radius: 3px; }

h3, summary { font-size: 17px; font-weight: 700; margin: 14px 0 5px; }
summary { cursor: pointer; }
.row { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 10px; align-items: center; width: 100%; min-height: 36px; padding: 2px 6px 2px 0; border-radius: 4px; line-height: 1.2; overflow-wrap: anywhere; }
aside .row + .row { margin-top: 1px; }
.row :is(b, small) { display: block; }
.row small { font-size: 12px; line-height: 1.25; color: var(--cp-dim); }
.row.done { grid-template-columns: 1fr; min-height: 0; padding: 3px 6px; }
.row.done b { font-weight: 500; }
.row[aria-pressed="true"], .scenario[aria-pressed="true"] { background: var(--cp-done); }
.row[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--cp-ink); }
.row[data-hot] { background: var(--cp-done); }
.row[data-off] b { font-weight: 500; color: var(--cp-dim); }
.scenario { display: block; width: 100%; padding: 4px 6px; border-radius: 4px; }
.scenario[aria-pressed="true"] { font-weight: 700; }
.scenario, .link { text-decoration: underline; text-decoration-color: var(--cp-line); text-underline-offset: 3px; overflow-wrap: anywhere; }

.about-plan, .links { overflow-wrap: anywhere; }
.links li { margin-top: 3px; }
.links a { color: var(--cp-ink); text-underline-offset: 3px; }
.links .host { color: var(--cp-dim); }
.plain .about-plan { font-size: 21px; line-height: 1.3; font-weight: 600; }
.plain h3 { margin-top: 22px; }
.structure { display: grid; grid-template-columns: 14px 1fr auto; gap: 9px; align-items: baseline; margin: 5px 0; overflow-wrap: anywhere; }
.structure i { width: 14px; height: 14px; border-radius: 3px; align-self: center; }
${[1, 2, 3, 4].map((c) => `.structure[data-colour="${c}"] i { background: var(--cp-pale-${c}); box-shadow: inset 0 0 0 2px var(--cp-task-${c}); }`).join("\n")}
.told { margin: 4px 0 12px 6px; }
.told li { display: grid; grid-template-columns: auto 1fr; gap: 8px; align-items: start; padding: 5px 0; border-top: 1px solid var(--cp-done); overflow-wrap: anywhere; }

.info { overflow-wrap: anywhere; }
.wide .info { padding: 14px 16px 16px; border-bottom: 1px solid var(--cp-line); }
.wide .pane:first-child .info { padding-top: 0; }
.wide.plain .info { margin-bottom: 16px; }
.info .head { display: flex; gap: 12px; justify-content: space-between; align-items: start; }
.info .head button { white-space: nowrap; }
.info h2 { font-size: 20px; line-height: 1.2; }
.info p { margin-top: 6px; }
.info h4, .info summary { font-size: 13px; margin: 10px 0 0; }
.info summary h4 { display: inline; }
.info li { margin-top: 3px; }
.info small { color: var(--cp-dim); }
.info h4 small { margin-left: 8px; font-size: 12px; font-weight: 400; }
.uses::before, .used-by::before { content: ""; display: inline-block; width: 22px; margin-right: 7px; border-top: 3px solid var(--cp-ink); vertical-align: 4px; }
.used-by::before { border-top-style: dashed; }
.walk { display: flex; gap: 8px; margin-top: 8px; }
.walk button { padding: 4px 14px; font-size: 14px; }
.walk button:disabled { color: var(--cp-dim); border-style: dotted; cursor: default; }
.step { font-size: 16px; }
.info ol { margin-top: 10px; }
.info li button[data-at] { display: grid; grid-template-columns: auto 1fr; gap: 8px; align-items: center; width: 100%; padding: 2px 6px 2px 0; border-radius: 4px; }
.info [aria-current] { background: var(--cp-done); font-weight: 700; }
:is(.narrow, .folded) .info { position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; max-height: 46vh; overflow: auto; padding: 14px 16px; background: var(--cp-panel); border-top: 3px solid var(--cp-ink); }
.folded .wide .info { left: auto; width: 368px; margin: 0; border-bottom: 0; border-left: 1px solid var(--cp-line); }
@media (max-width: 1439px) { .folded .wide .info { width: 294px; } }

#help { display: none; position: fixed; z-index: 5; right: 0; bottom: 0; width: 368px; height: 100vh; overflow: auto; padding: 0 16px 16px; border-top: 1px solid var(--cp-line); background: var(--cp-panel); font-size: 13px; overflow-wrap: anywhere; }
.helped #help { display: block; }
.helped:not(.folded) .wide aside, .helped :is(.narrow, .wide) .info { visibility: hidden; }
@media (max-width: 1439px) { #help { width: 294px; } }
@media (max-width: 1365px) { #help { width: 100%; height: auto; max-height: 46vh; border-top: 3px solid var(--cp-ink); } }
.folded #help { height: calc(100vh - 40px); }
#help:focus-visible { outline-offset: -3px; }
#help .head { position: sticky; top: 0; z-index: 1; display: flex; gap: 8px; align-items: center; margin: 0 -16px; padding: 10px 16px 8px; white-space: nowrap; background: var(--cp-panel); }
#help[lang="ko"] { word-break: keep-all; }
#help h2 { flex: 1; font-size: 20px; line-height: 1.2; }
#help h3 { margin: 14px 0 4px; font-size: 14px; }
#help li { margin: 6px 0; }
#help .shaped { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 10px; align-items: start; }
.shape { display: grid; justify-items: center; }
.shape .sample { width: 30px; height: 22px; margin: 0; }
.picture { width: 46px; height: 30px; }
`;
var EARLY = `try { var t = localStorage.getItem("codeplan-theme"); if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t); } catch (e) {}`;
var THEME_BUTTON = `  var root = document.documentElement;
  var themeButton = html("button", document.getElementById("tools"));
  themeButton.type = "button";
  themeButton.setAttribute("data-role", "theme");
  themeButton.title = "Colour theme: auto follows the system setting";
  function themeNow() {
    var t = root.getAttribute("data-theme");
    return t === "light" || t === "dark" ? t : "auto";
  }
  themeButton.textContent = themeNow();
  themeButton.addEventListener("click", function () {
    var next = { auto: "light", light: "dark", dark: "auto" }[themeNow()];
    if (next === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", next);
    themeButton.textContent = next;
    try {
      if (next === "auto") localStorage.removeItem("codeplan-theme");
      else localStorage.setItem("codeplan-theme", next);
    } catch (e) {}
  });`;
var frameOf = (board) => ({
  head: `${PAGE_MARK}
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>codeplan</title>
<style>${STYLE}${board ? BOARD_STYLE : ""}</style>
<script>${EARLY}</script>
</head>
<body>
<div id="tools"></div>
<div id="app"></div>
`,
  tail: `
<script>${viewer(THEME_BUTTON, board)}</script>
</body>
</html>
`
});
var FRAME = frameOf(false);
function pageHtml(data, frame = data.progress === void 0 ? FRAME : frameOf(true)) {
  return frame.head + BLOCK_OPEN + blockJson(data) + "</script>" + frame.tail;
}

// src/validate.ts
import { lstatSync as lstatSync3 } from "node:fs";
import { join as join6 } from "node:path";

// src/stamp.ts
import { createHash } from "node:crypto";
import { readFileSync as readFileSync5 } from "node:fs";
import { join as join5 } from "node:path";
function stampOf(line) {
  let end = line.length;
  if (end > 0 && line[end - 1] === 13) end--;
  let start = 0;
  const blank = (b) => b === 32 || b === 9;
  while (start < end && blank(line[start])) start++;
  while (end > start && blank(line[end - 1])) end--;
  return createHash("sha256").update(line.subarray(start, end)).digest("hex").slice(0, 8);
}
var built = 0;
function fileLines(bytes) {
  built++;
  const stamps2 = [];
  for (let start = 0, end; start < bytes.length; start = end + 1) {
    end = bytes.indexOf(10, start);
    if (end < 0) end = bytes.length;
    stamps2.push(stampOf(bytes.subarray(start, end)));
  }
  const found = /* @__PURE__ */ new Map();
  stamps2.forEach((stamp, i) => found.set(stamp, found.has(stamp) ? 0 : i + 1));
  return { stamps: stamps2, found };
}
function cachedLines(repo) {
  const read = /* @__PURE__ */ new Map();
  return (path) => {
    if (!read.has(path)) {
      try {
        read.set(path, isPlainFile(repo, path) ? fileLines(readFileSync5(join5(repo, path))) : null);
      } catch {
        read.set(path, null);
      }
    }
    return read.get(path);
  };
}
function readEvidence(text) {
  const colon = text.lastIndexOf(":");
  const path = text.slice(0, Math.max(colon, 0));
  const tail = /^([1-9][0-9]*)(?:#([0-9a-f]{8}))?$/.exec(text.slice(colon + 1));
  if (colon < 0 || tail === null || !isPathForm(path)) return null;
  return { path, line: Number(tail[1]), stamp: tail[2] ?? null };
}
function judge(e, files) {
  const none = (state) => ({ state, line: null, stamp: null });
  if (e.stamp === null) {
    const count2 = files.count(e.path);
    if (count2 === null) return none("no-file");
    if (count2 < e.line) return none("no-line");
    return { state: "no-stamp", line: e.line, stamp: null };
  }
  const lines = files.lines(e.path);
  if (lines === null) return none("no-file");
  const now = lines.stamps[e.line - 1];
  if (now === e.stamp) return { state: "same", line: e.line, stamp: e.stamp };
  const found = lines.found.get(e.stamp);
  if (found) return { state: "elsewhere", line: found, stamp: e.stamp };
  if (now === void 0) return none("no-line");
  return { state: "differs", line: e.line, stamp: now };
}

// src/validate.ts
var SEVERITY = {
  "bad-shape": "error",
  "repeated-id": "error",
  "no-paths": "error",
  "unknown-target": "error",
  "empty-part": "warning",
  "planned-has-files": "warning",
  "start-missing": "warning",
  "start-elsewhere": "warning",
  "self-use": "warning",
  "repeated-use": "warning",
  "unused-external": "warning",
  "short-scenario": "warning",
  "gap-in-scenario": "warning",
  "unknown-reference": "warning",
  "no-plan": "warning",
  "task-done-missing": "info",
  "task-todo-has-files": "info",
  "task-path-unowned": "info",
  "evidence-not-read": "info",
  "evidence-no-file": "info",
  "evidence-no-line": "info",
  "evidence-stamp-elsewhere": "info",
  "evidence-stamp-differs": "info",
  "import-without-use": "info",
  "use-without-import": "info",
  "import-needs-check": "info",
  "tsconfig-not-read": "info",
  "tsconfig-references-not-followed": "info",
  "progress-shape": "error",
  "progress-repeated-id": "error",
  "progress-unknown-id": "error",
  "progress-loop": "warning",
  "task-status-differs": "info"
};
function diagnostic(code, at, message) {
  return { code, severity: SEVERITY[code], at, message };
}
var ID_FORM = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
var REFERENCE = /\{([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\}/g;
var KNOWN = {
  plan: ["format", "name", "about", "goal", "parts", "externals", "scenarios", "tasks", "links", "note"],
  part: ["id", "name", "zone", "about", "start", "paths", "planned", "uses", "links", "note"],
  use: ["to", "why", "evidence", "note"],
  external: ["id", "name", "about", "note"],
  scenario: ["id", "name", "steps", "note"],
  step: ["at", "does", "note"],
  task: ["id", "name", "status", "parts", "makes", "links", "note"],
  link: ["name", "url", "note"]
};
var STATUSES = ["todo", "doing", "done"];
function isWebAddress(url) {
  const host = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1];
  return host !== void 0 && !host.includes("@") && !/[\\\p{White_Space}\p{Cc}\p{Cf}]/u.test(url) && URL.canParse(url);
}
var isStatus = (v) => STATUSES.includes(v);
var isObj2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var validId = (v) => typeof v === "string" && ID_FORM.test(v);
var arrayOf = (v) => Array.isArray(v) ? v : [];
function goodPaths(paths) {
  return Array.isArray(paths) && paths.length > 0 && paths.every((p2) => typeof p2 === "string" && p2 !== "");
}
function preparePlan(raw) {
  const prepared = {
    raw,
    parts: [],
    excluded: 0,
    repeatedItems: /* @__PURE__ */ new Set(),
    targets: /* @__PURE__ */ new Set(),
    partIds: /* @__PURE__ */ new Set(),
    usesOf: /* @__PURE__ */ new Map(),
    skipInGaps: /* @__PURE__ */ new Set(),
    used: /* @__PURE__ */ new Set(),
    brokenRelation: false
  };
  if (!isObj2(raw)) return prepared;
  const parts = arrayOf(raw.parts);
  const externals = arrayOf(raw.externals);
  const scenarios = arrayOf(raw.scenarios);
  const seen = /* @__PURE__ */ new Set();
  for (const item of [...parts, ...externals, ...scenarios, ...arrayOf(raw.tasks)]) {
    if (!isObj2(item) || !validId(item.id)) continue;
    if (seen.has(item.id)) prepared.repeatedItems.add(item);
    else seen.add(item.id);
  }
  const kept = (item) => isObj2(item) && validId(item.id) && !prepared.repeatedItems.has(item);
  for (const item of [...parts, ...externals]) if (kept(item)) prepared.targets.add(item.id);
  for (const part of parts) if (kept(part)) prepared.partIds.add(part.id);
  for (const part of parts) {
    if (kept(part) && goodPaths(part.paths)) prepared.parts.push({ id: part.id, paths: part.paths, planned: part.planned === true });
    else prepared.excluded++;
    if (!isObj2(part)) continue;
    if (prepared.repeatedItems.has(part)) prepared.skipInGaps.add(part.id);
    if (part.uses === void 0) continue;
    if (!Array.isArray(part.uses)) {
      prepared.brokenRelation = true;
      if (validId(part.id)) prepared.skipInGaps.add(part.id);
      continue;
    }
    for (const use of part.uses) {
      if (!isObj2(use) || !validId(use.to) || !prepared.targets.has(use.to)) {
        prepared.brokenRelation = true;
        continue;
      }
      prepared.used.add(use.to);
      if (kept(part)) {
        const set = prepared.usesOf.get(part.id) ?? /* @__PURE__ */ new Set();
        set.add(use.to);
        prepared.usesOf.set(part.id, set);
      }
    }
  }
  for (const scenario of scenarios) {
    if (!isObj2(scenario)) continue;
    if (!Array.isArray(scenario.steps)) {
      prepared.brokenRelation = true;
      continue;
    }
    for (const step of scenario.steps) {
      if (!isObj2(step) || !validId(step.at) || !prepared.targets.has(step.at)) {
        prepared.brokenRelation = true;
        continue;
      }
      prepared.used.add(step.at);
    }
  }
  return prepared;
}
function taskPaths(task) {
  if (!("makes" in task)) return [];
  if (!Array.isArray(task.makes)) return null;
  return [...new Set(task.makes.filter((p2) => typeof p2 === "string" && isPathForm(p2)))].sort(byCodeUnit2);
}
function planTasks(prepared, isFile) {
  if (!isObj2(prepared.raw)) return [];
  const out = [];
  for (const task of arrayOf(prepared.raw.tasks)) {
    if (!isObj2(task) || !validId(task.id) || prepared.repeatedItems.has(task)) continue;
    const makes = taskPaths(task) ?? [];
    out.push({
      id: task.id,
      name: typeof task.name === "string" ? task.name : "",
      status: isStatus(task.status) ? task.status : null,
      parts: [...new Set(arrayOf(task.parts).filter((p2) => validId(p2) && prepared.partIds.has(p2)))],
      makes,
      missing: makes.filter((p2) => !isFile(p2))
    });
  }
  return out;
}
function evidenceItems(prepared) {
  const out = [];
  if (!isObj2(prepared.raw)) return out;
  arrayOf(prepared.raw.parts).forEach((part, i) => {
    if (!isObj2(part) || prepared.repeatedItems.has(part) || !Array.isArray(part.uses)) return;
    part.uses.forEach((use, k) => {
      if (!isObj2(use) || !Array.isArray(use.evidence)) return;
      use.evidence.forEach((evidence, j) => {
        if (typeof evidence !== "string") return;
        out.push({
          at: `parts[${i}].uses[${k}].evidence[${j}]`,
          part: validId(part.id) ? part.id : null,
          to: validId(use.to) ? use.to : null,
          evidence,
          form: readEvidence(evidence)
        });
      });
    });
  });
  return out;
}
function evidenceFinding(text, facts) {
  const written = JSON.stringify(text);
  const evidence = readEvidence(text);
  if (evidence === null) return ["evidence-not-read", `evidence ${written} is not written as file:line`];
  const { state } = judge(evidence, { count: facts.lineCount, lines: facts.stampLines });
  const sentence = {
    "no-file": `the file of evidence ${written} is not a file in the repository`,
    "no-line": `the file of evidence ${written} does not have that line`,
    elsewhere: `one other line of the file has the stamp of evidence ${written}`,
    differs: `the line of evidence ${written} does not have its stamp`
  }[state];
  return sentence === void 0 ? null : [`evidence-${state.startsWith("no-") ? "" : "stamp-"}${state}`, sentence];
}
function fieldChecks(shape, twice, emit) {
  const missing = (at, who, key) => emit(shape, at, `${who}\`${key}\` is required`);
  const string = (obj, key, at, who, required) => {
    if (!(key in obj)) {
      if (required) missing(at, who, key);
      return false;
    }
    if (typeof obj[key] !== "string") {
      emit(shape, at, `${who}\`${key}\` must be a string`);
      return false;
    }
    return true;
  };
  const rest = (obj, at, who, known) => {
    const place = (key) => at === "" ? key : `${at}.${key}`;
    if ("note" in obj && typeof obj.note !== "string") {
      emit(shape, place("note"), `${who}\`note\` must be a string`);
    }
    for (const key of Object.keys(obj).filter((k) => !known.includes(k)).sort(byCodeUnit2)) {
      emit(shape, place(key), `${who}unknown key \`${key}\``);
    }
  };
  const id = (obj, at, kind, repeated) => {
    if (!("id" in obj)) missing(`${at}.id`, "", "id");
    else if (!validId(obj.id)) {
      emit(shape, `${at}.id`, `${kind} id must be lowercase letters, digits and inner hyphens`);
    } else if (repeated) {
      emit(twice, `${at}.id`, `${kind} "${obj.id}": the id is used by an earlier item`);
    }
    return validId(obj.id) ? `${kind} "${obj.id}": ` : "";
  };
  return { missing, string, rest, id };
}
function diagnosePlan(prepared, facts) {
  const out = [];
  const emit = (code, at, message) => out.push(diagnostic(code, at, message));
  const raw = prepared.raw;
  if (!isObj2(raw)) {
    emit("bad-shape", "plan", "the plan must be a JSON object");
    return out;
  }
  const measured = new Set(prepared.parts.map((p2) => p2.id));
  const plannedIds = new Set(prepared.parts.filter((p2) => p2.planned).map((p2) => p2.id));
  const imports = facts.imports;
  const js = facts.js;
  const pairExample = (a, b) => {
    const found = [imports?.pairs.get(a)?.get(b), js?.pairs.get(a)?.get(b)].filter((p2) => p2 !== void 0);
    return found.sort(byCodeUnit2)[0];
  };
  const sharePackage = (a, b) => [...imports.packages.get(a)].some((p2) => imports.packages.get(b).has(p2));
  const { missing, string, rest, id } = fieldChecks("bad-shape", "repeated-id", emit);
  const text = (obj, key, at, who, required, refs) => {
    if (!string(obj, key, at, who, required) || !refs) return;
    const named = /* @__PURE__ */ new Set();
    for (const match of obj[key].matchAll(REFERENCE)) {
      const id2 = match[1];
      if (prepared.targets.has(id2) || named.has(id2)) continue;
      named.add(id2);
      emit("unknown-reference", at, `${who}{${id2}} names no part or external`);
    }
  };
  for (const finding of js?.configs ?? []) emit(finding.code, "plan", finding.message);
  if (raw.format !== 1) emit("bad-shape", "format", "`format` must be 1");
  string(raw, "name", "name", "", true);
  text(raw, "about", "about", "", true, true);
  text(raw, "goal", "goal", "", false, true);
  if (!("parts" in raw)) missing("parts", "", "parts");
  else if (!Array.isArray(raw.parts)) emit("bad-shape", "parts", "`parts` must be an array");
  else raw.parts.forEach((part, i) => checkPart(part, `parts[${i}]`));
  if ("externals" in raw && !Array.isArray(raw.externals)) {
    emit("bad-shape", "externals", "`externals` must be an array");
  } else {
    arrayOf(raw.externals).forEach((external, i) => checkExternal(external, `externals[${i}]`));
  }
  if ("scenarios" in raw && !Array.isArray(raw.scenarios)) {
    emit("bad-shape", "scenarios", "`scenarios` must be an array");
  } else {
    arrayOf(raw.scenarios).forEach((scenario, i) => checkScenario(scenario, `scenarios[${i}]`));
  }
  if ("tasks" in raw && !Array.isArray(raw.tasks)) {
    emit("bad-shape", "tasks", "`tasks` must be an array");
  } else {
    arrayOf(raw.tasks).forEach((task, i) => checkTask(task, `tasks[${i}]`));
  }
  checkLinks(raw, "links", "");
  rest(raw, "", "", KNOWN.plan);
  function checkLinks(owner, at, who) {
    if (!("links" in owner)) return;
    if (!Array.isArray(owner.links)) {
      emit("bad-shape", at, `${who}\`links\` must be an array`);
      return;
    }
    owner.links.forEach((link, i) => {
      const lat = `${at}[${i}]`;
      if (!isObj2(link)) {
        emit("bad-shape", lat, `${who}a link must be an object`);
        return;
      }
      string(link, "name", `${lat}.name`, who, true);
      if (string(link, "url", `${lat}.url`, who, true) && !isWebAddress(link.url)) {
        emit(
          "bad-shape",
          `${lat}.url`,
          `${who}\`url\` must be a full http:// or https:// address, with no space, backslash or hidden character, and no @ before the path`
        );
      }
      rest(link, lat, who, KNOWN.link);
    });
  }
  function checkTask(task, at) {
    if (!isObj2(task)) {
      emit("bad-shape", at, "a task must be an object");
      return;
    }
    const repeated = prepared.repeatedItems.has(task);
    const who = id(task, at, "task", repeated);
    string(task, "name", `${at}.name`, who, true);
    const paths = taskPaths(task);
    const there = (paths ?? []).filter((p2) => facts.isFile(p2)).length;
    const counted = repeated ? void 0 : facts.progress?.states.get(task.id);
    const status = counted ?? task.status;
    if (!("status" in task)) {
      if (!counted && !facts.progress?.broken) missing(`${at}.status`, who, "status");
    } else if (!isStatus(task.status)) {
      emit("bad-shape", `${at}.status`, `${who}\`status\` must be todo, doing or done`);
    } else if (status !== task.status) {
      emit("task-status-differs", `${at}.status`, `${who}the items in progress.json give ${status}, and that is used`);
    }
    if (!repeated && paths !== null && (isStatus(task.status) || !("status" in task))) {
      if (status === "done" && there < paths.length) {
        emit(
          "task-done-missing",
          `${at}.status`,
          `${who}the status is done and ${there} of ${paths.length} files in \`makes\` are in the repository`
        );
      }
      if (status === "todo" && there >= 1) {
        emit(
          "task-todo-has-files",
          `${at}.status`,
          `${who}the status is todo and ${there} of ${paths.length} files in \`makes\` are already in the repository`
        );
      }
    }
    if ("parts" in task) {
      if (!Array.isArray(task.parts)) {
        emit("bad-shape", `${at}.parts`, `${who}\`parts\` must be an array of part ids`);
      } else {
        const seenPart = /* @__PURE__ */ new Set();
        task.parts.forEach((part, j) => {
          if (!validId(part)) emit("bad-shape", `${at}.parts[${j}]`, `${who}a part of a task must be an id`);
          else if (!repeated && !seenPart.has(part)) {
            seenPart.add(part);
            if (!prepared.partIds.has(part)) emit("unknown-target", `${at}.parts[${j}]`, `${who}"${part}" is not a part`);
          }
        });
      }
    }
    if (paths === null) {
      emit("bad-shape", `${at}.makes`, `${who}\`makes\` must be an array of paths`);
    } else {
      const seenPath = /* @__PURE__ */ new Set();
      arrayOf(task.makes).forEach((path, j) => {
        if (typeof path !== "string" || !isPathForm(path)) {
          emit("bad-shape", `${at}.makes[${j}]`, `${who}a path in \`makes\` must be a path inside the repository`);
          return;
        }
        if (seenPath.has(path)) return;
        seenPath.add(path);
        if (!repeated && prepared.excluded === 0 && !facts.isFile(path) && facts.unowned(path)) {
          emit("task-path-unowned", `${at}.makes[${j}]`, `${who}${path} would be a watched file that no part owns`);
        }
      });
    }
    checkLinks(task, `${at}.links`, who);
    rest(task, at, who, KNOWN.task);
  }
  function checkPart(part, at) {
    if (!isObj2(part)) {
      emit("bad-shape", at, "a part must be an object");
      return;
    }
    const repeated = prepared.repeatedItems.has(part);
    const who = id(part, at, "part", repeated);
    const partId = validId(part.id) ? part.id : null;
    const isMeasured = partId !== null && !repeated && measured.has(partId);
    const planned = part.planned === true;
    string(part, "name", `${at}.name`, who, true);
    string(part, "zone", `${at}.zone`, who, false);
    text(part, "about", `${at}.about`, who, true, !repeated);
    if ("start" in part) {
      const start = part.start;
      if (typeof start !== "string" || !isPathForm(start)) {
        emit("bad-shape", `${at}.start`, `${who}\`start\` must be a path inside the repository`);
      } else if (!repeated) {
        let isFile = false;
        try {
          isFile = lstatSync3(join6(facts.repo, start), { throwIfNoEntry: false })?.isFile() ?? false;
        } catch {
          isFile = false;
        }
        if (!isFile) {
          if (!planned) emit("start-missing", `${at}.start`, `${who}${start} is not a file in the repository`);
        } else if (isMeasured && facts.owners.has(start) && facts.owners.get(start) !== partId) {
          emit("start-elsewhere", `${at}.start`, `${who}${start} is not measured in this part`);
        }
      }
    }
    const paths = part.paths;
    if (Array.isArray(paths) && paths.length > 0) {
      paths.forEach((p2, j) => {
        if (typeof p2 !== "string" || p2 === "") {
          emit("bad-shape", `${at}.paths[${j}]`, `${who}a pattern must be a non-empty string`);
        }
      });
      if (isMeasured && !planned && facts.files.get(partId) === 0) {
        emit("empty-part", `${at}.paths`, `${who}its paths match no watched file`);
      }
    } else if (paths !== void 0 && !Array.isArray(paths)) {
      emit("bad-shape", `${at}.paths`, `${who}\`paths\` must be an array of patterns`);
    } else if (!repeated) {
      emit("no-paths", `${at}.paths`, `${who}a part needs at least one pattern in \`paths\``);
    }
    if ("planned" in part && typeof part.planned !== "boolean") {
      emit("bad-shape", `${at}.planned`, `${who}\`planned\` must be true or false`);
    } else if (planned && isMeasured && facts.files.get(partId) > 0) {
      emit(
        "planned-has-files",
        `${at}.planned`,
        `${who}the part is planned, but ${facts.files.get(partId)} watched files are measured in it`
      );
    }
    const uses = "uses" in part ? part.uses : [];
    if ((imports !== null || js !== null) && partId !== null && !repeated && !planned && Array.isArray(uses)) {
      const named = new Set(uses.map((use) => isObj2(use) ? use.to : void 0));
      for (const other of prepared.parts) {
        if (other.planned || named.has(other.id)) continue;
        const example = pairExample(partId, other.id);
        const written = js?.onlyWritten.get(partId)?.get(other.id);
        if (example === void 0 && written !== void 0) {
          emit(
            "import-needs-check",
            `${at}.uses`,
            `${who}${written.file} may import files of part "${other.id}" through ${JSON.stringify(written.path)}, found only when comments and strings are read too, and the plan has no use of it`
          );
        }
        if (example === void 0) continue;
        emit(
          "import-without-use",
          `${at}.uses`,
          `${who}files of this part import files of part "${other.id}" and the plan has no use of it, for example ${example}`
        );
      }
    }
    if ("uses" in part) {
      if (!Array.isArray(part.uses)) {
        emit("bad-shape", `${at}.uses`, `${who}\`uses\` must be an array`);
      } else {
        const seenTo = /* @__PURE__ */ new Set();
        part.uses.forEach((use, k) => {
          const uat = `${at}.uses[${k}]`;
          if (!isObj2(use)) {
            emit("bad-shape", uat, `${who}a use must be an object`);
            return;
          }
          if (!("to" in use)) missing(`${uat}.to`, who, "to");
          else if (!validId(use.to)) {
            emit("bad-shape", `${uat}.to`, `${who}\`to\` must be an id`);
          } else if (!repeated) {
            const to = use.to;
            if (to === partId) emit("self-use", `${uat}.to`, `${who}the part uses itself`);
            if (seenTo.has(to)) emit("repeated-use", `${uat}.to`, `${who}uses "${to}" more than once`);
            seenTo.add(to);
            if (!prepared.targets.has(to)) {
              emit("unknown-target", `${uat}.to`, `${who}"${to}" is not a part or external`);
            }
            if (imports !== null && partId !== null && to !== partId && prepared.partIds.has(to) && !planned && !plannedIds.has(to) && imports.packages.has(partId) && imports.packages.has(to) && !sharePackage(partId, to) && pairExample(partId, to) === void 0 && !imports.possible.get(partId)?.has(to)) {
              emit("use-without-import", `${uat}.to`, `${who}no file of this part imports a file of part "${to}"`);
            }
          }
          text(use, "why", `${uat}.why`, who, false, !repeated);
          if ("evidence" in use) {
            if (!Array.isArray(use.evidence)) {
              emit("bad-shape", `${uat}.evidence`, `${who}\`evidence\` must be an array of strings`);
            } else {
              use.evidence.forEach((e, j) => {
                if (typeof e !== "string") {
                  emit("bad-shape", `${uat}.evidence[${j}]`, `${who}evidence must be a string`);
                } else if (!repeated) {
                  const found = evidenceFinding(e, facts);
                  if (found !== null) emit(found[0], `${uat}.evidence[${j}]`, `${who}${found[1]}`);
                }
              });
            }
          }
          rest(use, uat, who, KNOWN.use);
        });
      }
    }
    checkLinks(part, `${at}.links`, who);
    rest(part, at, who, KNOWN.part);
  }
  function checkExternal(external, at) {
    if (!isObj2(external)) {
      emit("bad-shape", at, "an external must be an object");
      return;
    }
    const repeated = prepared.repeatedItems.has(external);
    if (validId(external.id) && !repeated && prepared.repeatedItems.size === 0 && !prepared.brokenRelation && !prepared.used.has(external.id)) {
      emit("unused-external", at, `external "${external.id}": no use or step names it`);
    }
    const who = id(external, at, "external", repeated);
    string(external, "name", `${at}.name`, who, true);
    text(external, "about", `${at}.about`, who, true, !repeated);
    rest(external, at, who, KNOWN.external);
  }
  function checkScenario(scenario, at) {
    if (!isObj2(scenario)) {
      emit("bad-shape", at, "a scenario must be an object");
      return;
    }
    const repeated = prepared.repeatedItems.has(scenario);
    const who = id(scenario, at, "scenario", repeated);
    string(scenario, "name", `${at}.name`, who, true);
    if (!("steps" in scenario)) missing(`${at}.steps`, who, "steps");
    else if (!Array.isArray(scenario.steps)) {
      emit("bad-shape", `${at}.steps`, `${who}\`steps\` must be an array`);
    } else {
      const steps = scenario.steps;
      if (!repeated && steps.length < 2) {
        emit("short-scenario", `${at}.steps`, `${who}a scenario needs two steps or more`);
      }
      const known = (step) => isObj2(step) && validId(step.at) && prepared.targets.has(step.at) && !prepared.skipInGaps.has(step.at) ? step.at : null;
      const linked = (a, b) => (prepared.usesOf.get(a)?.has(b) ?? false) || (prepared.usesOf.get(b)?.has(a) ?? false);
      steps.forEach((step, k) => {
        const sat = `${at}.steps[${k}]`;
        if (!isObj2(step)) {
          emit("bad-shape", sat, `${who}a step must be an object`);
          return;
        }
        if (!("at" in step)) missing(`${sat}.at`, who, "at");
        else if (!validId(step.at)) emit("bad-shape", `${sat}.at`, `${who}\`at\` must be an id`);
        else if (!repeated) {
          if (!prepared.targets.has(step.at)) {
            emit("unknown-target", `${sat}.at`, `${who}"${step.at}" is not a part or external`);
          }
          if (k > 0) {
            const a = known(steps[k - 1]);
            const b = known(step);
            if (a !== null && b !== null && a !== b && !linked(a, b)) {
              emit("gap-in-scenario", `${sat}.at`, `${who}no use links "${a}" and "${b}" in either direction`);
            }
          }
        }
        text(step, "does", `${sat}.does`, who, true, !repeated);
        rest(step, sat, who, KNOWN.step);
      });
    }
    rest(scenario, at, who, KNOWN.scenario);
  }
  const first = /* @__PURE__ */ new Map();
  out.forEach((d, i) => {
    if (!first.has(d.at)) first.set(d.at, i);
  });
  return out.map((d, i) => ({ d, i })).sort((x, y) => first.get(x.d.at) - first.get(y.d.at) || byCodeUnit2(x.d.code, y.d.code) || x.i - y.i).map((x) => x.d);
}

// src/summary.ts
var oneLine = (text) => text.replace(/\r\n|\n|\r/g, " ");
var shown = (item) => item.name === "" ? item.id : item.name;
var filesCell = (task) => task.makes.length === 0 ? "" : `${task.makes.length - task.missing.length} of ${task.makes.length}`;
var plain = (text) => oneLine(text).replace(/[\\`*_[\]<>|~&#]/g, "\\$&");
function lineStart(text) {
  if (/^[-+=]/.test(text)) return `\\${text}`;
  return text.replace(/^([0-9]+)([.)])/, "$1\\$2");
}
function nodeLabel(text) {
  return oneLine(text).replace(/["#%&<>`|]/g, (c) => `#${c.charCodeAt(0)};`);
}
function mermaidLines(value) {
  const plan = value;
  const node = /* @__PURE__ */ new Map();
  plan.parts.forEach((p2, i) => node.set(p2.id, `p${i}`));
  (plan.externals ?? []).forEach((e, i) => node.set(e.id, `x${i}`));
  const partLine = (p2, indent) => `${indent}${node.get(p2.id)}["${nodeLabel(shown(p2))}"]`;
  const zoneOf = (p2) => p2.zone ?? "";
  const lines = ["flowchart LR"];
  const zones = [...new Set(plan.parts.map(zoneOf).filter((z) => z !== ""))].sort(byCodeUnit2);
  zones.forEach((zone, i) => {
    lines.push(`  subgraph z${i}["${nodeLabel(zone)}"]`);
    for (const p2 of plan.parts) if (zoneOf(p2) === zone) lines.push(partLine(p2, "    "));
    lines.push("  end");
  });
  for (const p2 of plan.parts) if (zoneOf(p2) === "") lines.push(partLine(p2, "  "));
  for (const e of plan.externals ?? []) lines.push(`  ${node.get(e.id)}[("${nodeLabel(shown(e))}")]`);
  for (const p2 of plan.parts) {
    for (const use of p2.uses ?? []) {
      const why = use.why ?? "";
      const arrow = why === "" ? "-->" : `-->|"${nodeLabel(why)}"|`;
      lines.push(`  ${node.get(p2.id)} ${arrow} ${node.get(use.to)}`);
    }
  }
  const planned = plan.parts.filter((p2) => p2.planned === true).map((p2) => node.get(p2.id));
  if (planned.length > 0) {
    lines.push("  classDef planned stroke-dasharray: 5 5", `  class ${planned.join(",")} planned`);
  }
  return lines;
}
function mermaidText(value) {
  return `${mermaidLines(value).join("\n")}
`;
}
function summaryText(value, m, tasks) {
  const plan = value;
  const externals = plan.externals ?? [];
  const scenarios = plan.scenarios ?? [];
  const names = /* @__PURE__ */ new Map();
  for (const item of [...plan.parts, ...externals]) names.set(item.id, shown(item));
  const strong = (id) => `**${plain(names.get(id))}**`;
  const prose = (text) => {
    const line = oneLine(text);
    let out = "";
    let from = 0;
    for (const match of line.matchAll(REFERENCE)) {
      if (!names.has(match[1])) continue;
      out += plain(line.slice(from, match.index)) + strong(match[1]);
      from = match.index + match[0].length;
    }
    return out + plain(line.slice(from));
  };
  const paragraph = (text) => {
    const trimmed = oneLine(text).replace(/^[ \t]+|[ \t]+$/g, "");
    if (trimmed !== "") blocks.push(lineStart(prose(trimmed)));
  };
  const row = (cells) => `| ${cells.join(" | ")} |`;
  const blocks = [`# ${plan.name === "" ? "codeplan" : plain(plan.name)}`];
  paragraph(plan.about);
  blocks.push("## Parts");
  const counts = new Map(m.parts.map((p2) => [p2.id, p2]));
  blocks.push(
    [
      "| Part | Id | Zone | Files | Lines |",
      "|---|---|---|---|---|",
      ...plan.parts.map((p2) => {
        const count2 = counts.get(p2.id);
        const [files, lines] = p2.planned === true ? ["planned", "planned"] : [count2.files, count2.lines];
        return row([plain(shown(p2)), p2.id, plain(p2.zone ?? ""), files, lines]);
      })
    ].join("\n")
  );
  if (m.orphans.length > 0) blocks.push(`${m.orphans.length} watched files belong to no part.`);
  if (m.unwatched.length > 0) blocks.push(`${m.unwatched.length} code files are outside the watch set.`);
  for (const p2 of plan.parts) {
    blocks.push(`### ${plain(shown(p2))}`);
    paragraph(p2.about);
    const uses = p2.uses ?? [];
    if (uses.length > 0) {
      blocks.push("Uses:");
      blocks.push(
        uses.map((u) => `- ${strong(u.to)}${u.why === void 0 || u.why === "" ? "" : `: ${prose(u.why)}`}`).join("\n")
      );
    }
  }
  if (externals.length > 0) {
    blocks.push("## Externals");
    blocks.push(
      [
        "| External | Id | About |",
        "|---|---|---|",
        ...externals.map((e) => row([plain(shown(e)), e.id, prose(e.about)]))
      ].join("\n")
    );
  }
  if (scenarios.length > 0) {
    blocks.push("## Scenarios");
    for (const s of scenarios) {
      blocks.push(`### ${plain(shown(s))}`);
      if (s.steps.length > 0) {
        blocks.push(
          s.steps.map((step, k) => `${k + 1}. ${strong(step.at)}${step.does === "" ? "" : `: ${prose(step.does)}`}`).join("\n")
        );
      }
    }
  }
  if (tasks.length > 0) {
    blocks.push("## Tasks");
    blocks.push(
      [
        "| Task | Id | Status | Files | Parts |",
        "|---|---|---|---|---|",
        ...tasks.map(
          (t) => row([
            plain(shown(t)),
            t.id,
            t.status,
            filesCell(t),
            t.parts.map((id) => plain(names.get(id))).join(", ")
          ])
        )
      ].join("\n")
    );
  }
  blocks.push("## Diagram");
  blocks.push(["```mermaid", ...mermaidLines(plan), "```"].join("\n"));
  return `${blocks.join("\n\n")}
`;
}

// src/report.ts
var SNAPSHOT_FORMAT = 1;
var RULES = 1;
var LIST_LIMIT = 30;
var STAMP_CODES = ["stamp-elsewhere", "stamp-differs", "no-line", "no-file"].map((c) => `evidence-${c}`);
var COUNT_KEYS = ["entries", "elsewhere", "differs", "noLine", "noFile"];
var shown2 = (text) => {
  const points = [...text.replace(/\r\n|\n|\r/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "�")];
  const more = points.length - 300;
  return plain(points.slice(0, 300).join("")) + (more > 0 ? ` (${more} more characters)` : "");
};
var entryKey = (e) => JSON.stringify([e.part, e.to, e.evidence]);
function tallyKeys(keys) {
  const n = /* @__PURE__ */ new Map();
  for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
  return n;
}
function takeSnapshot(found) {
  const { config, measurement: m } = found;
  const counts = new Map(m.parts.map((p2) => [p2.id, p2]));
  const contested = new Set(m.contested.map((c) => c.path));
  const complete = found.excluded === 0;
  const at = new Map(found.stamped.map((e) => [e.at, e]));
  const hits = found.diagnostics.map((d) => at.get(d.at));
  const seen = tallyKeys(hits.flatMap((e) => e ? [entryKey(e)] : []));
  const entryOf = (e) => e?.part && e.to && seen.get(entryKey(e)) === 1 && { entry: { part: e.part, to: e.to, evidence: e.evidence } };
  const count2 = (i) => found.diagnostics.filter((d, j) => hits[j] && d.code === STAMP_CODES[i]).length;
  return {
    snapshot: SNAPSHOT_FORMAT,
    rules: RULES,
    config: {
      languages: config.languages,
      watch: config.watch,
      skip: config.skip,
      roots: config.roots,
      tests: config.tests
    },
    plan: !found.hasPlan ? "missing" : found.diagnostics.some((d) => d.severity === "error") ? "invalid" : "ok",
    complete,
    page: found.pageState,
    parts: found.measured.map((p2) => ({
      id: p2.id,
      paths: p2.paths,
      planned: p2.planned === true,
      files: counts.get(p2.id).files,
      lines: counts.get(p2.id).lines
    })),
    ...found.jsImports === null ? {} : {
      jsImports: {
        ...found.jsImports,
        toCheck: found.diagnostics.filter((d) => d.code === "import-needs-check").length
      }
    },
    ...at.size === 0 ? {} : { stampEntries: { entries: at.size, elsewhere: count2(0), differs: count2(1), noLine: count2(2), noFile: count2(3) } },
    owned: [...m.owners].filter(([path, part]) => part !== null && !contested.has(path)).map(([path, part]) => ({ path, part, pattern: m.wonBy.get(path) })).sort((a, b) => byCodeUnit2(a.path, b.path)),
    orphans: complete ? [...m.orphans].sort(byCodeUnit2) : [],
    contested: m.contested.map((c) => ({ path: c.path, parts: [...c.parts].sort(byCodeUnit2) })).sort((a, b) => byCodeUnit2(a.path, b.path)),
    unwatched: [...m.unwatched].sort(byCodeUnit2),
    tasks: found.tasks.map((t) => ({ id: t.id, status: t.status, makes: t.makes, missing: t.missing })),
    diagnostics: found.diagnostics.map((d, i) => ({
      at: d.at,
      code: d.code,
      severity: d.severity,
      message: d.message,
      fix: found.fix(d.code),
      ...entryOf(hits[i])
    }))
  };
}
function snapshotText(snapshot2) {
  return `${JSON.stringify(snapshot2, null, 2)}
`;
}
var isObj3 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var strings = (v) => Array.isArray(v) && v.every((s) => typeof s === "string");
var each = (v, ok) => Array.isArray(v) && v.every((item) => isObj3(item) && ok(item));
function readSnapshot(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("it is not JSON");
  }
  const snapshot2 = shapedSnapshot(value);
  const j = snapshot2.jsImports;
  const count2 = (v) => Number.isInteger(v) && v >= 0;
  if ("jsImports" in snapshot2 && (!isObj3(j) || !count2(j.files) || !count2(j.notResolved) || !count2(j.toCheck))) {
    throw new Error("its jsImports does not have the fields of a snapshot");
  }
  const s = snapshot2.stampEntries;
  const shaped = (e) => isObj3(e) && [e.part, e.to, e.evidence].every((v) => typeof v === "string");
  if ("stampEntries" in snapshot2 && !(isObj3(s) && COUNT_KEYS.every((k) => Number.isSafeInteger(s[k]) && s[k] >= 0)) || snapshot2.diagnostics.some((d) => "entry" in d && !shaped(d.entry))) {
    throw new Error("its stampEntries or an entry of its diagnostics does not have the fields of a snapshot");
  }
  return snapshot2;
}
function shapedSnapshot(value) {
  if (!isObj3(value)) throw new Error("it is not a snapshot");
  if (value.snapshot !== SNAPSHOT_FORMAT) {
    throw new Error(`its snapshot format is ${JSON.stringify(value.snapshot)}, and this codeplan reads ${SNAPSHOT_FORMAT}`);
  }
  if (value.rules !== RULES) {
    throw new Error(`its counting rules are ${JSON.stringify(value.rules)}, and this codeplan counts with ${RULES}`);
  }
  const shaped = isObj3(value.config) && (value.plan === "ok" || value.plan === "missing" || value.plan === "invalid") && typeof value.complete === "boolean" && typeof value.page === "string" && each(
    value.parts,
    (p2) => typeof p2.id === "string" && strings(p2.paths) && typeof p2.planned === "boolean" && typeof p2.files === "number" && typeof p2.lines === "number"
  ) && each(value.owned, (o) => typeof o.path === "string" && typeof o.part === "string" && typeof o.pattern === "string") && strings(value.orphans) && each(value.contested, (c) => typeof c.path === "string" && strings(c.parts)) && strings(value.unwatched) && each(value.diagnostics, (d) => typeof d.at === "string" && typeof d.code === "string");
  if (!shaped) throw new Error("it does not have the fields of a snapshot");
  if (!("tasks" in value)) value.tasks = [];
  const tasksShaped = each(
    value.tasks,
    (t) => typeof t.id === "string" && (t.status === null || STATUSES.includes(t.status)) && strings(t.makes) && strings(t.missing)
  );
  if (!tasksShaped) throw new Error("its tasks do not have the fields of a snapshot");
  const ids = value.tasks.map((t) => t.id);
  if (new Set(ids).size !== ids.length) throw new Error("two of its tasks have the same id");
  return value;
}
function list(items, line) {
  const lines = items.slice(0, LIST_LIMIT).map((item) => `- ${line(item)}`);
  if (items.length > LIST_LIMIT) lines.push(`- and ${items.length - LIST_LIMIT} more`);
  return lines.join("\n");
}
function statusLine(head) {
  const errors = head.diagnostics.filter((d) => d.severity === "error").length;
  const counted = [
    [errors, "errors"],
    [head.diagnostics.filter((d) => d.severity === "warning").length, "warnings"],
    [head.orphans.length, "orphan files"],
    [head.contested.length, "contested files"],
    [head.unwatched.length, "unwatched files"]
  ];
  const reasons = counted.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
  if (head.page === "outdated") reasons.push("page outdated");
  if (head.page === "missing") reasons.push("page missing");
  if (head.page === "foreign") reasons.push("foreign page");
  if (!head.complete) reasons.push("measurement incomplete");
  return reasons.length === 0 ? "check: ok" : `check: fails (${reasons.join(", ")})`;
}
function sameValue(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  }
  if (isObj3(a) && isObj3(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameValue(a[k], b[k]));
  }
  return a === b;
}
var configOf = ({ config }) => ({
  languages: config.languages,
  watch: config.watch,
  skip: config.skip,
  roots: config.roots,
  tests: config.tests
});
function table(head, rows, row) {
  const columns = head.split("|").length - 2;
  const blocks = [[head, `|${"---|".repeat(columns)}`, ...rows.slice(0, LIST_LIMIT).map(row)].join("\n")];
  if (rows.length > LIST_LIMIT) blocks.push(`And ${rows.length - LIST_LIMIT} more rows.`);
  return blocks;
}
var taskRow = (t) => `| ${shown2(t.id)} | ${t.status ?? ""} | ${filesCell(t)} |`;
function taskChanges(head, base) {
  const before = new Map(base.tasks.map((t) => [t.id, t]));
  const after = new Set(head.tasks.map((t) => t.id));
  const paths = (list2) => [...new Set(list2)].sort(byCodeUnit2);
  const counts = (t) => `${t.makes.length - t.missing.length} of ${t.makes.length}`;
  const rows = [];
  for (const t of head.tasks) {
    const b = before.get(t.id);
    if (b === void 0) {
      rows.push([t.id, t.status ?? "", filesCell(t), "new"]);
    } else if (b.status !== t.status || !sameValue(paths(b.makes), paths(t.makes)) || !sameValue(paths(b.missing), paths(t.missing))) {
      rows.push([t.id, `${b.status ?? ""} → ${t.status ?? ""}`, `${counts(b)} → ${counts(t)}`, "changed"]);
    }
  }
  for (const b of base.tasks) if (!after.has(b.id)) rows.push([b.id, b.status ?? "", filesCell(b), "removed"]);
  return rows;
}
function rulesDiffer(head, base) {
  const before = new Map(base.parts.map((p2) => [p2.id, p2]));
  return !sameValue(configOf(base), configOf(head)) || head.parts.some((p2) => before.has(p2.id) && !sameValue(before.get(p2.id).paths, p2.paths));
}
function compare(head, base) {
  if (base.plan === "missing") return { compared: false, why: "no-plan" };
  if (!base.complete || !head.complete) return { compared: false, why: base.complete ? "head" : "base" };
  const before = new Map(base.parts.map((p2) => [p2.id, p2]));
  const after = new Set(head.parts.map((p2) => p2.id));
  const parts = [];
  for (const p2 of head.parts) {
    const b = before.get(p2.id);
    if (b === void 0) {
      parts.push({ id: p2.id, files: `${p2.files}`, lines: `${p2.lines}`, change: "new", by: null });
    } else if (b.planned && !p2.planned || b.files !== p2.files || b.lines !== p2.lines) {
      const change = b.planned && p2.files >= 1 ? "planned, has code" : "changed";
      parts.push({ id: p2.id, files: `${b.files} → ${p2.files}`, lines: `${b.lines} → ${p2.lines}`, change, by: p2.lines - b.lines });
    }
  }
  for (const b of base.parts) {
    if (!after.has(b.id)) parts.push({ id: b.id, files: `${b.files}`, lines: `${b.lines}`, change: "removed", by: null });
  }
  const tasks = base.plan === "invalid" || head.plan === "invalid" ? "invalid" : base.tasks.length === 0 && head.tasks.length === 0 ? null : taskChanges(head, base);
  return { compared: true, parts, rulesDiffer: rulesDiffer(head, base), tasks };
}
function changes(head, base) {
  const found = compare(head, base);
  if (!found.compared) {
    const block = found.why === "no-plan" ? "No plan in the base, so there is nothing to compare." : `Measurement is incomplete in the ${found.why}, so changes are not shown.`;
    return { blocks: [block], rulesDiffer: false };
  }
  const blocks = found.parts.length === 0 ? ["No part changed."] : table("| Part | Files | Lines | Change |", found.parts, (p2) => `| ${shown2(p2.id)} | ${p2.files} | ${p2.lines} | ${p2.change} |`);
  if (found.rulesDiffer) {
    blocks.push("The config or part patterns changed, so some changes come from new rules, not new code.");
  }
  if (found.tasks === "invalid") {
    blocks.push("The plan has errors, so task changes are not shown.");
  } else if (found.tasks !== null) {
    const row = ([id, ...cells]) => `| ${shown2(id)} | ${cells.join(" | ")} |`;
    blocks.push(...found.tasks.length === 0 ? ["No task changed."] : table("| Task | Status | Files | Change |", found.tasks, row));
  }
  return { blocks, rulesDiffer: found.rulesDiffer };
}
function newDirectories(head, base) {
  const dirOf2 = (path) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
  const baseDirs = new Set(
    [...base.owned.map((o) => o.path), ...base.orphans, ...base.contested.map((c) => c.path)].map(dirOf2)
  );
  const baseParts = new Set(base.parts.map((p2) => p2.id));
  const groups = /* @__PURE__ */ new Map();
  for (const file of head.owned) {
    if (!file.path.includes("/")) continue;
    const dir = dirOf2(file.path);
    const fixed = fixedHead(file.pattern);
    if (baseDirs.has(dir) || !baseParts.has(file.part)) continue;
    if (!`${dir}/`.startsWith(fixed) || dir.length + 1 <= fixed.length) continue;
    const key = JSON.stringify([dir, file.part, file.pattern]);
    const group = groups.get(key) ?? { dir, part: file.part, pattern: file.pattern, files: 0 };
    group.files++;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => byCodeUnit2(a.dir, b.dir) || byCodeUnit2(a.part, b.part) || byCodeUnit2(a.pattern, b.pattern));
}
function entryChanges(head, base) {
  let skipped = 0;
  const side = (s) => {
    const found = s.diagnostics.filter((d) => STAMP_CODES.includes(d.code));
    skipped += found.filter((d) => !d.entry && d.code.includes("stamp")).length;
    const keyed = found.flatMap((d) => d.entry ? [[entryKey(d.entry), d.entry]] : []);
    const n = tallyKeys(keyed.map(([k]) => k));
    skipped += keyed.filter(([k]) => n.get(k) > 1).length;
    return new Map(keyed.filter(([k]) => n.get(k) === 1));
  };
  const h = side(head);
  const b = side(base);
  const only = (one, other) => [...one].filter(([k]) => !other.has(k)).map(([, e]) => e);
  const line = (e) => `part ${shown2(e.part)} to ${shown2(e.to)}: ${shown2(e.evidence)}`;
  const added = only(h, b);
  const gone = only(b, h);
  return [
    ...added.length > 0 ? ["Reported in the head and not in the base:", list(added, line)] : [],
    ...gone.length > 0 ? ["Reported in the base and not in the head:", list(gone, line)] : [],
    ...added.length + gone.length > 0 ? [] : ["No entry is newly reported or no longer reported. An entry whose finding changed is not listed."],
    "Entries are paired only when the part id, the `to` value and the evidence string are the same; writing any of them differently makes another entry. That an entry is no longer reported does not mean it was fixed.",
    ...skipped > 0 ? [`${skipped} entries were not compared: their part id or \`to\` value is not of the right form, or the same entry is written more than once.`] : []
  ];
}
function reportText(head, base) {
  const blocks = ["## codeplan", statusLine(head)];
  if (head.diagnostics.length > 0) {
    blocks.push("### Findings");
    blocks.push(list(head.diagnostics, (d) => `${shown2(d.at)}: ${d.code} [${d.severity}] ${shown2(d.message)}`));
  }
  if (!head.complete) {
    blocks.push("Measurement is incomplete, so files in no part are not listed.");
  } else if (head.orphans.length > 0) {
    blocks.push("### Files in no part", list(head.orphans, shown2));
  }
  if (head.contested.length > 0) {
    blocks.push("### Contested files", list(head.contested, (c) => `${shown2(c.path)}: ${c.parts.map(shown2).join(", ")}`));
  }
  if (head.unwatched.length > 0) {
    blocks.push("### Unwatched files", list(head.unwatched, shown2));
  }
  if (head.tasks.length > 0) {
    blocks.push("### Tasks", ...table("| Task | Status | Files |", head.tasks, taskRow));
  }
  if (head.jsImports !== void 0) {
    const j = head.jsImports;
    const inBase = base?.jsImports === void 0 ? "" : ` In the base: ${base.jsImports.files}, ${base.jsImports.notResolved}, ${base.jsImports.toCheck}.`;
    blocks.push(
      "### JS and TS imports",
      `${j.files} files read, ${j.notResolved} import paths not resolved, ${j.toCheck} imports to check.${inBase}`
    );
  }
  const counted = head.stampEntries;
  const baseCounted = base?.stampEntries;
  if (counted !== void 0 || baseCounted !== void 0) {
    blocks.push("### Evidence entries with a stamp");
    if (counted === void 0) {
      blocks.push(`The head snapshot does not have these counts. The base had ${baseCounted.entries} evidence entries with a stamp.`);
    } else {
      const inBase = baseCounted === void 0 ? "" : ` In the base: ${COUNT_KEYS.map((k) => baseCounted[k]).join(", ")}.`;
      blocks.push(
        `${counted.entries} evidence entries with a stamp, ${counted.elsewhere} with the stamp on one other line, ${counted.differs} without the stamp on the written line, ${counted.noLine} with no such line, ${counted.noFile} with no such file.${inBase}`
      );
      if (base !== null) {
        blocks.push(...baseCounted === void 0 ? ["The base snapshot does not have these counts, so the entries are not compared."] : entryChanges(head, base));
      }
    }
  }
  if (base !== null) {
    const changed = changes(head, base);
    blocks.push("### Changes", ...changed.blocks);
    if (!changed.rulesDiffer && base.complete && head.complete) {
      const dirs = newDirectories(head, base);
      if (dirs.length > 0) blocks.push("### New directories", list(dirs, (g) => `${shown2(g.dir)}/: ${g.files} files went to part ${shown2(g.part)} through ${shown2(g.pattern)}`));
    }
  }
  return `${blocks.join("\n\n")}
`;
}

// src/history.ts
var HISTORY_MARK = "<!doctype html><!-- codeplan history -->";
var CONTROL = /[\u0000-\u001f\u007f]/g;
var PAGES = ["ok", "outdated", "missing", "foreign", "not-checked"];
var count = (n) => Number.isInteger(n) && n >= 0;
function candidate(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return "not JSON";
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const { snapshot: snapshot2, rules } = value;
    if (typeof snapshot2 === "number" && typeof rules === "number" && (snapshot2 !== SNAPSHOT_FORMAT || rules !== RULES)) {
      return "another version";
    }
  }
  let shaped;
  try {
    shaped = shapedSnapshot(value);
  } catch {
    return "not a snapshot";
  }
  const ids = shaped.parts.map((p2) => p2.id);
  const proper = PAGES.includes(shaped.page) && new Set(ids).size === ids.length && shaped.parts.every((p2) => count(p2.files) && count(p2.lines)) && shaped.diagnostics.every((d) => typeof d.severity === "string");
  return proper ? shaped : "not a snapshot";
}
function readRecords(dir) {
  const records = [];
  const skipped = [];
  const markers = [];
  const candidates = /* @__PURE__ */ new Set();
  for (const bytes of readdirSync2(dir, { encoding: "buffer" })) {
    const file = bytes.toString("utf8");
    const end = [".json", ".failed"].find((e) => file.endsWith(e) && file.length > e.length);
    if (end === void 0) continue;
    const path = Buffer.concat([Buffer.from(`${dir}/`), bytes]);
    if (!lstatSync4(path, { throwIfNoEntry: false })?.isFile()) continue;
    const name = file.slice(0, -end.length);
    if (end === ".json") candidates.add(name);
    if (!Buffer.from(file, "utf8").equals(bytes) || file.search(CONTROL) >= 0) {
      skipped.push({ file: file.replace(CONTROL, "�"), reason: "unsupported name" });
      continue;
    }
    if (end === ".failed") {
      markers.push({ name, file, path });
      continue;
    }
    let text;
    try {
      text = readFileSync6(path, "utf8");
    } catch {
      skipped.push({ file, reason: "cannot read" });
      continue;
    }
    const read = candidate(text);
    if (typeof read === "string") skipped.push({ file, reason: read });
    else records.push({ name, snapshot: read });
  }
  for (const { name, file, path } of markers) {
    if (candidates.has(name)) {
      skipped.push({ file, reason: "a snapshot has the same name" });
      continue;
    }
    let text;
    try {
      text = readFileSync6(path, "utf8");
    } catch {
      skipped.push({ file, reason: "cannot read" });
      continue;
    }
    const first = text.split("\n", 1)[0].replace(/\r$/, "");
    records.push({ name, snapshot: null, line: [...first].slice(0, 200).join("").replace(CONTROL, "�") });
  }
  records.sort((a, b) => byCodeUnit2(a.name, b.name));
  skipped.sort((a, b) => byCodeUnit2(a.file, b.file));
  return { records, skipped };
}
var planFields = (s) => ({
  plan: s.plan,
  complete: s.complete,
  orphans: s.orphans,
  contested: s.contested.map((c) => ({ path: c.path, parts: c.parts })),
  unwatched: s.unwatched,
  diagnostics: s.diagnostics.map((d) => ({ at: d.at, code: d.code, severity: d.severity, message: d.message, fix: d.fix }))
});
var fields = (s) => ({
  ...planFields(s),
  config: configOf(s),
  page: s.page,
  parts: s.parts.map((p2) => ({ id: p2.id, paths: p2.paths, planned: p2.planned, files: p2.files, lines: p2.lines })),
  tasks: s.tasks.map((t) => ({ id: t.id, status: t.status, makes: t.makes, missing: t.missing }))
});
var outOfDate = (s) => s.plan !== "ok" || s.orphans.length > 0 || s.contested.length > 0 || s.unwatched.length > 0 || s.diagnostics.some((d) => d.severity === "warning" || d.severity === "error");
var sizeOf = (by) => Math.abs(by) < 10 ? 1 : Math.abs(by) < 100 ? 2 : 3;
function columnsOf(records) {
  const columns = [];
  let before = null;
  let follows = false;
  for (const record of records) {
    const s = record.snapshot;
    if (s === null) {
      columns.push({ record, marks: ["not measured"], same: [], before: null, found: null, cells: /* @__PURE__ */ new Map() });
      follows = false;
      continue;
    }
    const base = before?.snapshot ?? null;
    if (base !== null && follows && sameValue(fields(base), fields(s))) {
      columns[columns.length - 1].same.push(record.name);
    } else {
      const found = base === null ? null : compare(s, base);
      const marks = [];
      if (base === null ? outOfDate(s) : !sameValue(planFields(base), planFields(s))) marks.push("plan");
      if (base === null ? s.page !== "ok" : base.page !== s.page) marks.push("page");
      if (base !== null && rulesDiffer(s, base)) marks.push("config");
      if (base !== null && taskChanges(s, base).length > 0) marks.push("tasks");
      if (found !== null && !found.compared) marks.push("not compared");
      const cells = /* @__PURE__ */ new Map();
      if (found?.compared) {
        for (const p2 of found.parts) {
          cells.set(p2.id, p2.by === null ? { text: p2.change, size: null } : { text: `${p2.by < 0 ? "" : "+"}${p2.by}`, size: sizeOf(p2.by) });
        }
      }
      columns.push({ record, marks, same: [], before: before?.name ?? null, found, cells });
    }
    before = { name: record.name, snapshot: s };
    follows = true;
  }
  return columns;
}
function runs(items) {
  const found = [];
  let open = false;
  for (const { name, key } of items) {
    const last = found[found.length - 1];
    if (key !== null && open && last.key === key) last.last = name;
    else if (key !== null) found.push({ key, first: name, last: name });
    open = key !== null;
  }
  return found.map((r) => ({ key: r.key, span: r.first === r.last ? `in ${r.first}` : `from ${r.first} to ${r.last}` }));
}
function listed(items) {
  const shown3 = items.slice(0, LIST_LIMIT).join(", ");
  return items.length > LIST_LIMIT ? `${shown3}, and ${items.length - LIST_LIMIT} more.` : `${shown3}.`;
}
var PAGE_WAS = {
  outdated: "outdated",
  missing: "missing",
  foreign: "not a codeplan page",
  "not-checked": "not compared"
};
function statusSentences(records, skipped) {
  const measured = records.flatMap((r) => r.snapshot === null ? [] : [{ name: r.name, snapshot: r.snapshot }]);
  const plan = runs(measured.map((r) => ({ name: r.name, key: outOfDate(r.snapshot) ? "" : null })));
  const page = runs(measured.map((r) => ({ name: r.name, key: r.snapshot.page === "ok" ? null : r.snapshot.page })));
  const sentences = plan.length === 0 ? ["The plan was not out of date in any record."] : plan.map((r) => `The plan was out of date ${r.span}.`);
  if (page.length === 0) sentences.push("The page was up to date in every record.");
  for (const r of page) sentences.push(`The page was ${PAGE_WAS[r.key]} ${r.span}.`);
  const failed = records.filter((r) => r.snapshot === null).map((r) => r.name);
  if (failed.length > 0) sentences.push(`Not measured: ${listed(failed)}`);
  if (skipped.length > 0) sentences.push(`Files not read: ${listed(skipped.map((s) => `${s.file} (${s.reason})`))}`);
  return sentences;
}
function partIds(records) {
  const measured = records.flatMap((r) => r.snapshot === null ? [] : [r.snapshot]);
  const ids = new Set(measured[measured.length - 1].parts.map((p2) => p2.id));
  for (const s of measured) for (const p2 of s.parts) ids.add(p2.id);
  return [...ids];
}
var esc = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
var p = (text) => `<p>${esc(text)}</p>`;
var tableOf = (head, rows) => `<table>
<tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>
` + rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>
`).join("") + `</table>`;
function recordBlocks(column) {
  const { record, found } = column;
  const blocks = [`<h2>${esc(record.name)}</h2>`];
  if (record.snapshot === null) {
    blocks.push(p(record.line === "" ? "Not measured." : `Not measured: ${record.line}`));
    return blocks;
  }
  blocks.push(p(statusLine(record.snapshot)));
  if (column.same.length > 0) blocks.push(p(`The next ${column.same.length} records are the same: ${listed(column.same)}`));
  if (found === null) {
    blocks.push(p("This is the first record, so there is nothing to compare."));
    return blocks;
  }
  blocks.push(p(`Compared with ${column.before}.`));
  if (!found.compared) {
    blocks.push(
      p(
        found.why === "no-plan" ? "No plan in the record before, so there is nothing to compare." : `Measurement is incomplete in ${found.why === "base" ? "the record before" : "this record"}, so changes are not shown.`
      )
    );
    return blocks;
  }
  blocks.push(
    found.parts.length === 0 ? p("No part changed.") : tableOf(
      ["Part", "Files", "Lines", "Change"],
      found.parts.map((part) => [part.id, part.files, part.lines, part.change])
    )
  );
  if (found.rulesDiffer) {
    blocks.push(p("The config or part patterns changed, so some changes come from new rules, not new code."));
  }
  if (found.tasks === "invalid") {
    blocks.push(p("The plan has errors, so task changes are not shown."));
  } else if (found.tasks !== null && found.tasks.length === 0) {
    blocks.push(p("No task changed."));
  } else if (found.tasks !== null) {
    blocks.push(tableOf(["Task", "Status", "Files", "Change"], found.tasks.slice(0, LIST_LIMIT)));
    if (found.tasks.length > LIST_LIMIT) blocks.push(p(`And ${found.tasks.length - LIST_LIMIT} more rows.`));
  }
  return blocks;
}
var SIZES = {
  light: { "--cp-size-1": "#dbe6f6", "--cp-size-2": "#c0d3ef", "--cp-size-3": "#a4c1e8" },
  dark: { "--cp-size-1": "#1b2d47", "--cp-size-2": "#263f63", "--cp-size-3": "#2f507d" }
};
var sizeTokens = (theme) => Object.entries(theme).map(([k, v]) => `${k}: ${v};`).join(" ");
var STYLE2 = `
${THEME_STYLE}
:root { ${sizeTokens(SIZES.light)} }
@media (prefers-color-scheme: dark) { :root:not([data-theme]) { ${sizeTokens(SIZES.dark)} } }
:root[data-theme="light"] { ${sizeTokens(SIZES.light)} }
:root[data-theme="dark"] { ${sizeTokens(SIZES.dark)} }
html, body { margin: 0; background: var(--cp-bg); color: var(--cp-text); font: 13px/1.4 system-ui, sans-serif; }
main { padding: 16px; }
p { margin: 0 0 4px; }
h2 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
.records { overflow-x: auto; margin: 12px 0; }
table { border-collapse: separate; border-spacing: 0; border-top: 1px solid var(--cp-control-line); }
th, td { border-right: 1px solid var(--cp-control-line); border-bottom: 1px solid var(--cp-control-line); padding: 4px 8px; text-align: left; vertical-align: top; white-space: nowrap; font-weight: 400; }
tr > :first-child { border-left: 1px solid var(--cp-control-line); }
.records tr > :first-child { position: sticky; left: 0; background: var(--cp-bg); }
.records th span { display: block; width: min-content; white-space: normal; color: var(--cp-text-dim); }
th[data-same] { color: var(--cp-text-dim); white-space: normal; width: 4.5em; max-width: 4.5em; }
th[data-marks~="config"], td.config { border-left: 4px solid var(--cp-control-line); }
.records td:not(:empty) { background: var(--cp-part-fill); box-shadow: inset 0 0 0 1px var(--cp-part-line); }
.records td[data-size="1"], p[data-role="sizes"] span[data-size="1"] { background: var(--cp-size-1); }
.records td[data-size="2"], p[data-role="sizes"] span[data-size="2"] { background: var(--cp-size-2); }
.records td[data-size="3"], p[data-role="sizes"] span[data-size="3"] { background: var(--cp-size-3); }
p[data-role="sizes"] span { padding: 0 4px; box-shadow: inset 0 0 0 1px var(--cp-part-line); }
.records [data-active] { box-shadow: inset 3px 0 0 var(--cp-active), inset -3px 0 0 var(--cp-active); font-weight: 700; }
.records td[data-active]:not(:empty) { box-shadow: inset 0 0 0 3px var(--cp-active); }
button { background: var(--cp-control-fill); color: var(--cp-control-text); border: 1px solid var(--cp-control-line); border-radius: 4px; font: inherit; padding: 2px 8px; }
th[data-record] button { writing-mode: vertical-rl; padding: 8px 2px; font-variant-numeric: tabular-nums; }
section { margin: 12px 0; }
#tools { margin: 12px 0 0; }
`;
var SCRIPT = `
(function () {
  function html(name, parent) {
    var el = document.createElement(name);
    parent.appendChild(el);
    return el;
  }
  var heads = document.querySelectorAll("th[data-record]");
  var rows = document.querySelectorAll("tr[data-part]");
  var sections = document.querySelectorAll('section[data-role="record"]');
  var chosen = null;
  function mark(el, on) {
    if (on) el.setAttribute("data-active", "");
    else el.removeAttribute("data-active");
  }
  function choose(index) {
    chosen = index;
    for (var i = 0; i < heads.length; i++) {
      var on = i === index;
      heads[i].children[0].setAttribute("aria-pressed", on ? "true" : "false");
      mark(heads[i], on);
      for (var r = 0; r < rows.length; r++) mark(rows[r].children[heads[i].cellIndex], on);
      if (on) sections[i].removeAttribute("hidden");
      else sections[i].setAttribute("hidden", "");
    }
  }
  function listen(index) {
    heads[index].children[0].addEventListener("click", function () { choose(chosen === index ? null : index); });
  }
  for (var h = 0; h < heads.length; h++) listen(h);
  document.addEventListener("keydown", function (event) {
    if (chosen !== null && event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey) choose(null);
  });

${THEME_BUTTON}
})();
`;
function historyHtml(records, skipped) {
  const columns = columnsOf(records);
  const ids = partIds(records);
  const inTable = ids.filter((id) => columns.some((c) => c.cells.has(id)));
  const notInTable = ids.filter((id) => !inTable.includes(id));
  const head = columns.map((c) => {
    const marks = c.marks.length === 0 ? "" : ` data-marks="${c.marks.map((m) => m.replace(" ", "-")).join(" ")}"`;
    const words = c.marks.length === 0 ? "" : `<span>${c.marks.join(" ")}</span>`;
    const same = c.same.length === 0 ? "" : `<th data-same="${c.same.length}">${c.same.length} same records</th>`;
    return `<th data-record="${esc(c.record.name)}"${marks}><button type="button" aria-pressed="false">${esc(c.record.name)}</button>${words}</th>${same}`;
  });
  const cell = (c, id) => {
    const { text, size } = c.cells.get(id) ?? { text: "", size: null };
    return `<td${c.marks.includes("config") ? ' class="config"' : ""}${size === null ? "" : ` data-size="${size}"`}>${esc(text)}</td>`;
  };
  const row = (id) => `<tr data-part="${esc(id)}"><th>${esc(id)}</th>` + columns.map((c) => `${cell(c, id)}${c.same.length === 0 ? "" : "<td></td>"}`).join("") + `</tr>
`;
  const sized = columns.some((c) => [...c.cells.values()].some((v) => v.size !== null));
  const sizes = ["0–9", "10–99", "100 or more"].map((span, i) => `<span data-size="${i + 1}">${span}</span>`).join(", ");
  return `${HISTORY_MARK}
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>codeplan history</title>
<style>${STYLE2}</style>
<script>${EARLY}</script>
</head>
<body>
<main>
` + statusSentences(records, skipped).map((s) => `${p(s)}
`).join("") + `<div class="records">
<table data-role="records">
<tr><th>Part</th>${head.join("")}</tr>
` + inTable.map(row).join("") + `</table>
</div>
` + (sized ? `<p data-role="sizes">Fill by lines changed: ${sizes}.</p>
` : "") + (notInTable.length === 0 ? "" : `${p(`Parts not in the table: ${notInTable.join(", ")}.`)}
`) + columns.map((c) => `<section data-role="record" data-record="${esc(c.record.name)}" hidden>
${recordBlocks(c).join("\n")}
</section>
`).join("") + `<div id="tools"></div>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

// src/plan.ts
import { existsSync as existsSync3, readFileSync as readFileSync7 } from "node:fs";
import { join as join7 } from "node:path";
function planPath(home) {
  return `${home}/plan.json`;
}
function readPlanFile(repo, relative) {
  const file = join7(repo, relative);
  if (!existsSync3(file)) return { kind: "missing" };
  try {
    return { kind: "json", value: JSON.parse(readFileSync7(file, "utf8")) };
  } catch (e) {
    return { kind: "not-json", message: `${relative} is not valid JSON: ${e.message}` };
  }
}

// src/mapdata.ts
function mapData(parts, m, tasks, ownersIfMade2) {
  const lines = new Map(m.parts.map((p2) => [p2.id, p2.lines]));
  const marks = tasks.map((task) => {
    const marked = new Set(task.parts);
    for (const path of task.makes) {
      if (!task.missing.includes(path)) marked.add(m.owners.get(path));
      else {
        const owners = ownersIfMade2(path) ?? [];
        if (owners.length === 1) marked.add(owners[0]);
      }
    }
    return parts.map((p2) => p2.id).filter((id) => marked.has(id));
  });
  const open = ["doing", "todo"].flatMap((status) => tasks.filter((t) => t.status === status));
  const colours = coloursOf(marks);
  const has = (id, status) => tasks.some((t, i) => t.status === status && marks[i].includes(id));
  const zones = /* @__PURE__ */ new Map();
  for (const p2 of parts) zones.set(p2.zone ?? "", [...zones.get(p2.zone ?? "") ?? [], p2.id]);
  return {
    tasks: tasks.map((task, i) => ({
      id: task.id,
      number: open.includes(task) ? open.indexOf(task) + 1 : null,
      colour: colours[i],
      marks: marks[i],
      missing: task.missing
    })),
    parts: parts.map(({ id }) => ({
      id,
      state: has(id, "doing") ? "now" : has(id, "todo") ? "next" : has(id, "done") ? "done" : "outside"
    })),
    // The sort is stable: equal zones stay in the order they first come.
    zones: [...zones].map(([name, ids]) => ({
      name,
      lines: ids.reduce((s, id) => s + lines.get(id), 0),
      parts: ids.sort((a, b) => lines.get(b) - lines.get(a) || byCodeUnit2(a, b))
    })).sort((a, b) => b.lines - a.lines)
  };
}
function coloursOf(marks) {
  const used = [0, 0, 0, 0];
  const colours = [];
  for (const ids of marks) {
    if (ids.length === 0) {
      colours.push(null);
      continue;
    }
    const last = [-1, -1, -1, -1];
    colours.forEach((c2, i) => {
      if (c2 !== null && marks[i].some((id) => ids.includes(id))) last[c2 - 1] = i;
    });
    const c = [0, 1, 2, 3].sort((a, b) => last[a] - last[b] || used[a] - used[b] || a - b)[0];
    used[c]++;
    colours.push(c + 1);
  }
  return colours;
}

// src/progress.ts
var KNOWN2 = {
  progress: ["format", "source", "stages", "questions", "note"],
  stage: ["id", "name", "task", "start", "end", "openEnd", "items", "note"],
  item: ["id", "name", "status", "after", "waits", "note"],
  question: ["id", "text", "who", "by", "blocks", "note"]
};
var STATUSES2 = ["todo", "doing", "blocked", "done"];
var LOOP_IDS = 5;
var progressPath = (home) => `${home}/progress.json`;
var isDate = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(Date.parse(v) || 0).toISOString().startsWith(v);
function diagnoseProgress(raw, taskIds) {
  const out = [];
  const emit = (code, at, message) => out.push(diagnostic(code, at, message));
  const bad = (at, message) => emit("progress-shape", at, message);
  const { missing, string, rest, id } = fieldChecks("progress-shape", "progress-repeated-id", emit);
  if (!isObj2(raw)) {
    bad("progress", "the progress must be a JSON object");
    return out;
  }
  const items = /* @__PURE__ */ new Map();
  const repeated = /* @__PURE__ */ new Set();
  const seen = /* @__PURE__ */ new Set();
  const take = (value) => {
    if (!isObj2(value) || !validId(value.id)) return false;
    if (seen.has(value.id)) repeated.add(value);
    seen.add(value.id);
    return !repeated.has(value);
  };
  let listed2 = Array.isArray(raw.stages);
  for (const stage of arrayOf(raw.stages)) {
    take(stage);
    if (!isObj2(stage)) continue;
    if (!Array.isArray(stage.items)) listed2 = false;
    for (const item of arrayOf(stage.items)) if (take(item)) items.set(item.id, item);
  }
  for (const question of arrayOf(raw.questions)) take(question);
  const list2 = (obj, key, at, who, kind, check2) => {
    if (!(key in obj)) return key === "questions" ? void 0 : missing(at, who, key);
    if (!Array.isArray(obj[key])) return bad(at, `${who}\`${key}\` must be an array`);
    obj[key].forEach((item, i) => {
      const place = `${at}[${i}]`;
      if (isObj2(item)) check2(item, place, id(item, place, kind, repeated.has(item)));
      else bad(place, `${who}${kind === "item" ? "an" : "a"} ${kind} must be an object`);
    });
  };
  const date = (obj, key, at, who) => {
    if (key in obj && !isDate(obj[key])) bad(`${at}.${key}`, `${who}\`${key}\` must be a date written as YYYY-MM-DD`);
  };
  const itemIds = (obj, key, at, who) => {
    if (!(key in obj)) return;
    if (!Array.isArray(obj[key])) return bad(`${at}.${key}`, `${who}\`${key}\` must be an array of item ids`);
    const named = /* @__PURE__ */ new Set();
    obj[key].forEach((to, i) => {
      if (!validId(to)) bad(`${at}.${key}[${i}]`, `${who}an entry of \`${key}\` must be an id`);
      else if (listed2 && !repeated.has(obj) && !named.has(to) && !items.has(to)) {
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
  list2(raw, "stages", "progress.stages", "", "stage", (stage, at, who) => {
    string(stage, "name", `${at}.name`, who, true);
    if ("task" in stage) {
      if (!validId(stage.task)) bad(`${at}.task`, `${who}\`task\` must be an id`);
      else if (taskIds && !repeated.has(stage) && !taskIds.has(stage.task)) {
        emit("progress-unknown-id", `${at}.task`, `${who}"${stage.task}" is not a task of the plan`);
      }
    }
    for (const key of ["start", "end"]) {
      if (!(key in stage) && ("start" in stage || "end" in stage)) bad(`${at}.${key}`, `${who}\`start\` and \`end\` go together`);
      date(stage, key, at, who);
    }
    if (isDate(stage.start) && isDate(stage.end) && stage.end < stage.start) bad(`${at}.end`, `${who}\`end\` is before \`start\``);
    if ("openEnd" in stage && typeof stage.openEnd !== "boolean") bad(`${at}.openEnd`, `${who}\`openEnd\` must be true or false`);
    list2(stage, "items", `${at}.items`, who, "item", (item, at2, who2) => {
      string(item, "name", `${at2}.name`, who2, true);
      if (!("status" in item)) missing(`${at2}.status`, who2, "status");
      else if (!STATUSES2.includes(item.status)) bad(`${at2}.status`, `${who2}\`status\` must be todo, doing, blocked or done`);
      itemIds(item, "after", at2, who2);
      string(item, "waits", `${at2}.waits`, who2, false);
      rest(item, at2, who2, KNOWN2.item);
    });
    rest(stage, at, who, KNOWN2.stage);
  });
  list2(raw, "questions", "progress.questions", "", "question", (question, at, who) => {
    string(question, "text", `${at}.text`, who, true);
    string(question, "who", `${at}.who`, who, false);
    date(question, "by", at, who);
    itemIds(question, "blocks", at, who);
    rest(question, at, who, KNOWN2.question);
  });
  rest(raw, "progress", "", KNOWN2.progress);
  return out;
}
function loopIds(items) {
  const before = new Map([...items].map(([id, item]) => [id, new Set(arrayOf(item.after).filter((to) => items.has(to)))]));
  const next = new Map([...items.keys()].map((id) => [id, []]));
  for (const [id, ids] of before) for (const to of ids) next.get(to).push(id);
  const free = [...items.keys()].filter((id) => before.get(id).size === 0);
  for (const id of free) {
    before.delete(id);
    for (const to of next.get(id)) {
      before.get(to).delete(id);
      if (before.get(to).size === 0) free.push(to);
    }
  }
  return [...before.keys()];
}
function taskStates(raw) {
  const states = /* @__PURE__ */ new Map();
  for (const { task, items } of raw.stages) {
    if (task === void 0) continue;
    for (const { status } of items) {
      const one = status === "blocked" ? "todo" : status;
      states.set(task, (states.get(task) ?? one) === one ? one : "doing");
    }
  }
  return states;
}

// src/cli.ts
var USAGE = `Usage: node codeplan.mjs <command> [--repo <dir>] [options]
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
2 an error in the plan, the config or plan file cannot be read, the page place
holds something that is not a codeplan page, or progress.json is not JSON.
Exit codes for update: 0 written, already current, or no plan file;
1 contested files (nothing written); 2 as for check.
Exit codes for draft: 0 printed, 2 an option, the config or the repository
cannot be used.
Exit codes for summary: 0 printed (warnings, orphans, contested and
unwatched files do not change it); 2 an error in the plan, no plan file, the
config or plan file cannot be read, or progress.json is not JSON.
Exit codes for snapshot and report: 0 printed; 2 the config cannot be used,
the plan file or progress.json is not JSON, or the --base file cannot be used.
Exit codes for history: 0 printed (skipped files do not change it); 2 not
one directory given, an option given, the directory cannot be read, or no
file in it is a snapshot.
Exit codes for stamps: 0 printed; 2 the config cannot be used, the plan file
is not JSON, or no plan file.
Exit code 3 for any command: an unexpected error, in one line. Set
CODEPLAN_STACK to print its stack too.
`;
var LIST_LIMIT2 = 30;
var COMMANDS = ["check", "update", "draft", "summary", "snapshot", "report", "history", "stamps", "help"];
var OPTIONS = ["--repo", "--no-page", "--max-parts", "--parts-by-name", "--language", "--root", "--mermaid", "--base"];
function pagePlace(repo, page) {
  const segments = page.split("/");
  for (let i = 1; i < segments.length; i++) {
    const dir = lstatSync5(join8(repo, ...segments.slice(0, i)), { throwIfNoEntry: false });
    if (dir === void 0) break;
    if (dir.isSymbolicLink()) return { kind: "other", what: "a path through a symbolic link" };
    if (!dir.isDirectory()) return { kind: "other", what: "a path that passes through a file" };
  }
  const stat = lstatSync5(join8(repo, page), { throwIfNoEntry: false });
  if (stat === void 0) return { kind: "absent" };
  if (stat.isSymbolicLink()) return { kind: "other", what: "a symbolic link" };
  if (!stat.isFile()) return { kind: "other", what: stat.isDirectory() ? "a directory" : "not a regular file" };
  const bytes = readFileSync8(join8(repo, page));
  if (!bytes.subarray(0, PAGE_MARK.length).equals(Buffer.from(PAGE_MARK))) {
    return { kind: "other", what: "a file that does not start with the codeplan page mark" };
  }
  return { kind: "page", bytes };
}
function check(repo, page = "compare") {
  const read = readInputs(repo);
  if (typeof read === "string") return { kind: "error", message: read };
  const { config, file } = read;
  const place = page === "skip" ? { kind: "absent" } : pagePlace(repo, config.page);
  if (place.kind === "other" && page === "compare") {
    return {
      kind: "error",
      message: `${config.page} is ${place.what}, not a codeplan page; it was left as it is. Move it away, or set page in codeplan.json to another file under home`
    };
  }
  const notCompared = {
    path: config.page,
    bytes: null,
    current: false,
    state: place.kind === "other" ? "foreign" : "not-checked"
  };
  if (file.kind === "missing") {
    const plan = planPath(config.home);
    const measurement2 = measure(repo, config, []);
    const diagnostics2 = [diagnostic("no-plan", "plan", `${plan} not found, so every watched file is an orphan`)];
    const jsImports = config.languages.includes("js") ? { files: 0, notResolved: 0 } : null;
    return { kind: "measured", config, plan: null, measured: [], measurement: measurement2, diagnostics: diagnostics2, tasks: [], excluded: 0, jsImports, stamped: [], page: notCompared };
  }
  const progressFile = readPlanFile(repo, progressPath(config.home));
  if (progressFile.kind === "not-json") return { kind: "error", message: progressFile.message };
  const prepared = preparePlan(file.value);
  const measurement = measure(repo, config, prepared.parts);
  const isFile = (path) => isPlainFile(repo, path);
  const progress = progressFile.kind === "json" ? progressFile.value : void 0;
  const listed2 = isObj2(file.value) && (!("tasks" in file.value) || Array.isArray(file.value.tasks));
  const tasks = planTasks(prepared, isFile);
  const inProgress = progress === void 0 ? [] : diagnoseProgress(progress, listed2 ? new Set(tasks.map((t) => t.id)) : null);
  const broken = inProgress.some((d) => d.severity === "error");
  const states = progress === void 0 || broken ? /* @__PURE__ */ new Map() : taskStates(progress);
  for (const task of tasks) task.status = states.get(task.id) ?? task.status;
  const otherLines = /* @__PURE__ */ new Map();
  const stampedItems = evidenceItems(prepared).filter((item) => item.form?.stamp);
  const stamped = new Set(stampedItems.map((item) => item.form.path));
  const stampLines = cachedLines(repo);
  const judged = prepared.excluded === 0 && measurement.contested.length === 0;
  const js = judged && config.languages.includes("js") ? jsFacts(repo, measurement.owners, measurement.js, isFile) : null;
  const diagnostics = diagnosePlan(prepared, {
    repo,
    isFile,
    unowned: unownedTest(config, prepared.parts),
    files: new Map(measurement.parts.map((p2) => [p2.id, p2.files])),
    owners: measurement.owners,
    stampLines,
    lineCount: (path) => {
      if (stamped.has(path)) return stampLines(path)?.stamps.length ?? null;
      const measuredLines = measurement.lines.get(path);
      if (measuredLines !== void 0) return measuredLines;
      if (!otherLines.has(path)) {
        let count2 = null;
        try {
          if (isPlainFile(repo, path)) count2 = lineTotal(readFileSync8(join8(repo, path)));
        } catch {
          count2 = null;
        }
        otherLines.set(path, count2);
      }
      return otherLines.get(path);
    },
    imports: judged && config.languages.includes("java") ? importFacts(measurement.owners, measurement.java) : null,
    js,
    progress: progress === void 0 ? void 0 : { broken, states }
  }).concat(inProgress);
  const result2 = {
    kind: "measured",
    config,
    plan: file.value,
    measured: prepared.parts,
    measurement,
    diagnostics,
    tasks,
    excluded: prepared.excluded,
    jsImports: js === null ? null : { files: js.files, notResolved: js.notResolved },
    stamped: stampedItems
  };
  if (page === "skip" || place.kind === "other" || diagnostics.some((d) => d.severity === "error") || measurement.contested.length > 0) {
    return { ...result2, page: notCompared };
  }
  const bytes = Buffer.from(pageFor(config, file.value, measurement, tasks, progress), "utf8");
  const current = place.kind === "page" && place.bytes.equals(bytes);
  const state = place.kind === "absent" ? "missing" : current ? "ok" : "outdated";
  return { ...result2, page: { path: config.page, bytes, current, state } };
}
function stamps(repo) {
  const read = readInputs(repo);
  const message = typeof read === "string" ? read : read.file.kind === "json" ? null : `${planPath(read.config.home)} not found`;
  if (message !== null) return { code: 2, stdout: "", stderr: `codeplan: ${message}
` };
  const file = read.file;
  const lines = cachedLines(repo);
  let stdout = "";
  for (const item of evidenceItems(preparePlan(file.value))) {
    const e = item.form;
    if (e === null) continue;
    const found = judge(e, { count: (path) => lines(path)?.stamps.length ?? null, lines });
    const stamp = found.state === "no-stamp" ? lines(e.path).stamps[e.line - 1] : found.stamp;
    stdout += `${JSON.stringify({ ...item, form: void 0, ...found, stamp })}
`;
  }
  return { code: 0, stdout, stderr: "" };
}
function readInputs(repo) {
  let config;
  try {
    config = readConfig(repo);
  } catch (e) {
    if (e instanceof SettingsError) return e.message;
    throw e;
  }
  const file = readPlanFile(repo, planPath(config.home));
  return file.kind === "not-json" ? file.message : { config, file };
}
function pageFor(config, plan, m, tasks, progress) {
  const { parts: planParts, tasks: planned } = plan;
  const parts = m.parts.map((p2) => ({ id: p2.id, files: p2.files, lines: p2.lines }));
  return pageHtml({
    format: 3,
    plan: planned ? { ...plan, tasks: planned.map((t, i) => ({ ...t, status: tasks[i].status })) } : plan,
    measure: {
      parts,
      files: parts.reduce((s, p2) => s + p2.files, 0),
      lines: parts.reduce((s, p2) => s + p2.lines, 0)
    },
    orphans: m.orphans,
    unwatched: m.unwatched.length,
    ...mapData(planParts, m, tasks, ownersIfMade(config, planParts)),
    ...progress !== void 0 && { progress }
  });
}
function update(repo) {
  const result2 = check(repo);
  if (result2.kind === "error") return { code: 2, stdout: "", stderr: `codeplan: ${result2.message}
` };
  const { config, diagnostics, measurement: m, page } = result2;
  const plan = planPath(config.home);
  if (diagnostics.some((d) => d.code === "no-plan")) {
    return { code: 0, stdout: `update: ${plan} not found, so no page was written
`, stderr: "" };
  }
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    let stderr = "";
    for (const d of errors) stderr += `${d.at}: ${d.code} [${d.severity}] ${d.message}
`;
    const broken = [...new Set(errors.map((d) => d.code.startsWith("progress-") ? progressPath(config.home) : plan))];
    const files = broken.join(" and ");
    const have = files === plan ? "the plan has" : `${files} ${broken[1] ? "have" : "has"}`;
    stderr += `update: ${have} errors, so ${page.path} was not written
  fix: correct ${files}, then run update again
`;
    return { code: 2, stdout: "", stderr };
  }
  if (m.contested.length > 0) {
    const stderr = listSection(
      "contested files: two or more parts own them with equally strong patterns",
      "give one part a pattern with a longer fixed prefix, or remove the overlap",
      m.contested.map((c) => `${c.path} (${c.parts.join(", ")})`)
    ) + `update: contested files, so ${page.path} was not written
`;
    return { code: 1, stdout: "", stderr };
  }
  if (page.current) return { code: 0, stdout: `update: ${page.path} is up to date
`, stderr: "" };
  const target = join8(repo, page.path);
  let temp = null;
  try {
    mkdirSync(dirname(target), { recursive: true });
    for (let n = 0; temp === null; n++) {
      const name = join8(dirname(target), `.${basename(target)}.${process.pid}.${n}.tmp`);
      try {
        const fd = openSync(name, "wx");
        temp = name;
        try {
          writeSync(fd, page.bytes);
        } finally {
          closeSync(fd);
        }
      } catch (e) {
        if (e.code !== "EEXIST" || temp !== null) throw e;
      }
    }
    renameSync(temp, target);
  } catch (e) {
    if (temp !== null) rmSync(temp, { force: true });
    return { code: 2, stdout: "", stderr: `codeplan: cannot write ${page.path}: ${e.message}
` };
  }
  return { code: 0, stdout: `update: wrote ${page.path}
`, stderr: "" };
}
var FIXES = {
  "bad-shape": "give the field at that place the type and form of the plan format, or remove an unknown key",
  "repeated-id": "give each part, external, scenario and task an id of its own",
  "no-paths": "give the part at least one pattern in paths",
  "unknown-target": "name an existing part or external, or add it; the parts of a task name parts only",
  "empty-part": "correct the part's paths so they match files, or remove the part",
  "planned-has-files": "remove planned from the part now that it has code; if the files are not its code, correct the part's paths",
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
  "evidence-stamp-elsewhere": "read the line the stamps command gives and write its number only if it still shows the use; the same stamp only means the same text",
  "evidence-stamp-differs": "read the line: if it still shows the use, write the stamp the stamps command gives; if not, write another line, remove the evidence or correct the use",
  "import-without-use": "add a use of that part to this part's uses; nothing has to change if the plan is not to show that use",
  "use-without-import": "nothing has to change if the part uses the other without an import line; remove the use if it is no longer there",
  "import-needs-check": "look at the import path in the file: add a use of that part if the code uses it; nothing has to change if the import is commented out or is only text",
  "tsconfig-not-read": "make the config valid JSON (comments and trailing commas are allowed), or correct the path in extends",
  "tsconfig-references-not-followed": "nothing has to change if no import path uses an alias of the referenced configs; otherwise write those paths or baseUrl in this config too",
  "progress-shape": "give the field at that place in progress.json the type and form of the progress format, or remove an unknown key",
  "progress-repeated-id": "give each stage, item and question in progress.json an id of its own",
  "progress-unknown-id": "name an existing item in after and blocks, and a task of the plan in task; or remove the id",
  "progress-loop": "take entries out of after until these items can be put in an order",
  "task-status-differs": "remove the status of the task from the plan file: its items give it"
};
var fixFor = (code, plan) => code === "no-plan" ? `create ${plan} and give each part the paths it owns` : FIXES[code];
function findingLines(diagnostics, plan) {
  let text = "";
  for (const d of diagnostics) text += `${d.at}: ${d.code} [${d.severity}] ${d.message}
`;
  for (const code of new Set(diagnostics.map((d) => d.code))) text += `  fix: ${code}: ${fixFor(code, plan)}
`;
  return text;
}
function snapshotOf(repo) {
  const result2 = check(repo, "note");
  if (result2.kind === "error") return { code: 2, stdout: "", stderr: `codeplan: ${result2.message}
` };
  const plan = planPath(result2.config.home);
  return takeSnapshot({
    config: result2.config,
    hasPlan: result2.plan !== null,
    measured: result2.measured,
    measurement: result2.measurement,
    diagnostics: result2.diagnostics,
    tasks: result2.tasks,
    excluded: result2.excluded,
    jsImports: result2.jsImports,
    stamped: result2.stamped,
    pageState: result2.page.state,
    fix: (code) => fixFor(code, plan)
  });
}
function snapshot(repo) {
  const taken = snapshotOf(repo);
  return "snapshot" in taken ? { code: 0, stdout: snapshotText(taken), stderr: "" } : taken;
}
function report(repo, baseFile) {
  let base = null;
  if (baseFile !== void 0) {
    try {
      let text;
      try {
        text = readFileSync8(baseFile, "utf8");
      } catch {
        throw new Error("it cannot be read");
      }
      base = readSnapshot(text);
    } catch (e) {
      return { code: 2, stdout: "", stderr: `codeplan: the --base file ${baseFile} cannot be used: ${e.message}
` };
    }
  }
  const head = snapshotOf(repo);
  return "snapshot" in head ? { code: 0, stdout: reportText(head, base), stderr: "" } : head;
}
function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
function history(args, cwd) {
  const fail = (message, stderr2 = "") => ({ code: 2, stdout: "", stderr: `${stderr2}codeplan: ${message}
` });
  const option = args.find((arg) => arg.startsWith("-"));
  if (option !== void 0) return fail(`history takes no options, and ${option} was given`);
  if (args.length !== 1) return fail("history takes one records directory");
  const dir = resolve(cwd, args[0]);
  if (!isDirectory(dir)) return fail(`records directory not found: ${dir}`);
  let read;
  try {
    read = readRecords(dir);
  } catch (e) {
    return fail(`the records directory ${dir} cannot be read: ${e.message}`);
  }
  const stderr = read.skipped.map((s) => `history: skipped ${s.file}: ${s.reason}
`).join("");
  if (!read.records.some((r) => r.snapshot !== null)) return fail(`no file in ${dir} is a snapshot`, stderr);
  return { code: 0, stdout: historyHtml(read.records, read.skipped), stderr };
}
function summary(repo, mermaid) {
  const result2 = check(repo, "skip");
  if (result2.kind === "error") return { code: 2, stdout: "", stderr: `codeplan: ${result2.message}
` };
  const stderr = findingLines(result2.diagnostics, planPath(result2.config.home));
  if (result2.plan === null || result2.diagnostics.some((d) => d.severity === "error")) {
    return { code: 2, stdout: "", stderr };
  }
  const stdout = mermaid ? mermaidText(result2.plan) : summaryText(result2.plan, result2.measurement, result2.tasks);
  return { code: 0, stdout, stderr };
}
function listSection(title, fix, items) {
  if (items.length === 0) return "";
  const shown3 = items.slice(0, LIST_LIMIT2).map((i) => `  ${i}
`);
  const rest = items.length - LIST_LIMIT2;
  const more = rest > 0 ? `  ... and ${rest} more
` : "";
  return `${title} (${items.length})
  fix: ${fix}
${shown3.join("")}${more}`;
}
function checkReport(result2, noPage) {
  const { config, measurement: m, diagnostics, excluded } = result2;
  const plan = planPath(config.home);
  let stdout = `languages: ${config.languages.join(", ")}
`;
  stdout += `watched files: ${m.watchedFiles}
`;
  for (const p2 of m.parts) stdout += `part ${p2.id}: ${p2.files} files, ${p2.lines} lines
`;
  let stderr = "";
  const orphans = excluded > 0 ? [] : m.orphans;
  if (excluded > 0) {
    stderr += `measurement incomplete: ${excluded} parts are not measured, so orphan files are not listed
  fix: correct the errors in ${plan} below
`;
  }
  stderr += listSection(
    "orphan files: no part owns them",
    `add a pattern to a part's paths in ${plan}, or list them under skip in codeplan.json`,
    orphans
  );
  stderr += listSection(
    "contested files: two or more parts own them with equally strong patterns",
    "give one part a pattern with a longer fixed prefix, or remove the overlap",
    m.contested.map((c) => `${c.path} (${c.parts.join(", ")})`)
  );
  stderr += listSection(
    "unwatched files: code outside the watch set",
    "add a pattern for them under watch, or under skip, in codeplan.json",
    m.unwatched
  );
  const outdated = result2.page.bytes !== null && !result2.page.current;
  if (outdated) {
    stderr += `page outdated: ${result2.page.path} differs from the page update would write now
  fix: run update
`;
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
  stdout += `check: ${excluded > 0 ? "measurement incomplete" : `${orphans.length} orphan`}, ${m.contested.length} contested, ${m.unwatched.length} unwatched, ${errors} errors, ${warnings} warnings${outdated ? ", page outdated" : ""}
`;
  return { code: errors > 0 ? 2 : 1, stdout, stderr };
}
function run(argv, cwd) {
  const usageError = (message) => ({
    code: 2,
    stdout: "",
    stderr: `codeplan: ${message}

${USAGE}`
  });
  if (argv[0] === "history") return history(argv.slice(1), cwd);
  let command;
  let repo = cwd;
  let maxParts;
  let partsByName;
  const languages = [];
  const roots = [];
  const draftFlags = [];
  let mermaid = false;
  let noPage = false;
  let base;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--repo") {
      const value = argv[++i];
      if (value === void 0) return usageError("--repo needs a directory");
      repo = resolve(cwd, value);
    } else if (arg === "--mermaid") {
      mermaid = true;
    } else if (arg === "--no-page") {
      noPage = true;
    } else if (arg === "--base") {
      const value = argv[++i];
      if (value === void 0) return usageError("--base needs a file");
      base = resolve(cwd, value);
    } else if (OPTIONS.includes(arg)) {
      const value = argv[++i];
      if (value === void 0) return usageError(`${arg} needs a value`);
      draftFlags.push(arg);
      if (arg === "--max-parts") maxParts = value;
      else if (arg === "--parts-by-name") {
        if (partsByName !== void 0) return usageError("--parts-by-name is given more than once");
        partsByName = value;
      } else if (arg === "--language") languages.push(value);
      else roots.push(value);
    } else if (arg.startsWith("-")) {
      return usageError(`unknown option ${arg}`);
    } else if (command === void 0) {
      command = arg;
    } else if (command !== "history") {
      return usageError(`unexpected argument ${arg}`);
    }
  }
  if (command === "history") return history(argv, cwd);
  if (command === "help") return { code: 0, stdout: USAGE, stderr: "" };
  if (command === void 0 || !COMMANDS.includes(command)) {
    return usageError(command === void 0 ? "no command given" : `unknown command ${command}`);
  }
  if (command !== "draft" && draftFlags.length > 0) {
    return usageError(`${draftFlags[0]} is an option of draft only`);
  }
  if (command !== "summary" && mermaid) return usageError("--mermaid is an option of summary only");
  if (command !== "report" && base !== void 0) return usageError("--base is an option of report only");
  if (command !== "check" && noPage) return usageError("--no-page is an option of check only");
  if (maxParts !== void 0 && !/^[0-9]+$/.test(maxParts)) {
    return usageError(`--max-parts needs a whole number of 1 or more, not "${maxParts}"`);
  }
  const parts = maxParts === void 0 ? 16 : Number(maxParts);
  if (parts < 1) return usageError(`--max-parts needs a whole number of 1 or more, not "${maxParts}"`);
  if (partsByName !== void 0 && !/^[0-9]*[1-9][0-9]*$/.test(partsByName)) {
    return usageError(`--parts-by-name needs a whole number of 1 or more, not "${partsByName}"`);
  }
  if (!isDirectory(repo)) {
    return { code: 2, stdout: "", stderr: `codeplan: repository not found: ${repo}
` };
  }
  if (command === "draft") {
    try {
      const out = draft(repo, {
        maxParts: parts,
        partsByName: partsByName === void 0 ? null : Number(partsByName),
        languages: languages.length > 0 ? languages : null,
        roots: roots.length > 0 ? roots : null
      });
      return { code: 0, stdout: `${JSON.stringify(out, null, 2)}
`, stderr: "" };
    } catch (e) {
      if (e instanceof SettingsError || e instanceof DraftError) {
        return { code: 2, stdout: "", stderr: `codeplan: ${e.message}
` };
      }
      throw e;
    }
  }
  if (command === "update") return update(repo);
  if (command === "summary") return summary(repo, mermaid);
  if (command === "snapshot") return snapshot(repo);
  if (command === "report") return report(repo, base);
  if (command === "stamps") return stamps(repo);
  const result2 = check(repo, noPage ? "skip" : "compare");
  if (result2.kind === "error") {
    return { code: 2, stdout: "", stderr: `codeplan: ${result2.message}
` };
  }
  return checkReport(result2, noPage);
}
function main(argv, cwd, env, command = run) {
  try {
    return command(argv, cwd());
  } catch (e) {
    let text = "";
    try {
      text = e instanceof Error && typeof e.message === "string" ? e.message : String(e);
    } catch {
    }
    const stack = env.CODEPLAN_STACK && typeof e?.stack === "string" ? `${e.stack}
` : "";
    return { code: 3, stdout: "", stderr: `codeplan: unexpected error: ${text.replace(/[\0-\x1f\x7f\x85\u2028\u2029]/g, " ")}
${stack}` };
  }
}

// src/bin.ts
var result = main(process.argv.slice(2), () => process.cwd(), process.env);
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode = result.code;
