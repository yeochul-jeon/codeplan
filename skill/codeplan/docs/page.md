# Page

The page is one HTML file, by default `docs/codeplan/codeplan.html`. Open it
in a browser straight from disk (`file://`); it loads nothing from the
network: no outside fonts, scripts or styles.

`update` writes the whole file, and the file is never edited by hand. The
page's first line is `<!doctype html><!-- codeplan page -->`; a file at the
page place that does not start with it is not a codeplan page, and `update`
and `check` refuse to touch it.

## What it draws

The page is a map with a list beside it. In a window narrower than 1366
pixels the list is under the map.

- Over the map: the names of the tasks that are `doing`, in large letters,
  and from two tasks on their number, as in `2 tasks doing`.
  When there is no such task, the name of the plan and its `goal` are there,
  or the first sentence of its `about` when it has no goal. Otherwise these
  are at the top of the list, or under the names of the tasks in a narrow
  window. The line below has the number of tasks with each status and of
  parts in each state.
- On the map: an area for each `zone`, with its name and line count, and in
  it a box for each part. The zones with the most lines come first.
- Under the map: the total line and file counts (in a plan without tasks
  they are over the map), the number of orphan and of unwatched files when
  there are any, and the numbers of the open tasks with no place on the map.
- In the list: the tasks, the scenarios, and the whole `about` of the plan
  when it is longer than its first sentence. In a plan with a goal the whole
  `about` is always there, unless it is empty. The links of the plan are at
  the end, under `Links`. What you choose is shown in the list too, in the
  info pane.

A box has the name of the part, or the id when the name is empty, and its
line and file counts; a narrow box has the line count alone. Where there is
room it also has sentences from `about` and the names of the parts that use
it and that it uses. When all parts of a zone, three or more, have names
that start with the same words, a box can show those words on a small line
above the rest of the name. A planned part has a dashed border and the word
`planned` in place of the counts where there is room. A name that does not
fit ends in `…`; the info pane has all of it. Text from the plan file is
always shown as text, never as HTML.

A link shows its name and after it the host it goes to. When the name is
empty, the address is there in place of both. A click opens the address in a
new tab and leaves the page as it is. Before the click the page asks for
nothing at that address.

An external has no box. Its name is shown where a part uses it, where a step
of a scenario is at it, and where a text names it. An external that none of
them names is not on the page.

In a plan without tasks there are no states and no numbers. The areas of the
zones have four colours, in turn, and the list has the zones and every step
of every scenario.

## The help

The button `?` opens a help that says what the numbers, the boxes and the
rings on this page mean, with the same shapes as on the page. It says only
what the page has: without tasks, for example, nothing about tasks. The
button is beside the theme button, or after `Board` when there is a progress
file. Then the help has a part for each view, and the one of the view you see
is first and open.

In a wide window the help lies over the list beside the map, and on the board
over its right side. In a narrow one it is at the foot of the window, in
place of the info pane. The page can be used while it is open. Click `Close`
or press Esc to close it. The button closes it too, where the help does not
lie over it. On the board of a wide window it closes too when the keyboard
goes to a button that is under it.

The button `한국어` or `English` beside `Close` changes the language of the
help. The first time it is Korean in a browser that is set to Korean, and
English in any other; after that the browser keeps what you picked. Only the
help is in Korean: the words on the page, such as `now` or `Late`, stay in
English, and the Korean help says what they mean.

## The board

