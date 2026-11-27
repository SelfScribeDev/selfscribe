# A folder as an app

A folder of documents can be shown as an app: a few screens, a bar at the bottom to move
between them, and nothing of the editor around them. A screen is an ordinary document, so
making and changing an app is writing documents.

The quickest way to see one: Settings › Automations › Gallery › **A daily plan, as an
app**, then **View › Open this folder as an app**.

## Say what the screens are

Add a file called `app.self` at the top of the folder:

```
~~~ selfscribe
set app Daily plan
set screen Today = today.self | check
set screen Journal = journal.self | book
set screen Progress = progress.self | chart
set screen Setup = setup.self | settings
set accent #2f7d6b
~~~
```

| Line | What it does |
| --- | --- |
| `set app NAME` | The app's name, at the top of every screen. |
| `set screen LABEL = DOCUMENT` | A tab of the bar: its label and the document it shows. Up to five. |
| `… \| ICON` | The tab's picture: `home`, `check`, `list`, `book`, `chart`, `calendar`, `settings`, `bell`, `clock`, `heart`, `star`, `user`, `cart`, `map`, `note`, `search`, `plus`, or one emoji. |
| `set accent #2f7d6b` | The app's colour, for its buttons and the tab you are on. |

A mistake in the file is said with its line when you open the app.

## Open it, and get back

- **View › Open this folder as an app** (or run the command of that name) shows the app.
- The pencil at the top right goes back to the editor, on the screen you were looking at.
- A folder you used as an app opens as one the next time, in this browser or on this
  computer. Leaving with the pencil turns that off.
- An address ending in `?app` opens the folder as its app straight away.

On a phone the bar is at the thumb, the screen is one column, and notices sit above the
bar. On a desk the screen is a column in the middle.

## One document as a page by itself

A single document can be shown the same way, with no folder and no `app.self`:
**View › Show this document as a page by itself**. Its title is at the top, the document
shows as it reads, and the editor is away until you press the pencil.

A document that holds one form is then that form and nothing else:

````
# Sign up

```data people as hidden
name:text required, coming:toggle
```

view: people as form plain
````

Each answer is a record of the document. To send a form to someone who does not have
Selfscribe, save it as a page instead: see [Data](data.md).

## What a screen is made of

Anything a document can hold. What makes a screen feel like an app:

- **Views drawn `plain`**: no bar of buttons around them, only the records. See
  [Data](data.md).
- **A list to tick**, **tiles** and **a square per day**: see "A list to tick, tiles, and a
  square per day" in [Data](data.md).
- **A form** to add a record: `view: checkins as form plain title "How was today?"`.
- **Buttons that run actions**: `[[Took everything|took-all]]`, with the `inline` line the
  example's documents carry in their rules block.
- **Questions with buttons**, at a time of day or when a record changes: see "Ask, with
  buttons" in [Automations](automations.md).
- **Links** to other documents of the folder. A document that is not a screen opens with an
  arrow at the top that leads back.

## Give the app to someone: package it

**File › Package this app for a web host…** saves one zip. Unpack it on any web host (a
folder of a site you have, a static host): the address of that folder is the app.

- It opens straight on the app's first screen, with nothing of the editor around it.
- It has the app's own name, colour and icon, so a phone or a computer that installs it
  from the browser ("Add to Home screen", "Install") shows *Daily plan*, not Selfscribe.
- Once opened it works without a connection, every screen of it: the app fetches all of
  its own files the first time (not when the phone is set to save data).
- **What each person enters is kept in their own browser**, on their device. Nothing is
  sent anywhere. Clearing the browser's data for the site clears it.
- **Updating**: package again and replace the files on the host. People get the new
  screens the next time they open the app, and keep their records: files under `data/`
  and `.csv` files are theirs, everything else comes from the new package.

The zip holds Selfscribe itself (about 17 MB) with your folder's files beside it. Pictures
and other files that are not text are carried as they are, up to 8 MB each and 60 MB in
all; a larger one is left out and the app says which.

Package from the web app or the desktop app as you got them. A development copy cannot.

## What needs Selfscribe Pro

The app view, screens, lists to tick, tiles, squares per day, forms and charts need no
licence. Automations do: a button that runs an action, a reminder at a time of day, and a
question with buttons are part of Selfscribe Pro, as every automation is. A ready-made
example tried in a folder not saved to disk yet runs without it, so you can see it work first.

## What it is not yet

- **A packaged app keeps each person's records on their own device.** There is no shared
  copy: two people using the same address each have their own list. To share records, use
  the folder itself with [sync](sync.md), or write in it [together](together.md).
- **In a packaged app, automations need a licence on that device** (see above): the
  screens, lists, forms and charts work for anyone; buttons that run actions and reminders
  do not, for someone without Selfscribe Pro.
- **No app for a phone's store, and no single file to double-click**: the package is for a
  web host.
- **Reminders need the app open.** A time of day is noticed while the folder is open. With
  the app closed, nothing asks at that time; a question that was already waiting or snoozed
  is there again when the folder is next opened.
- **On a phone, a notification has no buttons.** It says the question; the buttons are on
  the card in the app. This has been tried in a browser at a phone's size, not on a phone.
- **Sync on a phone** is not there: [Several computers](sync.md) is for the desktop app.
- The package has been tried from a built web app on a stand-in web host in a browser at a
  phone's size. It has not been installed on a real phone.

## Next

- [Data](data.md): tables, views and forms.
- [Automations](automations.md): actions, times of day, questions with buttons.
