# Automations: other systems, and things that happen by themselves

A folder can fetch records from another system, send records to it, and do small jobs when
something happens: a record is added, a comment is written, a time comes. All of it is
plain text in three folders inside your folder, and nothing runs until you have read what
it will do and allowed it.

| Folder | One file is | It says |
| --- | --- | --- |
| `connectors/` | a connector | one request to a server, and where its records go |
| `actions/` | an action | steps, done in order |
| `automations/` | an automation | when to run an action |

The quickest start is a ready-made one: Settings › Automations › Gallery. Each card says
which files it adds to your folder, and Undo on the message takes them out again. "Customers
in and out" is the example this page follows.

## Fetch records from another system

A connector is a `.self` file whose rules block holds `set` lines:

```
~~~ selfscribe
set url https://crm.example/api/customers
set header Authorization: Bearer {secret:crm}
set pick data
set map id id
set map name name
set map email contact.email
set write merge id
set output data/customers.csv
~~~
# Customers, fetched
```

| Line | What it does |
| --- | --- |
| `set url` | The address. It starts with `https://` (or `http://localhost` for a server on this computer). |
| `set method` | `GET` (when left out), `POST`, `PUT`, `PATCH` or `DELETE`. |
| `set header Name: value` | A header. One line each. |
| `set body` | What is sent with a `POST`, `PUT` or `PATCH`. |
| `set type` | How the body is written: `json` (when left out), `form` or `text`. |
| `set field NAME DEFAULT` | A value of your own, used as `{NAME}`. |
| `set format` | What the answer is: `json` (when left out), `csv`, `xml` (RSS and Atom feeds too) or `text`. |
| `set pick PATH` | Where the list is in the answer: `data`, `result.items`. Leave it out when the answer is the list. |
| `set map COLUMN PATH` | A column of yours and where its value is in each item: `email contact.email`. With no `map`, every value of the item is a column. |
| `set where COLUMN OP VALUE` | Keeps the rows that pass: `=`, `!=`, `>`, `<`, `>=`, `<=`, `contains`, `has`. |
| `set sort COLUMN` | Sorted by a column; `desc` after it for largest first. |
| `set limit N` | The first N rows. |
| `set output FILE` | Where the records go: a `.csv`, `.tsv` or `.json` file, or a `.self` or `.md` document. |
| `set write` | `replace` (when left out), `append`, `merge KEY`, or `mirror KEY`. |
| `set pages N` | The list comes in pages: fetch up to N of them (1 to 100). Put `{page}` in the address (it counts 1, 2, 3 and stops at an empty page), or say with `set next` where a reply names its next page. |
| `set next PATH` | Where a reply names the next page: `links.next`, `meta.cursor`. An address there is followed, if it is on the same server. A word there is `{next}` in your address for the next request. |
| `set retry N` | How many times a request is sent again when the server cannot be reached, is slow, or answers "later" (0 to 5). Left out: twice for a fetch, never for a request that sends something. |
| `set row`, `set heading` | For a document as output: the line written per record, and the heading above them. |

`write merge id` is the one for records that live in both places. A record that is here
already gets the server's values and keeps the columns the server does not send (your own
notes). A new one is added. A record with no id yet, one you have not sent, is left alone.
The file's first line is kept as you wrote it, types included.

`write mirror id` does the same and also takes out the records the server no longer has.
It only removes when it is sure it saw the whole list: not when the server sent no records
at all (an outage often looks like that), not when the list went on past the pages you
asked for, and not when the connector keeps only some records with `where` or `limit`. In
those cases it merges, removes nothing, and the run says why.

A key or a token never goes in the file. Save it in Settings › Automations › Secrets under a
name, and write `{secret:NAME}` where it belongs. It is kept in the system keychain (desktop
app) or encrypted in the browser, and is shown as `•••` everywhere but in the request.

## Send a record, and keep the id that comes back

A connector that sends:

```
~~~ selfscribe
set method POST
set url https://crm.example/api/customers
set header Authorization: Bearer {secret:crm}
set body {"name": "{name}", "email": "{email}"}
~~~
```