When there is a [progress file](progress-file.md), the page has two views,
and the buttons `Map` and `Board` at the top change between them. Beside the
buttons, the map view also has the numbers of items that are `doing`,
`blocked` and `done`, and the planned end, with `or later` when some of the
work has [no date yet](progress-file.md#dates). Without a progress file these
two buttons are not there and the page is the map.

The board has, from the top:

- the goal of the plan when it has one, in a wide window beside the name;
- the numbers of items by status and the number of questions. A number with
  a list on the board goes to it. When a list starts below the window, its
  first entries are beside the number;
- a row for each stage: the number and the parts of its task, a cell for
  each item (a bar with numbers when there are too many), how many are done,
  and with dates a bar in a scale of months, with a striped end when the
  stage can end later;
- `Now`: the items that are doing, blocked, waiting, or can start. Click one
  to go to its stage;
- `To decide`: the questions;
- `Links`: the links of the plan, when it has some.

Click a row to open its items, and again to close them. For a stage of a
task this is choosing the task, on the map too. The links of the task are
then under the items, in the first of its stages. What is chosen stays when
the view changes.

On the map, a black mark with a white bar is on each task that is `stuck`: on
its boxes and at its number. The line of the states then has the mark with
the word. The pane of the task says which items hold it up, and the panes of
tasks and parts list their stages. What stuck, `Blocked` and `Waiting` mean is
in [Progress file](progress-file.md#what-the-board-says).

## Hiding the list

On the map of a wide window the button `Hide list`, after the theme button,
hides the list. The map then has the whole width of the window, and the page
places the boxes again for that width. `Show list` shows the list again, and
the boxes go back to where they were. In a plan without tasks `Hide list` is
at the right end of the line with the counts. A narrow window and the board
do not have the button.

While the list is hidden, a line over the map has the buttons and, when a
task is `doing`, the name of the plan and its goal or first sentence. The
info pane lies over the map at the bottom right, and the map can be scrolled
until no box is under it. The help lies over the map at the right, and closes
when the keyboard goes to a button that is all under it.

The rows of the tasks, the scenarios, `About` and the links of the plan are
in the list alone, so show the list to use them. A scenario that is open can
still be stepped through.

## Where the boxes are

The page places the boxes when it opens and again when the window changes
size. In a window narrower than 1366 pixels only a change of its width does
that. A part with more lines has a larger box, but only roughly: a small
part gets more room than its lines alone would give it, and a part with many
open tasks gets room for their numbers. Compare the line counts, not the
boxes.

The places come from the parts with their zones, names and line counts, from
which parts are planned, from the number of tasks, in all and on each part,
and from the window. In a plan without tasks the name of the plan and its
goal, or the first sentence of its `about`, count too in a wide window: when
they take more lines, the map can get less height. The status and the name
of a task move no box, and neither do `uses`, externals, scenarios and links.
The widths of the letters count too, so two computers with different fonts
can show the boxes in slightly different places.

## Tasks

The tasks on a part are those that name it in `parts` and those with a path
in `makes` that the part owns, or would own when the file is made. A box
shows the state of its part:

| State | When | The box |
|---|---|---|
| `now` | a task on it is `doing` | filled with the colour of the task |
| `next` | none is `doing` and one is `todo` | a pale colour with a thick border |
| `done` | all tasks on it are `done` | grey, with a check mark |
| `outside` | no task is on it | a thin border |

A part with two or more open tasks (`doing` or `todo`) has a cell for each
of them. A task that is `done` is not shown on a box with an open task; the
info pane of the part has it.

Each open task has a number: first the `doing` tasks, then the `todo` tasks,
each in plan file order. When the status of a task changes, the numbers of
other tasks can change with it. In a commit, a review or a chat, write the
name of the task, not its number.

A task also has one of four colours. It comes from the order of the tasks in
the plan file and from the parts they are on, so a change of status leaves
it as it is. It can change when a task before it is added, removed or moved,
or gets other parts. There are only four colours, so tasks can share one; the
number tells them apart. A task never has the colour of the three nearest
tasks before it in the plan file that share a part with it. A task with no
place on the map is grey.

When there are more `doing` tasks than fit over the map, the others come
first in the list. Then come the `todo` tasks, and then the `done` tasks in
a list that starts closed.

## Choosing

Click a box, a task or a scenario to choose it. The boxes it has to do with
keep their colour, the others lose it, and the info pane opens. One thing is
chosen at a time. Click it again, click `Close` or press Esc to end the
choice. While the help is open, Esc closes the help and the choice stays;
the next Esc ends it.

- A part: the pane has its counts, its state, its `about`, what it uses,
  what uses it, its tasks and its links. On the map, a solid ring is around
  each part it uses and a dashed one around each part that uses it. Where
  both are true the ring is solid. The headings of the two lists say which ring is
  theirs, when the map has one. A use of itself is left out, and a repeated use is
  shown once.
- A task: the pane has its status, `<n> of <m> files` for the paths in
  `makes`, the files that are not there yet, its parts and its links.
- A scenario: see the next section.

The names of parts and tasks in the pane are buttons that choose them. The
lists of what a part uses, of what uses it and of the files that are not
there start closed when they have seven entries or more. In a narrow window
the pane is at the foot of the window.

While nothing is chosen, the pointer on a box marks the rows of its open
tasks, and the pointer on a task marks its boxes. The keyboard does the same:
Tab goes from button to button and Enter chooses.

## Stepping through a scenario

Choosing a scenario opens its first step. The boxes of all its steps keep
their colour and have the numbers of the steps, and a ring is around the box
of the present step. The pane has the text of the step, `<k>/<n> <place
name>: <does>`, where each `{id}` in `does` is replaced by that part's or
external's name, and a list of the steps that you can click. A step at an
external has no ring; the pane says that it is outside the repository.

`Previous` and `Next` go to the step before and after; they cannot be used
at the first and last step. The Left and Right arrow keys do the same. Keys
pressed with Alt, Ctrl or Meta are left to the browser. A scenario with no
steps opens with a line saying so. Nothing moves on its own; when the box of
a step is not all in view, the page scrolls to it at once.

## The address

The address says what is chosen, so a link can open it:

| Fragment | Opens |
|---|---|
| `#part=<id>` | the part |
| `#task=<id>` | the task |
| `#scenario=<id>&step=<k>` | step k of the scenario; the first step is 1 |
| `#scenario=<id>` | the first step |
| `#stage=<id>` | with a progress file: a stage without a task |
| `view=board` | with a progress file: the board, alone (`#view=board`) or after one of the others (`#task=<id>&view=board`) |

A `step` that is not a whole number from 1 to the number of steps opens the
first step. The page looks for the keys `scenario`, `task`, `part` and
`stage` in this order and reads only the first one that is there. An unknown id or key
opens nothing. When the address of an open page changes, an unknown id or
key changes nothing, and an address without a fragment ends the choice.
Choosing changes the address and adds nothing to the browser history.

## Themes

A theme button beside the plan's name switches between `auto`, `light` and
`dark`. `auto` follows the system setting. The choice is kept in the
browser's local storage under `codeplan-theme`, so it is per browser, not
in the page file. If the storage cannot be used, the page opens in `auto`
and the button still works for that visit. The language of the help is kept
in the same way, under `codeplan-help-language`, and that the list is hidden
under `codeplan-list`. Nothing else is kept: what is chosen is in the address
alone.

Every colour on the page is one of these tokens:

| Token | Used for |
|---|---|
| `--cp-page` | page background, the groups of `Now` |
| `--cp-panel` | zone areas, the line over the map, the list, the pane, the help, the areas and items of the board, boxes of parts outside the plan |
| `--cp-ink` | text, rings, the focus, the name of a part with several tasks one of which is `doing` |
| `--cp-dim` | dim text, check marks, the dashed border of planned parts |
| `--cp-line` | borders of boxes outside the plan and of buttons, lines in the list, boxes without their colour |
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

These are defined too, and the page does not use them. The file that
`history` writes has them all and uses some:

| Token | Used for |
|---|---|
| `--cp-bg` | the history file |
| `--cp-text` | the history file |
| `--cp-text-dim` | the history file |
| `--cp-part-fill` | the history file |
| `--cp-part-line` | the history file |
| `--cp-ext-fill` | nothing now |
| `--cp-ext-line` | nothing now |
| `--cp-zone-fill` | nothing now |
| `--cp-zone-line` | nothing now |
| `--cp-zone-title` | nothing now |
| `--cp-part-side` | nothing now |
| `--cp-edge` | nothing now |
| `--cp-connector` | nothing now |
| `--cp-active` | the history file |
| `--cp-control-fill` | the history file |
| `--cp-control-line` | the history file |
| `--cp-control-text` | the history file |

In both themes, text has a contrast of at least 4.5:1 with its background,
and lines that carry a meaning, such as borders, rings and check marks, at
least 3:1. The thin lines between the entries of a list have less. A state
is never told by colour alone: the fill, the border, the check mark and the
number say it too.

## When the page is out of date

`check` compares the page byte for byte with what `update` would write now,
and reports it as out of date when they differ or when the page is missing.
That happens when the plan file or the code changed, and also when a new
`codeplan.mjs` draws pages differently: run `update` again. The page holds
no time, absolute path, host name or repository directory name, so the same
input gives the same bytes on any machine. That is why the page is
committed and checked in CI.
