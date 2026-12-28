# Plan file

The plan file is `<home>/plan.json` (by default `docs/codeplan/plan.json`).
People write its names, descriptions, goal, `uses`, scenarios, tasks and
links; the tool counts files and lines for each part from its `paths`.

```json
{
  "format": 1,
  "name": "shop",
  "about": "The web shop. {cart} sends orders to {pay}, which records them in {ledger}.",
  "goal": "Customers get their money back without a call to the shop.",
  "parts": [
    {
      "id": "cart",
      "name": "Cart",
      "zone": "store",
      "about": "Holds what a customer is about to buy.",
      "start": "src/cart/index.ts",
      "paths": ["src/cart/**"],
      "uses": [
        { "to": "pay", "why": "to charge the order", "evidence": ["src/cart/checkout.ts:12#2d711642"] }
      ]
    },
    {
      "id": "pay",
      "name": "Payments",
      "zone": "store",
      "about": "Charges cards and writes each charge to {ledger}.",
      "paths": ["src/pay/**"],
      "uses": [{ "to": "ledger" }],
      "links": [{ "name": "Card provider manual", "url": "https://provider.example/manual" }],
      "note": "Card details never reach this repository."
    }
  ],
  "externals": [
    { "id": "ledger", "name": "Ledger", "about": "The accounting service." }
  ],
  "scenarios": [
    {
      "id": "checkout",
      "name": "One order is paid",
      "steps": [
        { "at": "cart", "does": "Sends the basket total to {pay}." },
        { "at": "pay", "does": "Charges the card." },
        { "at": "ledger", "does": "Keeps the charge." }
      ]
    }
  ],
  "tasks": [
    {
      "id": "refunds",
      "name": "Refunds",
      "status": "doing",
      "parts": ["pay"],
      "makes": ["src/pay/refund.ts"],
      "links": [{ "name": "Refund rules", "url": "https://docs.example/refund-rules" }]
    },
    { "id": "basket-total", "name": "Basket total", "status": "done", "parts": ["cart"], "makes": ["src/cart/checkout.ts"] }
  ],
  "links": [
    { "name": "Release schedule", "url": "https://wiki.example/shop/schedule" }
  ]
}
```

## Fields

### Top level

| Field | Required | What to write |
|---|---|---|
| `format` | yes | The number `1`. |
| `name` | yes | The repository's name. May be empty. |
| `about` | yes | What this repository is. May be empty. |
| `goal` | no | What this plan is to achieve. Empty is the same as leaving it out. |
| `parts` | yes | The parts, as an array. May be empty. |
| `externals` | no | Things the code uses that are not in this repository (databases, outside APIs, other repositories). Missing means `[]`. |
| `scenarios` | no | Paths one request takes through parts and externals. Missing means `[]`. |
| `tasks` | no | Units of work, each with its status. Missing means `[]`. |
| `links` | no | Addresses outside the repository for the whole plan, each with a name (see below). Missing means `[]`. |
| `note` | no | A note for people. |

### Part

| Field | Required | What to write |
|---|---|---|
| `id` | yes | A unique id (see below). |
| `name` | yes | The name shown on the page. May be empty; the page then shows the id. |
| `zone` | no | A grouping name. Parts with the same `zone` are drawn in one frame. An empty `zone` is the same as none. |
| `about` | yes | What this part is and why it is separate. May be empty. |
| `start` | no | One file to start reading this part from, as a path from the repository root. It may be outside the watch set (a README, for instance). |
| `paths` | yes | One or more globs: the files this part owns. |
| `planned` | no | `true` for a part whose code is not written yet (see below). `false` is the same as leaving it out. |
| `uses` | no | The parts and externals this part uses. Missing means `[]`. |
| `links` | no | Addresses outside the repository for this part, each with a name (see below). Missing means `[]`. |
| `note` | no | A note for people. |

