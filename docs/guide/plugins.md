# Plugins: charts, diagrams, maths and more

A plugin draws something richer than text from a few plain lines. It makes a chart from a table,
a diagram from arrows, an equation from TeX, or a map from places. The document still holds only
text, so it reads well anywhere. The app draws the rest.

## Use a plugin in a document

1. Open **Tools › Manage plugins…**. It lists the plugins by kind, each with live examples.
2. Choose one. The plugins that come with the app are already on.
3. Press **Add to this document**. It writes the rule the plugin needs into the rules block:

```
block  ``` chart ... ```  -> chart  verbatim
```

From then on, a block like this one is a chart:

````
```chart
type: bar
Month, Visitors
Jan, 120
Feb, 180
```
````

If you switch a plugin off, documents stay as they are. Its blocks show their text, with a note.

## Draw small pictures from plain lines

These plugins need no library, and their text reads well even where they are not drawn. Add one
to a document as above, then write:

- **Mind map**: an indented list in a `mindmap` block becomes a map that branches out. Click a
  node to fold its branch.
- **Sparklines**: `~[3 5 2 8 6]~` is a small line chart inside a sentence. `~[bar: 4 7 3]~`
  draws bars.
- **Meter**: `[= 72 / 100 =]`, `[= 3 of 8 =]` or `[= 45% =]` is a small filled bar.
- **Days until**: `((2026-12-24 Christmas))` reads "Christmas in 3 days", then "today".
- **Poll**: a question, then options like `- Tea (3)` or `- Tea |||`, in a `poll` block. Click
  an option to add a vote to its line.
- **Heatmap calendar**: one date per line in a `heatmap` block, `2026-09-14 3`, becomes a
  calendar of weeks, darker on busier days.
- **Habit tracker**: one line a day in a `habit` block, the date and what you did. See below.
- **Dice**: `[roll 2d6]` is a die inside a sentence. Click it to roll.
- **Pick one**: options starting with `-` in a `pick` block, and a button that picks one.
- **Calculator notes**: a line ending in `=` in a `calc` block shows its result. See below.
- **Flashcards**: `question :: answer` lines in a `flashcards` block, reviewed when they are
  due. See below.
