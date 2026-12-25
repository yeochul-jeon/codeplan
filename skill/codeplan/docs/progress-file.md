# Progress file

The progress file is `<home>/progress.json` (by default
`docs/codeplan/progress.json`), beside the plan file. It holds the stages of
the work, the items of each stage with their status, and the questions
somebody has to answer. With it the page has a second view, the board, and
the status of a task is counted from its items.

A repository needs it only when people want to follow work in smaller pieces
than tasks. Without the file, nothing changes: there is no board, and the
plan file gives the status of each task.

The tool reads the file and never changes it. Without a plan file it is not
read.

## The smallest file

The repository has a plan file and a page already (see the
[plan file reference](plan-file.md)). Write this to
`docs/codeplan/progress.json`:

```json
{
  "format": 1,
  "stages": [
    {
      "id": "valves",
      "name": "New valves",
      "items": [
        { "id": "valves-1", "name": "Order the valves", "status": "done" },
        { "id": "valves-2", "name": "Fit the valves", "status": "doing" }
      ]
    }
  ]
}
```

Then write the page, and open it in a browser:

```sh
node docs/codeplan/codeplan.mjs update
node docs/codeplan/codeplan.mjs check
```

The buttons `Map` and `Board` at the top of the page change the view, and
`?` opens a help that says what is on it. The
board has the stage `New valves` with `1 of 2`. `check` looks at the files and
prints nothing of what is on the board; open the page to see it.

Run `update` after every change to the file, and commit both files.

## Linking stages to tasks

A stage with a `task` belongs to that task of the plan file. Its row on the
board has the number of the task, and choosing one chooses the other. Here
is a task in `plan.json`, without a `status`:

```json
{
  "tasks": [
    { "id": "rota", "name": "Watering rota", "parts": ["water"] }
  ]
}
```

And a progress file with a stage of that task:

```json
{
  "format": 1,
  "stages": [
    {
      "id": "s3", "name": "Watering rota", "task": "rota",
      "start": "2026-11-02", "end": "2026-11-20",
      "items": [
        { "id": "s3-1", "name": "Read the old rota", "status": "done" },
        { "id": "s3-2", "name": "Write the new rota", "status": "doing", "after": ["s3-1"] },
        { "id": "s3-3", "name": "Ask the growers", "status": "blocked", "waits": "Reply from the growers" },
        { "id": "s3-4", "name": "Print the rota", "status": "todo", "after": ["s3-2"] },
        { "id": "s3-5", "name": "Take the old rota down", "status": "todo" }
      ]
    }
  ],
  "questions": [
    { "id": "q1", "text": "Keep the old rota for a week?", "who": "Head grower", "by": "2026-11-12", "blocks": ["s3-5"] }
  ]
}
```

One task can have several stages. A stage without a `task` is on the board
only.

## Keys

### Top level

| Key | Required | What to write |
|---|---|---|
| `format` | yes | The number `1`. |
| `source` | no | What this file was made from, for example `tools/work.csv`. The board shows it at the foot. Leave it out of a file that people write by hand. |
| `stages` | yes | The stages, in the order the board shows them. May be empty. |
| `questions` | no | What somebody has to decide. |
| `note` | no | A note for people. |

### Stage

| Key | Required | What to write |
|---|---|---|
| `id` | yes | A unique id. |
| `name` | yes | What the stage is. May be empty; the board then shows the id. |
| `task` | no | The id of a task of the plan file. |
| `start` | no | The first day. A stage has both `start` and `end`, or neither. |
| `end` | no | The last day. It can be the same day as `start`, and not before it. |
| `openEnd` | no | `true` when an item that is left in the stage has no date yet, so the stage can end after `end`. `false` is the same as leaving it out. |
| `items` | yes | The items, in order. Empty for a stage that is not divided yet. |
| `note` | no | A note for people. |

### Item

