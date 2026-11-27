~~~ selfscribe
use ./look.self
~~~
# Results

Type the goals into a match's row as it goes, then press **Full time**. Its picks earn their
points from then on.

view: data/matches.csv as table filter not "full time" sort id columns home, "home goals", "away goals", away button "Full time" runs full-time plain

## Played

view: data/matches.csv as table filter "full time" sort id desc columns id, round, home, score, away, city plain

---

## How this screen works

Both tables are views of `data/matches.csv`. The first keeps the matches that are not over,
and the goals you type there are written into the file. **Full time** runs
`actions/full-time.self` for that row's match: it ticks `full time`, copies the match as a
line for the bracket on the Matches screen, and says it is done.

The first time you press **Full time**, the app shows what the action will change and asks
you to allow it.

```style
.v-table td.v-calc { font-style: normal; font-weight: 750; color: inherit; font-variant-numeric: tabular-nums }
```