- **Contents**: an empty `toc` block lists the document's headings, linked to them. See
  [Put a contents list in a document](pages-and-export.md#put-a-contents-list-in-a-document).
- **Flow diagram**: `node api "API"` lines and `api -> db` links in a `flow` block become boxes
  and arrows, laid out for you. They can move, show in steps and draw circuits. See below.
- **League table**: results like `Ravens 3 - 1 Otters` in a `league` block become a table of
  points and goals. See below.
- **Time zones**: `15:00 London` and a line of places in a `timezones` block show the time in
  each place. See below.
- **Sources and citations**: `[@smith2021]` in the text, numbered as you cite, and a `sources`
  block that lists what is cited. See below.

## Make a diagram move

Write `moving` at the end of a link:

````
```flow
set direction=LR
node phone "Phone app" :person
node api "Booking service" :service
node db "Sailings" :database
phone -> api -> db moving
```
````

Dots travel along each link, the way its arrow points. `a -> b -> c` joins three boxes in one
line. Write `moving=slow` or `moving=fast` to change the pace, or `set moving=on` on a line of its
own to move every link.

The dots stand still in print and in an exported copy. They also stand still for readers who
turn off motion on their computer. The diagram reads the same either way.

## Show it in steps

Add a `step` line for each stage, with a caption and the boxes it brings in:

````
```flow
node web "Browser" :person
node api "API" :service
node db "Orders" :database
web -> api -> db
step "The browser asks": web api
step "The API reads the orders": db
```
````

A bar under the diagram has back, play and next buttons, with the caption of each step. The
arrow keys work too once the bar has focus. An arrow shows up when both of its boxes have, and a
box no step names is there from the start. Printed and exported copies show the whole diagram.

## Draw a circuit

Give the boxes the shapes of circuit parts and join them in a loop:

````
```flow
node cell "9 V" :battery
node sw :switch-closed
node bulb "Lamp" :lamp
cell -> sw -> bulb -> cell moving
```
````

You get the symbols from a school textbook, joined by wires in a neat rectangle. The dots are
the current, and the lamp lights up. Change `:switch-closed` to `:switch` to open the switch.
The current stops and the lamp goes dark.

The parts are `:battery`, `:resistor`, `:lamp`, `:switch`, `:switch-closed`, `:led`, `:diode`,
`:capacitor`, `:motor`, `:ground` and `:junction`. A junction is the dot where wires split, for
lamps side by side.

## Flip a switch

Click a switch in a drawn circuit to open or close it:

````
```flow
node cell "6 V" :battery
node door "Door shut" :switch
node key "Key turned" :switch
node bulb "Lamp" :lamp
cell -> door -> key -> bulb -> cell moving
```
````

The current and the lamp follow at once. Here the lamp lights only when both switches are
closed. Tab to a switch and press Space to flip it from the keyboard.

A `:button` is a push button. It is closed only while you hold it down, like a doorbell.

Flipping a switch does not change your text. The diagram goes back to what you wrote when it
is drawn again, and printed or exported copies show it as written. To have it remember, see
"Remember what was clicked" below.

## Edit a diagram by hand

Hover over a drawn flow diagram and press **Edit**, or double-click an empty part of it. A slim
toolbar comes up over the diagram, and you work on the diagram where it is:

- **Move a box:** drag it. It lands on a grid of 10. Hold Alt to place it freely. With a box
  selected, the arrow keys move it 10 at a time, or 1 at a time with Shift.
- **Join two boxes:** hover over a box and drag from one of the dots on its sides to another
  box. Let go on an empty spot to make a new box there, already joined.
- **Add a box:** click a shape in the toolbar, or drag it onto the diagram. **Circuit** has
  the parts for a circuit.
- **Change the words:** double-click a box, a link or a group's title, or select it and press
  Enter. Type, then press Enter to keep it or Escape to leave it as it was. A link with no words
  gets them this way.
- **Change how it looks:** select one box or link. A row under the toolbar changes the shape,
  the colour, the arrow heads, whether it moves, and more. With several selected, it changes
  their colour.
- **Take things away:** select them and press Delete. A box takes its links with it.
- **Select several:** Shift-click, or drag a box around them on an empty part of the diagram.
- **Tidy:** forget where you put the boxes and let the diagram lay itself out again.

Undo and redo in the toolbar step back through your changes. The zoom buttons, Ctrl and the
wheel, and dragging with Space held change the view, not the diagram.

Each change is written into the block's text as a short line you can read, such as
`api -> db` or `at 120,40`. The text is still what is saved, so you can switch to the text at
any time and carry on there. Press **Done** or Escape to stop editing.

## The full editor

Press **Full editor** in the toolbar to give the diagram the whole page area. A `.flow` file
opens this way by itself. **Back to the page**, or Escape, puts it back where it was, still
selected and zoomed as you left it.

- **Library**, on the left: every shape and circuit part. Click one to add it, or drag it in.
  Type in the search box to find one.
- **Outline**, on the right: every group, box and link in the order they are written. Click to
  select, double-click to rename.
- **Views** and **Steps**, under it: see below.

Fold either side away with its title to make room. An empty diagram offers four beginnings: a
flowchart, a state machine, a circuit and a blank one.

With several boxes selected, the row under the toolbar lines them up or spreads them out,
and **Group** puts them in a group. Drag a corner of a selected box to resize it. Right-click,
or press and hold on a touch screen, for the same actions. Ctrl+C, Ctrl+V and Ctrl+D copy,
paste and duplicate. Tab goes from box to box, and ? shows every key.

## Keep things lined up

Write a `keep` line, and the diagram holds those boxes that way however you move them:

````
```flow
node web "Browser" at 0,0
node api "API" at 200,30
node db "Orders" at 400,10
node log "Log" at 200,160
keep web api db in-a-row gap=60
keep api above log
```
````

The first name stays where it is and the others follow it. Here the three boxes share a middle
line, 60 apart, and the log stays below the API.

- `keep a b c in-a-row` and `keep a b c in-a-column` line up the middles. Add `gap=40` to
  space them evenly too.
- `keep a left-of b` and `keep a above b` keep b at least 40 to the right of a, or below it.
  With `gap=` it is exactly that far.
- `keep a b same-size`, `same-width` and `same-height` give b the size of a.
- `keep a centred-on b` puts their middles together.

A name can be a box, a group or a placement of a block. A group moves with everything in it.

In the editor, dragging a box takes the boxes a rule ties to it along. With several boxes
selected, turn on **…and keep it** next to the line-up buttons. Lining up the middles or
spreading them out then writes the `keep` line as well. Select a box to see its rules in the row
under the toolbar, each with a × to take it away. A thin guide shows each rule on the canvas
while its boxes are selected.

More: two rules that pull one box two ways, or that each follow the other, show a problem on
the later line, naming the earlier one. The rules also hold in every state of the diagram.

## Keep things in order

A few more `keep` rules say where one thing stays beside another, or inside a group:

````
```flow
group pumps "Pumps" { p }
node p "Pump" at 0,0
node tank "Tank" at 0,0
node gauge "Gauge"
node note "Check daily" :note
keep tank right-of p gap=40
keep gauge below tank gap=20
keep note inside pumps
```
````

- `keep b right-of a gap=40` keeps b exactly 40 to the right of a. Without `gap=`, it is at
  least 40.
- `keep b below a` keeps b under a, and `keep a beside b` keeps b to the right of a.
- `keep a inside g` puts a in group g wherever a is written, so the group is drawn round it.
- Each rule also works on groups and placements: they move with everything in them.

When two rules want the same thing, the earlier line wins and the later line shows the problem.
A repeat line counts as written where it is.

In the editor, select two or more boxes for **Same width**, **Same height** and **Same size**:
the first one you picked keeps its size, and the others take it. Select two things for
**Beside** or **Below**: the second goes beside the first, middle to middle, or under it, as
far away as it is now. With **…and keep it** on, each also writes its `keep` line.

## Show one diagram in several places

Give the diagram a name on its first line, and save windows onto it as views:

````
```flow
diagram booking "Booking a crossing"
node rider "Passenger" :person at 0,40
node api "Booking service" at 200,40
rider -> api moving
view front "The passenger's side" at -20,10 size 160x100
```
````

In the editor, **Add view** saves what the canvas shows now, and you name it in place. Views
show as dashed frames you can move and resize. Readers never see the frames.

Then show a view anywhere on the page with a block of one line:

````
```flow
from booking view front
```
````

It draws that part of the diagram as wide as the page, with its moving links, steps and
switches. Change the diagram and every view follows. For a diagram in its own file, write
`from orders.flow view checkout`, or `from orders.flow` for all of it. Lines like
`set moving=on` under the `from` line change only that one showing.

To make a diagram open on one of its views, name the view on a `set` line:

````
```flow
diagram booking "Booking a crossing"
set open=front
node rider "Passenger" :person at 0,40
node api "Booking service" at 200,40
rider -> api moving
view front "The passenger's side" at -20,10 size 160x100
```
````

The page then draws that part, and the editor opens there. In the editor, select the view and
press **Open here** to write the line for you. **Show all of it**, beside the zoom, still shows
the whole diagram. A reader has the same button under the drawing on the page, and one to go
back to the view.

In the editor, `+` and `-` zoom, `0` shows all of it and `1` is actual size.

Hover over a showing and press **Open** to go to the diagram itself. A showing has no Edit
button of its own, since all it holds is the line saying what to show. Write `set hidden=on` in
a diagram that should appear only through its views.

## Reusable blocks

Draw a part once and place it as many times as you like. Change the part, and every place it is
used changes with it:

````
```flow
block pump "Pump {n}" n=1 {
  node motor "Motor {n}" :motor
  node valve "Valve"
  motor -> valve moving
}
node tank "Tank" :database
use pump as p1 at 0,0
use pump as p2 at 0,120 n=2
tank -> p1.motor
tank -> p2.motor
```
````

`{n}` in a block is filled from each `use` line, here `n=2`. The `n=1` on the block line is
what it is when a `use` line says nothing. A link can go to a whole placement, `tank -> p1`, or
to a part inside it, `tank -> p1.motor`.

In the editor, select some boxes and press **Make a block**. They become a block, placed once
where they were. Blocks appear in the full editor's library, drawn small. Click one to place
it, or drag it in. Double-click a placement to change its block on its own, and press
**Back** or Escape to return. Select a placement to change its values in the row under the
toolbar.

To share blocks between diagrams, keep them in a `.flow` file and write `import parts.flow` in
each diagram that uses them.

## Draw one, place many

A `repeat` line places a block many times in a row, a column or a grid, all from one line:

````
```flow
block bay "Bay {i}" {
  node light "Light {row}-{col}"
}
node power "Power" :battery
repeat bay as b 4x3 at 0,0 gap 40 joined
power -> b1.light
```
````

This places twelve bays, four across and three down, named `b1` to `b12` across then down.
Each bay is joined to the next one in its row. Link to any copy by its name: `tank -> b7`, or
`b3.light` for a part inside it.

- `5 across`, or just `5`, makes a row, and `5 down` makes a column. `4x3` means four across
  and three down.
- `at 0,0` is where the first copy goes. `gap 20` is the space between copies, and
  `gap 20,40` sets across and down apart.
- In the values, `{i}` is the copy's number from 1, and `{row}` and `{col}` are its place.
  Small sums work: `n={i*2}`, `label="Bay {row+1}"`. A sum can use numbers, `i`, `row`, `col`
  and the block's values, with `+ - * /` and brackets.
- `joined` links each copy to the next one in its row (in a column, to the one below), so each
  row of a grid is a chain of its own. `joined all` goes on from the end of each row to the
  start of the next, so the whole grid is one chain.
- `join="{this}.out -> {next}.in"` writes your own link for each copy instead. `{next}` is the
  next copy in the row, `{below}` the one under it, and `{after}` the next by number. A copy
  with none of those is skipped.
- Joined copies stay at least 40 apart, so the arrows have room.

The copies stay side by side however big each one is drawn, because the line brings its own
`keep` rules. The text stays one line: the copies are never written out.

In the editor, select a placement and press **Repeat** in the row under the toolbar, after
setting how many across and down and the gaps. Select a copy to change the repeat line for all
of them. Drag the handle at the end of the row to add copies or take them away. Dragging a copy
moves them all, by the line's `at`.

More: one line makes at most 500 copies. A copy cannot be deleted on its own, so change how
many instead. A sum that is not a number, or that uses a word the line does not know, is shown
as a problem on the repeat line, once.

## Show a diagram in different states

A state is the same drawing with a few things different: moved, hidden, coloured, renamed, a
switch flipped. Write one thing a line:

````
```flow
node lamp "Lamp" :lamp at 0,0
node door "Door" at 120,0
node guard "Guard" :person at 240,0
node sign "Open" at 120,80
state night "At night" {
  lamp color=yellow
  door at 120,40
  guard hidden
  sign "Closed"
}
step "Daytime": lamp door guard sign
step "Night falls": state=night
```
````

A line can say `at X,Y`, `size WxH`, `color=…`, `hidden` or `shown`, `open` or `closed` for a
switch, and a new text in quotes.

To show a state, use `set state=night` for the whole diagram, `state=night` on a view, or
`state=night` on a step, as above. A state with the same name as a state of a machine shows
itself while the machine is in it. The boxes glide into place when the state changes. Readers
who turn off motion, printed pages and exports see the change at once.

In the full editor, the **States** list under the outline adds, renames and deletes states.
Click a state to edit it: everything you move, colour, rename or delete then changes only that
state, and the badge in the toolbar says so. **Preview** plays the change from the diagram as
written, and **Back to the base** returns to it.

## Run a state machine

Write `set start=` with the state to begin in. Each link's text is the event that moves along
it:

````
```flow
set start=idle
node idle "Cold" :start
node heating "Heating"
node ready "Boiled" :end
idle -> heating "switch on"
heating -> ready "boils"
heating -> idle "switch off"
ready -> idle "pour"
```
````

The state you are in is lit. Under the diagram, a button for each event that can happen next
moves you along its link, and you can click the lit links too. **Reset** goes back to the
start, and a trail shows where you have been. A state with no way out says so.

Without `set start=`, a diagram has no buttons. Printed and exported copies show the diagram
without them too.

## Remember what was clicked

Add `set keep=` with the name of a data block, and the diagram remembers its switches, the
state its machine is in and the step it shows:

````
```flow
diagram kettle "Kettle"
set keep=panel
set start=cold
node cold "Cold" :start
node hot "Boiled" :end
cold -> hot "switch on"
hot -> cold "pour"
```

```data panel as hidden
name, value
```
````

Each click writes a row into the block, such as `kettle.state, hot`. Close the document and
open it again, and the diagram is where you left it. Every showing of the diagram agrees with
it. The rows start with the diagram's name, so several diagrams can keep their rows in one
block.

The block is ordinary data. Show it with `view: panel as table` to see the rows, and change a
value there to move the diagram. An automation that listens for changed records hears every
click. **Reset** under a machine writes the start state back.

If the block is not there yet, the diagram says so under itself and shows the three lines to
add. **Create it** adds them after the diagram for you. In the editor, **Forget** takes the
diagram's rows away, so it starts as written again.

More: the block's first line must be `name, value`, and more columns after those are left
alone. A row the diagram does not know, or a value it cannot use, is ignored. Push buttons
spring back, so they are not kept. Printed and exported copies show the diagram as written. In
a `.flow` file there is no document to keep in, so the full editor notes that `set keep=` does
nothing there.

## Steps that stand for records

`set data=` ties a diagram to a table: each step whose words are a record's title (or that says
`record="…"`) takes the colour of the record's status, and a click picks the record. Add
`lane=` with a column, and each of those steps sits in the lane of its record's value:

````
```data tasks
task, status:choice(todo|doing|done), after
Book the ferry, done,
Pack the bags, doing, Book the ferry
Catch the train, todo, Pack the bags
```

```flow
set data=tasks lane=status
node ferry "Book the ferry"
node bags "Pack" record="Pack the bags"
ferry -> bags
```
````

The diagram shows a **doing** lane and a **done** lane. Set Pack the bags to done in the table,
and its step moves to the done lane. The lanes are drawn from the records each time, so they
are not written into the diagram's text.

With nothing picked, the bar under the diagram says how many records are drawn, here 2 of 3.
**Add records not drawn** writes a step for each of the others, such as
`node catch-the-trai "Catch the train" record="Catch the train"`, with an arrow from each record
named in its `after` column. That is one undo step. The new steps have no place of their own,
so the diagram lays them out, after any boxes you placed by hand and never on top of them. When
every record has a step, it says so and writes nothing.

Give a record a new title, and its step follows it: its `record=` (or its words, when they were
the title) is rewritten a moment later, with a note in the bar. That is an undo step of its own.
Where the diagram cannot be changed, the bar says the step no longer stands for the record.

More: `lane=` needs `data=`, and a column the records do not have is named in the bar with the
columns they do have. A step written inside a group stays in its group. Open in the editor, the
diagram shows its steps as written, and the lanes come back when you close it.

