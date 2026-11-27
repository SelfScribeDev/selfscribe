# Data and views

A few lines of CSV in a document become a table you can sort, filter and edit, or cards, a
board, a list, a calendar, a timeline or a form. Every change you make there is written back
into the text, so the file stays the one true copy.

## A first table

Start the rules block with `use data` (and `use markdown` for everything else), then write a
data block:

````
~~~ selfscribe
use markdown
use data
~~~
# Reading list

```data books
title, author, year:number, read:toggle, rating:rating
The Hobbit, Tolkien, 1937, yes, 5
Dune, Herbert, 1965, no,
Middlemarch, Eliot, 1871, yes, 4
```
````

In Preview or Hybrid mode the block is a table: click a column header to sort, **Search** to
find, **Filter** for a condition, a switch or a star to change a value. Every click edits the CSV
line it belongs to, as one step you can undo.

## Let the app write it

You do not have to type a table. Open **Insert › New table…**. Start from nothing
(there are starting tables for tasks, contacts, expenses and more), from text you paste (CSV,
cells copied from a spreadsheet, JSON, a Markdown table, a plain list), from a file, or from a
table already in the document. The app shows what it took each column for (a number, a date,
a switch, a choice of the values that repeat) and you can change any of them. Then choose
how it shows, and add it.

**Tools › Tables…** (Settings › Data) lists the tables a document has: each table's columns
and views, with buttons to go to it, show it again another way, and copy it as CSV or SQL.

### Open a table file

Open a `.csv`, `.tsv`, `.json`, `.jsonl` or SQLite (`.sqlite`, `.db`) file with **File ›
Open…**, by dropping it on the window, from the recent list, or with Open with in the desktop
app. It opens as a table, not as text, and Settings › Data shows a card for it:

- **How far it is changed from here.** A file opened on its own is a copy in a folder not saved
  to disk: "A copy, not saved to disk: jobs.csv itself is not changed from here." A SQLite file
  is read only. In the desktop app, **Change jobs.csv itself** makes it two-way: a change in a
  view is written into the file. Only that file of its folder is opened (and the documents you
  make beside it), so a table in your Downloads does not bring all of Downloads with it.
- **In a folder of Selfscribe documents** (desktop app): the folder is offered once. Open it,
  and the card says "Two-way" and names the documents that already show the table.
- **The next step.** **Use this table in a new document** writes a document with
  `view: jobs.csv` and opens it. **Add it to** puts the `view:` line in the document that is
  open. The other buttons start the document as the views that fit the columns: **As a board**
  for a status or choice column, **As a calendar** and **As a timeline** for a date, **As a
  map** for places, **As a diagram** for an `after` or `manager` column. For a SQLite file,
  **Use TABLE in a new document** copies that table's rows into a new document.

To make the desktop app open these files on a double-click, switch them on in **Settings ›
File types**. They are off until you do, so your spreadsheet app keeps them.

### From and to a database

A SQLite database file (`.sqlite`, `.db`) is one of the files you can start from: choose it,
pick a table, and its rows become a table in the document. The file is only read. To go the
other way, **Copy as SQL** on a table gives `CREATE TABLE` and `INSERT` lines; paste them into
`sqlite3` or any database tool.

### A database, live (desktop app)

To work on the database itself instead of a copy, put the database file beside your document
(or in a folder under it) and choose **A database, live** in **New table…**. It works
whether you opened the folder or only the document. Pick a table and how it shows. The app
writes one line:

```
view: shop.sqlite/clients.csv as board by status
```

That line names the table `clients` of `shop.sqlite`. Nothing is copied. The view shows the
table as it is, and what you change in the view (a cell, a new record, a deleted one, a card
dragged to another column) is written into the database.

- **Undo** for those changes is on the note that follows each one, and in
  **Tools › Tables…**. Ctrl+Z in the document does not reach into the database.
- **If the database says no**, the note says why: a name that must be unique, a value that
  must not be empty, a number that is not one.
- **If another program changes the database**, the view reads it again by itself, whether
  you opened the folder or only the document.
