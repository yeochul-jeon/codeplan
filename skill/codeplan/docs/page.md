# Page

The page is one HTML file, by default `docs/codeplan/codeplan.html`. Open it
in a browser straight from disk (`file://`); it loads nothing from the
network: no outside fonts, scripts or styles.

`update` writes the whole file, and the file is never edited by hand. The
page's first line is `<!doctype html><!-- codeplan page -->`; a file at the
page place that does not start with it is not a codeplan page, and `update`
and `check` refuse to touch it.

## What it draws

The page is a map with a list beside it; in a window narrower than 1366
pixels the list is under the map.

- One box for each part, on the map. It has the name (or the id when the
  name is empty), the line count and the file count, and, where there is
  room, sentences from `about` and the names of the parts that use it and
  that it uses. A planned part has a dashed border and the word `planned`
  in place of the counts. A name with no place to break that does not fit
  ends in `…`; the pane described below shows it in full.
- An area for each `zone`, with its name and line count, around the boxes
  of the zone's parts. The zones with the most lines come first.
- Over the map: the tasks that are `doing`, or the plan's name when there
  are none, and a line with the number of tasks and of parts in each state.
- Under the map: the total line and file counts, the number of orphans and
  of unwatched files when there are any, and the open tasks that no part
  has a place for.

The page places the boxes when it opens, to fit the window. A part with
more lines has a larger box, but the size follows the lines only roughly:
the count says how many there are. Where the boxes are comes from the
parts, their zones, names and counts, the number of tasks on each part, and
the window. The status and the name of a task move nothing, and neither do
`uses`, externals and scenarios. Another font can move the boxes a little,
so two computers may show the map a little differently. Text from the plan
file is always shown as text, never as HTML.

## Tasks

A box shows what the tasks on its part are doing. The tasks on a part are
those that name it in `parts` and those with a file in `makes` that the
part owns, or would own when the file is made.

| State | The box |
|---|---|
| `now`: a task on it is `doing` | filled with the colour of the task |
| `next`: none is `doing`, one is `todo` | a pale colour with a thick border |
| `done`: all are `done` | grey, with a check mark |
| `outside`: no task is on it | a thin border |

Each task that is not done has a number: the `doing` tasks first, then the
`todo` tasks, in plan file order. The number changes when another task
starts or ends, so use the name of a task when you write or talk about it.
The colour of a task comes from its place in the plan file and from its
parts, not from its status. There are four colours, so two tasks can have
the same one; the number tells them apart. A part with two or more open
tasks has a cell for each of them. In a plan without tasks the boxes have no
state, and the areas of the zones have the four colours instead.

The names of the `doing` tasks are at the top of the page. The list has
those that found no room there, then the `todo` tasks, and then the `done`
tasks, in a list that starts closed.

## Choosing

A click on a box, a task or a scenario chooses it. A pane shows more about
it, and the boxes that it has nothing to do with lose their colour. A click
on the same thing again, Esc or `Close` ends the choice. One thing is
chosen at a time.

- A part: its counts, `about`, the parts and externals it uses, the parts
  that use it, and its tasks. On the map, what it uses has a solid ring and
  what uses it a dashed one. A use of itself is left out, and a repeated use
  is shown once.
- A task: its status, `<n> of <m> files` for the paths in `makes`, the
  files that are not there yet, and its parts.
- A scenario: see below.

## Walking through a scenario

Choosing a scenario opens its first step. The boxes of all its steps keep
their colour and have the numbers of the steps, and the box of the present
step has a ring. The pane has the text of the step, `<k>/<n> <place name>:
<does>`, where each `{id}` in `does` is replaced by that part's or
external's name, and a list of the steps that you can click. An external
has no box; the pane says that it is outside the repository.

`Previous` and `Next` move to the step before and after; they cannot be
used at the first and last step. The Left and Right arrow keys do the same.
Keys pressed with Alt, Ctrl or Meta are left to the browser. A scenario with
no steps opens with a line saying so. Nothing moves on its own; when the box
of a step is not all in view, the page scrolls to it at once.

## The address

The address carries what is chosen: `#scenario=<id>&step=<k>` (k starts at
1), `#task=<id>` or `#part=<id>`. Changing it later chooses anew. The page
reads the first of the keys `scenario`, `task` and `part` that is there and
no other. An unknown id or key is ignored. A `step` that is missing or not
a whole number from 1 to the number of steps opens step 1. Choosing
replaces the address fragment without adding to the browser history, and
ending the choice removes it.

## Themes

A theme button beside the plan's name switches between `auto`, `light` and
`dark`. `auto` follows the system setting. The choice is kept in the
browser's local storage under `codeplan-theme`, so it is per browser, not
in the page file. If the storage cannot be used, the page opens in `auto`
and the button still works for that visit.

Every colour on the page is one of these tokens:

| Token | Used for |
|---|---|
| `--cp-page` | page background |
| `--cp-panel` | zone areas, the list, the pane, boxes of parts outside the plan |
| `--cp-ink` | text, rings, the focus, the name of a part with several tasks one of which is `doing` |
| `--cp-dim` | dim text, check marks, the dashed border of planned parts |
| `--cp-line` | borders of boxes outside the plan and of buttons, boxes without their colour |
| `--cp-done` | boxes of done parts, rows that are chosen or marked |
| `--cp-on-task` | text and numbers on the colour of a task |
| `--cp-task-1` | first task colour |
| `--cp-task-2` | second task colour |
| `--cp-task-3` | third task colour |
| `--cp-task-4` | fourth task colour |
| `--cp-pale-1` | first colour of `next` boxes, and of zones and their marks in a plan without tasks |
| `--cp-pale-2` | second pale colour |
| `--cp-pale-3` | third pale colour |
| `--cp-pale-4` | fourth pale colour |
| `--cp-task-none` | numbers of tasks with no place on the map |
| `--cp-pale-none` | their background |

These are defined too, for the file that `history` writes, and the page
does not use them:

| Token | Used for |
|---|---|
| `--cp-bg` | the history file |
| `--cp-text` | the history file |
| `--cp-text-dim` | the history file |
| `--cp-part-fill` | the history file |
| `--cp-part-line` | the history file |
| `--cp-ext-fill` | the history file |
| `--cp-ext-line` | the history file |
| `--cp-zone-fill` | the history file |
| `--cp-zone-line` | the history file |
| `--cp-zone-title` | the history file |
| `--cp-part-side` | the history file |
| `--cp-edge` | the history file |
| `--cp-connector` | the history file |
| `--cp-active` | the history file |
| `--cp-control-fill` | the history file |
| `--cp-control-line` | the history file |
| `--cp-control-text` | the history file |

In both themes, text has a contrast of at least 4.5:1 with its background
and lines at least 3:1. A state is never told by colour alone: the fill, the
border, the check mark and the number say it too.

## When the page is out of date

`check` compares the page byte for byte with what `update` would write now,
and reports it as out of date when they differ or when the page is missing.
That happens when the plan file or the code changed, and also when a new
`codeplan.mjs` draws pages differently: run `update` again. The page holds
no time, absolute path, host name or repository directory name, so the same
input gives the same bytes on any machine. That is why the page is
committed and checked in CI.