## Sketch by hand

A `sketch` block is a small whiteboard in the page. Add the rule
``block  ``` sketch ... ```  -> sketch  verbatim`` and write an empty block:

````
```sketch
size 640x320
```
````

Press **Draw** (or double-click the sketch). The tools are a pen, a rubber, a line, an arrow, a
box, an oval, a sticky note and words, with eight colours and three thicknesses. The pointer
picks a thing: drag it to move it, press a colour to recolour it, press Delete to remove it.
Double-click a box, a note or words to change what they say. Drag the bar under the sketch to
make it taller. On a phone the tools open over the whole screen and a finger draws.

Every stroke is written as one line of the block, as one undo step, so the text is always the
drawing:

````
```sketch
size 560x200
box 30,40 150x70 "Quay" blue
box 380,40 150x70 "Island" green
arrow 180,75 380,75
pen orange 4: 200,120 226,138 254,128 282,140
note 210,110 "Two sailings a day"
text 30,190 "Ferry plan" grey
```
````

Places are counted from the top left corner. After the places come a colour (ink, red, orange,
yellow, green, blue, purple or grey) and a thickness, both optional. A line the sketch cannot
read is a problem under the picture, and it is kept as written when you draw.

### A line to sign on

Start the block with `set mode=signature` and it is a place to sign:

````
```sketch
set mode=signature
name "Ada Lovelace"
```
````

There are no tools: sign on the line with a finger, a pen or the mouse. Signing writes the
strokes and the date (`signed 2026-11-21 14:05`) into the block, and **Clear** takes them away.
A signature drawn here shows who signed and when; it is not a cryptographic signature and does
not prove who held the pen.

## Keep a streak with the habit tracker

Write one line a day, the date and what you did:

````
```habit
# Autumn habits
habits: run, read, stretch
2026-09-21 run read
2026-09-22 read stretch
2026-09-23 run read
```
````

Each habit gets a row of the last 28 days, with its current streak and its best. A streak that
ran until yesterday still counts today, so you have until midnight.

Click the box in front of a habit to mark today done. Today's line gets the habit's name, or a
new line is written for today, as one undo step. Click again to take it out. Tab to a row and use
the arrow keys to read its days.

More:

- `habits:` fixes the rows and their order. Without it they come in the order they first appear.
- `days: 14` shows fewer days. The plugin setting **Days shown** changes it for every tracker.
- A log with nothing in those days, such as last year's, shows the days up to its last line
  instead, and says so under the rows. A tick for today brings back the days up to today.
- A habit can keep its own line of dates instead: `piano: 2026-09-18 2026-09-19`. The box then
  adds today's date to that line.