- A view of the database (in SQL's sense) and a table without a key are read only.
- To give a table's columns rules of your own (see below), name it in a block and write the
  rules in its one line: `data clients from shop.sqlite/clients.csv`, then
  `name:text required, since:date default today`.

## Types of column

The first line names the columns. After a colon, it says what each holds. Values that do not fit
are underlined, with a note saying why.

| Type | Example | Shows as |
|---|---|---|
| (none) | `title` | text |
| `number` | `hours:number` | numbers, right-aligned, totals |
| `date` | `due:date` (2026-10-01) | dates, and calendars and timelines |
| `toggle` / `bool` | `done:toggle` | a switch / yes or no |
| `rating`, `rating(10)` | `stars:rating` | stars to click |
| `choice(a\|b\|c)` | `status:choice(todo\|doing\|done)` | a menu, and board columns |
| `suggest(a\|b)` | `tag:suggest(home\|work)` | suggestions, any value allowed |
| `choice(from other.column)` | `client:choice(from clients.name)` | a value from another table |
| `list`, `url` | `tags:list` | several values / a link |

### Show a column as money

To show a document's amounts as money, name its currency once in the rules block:

````
set currency £
````

Every number column that holds money then carries the sign, in cells, totals, tiles and a
chart's axis: `£1,095.00`. A column holds money when its name says so, such as `amount`,
`price`, `cost`, `spent`, `left`, `revenue` or `fee`, or when it is worked out from such a
column: `left = planned - sum(bills.amount)`. Counts, quantities, hours, rates and years stay
plain numbers. Write a code for a currency without a sign: `set currency CHF`.

When the guess is wrong, name the columns after the sign:

````
set currency £ with rate without deposit, tips
````

A single column can carry a sign of its own in its name, and that sign wins:

````
```data bills
item, amount:number, € refunded:number, fee (CHF):number
```
````

Money shows pence when any value of its column has them, and whole amounts when none does.
The tiles and totals leave a column's own sign out of its name: `€2,716.45 refunded`. In a
view's line, write such a name in quotes: `sum "€ refunded"`.

More: the app puts `set currency` on the page as the CSS property `--self-currency`. A page
of your own that shows views can set it the same way.

Every view groups a number's thousands, as in `12,500`. A total shows as many places as the
column's values are written with, so `1095.00` and `41.20` add up to `1,136.20`. A column of
years such as `2026` is not grouped. The text keeps the numbers as you wrote them.

## Dates

A date cell holds a real date (`2026-10-01`), but you can type a short form and it is written
as the date it stands for:

| Type | Gives |
|---|---|
| `today`, `tomorrow`, `yesterday` | that day |
| `2w`, `10d`, `3m`, `1y` | that long from today |
| `10wd` | ten working days from today (Monday to Friday, and your holidays) |
| `+2d`, `-1w` | the cell's own date moved: a deadline pushed back two days |
| `fri`, `next mon` | the next one to come (on a Friday, `fri` is next week's) |

Filters count from today with the same units: `filter due <= today+2w`, `due < today-1m`,
`due <= today+10wd`.

Working days skip weekends. To skip public holidays too, list them in a table and name it in
the rules block with `set holidays NAME` (or a file: `set holidays holidays.csv`). Each row is
a day. A second date column called `to` makes a row a span, such as the week between Christmas
and New Year.

### How dates read

Views show a date the way your computer writes one, with the year: `14 Jul 2026`, or
`Jul 14, 2026` in the United States. The text keeps `2026-07-14`, and a cell you edit shows and
takes that form. Sorting and filters go by the date itself.

To show the day of the week, or the dates as written, say so once in the rules block:

````
set dates weekday
set dates iso
set dates weekday for due, start
````

`weekday` reads `Tue 14 Jul 2026`. With `for` and column names, only those columns change.

## Calculated columns

A column can be worked out from the others: write `=` and a sum in the first line. The records
have no field for it, and it updates as you edit.

````
```data jobs
job, client:choice(from clients.name), start:date, review:date = start + 3w, due = start + 10wd, hours:number, total = hours * client.rate, email = client.email
Survey, Harbour Co, 2026-09-11, 12
```
````

- **Dates:** `start + 3w`, `start - 2`, `start + 10wd` (working days), `due - start` (days
  between), `today + 1m`.
- **Numbers:** `+ - * /` and brackets, exactly: `hours * rate`, `price * 1.2`, `(a + b) / 2`.
- **From another table:** `client.email` looks through a `choice(from clients.name)` column and
  shows that client's `email`.

### Words, tests and rounding

To say "late" when a date has passed, or round a price to cents, use a function:

````
```data jobs
job, due:date, hours:number, price:number, state = if(due < today; 'late'; 'on time'), net = round(price / 1.2; 2), long = hours > 8
Survey, 2026-09-11, 12, 960
```
````

- **Functions:** `if(test; then; else)`, `round(x; places)`, `min(a; b)`, `max(a; b)`, `abs(x)`,
  `concat(first; ' '; last)`, `join(' / '; a; b; c)`, `days(start; due)` and `today()`.
- **Values** in a function are separated by `;`, because the header itself is split at commas.
  Text goes in single quotes: `'late'`, `'it''s'`. To use a comma anyway, put the whole column
  in double quotes: `"tags = join(', '; a; b)"`.
- **Tests:** `= != < <= > >=`, `and`, `or` and `not` give yes or no. A yes/no column is a test
  too: `if(paid; 0; price)`.

### Total another table's rows

On a table of clients, total the jobs that name each client:

````
```data clients
name, rate:number, billed = sum(jobs.total), jobs = count(jobs)
Harbour Co, 80
```

```data jobs
job, client:choice(from clients.name), hours:number, total = hours * client.rate
Survey, Harbour Co, 12
```
````

`sum(jobs.total)` adds up `total` over the rows of `jobs` whose `client` is this client.
`avg(jobs.hours)` takes their average and `count(jobs)` counts them. The other table needs a
`choice(from clients.…)` column, so the link is written where you can see it.

When the rows are in a file of the folder, name the file in double quotes:

````
name, points = sum("data/picks.csv".points), picks = count("data/picks.csv")
````

That is the first line of `data/players.csv`. Each pick in `data/picks.csv` names its player
with `player:choice(from data/players.csv)`, so the link points at the players' file. A block
that reads a file (`data players from data/players.csv`) is that file: a `choice(from
data/players.csv)` column points at it too. The picks' own calculated columns are worked out
first, so a pick's points count.

A calculated column shows in every view, sorts and filters like any other (`filter due <
today+1w`), and can be a calendar's or a timeline's date. You cannot type in it: change the
columns it comes from.

### Keep a helper column out of sight

A column that is there only for others to read, such as `guess` below, takes `hidden` after
its sum:

````
```data picks
player, home:number, away:number, guess = if(home > away; 'home'; 'away') hidden, points = if(guess = 'home'; 3; 0)
Ana, 2, 1
```
````

A view leaves `guess` out unless its `columns` names it. After a sum you can also write
`readonly`, `help 'TEXT'` and `if TEST`, which say how the column shows. Rules about what is
typed, such as `required` or `default`, do not apply: the column is said to be calculated,
and the rule is dropped.

## Rules for a column

To say what a column must hold, write words after its type:

````
```data tasks
task:text required unique, status:choice(todo|doing|done) default todo, due:date, finished:date when status = done then today else '', id:number readonly hidden
Brief, todo, 2026-10-01, , 1
```
````

| Rule | What it does |
|---|---|
| `required` | A record cannot be saved with this cell empty. |
| `unique` | No two records may hold the same value. |
| `readonly` | Views show the column and do not type in it. |
| `hidden` | Left out of a view unless its `columns` names it. |
| `default VALUE` | What a new record starts with. A date takes `today` or `2w`. |
| `when TEST then VALUE` | Sets the cell when a change makes the test true. |
| `min VALUE`, `max VALUE` | The least and the most: a number, a date, or for text how many characters. |
| `pattern MASK` | The shape of the text: `A` a letter, `9` a digit, `*` any one character. `pattern AA-9999` |
| `warn` | After a limit: a value outside it is written and marked with the reason, not refused. `qty:number max 100 warn` |

A column needs a type to carry rules: write `:text` for plain text. A view that refuses a
change says why under itself ("task is required."). Text you type by hand is not stopped; it
is underlined, with the same reason. A calculated column takes its rules after its sum:
`total = hours * rate hidden` (see [Keep a helper column out of sight](#keep-a-helper-column-out-of-sight)).

### When something changes, set something else

`finished:date when status = done then today` writes today's date into `finished` at the
moment a record's `status` becomes `done`: on a board, when you drag the card. It is one step
to undo, together with the change that caused it.

- The test reads like a filter: `status = done`, `not paid`, `due < today`, `hours > 8 and not done`.
- Add `else VALUE` for when the test stops being true. `else ''` empties the cell.
- A cell you type in the same change is left as you typed it.
- What a rule sets does not set off another rule.

### When something changes, start something else

To start a piece of work in another table, write `on`, a test, `add` and the table:

````
```data tasks
quote:choice(from quotes.title), task:text default 'Send the invoice', due:date default 2w, done:toggle
```

```data quotes
title, status:choice(draft|sent|won) on status = won add tasks
Deck for the quay, sent
```
````

When a quote's status becomes `won`, a task is added that names the quote. What the task
holds is the task table's own business: its `default`s. A quote that was already won starts
nothing more. The task is added as its own step, so Undo takes it back first.

The other table needs a `choice(from quotes.…)` column: that is how the task knows its quote.
An automation can pick it up from there (`set when record added tasks`) to send a message
or call a service.

You do not have to type any of this. In **Tools › Tables…**, press **Column rules** on a
table: tick Required, Unique, Read only or Hidden for each column, and fill in "Starts as"
and "When … set it to …". **More** has a field for each of the other rules: the help line,
the placeholder, shown if, follows, at least, at most, the pattern, what it starts and its
editors.

## Who may change what

Four words, on a view's line or on a data block's first line (where they hold for every view
of it):

| Word | What it does |
|---|---|
| `readonly` | The view shows the records and changes none. |
| `locked` | The view's line is never rewritten from the view: no **Save view**. |
| `unlocked` | A sort, filter, search or view kind you change is written into the line by itself. |
| `views table, cards` | The kinds the view offers, in that order. The first is drawn. `views none` offers no other. |

````
```data prices readonly views table, cards
…
```

view: tasks as board locked
view: tasks as table unlocked
````

### By person

To say who changes a table, write `editors` and their names on the data block's first line
or on one view's line. For one column, write it after the column's type, with `|` between
names:

````
```data prices editors ana, tom
item, price:number editors ana
Oak plank, 18.50
```
````

Ana and Tom change the records, and only Ana the price. Anyone else sees them and the view
says "Only Ana and Tom". The app goes by the name in **Settings › Editing › Your name**
(capitals do not matter).

This keeps people who mean well out of each other's way. It is not a lock: the document is
a text file, and a name is typed, not proven. To see afterwards who changed what, switch on
**Log of every change** in Settings › Automations › Gallery.

`locked` is about the set-up and `readonly` about the data: a locked board can still have its
cards dragged. Use both for a page nobody changes by accident. **Column rules** in Settings ›
Data has all of them as buttons.

## Filter from a column's header

In a table, each column header has a small arrow. It sorts either way and lists the column's
values with how many records hold each. Untick the ones to hide and press **Show**. What you
ticked is an ordinary filter: it shows as a chip above the table, and **Save view** writes it
into the line (`filter client = "Harbour Co" | "Tide Ltd"`).

A text cell completes from the values its column already holds more than once.

## Queries: some of the records, under a name

To keep a filtered set and use it again, give it a name:

````
```data late from jobs where due < today and not done as list readonly
```

view: late as chart by client
````

`late` is the records of `jobs` that pass the test. Make views, charts and forms of it like
of any source. They are still the records of `jobs`: an edit made in a view of `late` goes
to `jobs`, and a record that no longer passes leaves `late`.

- The block can hold one line: a header giving the query columns of its own, such as
  `% job, cost = hours * rate`.
- `readonly` makes it a report. Without it, the records are edited through it.
- A query can take from another query.

**Add a query** on a table in Settings › Data writes the block: a name, the test (click a
column to put it in), how it shows, and whether it is read only.

### Totals as records

To get one line per client with the hours added up, end the query with `per`:

````
```data load from jobs where not done per client sum hours avg hours count
```

view: load as chart by client sum sum_hours
view: load as table sort sum_hours desc filter records > 1
````

`load` has a record for each client and a column for each total: `sum_hours`, `avg_hours`
and `records` (how many). `min` and `max` work too, on numbers and dates. The totals are
worked out, so views of them are read only. The block's one line can add a column of its
own: `% client, days = sum_hours / 8`. In **Add a query**, choose **Totals**.

The `client` of the totals is still a client of the `clients` table, so that line can read
the client's other columns, as any table can:

````
```data bill from jobs where not done per client sum hours as table sum cost
% client, cost = sum_hours * client.rate, city = client.city
```
````

That is hours per client, times each client's own rate, with the total at the foot. Write
`as table` before a total of the view (`sum cost`); before it, `sum` belongs to `per`.

### A pivot

A pivot is a grid: a line for each value of one column, and a column for each value of
another. Add `across` to the totals:

````
```data sales as hidden
item, region, quarter, amount:number
Nails, north, Q1, 40
Glue, north, Q2, 15
Paint, south, Q1, 22
Rope, south, Q3, 30
```

```data by-region from sales per region across quarter sum amount
```
````

| region | Q1 | Q2 | Q3 | total |
|---|---|---|---|---|
| north | 40 | 15 | | 55 |
| south | 22 | | 30 | 52 |

Each cell is the sum of `amount` for that region and quarter, and `total` is the whole line.
Leave the total out (`per region across quarter`) and the cells count the records. `avg`,
`min` and `max` work too. One total fills the grid: write only one.

The grid is a source like any other. Chart it (`view: by-region as chart by region sum Q1`),
sort it by `total`, or merge a page per region from it.

No typing needed: in **Settings › Data**, open **Add a query** on a table and choose **A
pivot**. Pick the line, the column and what each cell holds, and the grid is shown before
you add it.

## The editor completes what you type

As you type a `view:` line or the first two lines of a data block, the editor offers the
names that fit: your sources, their columns, the option words, and the types and rules of a
column. Press Tab or Enter to take one.

It also knows what the text does not say. After `view:` it offers the data files of the
folder. For a view of a file it offers the file's columns once the view has been drawn. For
a column that takes its values from another table it offers those values
(`filter client = ` lists the clients).

## Run an action when a record changes

With Automations, an action can run when a view changes a record. In an automation's rules
block write `set when record added tasks`, `set when record deleted tasks` or `set when
record changed tasks status to done`. The action gets `{record}` (the cells, one per line)
and each cell by its column name, such as `{task}`. These fire for changes made in a view,
not for text typed by hand. *Log of finished tasks*, among the automation starters, is an
example to copy.

## Go to a linked record

A value taken from another table (`client:choice(from clients.name)`) shows a small arrow
when you point at it. Click the arrow to go to that client's own line. When the clients are
a table of a database there is no line to go to: the arrow opens a small card with that
client's record instead.

## Other ways to see the same records

Say how the block shows after its name, or show it again anywhere with a `view:` line:

````
```data tasks as board by status
…
```

view: tasks as table sort due filter not done sum hours
view: tasks as calendar
````

![A board of tasks: three columns by status, cards you can drag, and buttons for the other views](../images/guide-board.png)

`as` takes `table`, `cards`, `board`, `list`, `calendar`, `gantt`, `chart`, `form`, `stats`, `heat`, `map` or `flow`. After it, add
`by COLUMN` (board columns), `group COLUMN`, `sort COLUMN [desc]`, `filter …`, `search …`, `columns a, b`,
`sum|avg|min|max COLUMN` or `count`. The view's own buttons do the same, and **Save view**
writes them into its line. `plain` draws the view as part of the page, with no buttons and
sums as bare figures: the lines of an invoice, say.

The bar over a view is always in the same order: its name and how many records, the kinds of
view, **Search**, **Filter**, **Sort**, **More**, and **+ New** last. **Sort: as written** keeps
the order of the text. Sort is left out where it changes nothing: a table (sort from a column's
header), a calendar, a chart, Days, Tiles, a map and a form. **Tiles** and **Days** are offered
beside the other kinds when a view is written as one of them. On a phone the bar takes two rows:
the name, then the kind as one list, a search button, **More** (Filter, Sort and the rest) and
**+ New**.

### Run work on a board

````
```data tasks as board by status group owner limit doing 2 tone risk
title, status:choice(todo|doing|review|done), owner, risk:choice(low|blocked), rank:number
Paint the hull, doing, Ada, low, 1
Order the sails, todo, Bo, blocked, 2
Fix the winch, todo, Ada, low, 3
```
````

Drag a card to another column with the mouse. On a phone, press and hold the card, then drag
it. Drop it between two cards to put it there. With the keyboard, Alt+Left and Alt+Right move
the card to the next column, and Alt+Up and Alt+Down move it up or down. Each move is one
step to undo.

- `group owner` gives each owner a lane across the columns. Drag a card into another lane to
  give it to someone else.
- `limit doing 2` shows the column's count as `3/2` and marks it red when it holds more. A
  number alone, `limit 4`, is every column's limit.
- `tone risk` colours each card by its risk: blocked is red, done is green.
- The arrow in a column's head folds it shut, and the board remembers it while the document
  is open.

The order lives in a number column called `order`, `rank` or `position`, when there is one: a
dropped card gets a number between its neighbours'. Without one, the record's line moves in the
text. A sorted view keeps its sort, so clear the sort to order cards by hand.

When a flow follows the board's column (`set track=tasks column=status`), the columns a card
may not go to are dimmed while you drag it. Drop it there and the board says why, and nothing
changes.

### Draw records as a diagram

`as flow` draws the records as boxes joined by arrows: what each waits for (`after`), who
reports to whom, the legs of a trip. Its button in a view's bar is **Diagram**, so it is not
taken for a `flow` block or a flow that runs.

````
```data people
name, manager, role
Ada, , Owner
Bo, Ada, Chef
Cy, Ada, Host
Di, Bo, Cook
```

view: people as flow down link manager columns name, role
````

This draws an org chart. Each person is a step under their manager, and each manager is
centred over the people who report to them. `columns name, role` puts the role under each name.

- `link COLUMN` names the column the arrows come from. Without it, the view looks for a column
  called `after` (or `depends on`, `blocked by`).
- `as flow down` runs the arrows down the page, `as flow across` from left to right.
- `group` puts the steps in lanes, and `by` colours them. Without `by`, the first choice
  column colours them.

To keep the arrows in a table of their own, name that table:

````
```data legs as hidden
from, to, label
Harbour, Market, ferry
Market, Old town, tram
```

view: stops as flow across link legs
````

Each record of `legs` is an arrow from its `from` to its `to`, with its `label` on it. A name
that is a value of another table (a `choice(from …)` column) becomes a grey step of its own. A
name found nowhere is listed under the diagram, so a typing slip does not go unnoticed.

Click a step to pick its record in every view, and double-click it to open the record. To add
an arrow, press **Join**, click the first step, then the second. Join writes the link column,
or adds a record to the table of links. Joining the same two steps again takes the arrow out.

### Plan on a calendar

````
```data outings as calendar by start to end
what, kind:choice(sail|race|meet), start:date, end:date
Round the bay, sail, 2026-09-14T10:00, 2026-09-14T12:30
Autumn regatta, race, 2026-09-18, 2026-09-20
Crew supper, meet, 2026-09-18T19:00, 2026-09-18T21:00
```
````

**Month**, **Week**, **Day** and **Agenda** in the calendar's head choose how it shows. A
record over several days is one bar across them, and a record with a time sits in the hours of
the week and the day. **Today** comes back to today, and the date box goes to any day.

- Drag a record to another day, or in the week to another hour. Drag its end to make it longer
  or shorter. Each move is one step to undo.
- With a record picked, Alt and the arrow keys move it a day, a week, or a quarter of an hour.
- Click an empty day, or an empty hour, to add a record that starts there.
- On a phone the calendar opens as an agenda: the days that have records, one line each.

The week starts on the first day of the week where you are. Dates written as links (`+2wd`,
`&`) stay links when you drag them.

### One colour for a status, everywhere

The records' status colours them in every view: a card on a board, an event on the calendar, a
bar on the timeline, a step of a flow and a pin on a map. Done is green and blocked is red.
Other values take a colour each, in the order of their choices. To colour by another column,
write `tone` and its name:

````
view: outings as board by kind tone status
````

Each view has the same legend under it. Press a value there to show only those records, and
press it again to show them all.

### Colour the records that need you

A highlight colours, bolds or marks the records that pass a test. Write it after `when`: a
test, `->`, and what it does.

````
view: tasks as table when due < today -> red
````

The test is a filter, with `is`, `is not`, `is empty` and `is not empty` as well. After `->`
come a colour (`red`, `green`, `#e5484d`), `bold`, `faded`, `strike` or `mark`, which puts a
small ! before the record's title. A highlight colours the record in every view of it, so a
late task is red on the board and the calendar too.

More highlights follow the first, each after a comma:

````
view: tasks as table when due < today and status is not done -> red mark, when total > 1000 -> bold in total, when owner is empty -> faded
````

`in total` changes only that cell of a table. The comma is there for you to read: the view
finds where a highlight ends without it.

**Highlight** in the view's buttons (under **More** until the view has one) lists the
highlights, takes them out, and makes new ones from a column, a test and a colour: **Add a
highlight**. Each one is written into the view's line.

More: a column of a linked table is read through its link. With `after:choice(from
phases.name)`, `when after.end > due -> red` marks a task whose phase ends after it is due. A
highlight that cannot be read is said under the view, and the others still apply.

### Put a button in each row

To mark a plant watered from the table of plants, add `button`, a label, `runs`, and the
name of an action:

````
view: data/plants.csv as table columns name, room, "next due" button Watered runs watered
````

Each row now ends with a **Watered** button. Pressing it runs `actions/watered.self` for that
row's record, and the action reads the record's cells by their column names: `{name}`,
`{room}`, `{next-due}`. It gets the record as it is when you press: type a score into a row,
press its button, and the action has the score. When the action changes the file, the view
shows the change at once.

The first time a button runs an action in a folder, the app shows what it will do and asks
you to allow it, as for any action. More buttons follow the first, each after a comma:

````
view: tasks as cards button Done runs finish, button "Move to next week" runs later
````

A table has its buttons in a column at the end. Cards, a board and a list have them at the
foot of each card or at the end of each line. A calendar, a timeline, a chart and a form
draw none.

More: quote a label that holds a word of the view, such as `as` or `sort`. The action can be
a flow too: `button Process runs flow:orders`. A static page and another program that reads
the file show the records without the buttons. See [Automations](automations.md) for writing
the action.

### Lay out a form

A form shows one field per column. To group the fields and put several on a line, add
`layout` to the view's line:

````
```data quotes as hidden
client:text required placeholder 'Harbour Co', email:text help 'The quote is sent here', status:choice(draft|sent|won) default draft, due:date, hours:number, rate:number, notes
```

view: quotes as form layout Client: client | email, Terms: status | due, hours | rate, notes
````

- A comma starts a new line of the form. `|` puts fields side by side on one line.
- A word with a colon is a group's heading: `Client:`. Put a heading of several words in
  quotes: `"Billing address":`. A group holds until the next heading.
- A column the layout does not name is left out of the form.
- `help 'TEXT'` after a column's type puts a line under its field. `placeholder 'TEXT'` shows
  greyed in the field while it is empty. Both go in single quotes.

A form picks a control from each column's type:

| Column | In a form |
|---|---|
| `choice(a\|b\|c)` with up to five short values | buttons side by side |
| a longer choice, or `choice(from clients.name)` | a list to pick from |
| `rating` | stars to click |
| `toggle` | a switch |
| `date` | a field you type in (`2w`, `fri`), with a calendar button |
| a calculated column | its value, worked out as you type |

When you pick from another table, a few of that record's other fields show under the field,
and a calculated column that reads it (`total = hours * client.rate`) follows at once.

### A long form: sections, steps, and fields that depend

Write `sections` or `steps` after `as form`:

````
view: firms as form sections layout Who: name | kind, vat, Where: street | city
view: firms as form steps layout Who: name | kind, vat, Where: street | city
````

- **Sections** fold each group. The one you are in is open. The others are a line each,
  with what they hold and a tick, or how many fields are still to fill.
- **Steps** show one group at a time, with a numbered bar, **Back** and **Next**. A step
  opens once the ones before it are filled in properly. A new record is added on the last.
- **Both:** in steps, name a group `"Delivery > Address":` and `"Delivery > Contact":`. They
  are two sections of the step Delivery.

To ask for a field only when it applies, write `if` and a test after its type:

````
name:text required, kind:choice(firm|person), vat:text if kind = firm required
````

`vat` shows only for a firm, and is required only then. For a person it is saved empty.
A group, section or step whose fields all stay hidden is left out too.
The test reads like a filter: `if not paid`, `if total > 1000`, `if kind = firm or kind = trust`.
A column a form should never show, such as an id, takes `hidden`.

To show a whole group only when a test holds, write the test in brackets after the
group's name, in quotes:

````
view: firms as form layout Who: name | kind, "Tax (if kind = firm)": vat | reg, Other: note
````

The group Tax, with everything in it, is there only for a firm, and the form does not ask
for its fields while it is away. This is the form's doing: a column that must be filled
only for a firm still takes `required if kind = firm` itself, so that every view agrees.

When a field picks a record of another table, a form shows a few of that record's other
fields under it. Write `linked card` on the view's line to show all of them as a small
card, or `linked none` to show none: `view: jobs as form linked card`.

### A form for someone who does not have Selfscribe

Put the caret in a table and run **Save a table's form as a page…** from the command
palette. It saves one `.html` file: the table's columns as a form. Send the file to
whoever should fill it in. It opens in any browser, on a phone too, and needs no network.

They fill it in as often as they like, then press **Get the answers**, which saves a
`.csv`. Its first line is your table's own, so when it comes back you paste its records
into the table (Manager → Data → New → Text you paste, or under the table's last line).

The page keeps to `required`, `min`, `max` and `pattern`. A choice from another table
(`client:choice(from clients.name)`) is a list of that table's values as they are when the
page is made. The page does not have fields shown on a test or lines of records, and it sends
nothing by itself: the file comes back by mail or a shared folder.

### A form for a table kept in a file

When the table is a `.csv` file the document shows, put the caret on the line that shows it,
`view: data/picks.csv as table`, and run any of the form commands below. The form asks for
the file's columns, and each answer is a line at the end of the file. A document with no table
of its own makes the form of the first `.csv` file it shows. Answers that come back as a
`.csv` page paste at the end of the file.

### A form people nearby fill in from a link

In the desktop app, put the caret in a table and run **Share a table's form on your
network…**. It gives an address such as `http://192.168.1.20:47420/live/K7M2QX` and
copies it. Anyone on the same Wi-Fi or network opens it in a browser, on a phone too,
fills the form in and presses **Send**. Each answer is added to the table as a record
while you watch, or to the end of the table's file when the table is a file.

Windows may ask once whether Selfscribe may be reached on private networks: say yes.
Sharing ends when you run **Stop sharing the form** or close the document. Whoever has the
address can send an answer, so share it with the people it is for. It does not reach
across the internet.

### The same form from anywhere, through a Cloudflare Tunnel

While a form is shared, press **Also reach it from anywhere…** on the notice, or run **Collect
answers: the shared form from anywhere…**. Choose how, then press **Reach it from anywhere**. The
dialog shows the public address, copies it, and counts the answers that came through it.

- **Quick, no account.** The address looks like
  `https://quiet-river-lamp-moon.trycloudflare.com/f/K7M2QX`. It changes each time you start
  the tunnel.
- **On your own domain.** The address is a name you choose, such as
  `https://form.harbour.example/f/K7M2QX`, the same each time. Paste your Cloudflare account ID
  and an API token with **Account › Cloudflare Tunnel › Edit** and **Zone › DNS › Edit**. The app
  makes the tunnel and its DNS record on your account.

Both use `cloudflared`, Cloudflare's own program, installed on this computer. When it is not
installed, the dialog says so and links to Cloudflare's download page. Selfscribe never
downloads it.

Answers arrive only while this app is open and the form is shared. Nothing is kept on any
server: each answer goes straight into your document. **Stop the tunnel**, **Stop sharing**, closing
the document and quitting the app all stop `cloudflared`. For a form that must stay up while
your computer is off, use **Collect answers: always on, with Cloudflare…** instead.

**What the internet can reach.** Only the form's page and its answers come through the tunnel.
The live-document sharing of this app does not. Each answer is checked before it reaches the
document:

- a hidden field that only robots fill in
- a few seconds between opening the page and sending it
- five answers per connection in ten minutes, and 500 a day

### A form anyone can fill in, online

In the desktop app, put the caret in a table and run **Collect answers: always on, with
Cloudflare…**. The form goes to a public address on your own Cloudflare account, such as
`https://harbour-signup-form.pages.dev`. Anyone with the address fills it in, from anywhere,
and each answer comes back to the table as a record, or as a line at the end of its file.

The first time, make a Cloudflare API token with **Account › Cloudflare Pages › Edit** and
**Account › D1 › Edit**, paste it with your **Account ID**, and press **Put online**. The free
plan is enough.

Answers wait on your Cloudflare account until the app takes them in. It checks every ten
minutes while the document is open, and **Check now** checks at once. The dialog counts the
answers taken in. Each answer is added once, even after a restart.

The form keeps to the table's columns: required fields, choices, numbers and their limits,
email addresses and dates. Robots are turned away by a hidden field and by refusing answers
sent within seconds. One connection can send five answers in ten minutes, and the form takes
500 a day.

**What is kept where.** The form page and a small program that checks each answer run under
your Cloudflare project. Answers wait in a database on your account, and nothing goes through
Selfscribe. Once taken in, an answer is in your document and stays on Cloudflare too.
**Delete taken-in answers from Cloudflare** removes those copies.

**To stop it,** press **Take the form down…**. That deletes the project, the database and every
answer still in it. The records already in your table stay. After you add or change columns,
press **Put online again** so the form asks for them.

### Pick from another table: batches, colours, prices

A column that picks from another table opens a list of that table's records. Each record is
a row with its other fields, so what differs is in view. Type to find by any of them.

````
```data stock
item, group, colour, stock:number, price:number
Oak plank B12, In stock, Honey, 40, 18.50
Oak plank B14, In stock, Smoked, 12, 19.00
Oak plank, To order, Any, , 21.00
```
````

Each batch is a record. A column called `group` puts the records under headings in the list
("In stock", "To order"). Typing `smoked` finds the smoked batch.

### Lines: a quote and what is on it

A record can hold lines: the records of another table that name it. Write that table's name
on a line of the layout by itself.

````
```data lines
quote:choice(from quotes.title), group, item:choice(from stock.item) required, qty:number default 1, price = item.price, total = qty * item.price
Deck for the quay, Materials, Oak plank B12, 30
```

```data quotes
title:text required, client, sum = sum(lines.total)
Deck for the quay, Harbour Co
```

view: quotes as form layout title | client, Lines: lines, sum
````

- Open a quote in the form and its lines are rows under it. Change a field and leave it, or
  press Enter: the line is written.
- The empty row at the end is the next line. Pick its item and it is added.
- `price` and `total` are worked out per line as you type. Numbers are added up under the
  lines, and the quote's own `sum` follows.
- A column called `group` in the lines gathers them ("Materials", "Labour"). **New group…**
  starts another.
- The lines are ordinary records of `lines`: a `view:`, a chart, a pivot or a mail merge
  reads them like any other table.
- A new quote needs no saving first. Type its first line: the quote is added, then the line.
- To move a line, drag it by the dots at its left, or press Alt and Up or Down in any of its
  fields. It takes the group of the line it lands beside.
- To rename a group, click its name. To copy a line, press the copy button at its end.
- Printed or exported, a form shows its lines as an empty table to fill in by hand. To print
  the lines themselves, add a `view:` of their table, or use a mail merge.

### A price you can type over

To let a line's price come from the stock but be changed for one line, give the column a
type and `follows`:

````
price:number follows item.price, total = qty * price
````

- An empty `price` is the item's price. It shows greyed in the field, and `total` uses it.
- Type a price and that line keeps it. The field is marked and says what the item's price
  is now. **Reset** (the arrow in the field) empties it, and it follows the item again.
- A price changed in the stock table reaches every line that follows it. A line you typed
  over keeps what you typed.

## A list to tick, tiles, and a square per day

Three ways to show records that read at a glance, on a phone as well as on a desk.

**A list to tick.** A list that shows a yes/no column is a list to tick: a tap on a line
ticks it and writes the file. The small arrow at the end of the line opens the record.
With `group`, each group says how many of its lines are done.

````
view: doses as list group slot filter day = today columns item, amount, taken plain
````

**Tiles.** `as stats` draws the view's totals as large figures, one tile each:
`view: checkins as stats avg joints, energy, sleep`. A yes/no column the view shows is a
tile with its share and a ring that fills with it ("81%, taken: 107 of 132"). When the records also have a
date, the first tile counts the days in a row on which every record was yes. Today does
not break that run until it is over. Under the figure are the last fourteen days as
small bars, today at the right: each as high as the share of that day that was yes.

**A square per day.** `as heat by day` draws the last weeks, five at least and twelve at
most, a square for each day. With a yes/no column the square is darker the more of that
day's records are yes. With a total (`avg joints`) it is darker the larger the total.
Otherwise it is darker the more records the day has. Point at a square to read its figure.

Tiles and squares count back from today. When no record falls in the days they show, such as
a log you kept last year, they end on the latest record instead. The tile then says "days in
a row to 25 Nov 2026", and the squares say which day they end on.

**A plain view you can search.** `plain` takes the bar away. Add `find` and the view keeps
a box to search it, and under the box every tag of its `list` columns with how many
records hold it. Press a tag to see those records; press it again, or **All**, for every
record.

````
view: checkins as cards sort day desc plain find
````

In a page printed or exported, tiles and squares print as their table with the totals
under it.

## Chart the totals

To see where the money went, draw a view as a chart:

````
view: budget as chart by category sum amount
view: budget as chart line by month sum amount
view: budget as chart pie by category count
````

Each category gets a bar, and the chart changes as you edit the records. Write the type after
`chart`: `bar` (the default), `hbar`, `line`, `area`, `pie` or `donut`.

- **Categories.** `by COLUMN` gives one bar per value. A date column groups by `day`, `week`,
  `month`, `quarter` or `year` when you write one after it: `by due week`. `by month` alone uses
  the first date column.
- **Values.** `sum`, `avg`, `min` and `max` of a number column, and `count`, each make a series.
  Without one, the chart counts records.
- **Series.** `group COLUMN` splits each bar by that column's values: `as chart by month group
  category sum amount`.

Filters and searches apply first, so `filter not paid` charts only what is still to pay. Point
at a bar, or move to it with Tab, to read its value. The **Chart** button in a view's bar draws any view with a
number column this way.

When the categories are numbers too, such as `by temperature`, the chart names both axes with
their columns. A chart with the view's bar keeps the totals line under it, and a `plain` chart
shows only the chart.

## Put the dates in your calendar

To add a view's dated records to Google Calendar, Outlook or Apple Calendar, open **More** in the
view's bar and press **Save dates as a calendar file (.ics)**. It is there when the table has a
date column. The export dialog opens on **Calendar (.ics)** and lists the first events. Press
**Save calendar file…**, then import the file in your calendar app.

Each record the view shows becomes an event, with its first column as the name and the other
columns as notes. A date makes an all-day event, and a date with a time makes an hour-long one.
A view with a range, `view: trips as calendar by start to end`, makes one event from the first
day to the last.

More:

- The view's own `filter` and `search` choose the records. Records without a date are left out.
- Importing the file again updates the events rather than doubling them. An `id` column keeps
  each event the same even when you rename it.
- The export dialog, from **Export…** over a view, has the same choice.

## Data kept in files

In a folder, a view can show a `.csv`, `.tsv` or `.json` file next to the document:
`view: expenses.csv as table sum amount`. Edits go back into that file. A table in a file
can total another file's rows (`sum("data/picks.csv".points)`), and the form commands make a
form of a `.csv` file whose line the caret is on.

The **Data** section of the Manager lists the data files of the folder, with how many
records each holds and its columns. **Show it here** writes the `view:` line for you.

## Examples to open

*Book club* (stars averaged into a score), *Habit tracker* (a switch per day), *Invoices*
(lines that total), *Household budget* (exact sums) and *Sales dashboard* (tiles and charts
worked out from orders) are in **File › New… › Examples**. *Kanban board* is a board in lanes
with a limit and a rule. *Event planner* shows one set of records every way at once: a board,
a calendar, a timeline, a diagram of what waits for what and a map, with a rule that colours a
job nobody owns in all of them.