A planned part lets the plan come before the code. It needs `paths` like
any part, other parts may use it, and scenario steps may be at it. While its
`paths` match no file, `check` does not report `empty-part` for it, and its
`start` may name a file that does not exist yet. As soon as a file matches,
the file is counted in the part and `check` warns with `planned-has-files`:
remove `planned` in the change that adds the code. The tool never changes
`planned` itself, and `draft` does not write it.

### An element of `uses`

| Field | Required | What to write |
|---|---|---|
| `to` | yes | The id of a part or an external. |
| `why` | no | What it is used for. |
| `evidence` | no | An array of strings, each written as `file:line` or `file:line#stamp`: a path from the repository root, a colon, a line number of 1 or more, and optionally `#` and the [stamp](#stamps) of that line. `check` looks whether the file is there and has that many lines and, with a stamp, whether the line has the stamp, and says so in an info line when not (see [diagnostics](diagnostics.md)). Without a stamp it does not read the line. |
| `note` | no | A note for people. |

### An element of `links`

| Field | Required | What to write |
|---|---|---|
| `name` | yes | The name shown on the page. May be empty; the page then shows the address. |
| `url` | yes | The full address, beginning with `http://` or `https://`. |
| `note` | no | A note for people. |

### External

| Field | Required | What to write |
|---|---|---|
| `id` | yes | A unique id. |
| `name` | yes | The name shown on the page. May be empty. |
| `about` | yes | What it is. May be empty. |
| `note` | no | A note for people. |

### Scenario and step

| Field | Required | What to write |
|---|---|---|
| `id` | yes | A unique id (scenario). |
| `name` | yes | What the scenario follows, for example "One order is paid" (scenario). |
| `steps` | yes | The steps, in order (scenario). |
| `at` | yes | The id of the part or external where the step happens (step). |
| `does` | yes | What happens there (step). |
| `note` | no | A note for people (scenario or step). |

### Task

| Field | Required | What to write |
|---|---|---|
| `id` | yes | A unique id. |
| `name` | yes | What the work is. May be empty; the page then shows the id. |
| `status` | yes, but see below | `todo`, `doing` or `done`, in exactly these letters. |
| `parts` | no | The ids of the parts the task works on. Missing means `[]`. An id written twice counts once. |
| `makes` | no | The files the task is to make, as paths from the repository root. Missing means `[]`. A path written twice counts once. |
| `links` | no | Addresses outside the repository for this task, each with a name (see below). Missing means `[]`. |
| `note` | no | A note for people. |

A task is a unit of work that people write down with its status. One task
may name several parts. People set `status`; the tool never changes it, and
`draft` does not write tasks.

`status` can be left out only when a [progress file](progress-file.md) has
items for the task: the status is then counted from them. When it is there
too and differs, the counted one is used.

For each task the tool counts how many of the paths in `makes` are files in
the repository. A path is a file there when a regular file is at that place
and no directory on the way to it is a symbolic link; whether the file is in
the watch set does not matter. A path in `makes` is one file, not a glob. A
task that only changes files that are already there leaves `makes` out and
has only its `status`.

`check` gives an info finding when the count and the status do not go
together: a `done` task with a file that is not there
(`task-done-missing`), a `todo` task with a file that is there
(`task-todo-has-files`), and a path that no part would own once the file is
made (`task-path-unowned`). A `doing` task gets no finding about its count.
An info finding does not change an exit code.

Tasks change nothing else: not the watch set, not which part owns a file,
not the counts of a part. On the page, how many tasks there are and which
parts they are on can move the boxes; their status and names do not.

## Goal

`about` says what the repository is. `goal` says what the work in this plan
is to achieve. When the plan changes, change `goal` and leave `about` as it
is. A goal that is empty or has only spaces is the same as none. Where the
page shows it is in [page](page.md#what-it-draws).

## Links

`links` can be on the top level, on a part and on a task, for what is outside
the repository: a schedule, a manual, an order. The page shows them in the
written order. A link that is there twice is shown twice.

- `name` and `url` are both required. When `name` is empty, the page shows
  the address.
- `url` begins with `http://` or `https://` and has a host after it.
- `url` has no `@` before the path: `https://shop.example@wiki.example` goes
  to `wiki.example`.
- `url` has no space, no backslash and no hidden character, such as a tab, a
  line break or a zero-width space.

`wiki.example/schedule`, `../schedule.md` and `https://buyer@wiki.example`
are errors. A file in the repository cannot be a link. `check` does not look
whether an address answers, and no command opens one.

The names and addresses of links are in the page as they are written, so when
you share the page outside, the addresses of your inside pages go with it.

## Older versions of codeplan.mjs

A `codeplan.mjs` from before `goal` and `links` does not know these keys. It
reports each of them as an error and exits with 2. Copy the new
`codeplan.mjs` first, and then write them.

## Rules

- An id is not empty, uses only lowercase ASCII letters, digits and
  hyphens, and does not start or end with a hyphen. This applies to the ids
  of parts, externals, scenarios and tasks, to `to` and `at`, and to the
  ids in a task's `parts`.
- Ids are unique across parts, externals, scenarios and tasks together.
- A task's `parts` names parts only. A task id is not a target: `to`, `at`
  and `{id}` in a text cannot name a task.
- `paths` must hold at least one glob; each must be a non-empty string.
- `start` and each path in `makes` follow the path form in
  [config](config.md#path-values). A file name with a backslash cannot be
  written as a `start`.
- Text fields (`name`, `about`, `goal`, `why`, `does`, `zone`) may be empty.
  The `name` of a link may be empty too; its `url` may not.
- An unknown key is an error, except `note`, which any object may have. The
  tool keeps `note` but does not read it.
- There are no fields for position, size, shape or colour. The page works
  them out from the counts, the structure and the tasks.

## Stamps

An evidence can end with `#` and the stamp of its line, as in
`src/cart/checkout.ts:12#2d711642`. The stamp is written by people (or an
agent) and is compared by the tool with the stamp the line has now. The
`stamps` command (see [commands](commands.md#stamps)) gives the stamp of
each evidence line; read the line before you write its stamp.

The stamp of a line is made from the bytes of the file, not from decoded
text:

1. The file is split at LF bytes (`0a`). Lines are numbered from 1. Nothing
   after a last LF is a line, so the lines are the ones `check` counts: an
   empty file has no line, and a file of one LF byte has one empty line.
2. One CR byte (`0d`) at the end of the line is taken off, also on a last
   line without LF.
3. Then every space (`20`) and tab (`09`) at the start and at the end is
   taken off. No other byte is: a full-width space, a no-break space, a BOM
   and NUL are text. Step 2 comes before step 3: the text of the bytes
   `78 0d 20 0a` is `78 0d`.
4. The stamp is the first 8 characters of the SHA-256 of the bytes left,
   written in lowercase hex.

The stamp of an empty line is `e3b0c442`. Bytes that are not UTF-8 are not
changed, so `ff` and `ef bf bd` give different stamps. Any other tool that
follows the four steps gives the same stamp, for example
`printf '%s' 'text of the line' | shasum -a 256 | cut -c1-8`.

A stamp is 8 lowercase hex characters. Any other form after `#` (capital
letters, 7 or 9 characters, a second `#`) makes the string
`evidence-not-read`. The plan file `format` stays 1, and `evidence` stays an
array of strings.

## References in text

In `about` (top level, part, external), `goal`, `why` and `does`, `{id}`
names a part or external. The page shows the name in its place.
Only `{` + an id + `}` is a reference; other braces are plain text. Braces in
`name`, `zone`, `note` and the `url` of a link are never references.

## When a key appears twice

When an object has the same key twice, the last value is used, at the place
where the key first appears.

The checks that run on this file are listed in [diagnostics](diagnostics.md).