- Commas are fine: `2026-09-21: run, read`.

## Roll dice and pick at random

`[roll d20]` rolls one twenty-sided die. Write dice the tabletop way:

| You write | You get |
|---|---|
| `[roll 3d6+2]` | three six-sided dice, plus 2 |
| `[roll d%]` | a number from 1 to 100 |
| `[roll 4d6kh3]` | four dice, keeping the highest three (`kl` keeps the lowest) |
| `[roll 1d8+1d6 damage]` | two dice added up, named "damage" |

Click the die, or tab to it and press Enter, to roll again. Hover over it to see each die.

A `pick` block lists options, and **Pick one** shuffles through them and lands on one:

````
```pick
What's for dinner?
- Pasta
- Fish from the harbour
- Curry
```
````

Rolls and picks are only on your screen, so the text never changes. With reduced motion the
result shows at once.

## Work out a league table

Add the rule ``block  ``` league ... ```  -> league  verbatim`` and write one match a line:

````
```league
# Thursday five-a-side
Ravens 3 - 1 Otters
Foxes 2 - 2 Herons
Ravens 1 - 0 Foxes
Otters 4 - 2 Herons
Herons - Ravens | 4 Dec
top 2
```
````

You get the table: played, won, drawn, lost, goals for and against, the difference and points,
with each team's last five results as W, D and L. A match with no score is still to play. It is
listed under the table with its note, here the date. `top 2` marks the places that go through.

More:

- `points 3 1 0` sets the points for a win, a draw and a loss. A darts night might use
  `points 2 0 0`.
- Teams level on points are split by goal difference, then goals for, then the matches between
  them, then their names. `tie-break head-to-head, goal difference` puts them in another order.
- `bottom 1` marks the places that go down. `>` before a team's name lights its row.
- A `#` line starts a group, so one block can hold every group of a tournament. Team names can
  hold spaces and flags: `🇲🇽 Mexico 2 - 1 🇿🇦 South Africa`.

