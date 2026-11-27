~~~ selfscribe
# The match centre: everyone's picks, from data/picks.csv, under the matches of data/matches.csv.
use ./look.self
~~~
# World Cup pool

Six of us, from the round of 16 to the final. Three points for the exact score, one for the
right result.

## Next up

::: next
view: data/matches.csv as cards filter not "full time" sort id columns round, home, score, away, state, city plain
:::

Picks so far. They close at kickoff.

::: picks
view: data/picks.csv as cards filter not points group fixture sort match columns player, pick plain
:::

## The knockouts

```bracket
Quarter-finals
🇧🇷 Brazil 1 - 0 🇲🇦 Morocco
🇫🇷 France 1 - 2 🇪🇸 Spain
🇦🇷 Argentina 2 - 1 🇵🇹 Portugal
🇺🇾 Uruguay 3 - 1 🇨🇦 Canada
Semi-finals
🇧🇷 Brazil v 🇪🇸 Spain
🇦🇷 Argentina v 🇺🇾 Uruguay
Final
```

## Results

::: picks
view: data/picks.csv as cards filter points group fixture sort match desc, points desc columns player, pick, points when points = 3 -> green, when points = 0 -> faded page 100 plain
:::

---

## How this screen works

The scoreboards read `data/matches.csv` and keep the matches that are not over. Under them,
the picks made so far. The results read `data/picks.csv`: each match heads its picks, and
each pick shows the points it earned, green for an exact score. The points are worked out in
the file itself, so nothing here adds anything up.

The bracket is its own text, one line a match. **Full time** on the Results screen copies a
match's line, ready to paste under its round.

```style
.next .v-cards { grid-template-columns: repeat(auto-fit, minmax(16em, 1fr)); gap: 14px }
.next .v-card { padding: 14px 16px 12px; border-radius: 16px; border: 1px solid var(--line); background: linear-gradient(160deg, var(--turf), transparent 70%), var(--v-bg); cursor: default }
.next .v-card-title { margin: 0 0 12px; text-align: center; font-size: 0.72em; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--pitch) }
.next .v-card-title .v-chip-v, .picks .v-card-title .v-chip-v { padding: 0; border: 0; background: none; color: inherit; font-size: inherit; font-weight: inherit }
.next .v-card dl { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 6px 14px; font-size: 1rem }
.next .v-card dt { display: none }
.next .v-card dd:nth-of-type(1) { text-align: right; font-size: 1.15em; font-weight: 700 }
.next .v-card dd:nth-of-type(2) { padding: 0.2em 0.6em; border-radius: 9px; background: var(--board); color: var(--board-text); font-size: 1.3em; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums }
.next .v-card dd:nth-of-type(3) { text-align: left; font-size: 1.15em; font-weight: 700 }
.next .v-card dd:nth-of-type(4) { grid-column: 1 / -1; margin-top: 8px; text-align: center; font-weight: 600; font-variant-numeric: tabular-nums }
.next .v-card dd:nth-of-type(5) { grid-column: 1 / -1; text-align: center; font-size: 0.8em; letter-spacing: 0.08em; text-transform: uppercase; color: var(--v-muted) }

.picks .v-col-head { justify-content: center; margin: 22px 0 8px; padding: 10px 14px; border-radius: 12px; background: var(--board); color: var(--board-text); font-size: 1.12rem; font-weight: 700; line-height: 1.3; font-variant-numeric: tabular-nums; white-space: pre }
.picks .v-col-head span { display: none }
.picks .v-cards { grid-template-columns: repeat(auto-fill, minmax(6.4em, 1fr)); gap: 8px }
.picks .v-card { padding: 7px 8px; border-radius: 10px; text-align: center; cursor: default }
.picks .v-card-title { margin: 0 0 1px; font-size: 0.82em; font-weight: 600; color: var(--v-muted) }
.picks .v-card dl { display: flex; justify-content: center; align-items: baseline; gap: 8px; font-size: 1rem }
.picks .v-card dt { display: none }
.picks .v-card dd:nth-of-type(1) { font-size: 1.2em; font-weight: 750; line-height: 1.2; font-variant-numeric: tabular-nums }
.picks .v-card dd:nth-of-type(2) { font-weight: 700; color: var(--gold) }
.picks .v-card dd:nth-of-type(2)::before { content: "+" }
.picks .v-card.has-look dd:nth-of-type(2) { color: var(--v-look) }
```
