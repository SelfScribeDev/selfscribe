~~~ selfscribe
# Lesson: Run a team's work on a board you can drag.
# You learn: a data block drawn as a board, a limit on a column, a mark for tasks that are too big, lanes per person, a table of what is left with totals, a calendar of due dates.
# Try this: drag "Search inside a book" to doing, and the column's count turns red: 4/3.
# Try this: drag "Night mode for the reader" to done, and its line in the text says done.
# Try this: change the points of "Push reminder for unfinished books" from 5 to 8, and it gets the mark in every view.
# summary: Drag a card to another lane and one line of text changes. The board is a list any editor can read.
# category: plans
# tags: interactive, simple, work
# uses: board, calendar, table
#
# ---- "```data NAME as board by COLUMN": the lines as cards, in a column per value --------
# `use data` brings the Markdown rules plus data blocks and `view:` lines. The words after
# the block's name say how it is drawn: `limit doing 3`, `when … -> mark`, `plain`.
use data
set title Kanban board
set width full
set style sans

# ---- The colour of the page's chips, with its shade for dark pages ----------------------
palette
  ink   #3b5bdb  dark #91a7ff

# ---- "sprint a · b · c" under the title: the sprint's dates and goal, cut into chips ----
line   sprint _      -> div.kb-sprint     split "·" span.kb-chip  { display: flex; flex-wrap: wrap; gap: 0.45em; margin: -0.5em 0 1.6em }  as kb-sprint
class kb-chip  { font: 600 0.8em/1 var(--doc-font-ui); padding: 0.55em 0.9em; border-radius: 999px; background: color-mix(in srgb, var(--ink) 10%, transparent); color: var(--ink) }
class kb-chip:first-child  { background: var(--ink); color: var(--doc-bg, #fff) }
~~~
# Sprint 14 · Folio reading app

sprint 6–17 July 2026 · Goal: read without a signal · 6 people · 46 points

```data tasks as board by status limit doing 3 columns title, owner, points, tags when points >= 8 -> mark plain
title, status:choice(todo|doing|review|done), owner:choice(Priya|Tomás|Aiko|Femi|Lena|Mateo), points:number, due:date, tags:list
Offline reading list, doing, Priya, 5, 2026-07-14, sync
Highlights sync between devices, doing, Lena, 8, 2026-07-16, "sync, account"
Onboarding: pick three genres, doing, Mateo, 3, 2026-07-10, growth
Search inside a book, todo, Priya, 8, 2026-07-17, reader
Download chapters on Wi-Fi only, todo, Tomás, 3, 2026-07-15, "sync, settings"
Push reminder for unfinished books, todo, Mateo, 5, 2026-07-16, growth
App Store screenshots, todo, Lena, 1, 2026-07-17, launch
Night mode for the reader, review, Aiko, 3, 2026-07-09, design
Screen reader labels in the library, review, Femi, 3, 2026-07-10, access
Crash when a book has no cover, done, Femi, 2, 2026-07-07, bug
Font size slider, done, Aiko, 2, 2026-07-08, design
Sign in with a magic link, done, Tomás, 3, 2026-07-08, account
```

## Who is on what

The same cards in a lane for each person. Drag a card into someone else's lane to hand it
over.

view: tasks as board by status group owner columns title, points plain

## What is left

view: tasks as table columns title, owner, points, due sort due filter status != done sum points count

## Due this sprint

view: tasks as calendar by due columns title, owner

## How it's made

The board is one block of text under the title. Each card is a line, written as CSV:
`Offline reading list, doing, Priya, 5, 2026-07-14, sync`. The first line of the block names the
columns and gives each a type, so `status` can only be todo, doing, review or done, and `points`
adds up.

- `as board by status` draws a column for each status, and the colours follow the status in
  every view: done is green.
- `limit doing 3` keeps work in progress small. The count reads 3/3, and turns red at 4.
- `when points >= 8 -> mark` puts a mark on any card too big to finish in one sprint.
- `plain` leaves out the bar of buttons, so the board reads as part of the page.

Each `view:` line under it shows the same lines again. `group owner` adds a lane per person, and
`filter status != done sum points count` keeps what is left and adds it up.

## Try it yourself

1. Drag "Search inside a book" to doing. The count turns red, because doing now holds four
   cards.
2. Drag "Night mode for the reader" to done. Its line in the text now says done, and it leaves
   "What is left".
3. In "Who is on what", drag "App Store screenshots" into Aiko's lane. The line now names Aiko.
4. Add a line `Share a quote as an image, todo, Femi, 2, 2026-07-17, growth` to the block. A new
   card appears on the board and on the calendar.
5. Change `limit doing 3` to `limit doing 2`. Doing is over its limit straight away.

Next: *Product roadmap* puts work on a timeline; *Project plan* counts ticked boxes.