`{name}` and `{email}` are the record's cells (see "Names you can use" below). A quote or a
line break inside a cell is written so that the JSON stays whole; in a `form` body, cells
are encoded as a form needs.

An action calls it, then writes into the record what the server answered:

```
~~~ selfscribe
set step call customer-out
set step set-cell data/customers.csv name = {name} | id = {reply.id} | sent = {today}
set step notify {name} sent: id {reply.id}
~~~
```

After a `call`, the answer is there for the steps that follow:

- `{reply}`: the answer as text.
- `{reply.id}`, `{reply.data.id}`, `{reply.items.0.sku}`: a value inside a JSON answer.

`set-cell` changes one record. The first part says which: the record whose `name` is this
name. The parts after it are what to set. Only that record's line in the file changes.
For a data block inside a document, name the document and the block:
`set-cell notes.self#clients name = {name} | id = {reply.id}`.

If the request fails, the steps after it do not run. If the answer holds no such value, or
no record matches, nothing is written, and the run log says which.

### When the server is out of reach

A send that could not get through is not lost. The app keeps the run with what it knew
and the step it stopped at, says so, and tries again by itself: when the folder is opened,
and then after 1, 5, 15, 60 and 180 minutes. When the server is back, the run goes on from
that step, so nothing before it is done twice, and the id is written back as it would
have been.

Settings › Automations › Run log lists what is waiting, with **Send now** and a way to
forget one. A send the server refused (a wrong key, a record it will not take) is not
kept: trying again would not change the answer. A fetch is not kept either: it fetches
again the next time it runs.

## Run it when something happens

An automation names a moment and an action:

```
~~~ selfscribe
set when record added data/customers.csv
set do send-customer
~~~
```

| `set when` | The moment |
| --- | --- |
| `record added SOURCE` | A record is added through a view. SOURCE is a data file or a data block's name; leave it out for every source. |
| `record changed SOURCE COLUMN to VALUE` | A cell changes. COLUMN and `to VALUE` are optional: `record changed quotes status to won`. |
| `record deleted SOURCE` | A record is deleted. |
| `comment added`, `comment added todo`, `comment resolved`, `comment replied` | Comments. |
| `file changed FILE` | A file of the folder changes. |
| `document saved` | A document is saved. |
| `every N minutes` | On a timer, while the folder is open. |
| `daily at 09:00` | Once a day, at that time or when the folder opens after it. |
| `schedule FILE.csv` | Once a day for each record of a table, at the time in its `at` column (`by COLUMN` names another). A record whose `on` cell says no is skipped, and a `days` cell narrows it to some days of the week: `mon-fri`, `weekdays`, `weekends`, `mon, wed, fri`. The record's cells are names for the action: `{slot}`, `{what}`. Change a time in the table and that is when it runs. |
| `open` | The folder is opened. |