| Key | Required | What to write |
|---|---|---|
| `id` | yes | A unique id. |
| `name` | yes | What the work is. May be empty; the board then shows the id. |
| `status` | yes | `todo`, `doing`, `blocked` or `done`, in exactly these letters. Leave out work that will not be done. |
| `after` | no | The ids of the items that have to be done first, also from other stages. |
| `waits` | no | What a `todo` or `blocked` item waits for: a reply, a delivery, a person. |
| `note` | no | A note for people. |

### Question

| Key | Required | What to write |
|---|---|---|
| `id` | yes | A unique id. |
| `text` | yes | The question. May be empty; the board then shows the id. |
| `who` | no | Who decides. |
| `by` | no | The day by which it has to be decided. |
| `blocks` | no | The ids of the items that wait for the answer. |
| `note` | no | A note for people. |

When a question is answered, remove it. The items that waited for it can then
start, unless something else holds them up. When deciding was an item of its
own, set that item to `done` too.

- An id has the form of the ids of the plan file: lowercase ASCII letters,
  digits and hyphens, with no hyphen at the start or end. `s3-1` is an id,
  `S3.1` is not.
- Stages, items and questions share their ids: no two of them have the same.
  An id of the plan file can be used again.
- A date is a day of the calendar written as `YYYY-MM-DD`.
- An empty `source`, `waits` or `who`, or an empty list in `after`, `blocks`
  or `questions`, is the same as leaving the key out. `null` is an error.
- An unknown key is an error, except `note`. The tool does not use the text
  of a `note`, but the page file holds it.
- An item has no key for the person who does it. A `note` can say who, but the
  board does not show it.

`check` reports what is wrong; see [diagnostics](diagnostics.md).

## The status of a task

When the stages of a task have one item or more, the status of the task is
counted from all those items together:

| The items | Status of the task |
|---|---|
| all `done` | `done` |
| not all `done`, and at least one `done` or `doing` | `doing` |
| all `todo` or `blocked` | `todo` |

In the example `rota` is `doing`. The map, `summary`, `snapshot` and
`report` use the counted status.

A task with counted items needs no `status` in the plan file. Write the
status in one place: leave it out there. When it is there and differs, the
counted one is used and `check` says so (`task-status-differs`). A task with
no stage, or only empty ones, still needs its `status`.

Keep this order when you change over:

1. Copy the new `codeplan.mjs`. An older one reports a task without a
   `status` as an error.
2. Add the progress file, and take `status` out of the tasks it counts.
3. Run `update`, then `check`.

Before you remove the progress file, or the last item of a task, write the
`status` of its tasks in the plan file again.

## What the board says

Under the stages, `Now` has up to four groups. An item is in one of them at
most:

| Group | Items in it |
|---|---|
| `Doing` | `doing` |
| `Blocked` | `blocked` |
| `Waiting` | `todo`, with a `waits` or named in the `blocks` of a question |
| `Can start` | the other `todo` items whose `after` is all `done` |

A `todo` item that only has to come after another is in no group; its stage
has it. In the example `s3-2` is `Doing`, `s3-3` is `Blocked`, `s3-5` is
`Waiting` for the head grower, and `s3-4` is in none.

`To decide` has the questions, the earliest `by` first and those without one
last.

A task is `stuck` when something is left of it and nothing of that can go
on: each item that is not `done` is blocked, is waiting, or is `todo` and
comes after an item that is blocked, waiting or held up in the same way. The
task then has a black mark with a white bar at its number and on its boxes
on the map, and its info pane says which items hold it up. The task in the
example is not stuck, because `s3-2` is `doing`.

The three words are not the same: `Blocked` is a status people write on an
item, `Waiting` is an item that is not begun and waits for a reply or an
answer, and `stuck` is a whole task.

## Dates

When a stage has dates, the board has a bar for each stage with dates, and a
line for today while one of them is not finished. Today is the day in the
browser when the page is opened; it is not in the file.