## Show one time in several places

Add the rule ``block  ``` timezones ... ```  -> timezones  verbatim`` and write the moment, then
the places:

````
```timezones
Tuesday 3 March 2026, 15:00 London
New York, Toronto, São Paulo, Lagos, Delhi, Sydney
```
````

Each place gets a row with its local time, and `+1` when it is already the next day. A word says
whether that is working hours, early morning, evening or night. A strip beside it shades the
twelve hours before and after. The last row is the reader's own time, wherever they open the
page.

More:

- Leave the date out for today (`17:00 Berlin`), or write a day for the next one (`Friday 9am
  New York`).
- A place is a city, a country with one clock, a short name such as `ET` or `CET`, or a time
  zone such as `Europe/Lisbon`. A place it does not know is marked, with a note under the table.
- The times come from your browser's own time zone data, with no connection needed. Summer time
  is right for the date you write.
- `hours 8-18` sets the working hours, `12-hour` writes 3:00 pm, and `>` before a place lights
  its row.

## Cite your sources

Add **Sources and citations** to the document from **Tools › Manage plugins…**. Then write the
sources in a `sources` block, one a line, and cite them in the text:

````
Shade cools a pavement by 15 °C [@smith2021, p. 4], and more in a narrow street
[@lee2019; @smith2021].

## References

```sources
[smith2021] Smith, J. (2021). Street trees and summer heat. *Journal of Urban Ecology* 7(2).
[lee2019] Lee, K., & Park, S. (2019). Canyon streets at noon. *Urban Climate* 28.
```
````

The citations read [1, p. 4] and [2; 1], numbered in the order you first cite each source. Each
links to its source, and the list links back. The list shows only the sources you cite, in that
order, so a source you stop citing leaves it.

More:

- Write `style author-year` in the block to cite as (Smith 2021) and sort the list by name.
  `style superscript` raises the numbers instead.
- `all` lists the sources nobody cites as well, marked as not cited.
- A key the block does not have is marked in the text, and named under the list.
- `*Words between stars*` are in italics. Web addresses and `doi:` numbers become links.
- To cite from a BibTeX file or a table of records instead, use **Citations**, the `citation`
  plugin, with a `bibliography:` line.

## Do sums with calculator notes

End a line with `=` in a `calc` block and its result shows after the `=`:

````
```calc
rent 900 + bills 120 =
food 45 * 4 =
total = rent + bills + food
per person = total / 3
```
````

This reads 1,020, 180, 1,200 and 400. The results are drawn on the page, and the text never
changes.

Words before a number are its label, and the label names that number for the lines below. So
`rent` is 900 and `bills` is 120, and `food` is the whole of `45 * 4`. You can also name a
result yourself with `name = sum`. A name can be several words, like `per person`.

| You write | You get |
|---|---|
| `2 ^ 10 =` | 1,024 |
| `20% of 80 =` | 16 |
| `80 + 10% =` | 88 |
| `10 % 3 =` | 1, the remainder |
| `£12.50 * 3 =` | £37.50 |
| `hotel 95 € * 3 =` | 285 € |
| `1,200 / 7 =` | 171.428571 |

More:

- A currency sign before or after a number carries through the sums. Two currencies never
  mix: the line says so instead of guessing a rate.
- Numbers are exact decimals, so `0.1 + 0.2` is 0.3.
- `sum =` adds up the results above it, back to the last blank line. `avg =` gives their average.
- A line without `=` stays as it is, so you can write notes between the sums. `#` and `//`
  lines are headings and comments.
- An unknown name or a broken sum gets a quiet note on its line.
- In a sentence, `[calc 4 * £7.50]` shows £30. Hover over it to see the sum.

## Study with spaced repetition

Write one card per line in a `flashcards` block, the question, `::` and the answer:

````
```flashcards
# European capitals
Portugal :: Lisbon  ~ 2026-10-04 6d
Norway :: Oslo  ~ 2026-09-30 3d
Hungary :: Budapest
```
````