Times are read on the clock of the device that runs the automation. To read them on the
clock of one place wherever the device is, add `set zone Europe/Lisbon` (the day and the
day of the week are that place's too).

An automation is off until you switch it on in Settings › Automations. The first time an
action runs in a folder, the app shows what it will do, each request with its server named,
and asks whether to allow it. **Run once** runs it this time. **Always allow in this folder**
runs it and stops asking. The action then says "Runs without asking" in Settings ›
Automations, and pressing that makes the app ask again.

A button in a document runs an action when it is pressed. Add this line to the document's
rules block, then write `[[Fetch the customers|fetch-customers]]`:

```
inline  [[_|_]]  -> span.self-button data-self-action=_2 _1
```

To run an action for one record of a table, put the button in the view's rows instead:

```
view: data/plants.csv as table button Watered runs watered
```

A press runs the action with that row's record. Each cell is under its column's name, so
`set step set-cell data/plants.csv name = {name} | last watered = {today}` changes the plant
in the row that was pressed. `{record}` is every cell, a line each, and `{text}` is the
button's label. See [Put a button in each row](data.md#put-a-button-in-each-row).

## Ask, with buttons

`notify` shows a short message that leaves by itself. `ask` shows a question that stays
until it is answered:

```
set step ask Night, 21:30\nMagnesium, 2 capsules. Fish oil, 1 softgel. | Took all = took-night | Snooze 15 min = snooze 15 | Snooze 1 hour = snooze 60 | Skip
```

The first part is the question; `\n` starts the lines under its title. Each part after it
is a button:

| Written | The button |
| --- | --- |
| `Took all = took-night` | runs the action `took-night` |
| `Snooze 15 min = snooze 15` | takes the question away and asks again in 15 minutes |
| `Skip` | closes the question |
| `reply = log-note` | is a line to type into; the action gets the words |

The action a button runs knows what was asked and what was answered: `{asked}` is the
question's title, `{answer}` the button's words or what was typed, and everything the run
knew when it asked is still there. Five buttons `1 = log-day | 2 = log-day | …` make a
rating: `log-day` reads the number from `{answer}`.

The question shows as a card in the app. When the app is not in front, the system shows a
notification with the question; the buttons are on the card. The steps after `ask` go on
at once: the answer is a run of its own, when it comes.

A question is kept with its folder on this computer. Close the app, or open another folder,
and it is there again when the folder is opened: the waiting ones at once, a snoozed one
when its time comes, or at once when that time passed meanwhile.

## The steps of an action

| Step | What it does |
| --- | --- |
| `call CONNECTOR` | Runs a connector. Its answer is `{reply}` for the steps after it. |
| `add-row FILE.csv a \| b \| c` | Adds a record at the end of a `.csv` or `.tsv` file. |
| `set-cell FILE.csv COLUMN = VALUE \| COLUMN = VALUE` | Sets cells of the record the first part matches. |
| `set-cells FILE.csv day = {today} & slot = night \| taken = yes` | The same for every record that matches. `&` joins tests that must all hold. |
| `add-rows TO.csv from FROM.csv once day, item \| {today} \| {item} \| no` | Adds a record to `TO.csv` for every record of `FROM.csv`; a cell may name a column of that record. `once day, item`: not added when a record with the same day and item is there. |
| `ask QUESTION \| BUTTON = ACTION \| …` | Asks, with buttons. See above. |
| `append FILE text` | Adds a line at the end of a file. |
| `prepend FILE text` | Adds a line at the top. |
| `write FILE text` | Replaces the file. |
| `create FILE text` | Makes the file if it is not there yet. |
| `open FILE` | Opens it. |
| `notify text` | Shows a short message. |
| `copy text` | Copies text. |

`\n` in a text is a line break. A file name may use names too: `journal/{today}.self`.
Files are always inside the folder.

## Names you can use

Always: `{today}`, `{time}`, `{now}`, `{year}`, `{month}`, `{day}`, `{weekday}`,
`{month-name}`.

From a record: each cell under its column's name (`{name}`, `{email}`; a space in the name
is written `-`), and `{source}`, `{kind}` (added, changed, deleted), `{key}` (the record's
first cell), `{column}`, `{was}` and `{value}` (the changed cell, before and now), `{who}`
(your name from Settings › Editing), `{record}` (every cell, a line each). A button in a
view's row gives its record the same way: each cell under its column's name, and `{record}`.

From a comment: `{body}`, `{quote}`, `{author}`, `{doc}`, `{status}`.

After a `call`: `{reply}` and `{reply.PATH}`.

## Look first

Every action and connector has a **Look first** button in Settings › Automations. It is a
dry run: it says what would be sent, with
secrets hidden, and what would be written, and does neither. The run log keeps what each
run did, step by step, and why one stopped.

## A server of your own

A connector asks any address you give it, so the other system can be a service on the
internet, a program on this computer (`http://localhost:8080`), or a machine of your own
behind a tunnel (see [Several computers](sync.md)). In the browser, a server must allow
requests from other sites (CORS); the desktop app has no such limit.

## What it does not do yet

- A list in pages is written once, when every page has arrived. If a later page fails,
  nothing is written and the run says which page.
- Records deleted on the server are not removed here by `merge`; use `mirror` for that.
- A changed record is sent whole, by the automation you write for it.
- What waits to be sent is kept on this computer, for this folder. It is not carried to
  another computer by sync.
