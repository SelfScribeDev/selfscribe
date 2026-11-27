~~~ selfscribe
use markdown
use data
~~~
# How this app is made

> **How this screen works.** It is the lesson: the steps that build this app, each with the lines that do it. Every screen is an ordinary document of the folder. To change one, press the pencil at the top right, edit it, and choose **View › Open this folder as an app** to come back.

## 1. Say what the screens are

A file called `app.self` at the top of the folder makes it an app:

```
~~~ selfscribe
set app Plant care app
set screen Today = today.self | home
set screen Plants = plants.self | list
set screen Add = add.self | plus
set screen History = history.self | calendar
set screen How it's made = setup.self | book
set accent #3f7d4e
~~~
```

Each `set screen` line is a tab of the bar: its label, the document it shows, and an icon
word after the `|`. The words are home, check, list, book, chart, calendar, settings, bell,
clock, heart, star, user, cart, map, note, search and plus; one emoji works too. An app has
up to five tabs. `set accent` colours the buttons and the tab you are on.

## 2. Keep the plants in a data file

`data/plants.csv` holds one line per plant. Its first line names the columns and says what
each holds:

```
name:text required unique,room:choice(Living room|Kitchen|Bedroom|Bathroom|Hallway|Office),light:choice(bright|medium|low),water every:number default 7,last watered:date default today,notes,next due:date = "last watered" + "water every"
```

`next due` is a calculated column: the date last watered plus the days between waterings.
A name with a space is written in double quotes inside a sum. The file has no cell for it,
and every view shows it.

## 3. Show the file on the screens

A `view:` line shows the file in a document, and an edit in the view is written back into
the file:

```
view: data/plants.csv as table filter "next due" <= today sort "next due" columns name, room, "next due" when "next due" < today -> red button Watered runs watered plain
view: data/plants.csv as board by room
view: data/plants.csv as form plain title "A new plant"
view: data/log.csv as calendar by day
view: data/log.csv as chart bar by day week count plain
```

`filter` keeps the plants due today or earlier, `when … -> red` marks the late ones, and
`plain` draws a view as part of the page, with no bar of buttons around it. `button` is the
next step.

## 4. Put a button in each row

An action is a file in `actions/`. This is `actions/watered.self`:

```
~~~ selfscribe
set step set-cell data/plants.csv name = {name} | last watered = {today}
set step add-row data/log.csv {today} | {name}
set step notify Watered {name}. Next time is on the Plants screen.
~~~
```

The table on the Today screen ends with `button Watered runs watered`. That puts a
**Watered** button in each of its rows, and pressing one runs `watered` for that row's plant.
The action gets the row's record: each cell is under its column's name, so `{name}` is the
plant and `{room}` its room. A column whose name has a space is written with `-`, as in
`{last-watered}`.

The first time a button runs an action in a folder, the app shows what it will change and
asks you to allow it.

## 5. Be told each morning

An automation is a file in `automations/` that says when to run an action. This is
`automations/morning.self`:

```
~~~ selfscribe
set when daily at 08:00
set do morning
~~~
```

`actions/morning.self` has a `notify` step that says which screen to look at, and an `open`
step that shows it.

**An automation is off until you switch it on in Settings › Automations.** It runs while
the folder is open: at eight, or when you open the folder after eight.

## 6. Count down to a date

The Today screen writes the next feed day as `((2026-12-01 feed day))`, with the `until`
rule in its rules block. It reads how many days are left, and counts down as they go by.
Turn on **Settings › Editing › Reminders**, and a countdown in a document of the folder
sends a notification when it reaches its day, at nine that morning, while the app is open.

## 7. Open it as an app, and get back

- **View › Open this folder as an app** shows the screens with the bar at the bottom.
- The pencil at the top right goes back to the editor, on the screen you were looking at.
- A folder you used as an app opens as one the next time, in this browser or on this computer.

## Where this folder is kept

Opened from the examples, the folder is kept in memory. The buttons, the views and the
automation work there, and what you change stays until you close the folder or the app.

To keep it, press the pencil, then **Save to a folder…** in the Files panel. Open that folder
the next time, and the app opens with your plants in it.

## Try it yourself

1. Add a screen. Copy `history.self` to `rooms.self`, change its view to `view: data/plants.csv as cards group room`, and add `set screen Rooms = rooms.self | map` to `app.self`. A new tab appears in the bar.
2. Change the accent. In `app.self`, change `#3f7d4e` to `#8a5a2b`. The buttons and the tab you are on turn brown.
3. Add a plant on the Add screen: Rubber plant, Living room, bright, every 10 days. It shows on the Plants board, and on the Today screen with its own **Watered** button when it is due.
4. Change the morning time. In `automations/morning.self`, change `08:00` to `07:15`, then switch it on in Settings › Automations.

Next: *Nature field guide* is a folder of pages that share their rules; *Kanban board* shows more of what a board can do.