The deck opens on the cards due today, and its head says how many are due and how many you
have learned. Click a card or press Space to see the answer. Then grade it: **Again**, **Hard**,
**Good** or **Easy**, or press 1 to 4. Each button shows when the card will come back.

The grade writes the card's next date at the end of its line, as one undo step:

| At the end of a line | Means |
|---|---|
| (nothing) | a new card, never studied |
| `~ 2026-10-04 6d` | due on 4 October, six days after its last review |
| `~ 2026-10-04 6d 230%` | the same, with an ease of 230% instead of the usual 250% |
| `~ 2026-09-30 0d` | still being learned: you pressed Again, so it comes back today |

The spacing is SM-2, the method Anki uses. Good multiplies the last gap by the card's ease,
Easy by a little more, and Hard by 1.2. Again starts the card over and lowers its ease. You can
change or delete the `~` part by hand at any time.

More:

- Ten new cards join a day. `new: 5` in the block changes that for one deck, and the plugin
  setting **New cards a day** changes it for all of them.
- **Practise all** goes through every card without writing anything, and the missed ones come
  round again at the end of a round.
- On a page that cannot change, such as an export, the deck is the practice deck and the dates
  do not show.

## Lock part of a document with a passphrase

Select the text, choose **Edit › Encrypt selection…** and type a passphrase twice. The text
becomes a `secret` block of ciphertext:

````
```secret
selfscribe-secret v1 aes-256-gcm pbkdf2-sha256 600000
salt: DRG2cFh4e3gugyBRzJ3gEg==
iv: VTh2Hs78Iz5vDxzv
Gy7NmVqY0976bd0uMOcRNgAxs04jBygnRGrcvEIj6wD4LR99Uhfojh6CkvIXc5KIj10WLJakKT9d
…
```
````

The file stays plain text, and any other editor shows the block as gibberish. In the preview it
says **Locked. Enter passphrase to read**. Type the passphrase and press Enter to read it. Press
**Edit** to change it, then **Save**: the block is encrypted again, so the text and Undo only
ever hold ciphertext.

**Lock** forgets the passphrase. The app also forgets it after five idle minutes, and the plugin
setting **Lock after** changes that. The passphrase is never stored anywhere, and nobody can
recover it, so keep it somewhere safe.

More:

- Exports show the block as locked. Find, the outline and the Write view never see its content.
- To turn a block back into plain text, put the caret in it and choose **Edit › Decrypt block**.
- Encrypt selection is one undo step. Until you close the document, Undo can still bring the
  plain text back.
- The first line says how the block was encrypted, so other tools can open it. The spec has a
  short Node script that does.

## Install a plugin someone made

Open **Tools › Manage plugins…** and press **Install a plugin…**. Choose a `.js` file, or a
`.zip` with one inside.

Before anything is installed, Selfscribe shows you the plugin's name, its version and the rule
it adds. It also says **whether the plugin goes online**. A map, for instance, fetches its tiles
from the web. Nothing of the plugin runs until you press **Install**.

A plugin is code. Once installed, it runs with the same rights as Selfscribe, in every document
that uses it. Install only plugins from people you trust.

Installed plugins sit under **Yours** in Settings › Plugins and load each time the app starts. To take
one out, press **Remove**. **Undo** brings it back straight after.

## Update a plugin

Install the newer file the same way. When it has the same name as a plugin you have, Selfscribe
asks before it replaces it, and says which version it replaces. **Cancel** keeps the one you
have.

In the desktop app, **Plugins folder** in the same place opens a folder. Drop plugin files there
to install them yourself.

## When a plugin cannot draw

Its block keeps the text. A red line above it says what went wrong, such as "The map plugin
could not draw this: …". The rest of the document draws as usual.

## Write your own plugin

A plugin is one JavaScript file. It has a name, the rule a document adds, and a function that
draws one block. [docs/PLUGINS.md](../PLUGINS.md) takes you through it step by step, with a
small example and a bigger one that uses a library.

## Next

- [How to…](how-to.md): short answers, each with the steps.
- [Reference](reference.md): every word of the rules block.
