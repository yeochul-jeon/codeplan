# Diagnostics

`check` checks the plan file, and the progress file `progress.json` when there
is one beside it, and prints one line for each finding, on standard error:

```text
parts[1].uses[0].to: unknown-target [error] part "cart": "pay" is not a part or external
```

The line is `<at>: <code> [<severity>] <message>`. `at` is the place in the
plan file, with array elements always written by index: `format`,
`parts[2].paths`, `parts[2].paths[0]`, `parts[0].uses[1].to`,
`scenarios[1].steps[0].at`, `externals[3]`, or `plan` for the file as a
whole. A place in the progress file starts with `progress`:
`progress.format`, `progress.stages[0].items[2].after[0]`,
`progress.questions[1].by`, or `progress` for the file as a whole. The
message names the nearest enclosing part, external, scenario, task, stage,
item or question by its id. After the lines comes one `fix:` line for each code that appeared.

An `error` makes `check` and `update` exit with 2; `update` then writes no
page. A `warning` makes `check` exit with 1 and does not stop `update`. An
`info` finding only tells: it changes no exit code, it is not counted in the
last line of `check`, and with nothing else to report that line is
`check: ok`. `check` and `summary` print info lines like the others;
`update` prints none.

## Codes

| Code | Severity | Where | When | How to fix it |
|---|---|---|---|---|
| `bad-shape` | error | the field, or the place of a missing field or unknown key | A value has the wrong type or form, a required field is missing, or a key is unknown. | Give the field the type and form in [plan file](plan-file.md), or remove the key. |
| `repeated-id` | error | `id` of the second and later item with the same id | Two parts, externals, scenarios or tasks share an id. | Give each item its own id. |
| `no-paths` | error | `parts[i].paths` | A part has no `paths` or an empty array. | Add at least one glob. |
| `unknown-target` | error | `uses[i].to`, `steps[i].at` or `tasks[i].parts[j]` | The id names no part or external. In a task's `parts`, the id names no part. | Name an existing part or external, or add it. |
| `empty-part` | warning | `parts[i].paths` | The part owns no watched file. Not reported for a planned part (`planned: true`). | Correct its `paths`, or remove the part. |
| `planned-has-files` | warning | `parts[i].planned` | A planned part has one or more watched files counted in it, contested files counted there included. | Remove `planned` now that the part has code. If the files are not its code, correct its `paths`. |
| `start-missing` | warning | `parts[i].start` | The `start` file does not exist, or is not a file (a directory, a symbolic link). Not reported for a planned part. | Point `start` at a file. |
| `start-elsewhere` | warning | `parts[i].start` | The `start` file is in the watch set but another part owns it (or it is an orphan). Files outside the watch set are not checked. | Point `start` at a file this part owns. |
| `self-use` | warning | `uses[i].to` | A part uses itself. | Remove that use. |
| `repeated-use` | warning | `uses[i].to` of the second and later use | One part uses the same target twice. | Keep one. |
| `unused-external` | warning | `externals[i]` | No use and no step names the external. A `{id}` in text does not count. | Name it in a use or a step, or remove it. |
| `short-scenario` | warning | `scenarios[i].steps` | A scenario has fewer than two steps. | Give it two steps or more. |
| `gap-in-scenario` | warning | `steps[i].at` of the later step | Two steps in a row are at different places, and neither uses the other. | Add a use between the two, or a step between them. |
| `unknown-reference` | warning | the text field | A `{id}` in `about`, `why` or `does` names no part or external. One line for each different id, in order. | Write the id of an existing part or external. |
| `no-plan` | warning | `plan` | There is no plan file. Every watched file is an orphan; nothing else is checked. | Create the plan file, for example from `draft`. |
| `task-done-missing` | info | `tasks[i].status` | The task is `done` and one or more files in its `makes` are not in the repository. The message gives the count, such as `1 of 2`. | Make the files, take them out of `makes`, or write the status the task has now. When the status is counted from the progress file, correct the `status` of the items there, not that of the task in the plan file. |
| `task-todo-has-files` | info | `tasks[i].status` | The task is `todo` and one or more files in its `makes` are already in the repository. | Nothing has to change. If the files are not what the task makes, correct `makes`. |
| `task-path-unowned` | info | `tasks[i].makes[j]`, where the path is first written | A path in `makes` is not a file yet, and the file would be in the watch set and match no part's `paths`: once made it would be an orphan. Not reported while a part is left out of counting. | Add a pattern for the path to a part's `paths`, or correct the path. |
| `evidence-not-read` | info | `uses[i].evidence[j]` | The string is not written as `file:line` or `file:line#stamp`: a path from the repository root with `/` between its parts, a colon, a line number of 1 or more, and with a stamp `#` and 8 lowercase hex characters. A stamp in another form (capital letters, 7 or 9 characters, a second `#`) gives this code too, and the message does not say that the stamp is the problem. | Write it as `file:line`. To write the stamp too, read the line first, then write it as `file:line#stamp` with the stamp that `stamps` gives for it. |
| `evidence-no-file` | info | `uses[i].evidence[j]` | No file can be read at that path (nothing there, a directory, a symbolic link). The file does not have to be in the watch set. When the evidence has a stamp, `snapshot` gives the finding an `entry`, except in two cases: the part id or the `to` value is not of the id form, or two such findings have the same part, `to` and evidence (see [CI](ci.md#what-snapshot-prints)). | Write the path of a file that is in the repository, or remove the evidence. |
| `evidence-no-line` | info | `uses[i].evidence[j]` | The file has fewer lines than the line number. With a stamp: also no single line of the file has the stamp. When the evidence has a stamp, `snapshot` gives the finding an `entry`, except in two cases: the part id or the `to` value is not of the id form, or two such findings have the same part, `to` and evidence (see [CI](ci.md#what-snapshot-prints)). | Write the line that shows the use as the file is now, or remove the evidence. |
| `evidence-stamp-elsewhere` | info | `uses[i].evidence[j]` | The evidence has a stamp, the written line does not have it (or is not there), and exactly one other line of the file has it. The message does not give that line; `stamps` does. `snapshot` gives the finding an `entry`, except in two cases: the part id or the `to` value is not of the id form, or two such findings have the same part, `to` and evidence (see [CI](ci.md#what-snapshot-prints)). | Read the line that `stamps` gives. Write its number only if that line still shows the use: the same stamp means the same text on the line, not the same use. |
| `evidence-stamp-differs` | info | `uses[i].evidence[j]` | The evidence has a stamp, the written line is there and does not have it, and no single line of the file has it (none, or two or more). `snapshot` gives the finding an `entry`, except in two cases: the part id or the `to` value is not of the id form, or two such findings have the same part, `to` and evidence (see [CI](ci.md#what-snapshot-prints)). | Read the written line again. If it still shows the use, write the stamp that `stamps` gives for it; if not, write another line, remove the evidence, or correct the use. |
| `import-without-use` | info | `parts[i].uses` | A `.java` file of this part imports a `.java` file of another part, or a JS or TS file of this part imports a file of another part, and this part has no use of that part. One line for each such part; the message names one file as an example, the first by path of both kinds. | Add a use of that part. Nothing has to change if the plan is not to show that use. |
| `use-without-import` | info | `uses[i].to` | The use names a part, both parts have `.java` files, and no file of this part imports a file of that part. Only for `.java` files: JS and TS code often uses other code with no import (globals, injection, paths in strings). | Nothing has to change if the part uses the other without an import line. Remove the use if it is no longer there. |
| `import-needs-check` | info | `parts[i].uses` | An import path of a JS or TS file of this part reaches a file of another part, but only when comments and strings are read too; the two parts are not an import pair and this part has no use of that part. The message names the first such file and its first such import path. | Look at the import in the file. Add a use of that part if the code uses it; nothing has to change if the import is commented out or is only text. |
| `tsconfig-not-read` | info | `plan` | A `tsconfig.json` or `jsconfig.json` that a JS or TS file reads its aliases from, or a config it extends, is not JSON, or a relative `extends` names no file. | Make the config valid JSON (comments and trailing commas are allowed), or correct the path in `extends`. |
| `tsconfig-references-not-followed` | info | `plan` | That config has `references`, and no `paths` or `baseUrl` of its own or from its `extends`. The configs that `references` names are not read, so in such a repository no import written with one of their aliases makes an import pair, and none of them is counted as not resolved. | Nothing has to change if no import path uses an alias of the referenced configs; otherwise write those `paths` or `baseUrl` in this config too. |
| `progress-shape` | error | in the progress file: the key, or the place of a missing or unknown key | A value has the wrong type or form, a required key is missing, a key is unknown, `format` is not 1, the `status` of an item is not `todo`, `doing`, `blocked` or `done`, a date is not a day of the calendar written as `YYYY-MM-DD`, only one of `start` and `end` is there, or `end` is before `start`. | Give the key the type and form it must have, or remove it. |
| `progress-repeated-id` | error | in the progress file: `id` of the second and later one with the same id | Two stages, items or questions share an id. They are taken in the order of the file: a stage, its items, the next stage, and the questions last. An id of the plan file can be used again. | Give each its own id. |
| `progress-unknown-id` | error | `stages[i].task`, `items[i].after[j]` or `questions[i].blocks[j]` in the progress file | `task` names no task of the plan file, or an entry of `after` or `blocks` names no item. The id of a stage or a question is no item. | Write the id of an existing task or item, or remove it. |
| `progress-loop` | warning | `progress.stages`, once for the file | No order of some items keeps every `after`: they come after each other, or one comes after itself. The message names the first five, with the items that come after them. | Take entries out of `after` until the items can be put in an order. |
| `task-status-differs` | info | `tasks[i].status` | The task has a `status`, and the items of its stages in the progress file give another one. The one from the items is used. | Remove the `status` of the task: its items give it. |

## Evidence and imports

The ten codes from `evidence-not-read` to `tsconfig-references-not-followed`
are info lines: they do not change an exit code.

- For each `evidence` string, `check` reports the first of the five
  evidence codes that holds, and nothing when none does.
- An evidence written as `file:line#stamp` is looked at with the stamp of
  its line (see [plan file](plan-file.md#stamps)). When the written line
  has the stamp, nothing is reported, whatever the other lines have.
  Otherwise `check` counts the lines of the file that have the stamp: one
  line gives `evidence-stamp-elsewhere` (also when the written line is not
  there), and none or two or more give `evidence-no-line` when the written
  line is not there and `evidence-stamp-differs` when it is.
- A file named by an evidence with a stamp is read once; its line count and
  the stamps of its lines come from the same bytes, for every evidence of
  that file.
- A `codeplan.mjs` from before stamps reports each evidence with a stamp as
  `evidence-not-read`, and its exit code stays the same.
- The imports are read in `.java` files that one part owns. An import line
  is one line that begins with `import`, with one import on it. The file
  of an imported name is the `.java` file whose package line and file name
  give that name; for a nested type or a static member, the name without
  its last parts.
- The two import codes are reported only when the config has the `java`
  language, every part is counted and no file is contested. A planned part
  has neither.
- `use-without-import` is not reported when the two parts have files in one
  package, or when this part has a `.*` import of a package that has files
  of the other part, or when they are an import pair through JS and TS
  files.

What `check` does not read or look at for evidence and `.java` files:

- Without a stamp, it does not read the line of an evidence: an evidence
  whose line has moved to other code is not found. With a stamp, it looks
  only whether the line has the stamp.
- It does not look whether a line that has the stamp still shows the use:
  the line may now be inside a comment, have a `return` before it, or use
  a name that now means something else. The same stamp only means the same
  text on the line.
- It does not see other code with the same text that came to the written
  line.
- After `evidence-stamp-differs`, writing the new stamp without reading the
  line makes the next `check` report nothing.
- `evidence-stamp-elsewhere` says that one line of the file has the stamp,
  not that this line is the one first written. An evidence on a common
  line (an empty line, a closing brace) is reported as
  `evidence-stamp-differs`.
- Spaces and tabs at both ends of a line and one CR at its end are not part
  of the text, also in languages where indentation changes the meaning. A
  file whose lines end with CR only is one line.
- A stamp has 8 characters, so two different lines can have the same stamp.
- When a file is renamed, its evidence gets `evidence-no-file`; `check`
  does not look for where it went and does not read the git history.
- It does not read the imports of `.kt` files.
- It does not look for a use between files of one package, where no import
  is written.
- It does not look for a type written with its full name and no import, or
  for a use that finds its target by name.
- It does not look at which types of a `.*` import are used.
- In `.java` files, it does not read a second import on one line, an
  import written over several lines, or `import module`.
- It does not look for a type declared under a name other than its file
  name.
- In `.java` files, it does not look whether a line that begins with
  `package` or `import` is inside a comment or a string: such a line is
  read as an import.
- It does not look for the file of a type whose full name two or more
  files have.
- It does not look whether the file of an evidence uses the target of the
  use: only whether the file is there, how many lines it has and, with a
  stamp, whether the line has the stamp.
- It does not read `about` texts.

## JS and TS imports

- The imports are read in JS and TS files that one part owns: files ending
  in `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts` or `.tsx` (`.d.ts` included).
  `import-without-use` and `import-needs-check` for them are reported only
  when the config has the `js` language, every part is counted and no file
  is contested.
- `check` reads each file once with comments, the text of strings and
  templates, and regular expression literals blanked out, and finds the
  import paths in what is left: `import … from "x"`, `export … from "x"`
  (over several lines too), `import "x"`, `import("x")`, `require("x")`
  in `.js`, `.jsx`, `.mjs` and `.cjs` files, and `import x = require("x")`.
  A type-only import counts as a use.
- The same search on the file as written finds the import paths that show
  only when comments and strings are read too. When one of them reaches a
  file of another part, the line is `import-needs-check`. It can be an
  import that was blanked out by mistake, or one that is commented out.
- An import path that is `.` or `..`, or starts with `./` or `../`, is a
  path from the file's directory, and nothing else. An import path that
  starts with `/` is left. Other import paths go through the `paths` of the
  config, then its `baseUrl`; anything else is a package and is left. A
  `paths` key whose value is not a list is no key.
  When a `paths` key matches and none of its values gives a file, `baseUrl`
  is not tried.
- For each path the first regular file of these is taken: for `.js`, the
  same name with `.ts`, `.tsx`, `.d.ts` (for `.jsx`, `.tsx`, `.d.ts`); the
  path itself; the path with `.ts`, `.tsx`, `.d.ts`, `.js` or `.jsx` added;
  `index` with those endings in the directory of that path.
- The file found must be one that one part owns. A file outside the watch
  set, skipped, a test, an orphan, or a file such as `.css` or `.json`
  gives no import pair, and is not counted as not resolved.
- An import path that is `.` or `..`, starts with `./` or `../`, or
  matches a `paths` key, and gives no file is counted as not resolved: once for each file and
  import path. `snapshot` and `report` show the count; `check` prints no
  line for it.
- The config is the nearest `tsconfig.json` from the file's directory up to
  the repository root, or a `jsconfig.json` in a directory with no
  `tsconfig.json`. See [languages](languages.md).

What `check` does not read or look at in JS and TS files:

- It does not read imports written with a workspace package name, the
  `exports` and `imports` of `package.json` (`#` import paths), or the
  aliases in a bundler config (Vite, webpack and others).
- It does not read a config named in an `extends` that is a package name;
  such a config uses only its own values, with no line.
- It does not read the configs that `references` names.
- It does not read `moduleSuffixes` or files with a platform suffix.
- It does not read the imports of `.vue`, `.svelte` and `.astro` files.
  Another file's import of one of them still reaches it.
- It does not read `.mts` and `.cts` files, which the `js` rules do not
  count.
- It does not read an `import(…)` or `require(…)` whose first argument is
  not one string, or an `import("x")` type in a JSDoc comment of a JS file.
- It does not read the `types` or `main` of a directory's `package.json`:
  a directory is read through its `index` file only.
- It does not read `rootDirs`, `moduleResolution` or the special handling
  of an ending written in a `paths` value. In a Node16 or NodeNext ES
  module file, a relative import with no ending is read, where TypeScript
  stops with an error.
- It does not tell an import inside a block from one at the top of the
  file. In a module file, the imports inside `declare global { … }`,
  `declare module "…" { … }` and `namespace` blocks, relative import paths
  in `declare module` included, are read like the others; TypeScript makes
  no relation from them.
- It does not put anything in place of `${configDir}` in `paths` and
  `baseUrl` values, so an alias written with it gives no file.
- It does not tell a `/` after `)` that starts a regular expression from a
  division. When a template that holds text like an import comes later, the
  import path is found in both readings and makes an import pair with no
  `import-needs-check` line.
- It does not tell text like an import inside JSX text
  (`<p>import x from './b'</p>`) from code: it makes an import pair.
- It does not tell a `require` function defined in the file from the
  built-in one: its calls in JS files make import pairs.
- It does not read an import name with letters outside ASCII
  (`import { x as café }`) or a string import name
  (`import { "a-b" as x }`): such an import is missed.
- It does not undo escapes in an import path, and an import path that
  holds the other quote mark is cut there: such an import is missed or
  reaches another file.

## Order

The lines follow the order of the plan file format, not the order of keys
in the file: `format`, `name`, `about`, `parts`, `externals`, `scenarios`,
`tasks`;
inside an object, its fields in the order of [plan file](plan-file.md), then
`note`, then unknown keys by name. Array elements go by index. A finding on
an item (such as `externals[3]`) comes before those on its fields, and a
finding on an array (such as `scenarios[0].steps`) before those on its
elements. Findings at the same place go by code name. The config findings
(`tsconfig-not-read`, `tsconfig-references-not-followed`) come before all
others, by code name and then by the config's path.

The findings in the progress file come after all those in the plan file, in
the same way: `format`, `source`, `stages`, `questions`; in a stage `id`,
`name`, `task`, `start`, `end`, `items`; in an item `id`, `name`, `status`,
`after`, `waits`; in a question `id`, `text`, `who`, `by`, `blocks`.

## Broken items do not cause more findings

Only the checks that depend on a broken field are skipped:

- An item with a well-formed `id` keeps that id even when other fields are
  broken, so references to it still resolve.
- Inside an item with a `repeated-id`, only `bad-shape` is reported (so no
  `planned-has-files` either). That
  item is left out of counting. While any `repeated-id` exists,
  `unused-external` is not reported, and steps at a repeated part's id are
  not checked for gaps.
- A task with a `repeated-id` is left out of the task lists of the page,
  `summary` and `snapshot`. A task whose `status` is broken gets no
  `task-done-missing` or `task-todo-has-files`; a task whose `makes` is not
  an array gets none of the three task findings.
- A part whose `paths` is missing or broken, or that has no well-formed id,
  is left out of counting and gets no `empty-part`, `start-elsewhere` or
  `planned-has-files`.
- A part whose `uses` is not an array gets no use checks, and steps at that
  part are not checked for gaps. A use that is not an object, or has a
  missing or malformed `to`, gets no use checks; the `evidence` of a use
  that is an object is still checked. A `to` that is an
  `unknown-target` is still checked for `repeated-use`.
- A scenario whose `steps` is not an array gets no `short-scenario` or
  `gap-in-scenario`. A pair of steps where either `at` is broken or unknown
  is not checked for a gap.
- `unused-external` is not reported while any `uses` or `steps` is not an
  array, or any use or step is broken. Errors in `why`, `does`,
  `evidence` or `note`, and unknown keys, do not count as broken here.
- While the progress file has an error, no status is counted from it: each
  task has the `status` written in the plan file, or none. A `status` that is
  not there is then not reported, and there is no `task-status-differs`.
- A stage, item or question with a `progress-repeated-id` cannot be named, and
  the ids that it names itself are not looked up. The items in such a stage
  are checked like any others.
- `task` is not looked up when the plan file is not a JSON object or its
  `tasks` is not an array. The ids in `after` and `blocks` are not looked up
  when `stages`, or the `items` of a stage, is missing or not an array.

## Incomplete counting

When any part is left out of counting, `check` does not list orphans (they
would be wrong); it prints one line saying that counting is incomplete
instead. Contested and unwatched files are still listed.

## A plan file or progress file that is not JSON

A plan file that cannot be read as JSON gives one error line and exit code 2,
with no counts. A plan file whose top level is not an object gives one
`bad-shape` at `plan`; no part is counted, so every watched file is an
orphan.

It is the same for a progress file that cannot be read as JSON. Without a
plan file the progress file is not read.