| Mark | When |
|---|---|
| `Late` | the `end` of a stage that is not finished is before today |
| `Late start` | no item of the stage is `doing` or `done`, its `start` is before today, and it is not `Late` |
| `Overdue` | the `by` of a question is before today |

On the day itself there is no mark. `Planned end` is the latest `end` of the
stages that are not finished. It is a date somebody wrote, not a forecast.

Set `"openEnd": true` on a stage when some of the work that is left in it has
no known date, and take it out when all of it has one. The board then has
`or later` after the dates of the stage, and stripes at the end of its bar.
On a stage that is finished or has no dates it changes nothing.

`Planned end` has `or later` too while a stage that is not finished has
`openEnd` or no dates. Do not tell others that day as the day the work is
done. The board does not work this out from items that are blocked or
waiting, and the marks above stay as they are.

## When the work is written down somewhere else

When the work is in another file or program already, make the progress file
from that with a script of your own, and write the page in the same line:

```sh
node tools/progress.mjs > docs/codeplan/progress.json && node docs/codeplan/codeplan.mjs update
```

- Name the original in `source`, and change the original, never the progress
  file: the next run writes over it.
- When the ids there have capitals or dots, change them in the script, in
  `id`, `after` and `blocks` alike. In JavaScript:

  ```js
  const id = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  ```

  `S3.1` becomes `s3-1`. Two ids that become the same are reported as
  `progress-repeated-id`.
- When the original holds work back by a rule, such as an approval, and does
  not say so at each item, let the script write a `waits` for each of them.
  Without it they are in `Can start`.
- When the original has a date at each item, let the script set `openEnd` on
  the stages where an item that is not done has none.
- When the script fails, `update` does not run, and the progress file is cut
  short. Run the script again before you commit.

When the original is a text that no script can read, move the statuses to the
progress file, and leave in the text only where they are now. When both have
them and they differ, the tool does not notice.

## When a merge has a conflict

Two branches that change the progress file change the page too, so both files
can have a conflict. Correct `progress.json` first, and do not edit the page:
run `update`, which writes all of it again, and add both files. After a merge
without a conflict run `update` too; the page can differ from the merged
progress file.

## Writing the page before each commit

A pre-commit hook in your clone can write the page when the plan file or the
progress file is in the commit. Run this at the repository root:

```sh
cat > .git/hooks/pre-commit <<'EOF'
#!/bin/sh
git diff --cached --quiet -- docs/codeplan/plan.json docs/codeplan/progress.json && exit 0
node docs/codeplan/codeplan.mjs update && git add docs/codeplan/codeplan.html
EOF
chmod +x .git/hooks/pre-commit
```

- `update` reads the files on disk, not those in the commit. A change you
  have not added is in the page too, and the page then does not match the
  commit. Add all of your changes to the plan file, the progress file and
  the code, or none.
- Use `git add` and then `git commit`, not `git commit <path>`. With a path
  the commit gets the new page, but the old one stays staged, and the next
  commit puts it back.
- When `update` fails, git makes no commit. `git commit --no-verify` skips
  the hook.
- The file is in `.git`, so it is not committed and works in your clone
  only. The command writes over a pre-commit hook that is there already; add
  the two lines at the end of that one instead.

## Common mistakes

- The board shows the old state: `update` did not run after the change.
- `progress-shape`: a status such as `in progress` or `Done`, a date such as
  `2026-2-3`, a `start` without an `end`, or an id with capitals.
- `progress-repeated-id`: a stage and an item have the same id.
- `progress-unknown-id`: `after` or `blocks` names a stage or a question, or
  `task` names a part. `after` and `blocks` name items; `task` names a task.
- `bad-shape` at `tasks[0].status`: the task has no `status`, and no item
  counts for it. Write its `status`, or link a stage with items to it.
- The repository had a `progress.json` at that place for something else. It
  is read as the progress file, and `check` and `update` exit with 2 when it
  does not fit. Move it to another place.
