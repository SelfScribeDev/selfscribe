~~~ selfscribe
use ./look.self
~~~
# How this app is made

> **How this screen works.** It is the lesson: the steps that build this app, each with the lines that do it. Every screen is an ordinary document of the folder. To change one, press the pencil at the top right, edit it, and choose **View › Open this folder as an app** to come back.

The teams and the host cities are real. The fixtures, the scores and the picks are sample
data, made up for this example: replace them with your own tournament.

## 1. Say what the screens are

A file called `app.self` at the top of the folder makes it an app:

```
~~~ selfscribe
set app World Cup pool
set screen Matches = matches.self | home
set screen Table = table.self | star
set screen Picks = picks.self | plus
set screen Results = results.self | check
set screen How it's made = setup.self | book
set accent #17804f
~~~
```

Each `set screen` line is a tab of the bar: its label, the document it shows, and an icon
word after the `|`. `set accent` colours the buttons and the tab you are on. Every screen
starts with `use ./look.self`, a small rulebook of the folder with the pool's colours and
the boxes its scoreboards are drawn in.

## 2. Keep the matches in a data file

`data/matches.csv` holds one line per match. Its first line names the columns:

```
id:text required unique,round:choice(Round of 16|Quarter-final|Semi-final|Third place|Final),kickoff,city,home,away,home goals:number min 0,away goals:number min 0,full time:toggle,score = …,state = …
M13,Semi-final,Tue 14 July 20:00,Dallas,🇧🇷 Brazil,🇪🇸 Spain,,,no
```

The goals stay empty until the match starts, and `full time` says when it is over. `score`
and `state` are calculated columns: `score` reads `2–1` once there are goals and `v` before,
and `state` reads `Full time`, `Playing` or the kickoff. The flags are emoji, part of each
team's name.

## 3. Let each pick work out its points

`data/picks.csv` holds one line per pick: `Ana,M13,1,2` is Ana's 1–2 for match M13. In the
file the first line is one line, separated by commas. Here its columns are one to a line:

```
player:choice(from data/players.csv) required
match:choice(from data/matches.csv) required
home goals:number min 0 required
away goals:number min 0 required
pick = concat("home goals"; '–'; "away goals")
guess = if("home goals" > "away goals"; 'home'; if("home goals" < "away goals"; 'away'; 'draw')) hidden
outcome = if(match."home goals" > match."away goals"; 'home'; if(match."home goals" < match."away goals"; 'away'; if(match."home goals" = match."away goals"; 'draw'))) hidden
points:number = if(match."full time"; if("home goals" = match."home goals" and "away goals" = match."away goals"; 3; if(guess = outcome; 1; 0)))
exact:number = if(points = 3; 1; 0) hidden
right:number = if(points = 1; 1; 0) hidden
round = match.round hidden
fixture = if(match."full time"; concat(match.home; '  '; match."home goals"; '–'; match."away goals"; '  '; match.away); concat(match.home; '  v  '; match.away)) hidden
```

- `player` picks a name of `data/players.csv`, and `match` a match of `data/matches.csv` by its id. Through it, `match."home goals"` reads that match's goals, and `match.home` its home side.
- `guess` says whether the pick is a home win, an away win or a draw, and `outcome` says the same of the match.
- `points` is the scoring: 3 for the exact score, 1 for the right result, 0 otherwise. It stays empty until the match is at full time.
- `exact` and `right` count 1 or 0, so the table can add them up. `fixture` names the match with its score, and the Matches screen groups the picks by it.
- `hidden` after a column keeps it out of a view that does not name it in `columns`. The helpers are there to be read by other columns, not looked at.

## 4. Add up the table

`data/players.csv` holds one line per player, and adds up each player's picks itself:

```
player:text unique
points = sum("data/picks.csv".points)
exact scores = sum("data/picks.csv".exact)
right results = sum("data/picks.csv".right)
```

`sum("data/picks.csv".points)` adds up `points` over the picks whose `player` names this
player: the picks point here through `player:choice(from data/players.csv)`. The Table screen
is one view of the file:

```
view: data/players.csv as table sort points desc, "exact scores" desc plain readonly
```

It sorts by points, then by exact scores, and a style block at the end of the screen numbers
the rows. Below it, `data grid from picks where points per fixture across player sum points` is
the grid of points match by match.

## 5. Draw the match centre

The Matches screen is three views and a bracket:

```
view: data/matches.csv as cards filter not "full time" sort id columns round, home, score, away, state, city plain
view: data/picks.csv as cards filter not points group fixture sort match columns player, pick plain
view: data/picks.csv as cards filter points group fixture sort match desc, points desc columns player, pick, points when points = 3 -> green, when points = 0 -> faded page 100 plain
```

The first draws a card for each match still to play. The others draw a small card for each
pick under its match, the picks made so far and then the results, newest first. `when
points = 3 -> green` marks an exact score, and `faded` a pick that earned nothing.

Each view sits in a box, `::: next` or `::: picks`, and the style block at the end of the
screen gives the boxes their look: a card's cells come in the order of `columns`, so the
style block puts the home side, the score and the away side on one line. The bracket is a
`bracket` block: under each round's name, one line a match, `🇧🇷 Brazil 1 - 0 🇲🇦 Morocco`
once played and `🇧🇷 Brazil v 🇪🇸 Spain` before.

## 6. End a match with a button

The table on the Results screen ends with `button "Full time" runs full-time`. Pressing it
runs `actions/full-time.self` for that row's match:

```
~~~ selfscribe
set step set-cell data/matches.csv id = {id} | full time = yes
set step copy {home} {home-goals} - {away-goals} {away}
set step notify Full time: {home} {home-goals}–{away-goals} {away}. The line for the bracket is copied.
~~~
```

The action reads the row's cells by their column names. A name with a space is written with
`-`, as in `{home-goals}`. The first time a button runs an action in a folder, the app shows
what it will change and asks you to allow it.

## 7. Collect the picks

- **In the app:** the form on the Picks screen is `view: data/picks.csv as form`. It adds a line to the file.
- **As lines:** a pick is a plain line, `Sam,M13,2,1`. Picks sent by message are pasted at the end of `data/picks.csv`.
- **From a phone or a browser:** the form commands make the form of `data/picks.csv`, the table file the Picks screen shows. **Save a table's form as a page…** gives a page to send, and **Share a table's form on your network…**, the shared form from anywhere and the form always on, with Cloudflare, each add a line to the end of the file for each pick sent.

There is one form for everyone, not a link per person. To keep the results to one person,
add `editors nan` to the Results table's line: anyone whose name in **Settings › Editing ›
Your name** is not Nan sees the scores and cannot change them. It keeps people who mean well
out of each other's way, and it is not a lock.

## 8. A reminder at noon

An automation is a file in `automations/` that says when to run an action. This is
`automations/noon.self`:

```
~~~ selfscribe
set when daily at 12:00
set do remind
~~~
```

`actions/remind.self` says that picks close at kickoff and opens the Matches screen.
**An automation is off until you switch it on in Settings › Automations.** It runs while the
folder is open: at noon, or when you open the folder after noon.

## Where this folder is kept

Opened from the examples, the folder is kept in memory. The buttons, the views and the
automation work there, and what you change stays until you close the folder or the app.

To keep it, press the pencil, then **Save to a folder…** in the Files panel. Open that folder
the next time, and the app opens with your pool in it.

## Try it yourself

1. On the Results screen, type 1 and 1 in the Brazil v Spain row and press **Full time**. Nan's and Priya's 1–1 earn three points each, and Priya goes top of the Table.
2. On the Picks screen, add a pick: Sam, M13, 2 and 1. It shows under Brazil v Spain on the Matches screen.
3. Add a player: a line `Kim` at the end of `data/players.csv`. Kim shows on the Table screen with no points, and in the form's list of players.
4. Start your own pool. Empty `data/picks.csv` below its first line, write your matches into `data/matches.csv`, and your family's names into `data/players.csv`.

Next: *Plant care app* is another folder that works as an app; *Book club* links tables the same way.
