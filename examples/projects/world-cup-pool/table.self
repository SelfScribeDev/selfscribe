~~~ selfscribe
use ./look.self
~~~
# Table

::: standings
view: standings as table sort points desc, "exact scores" desc columns player, points, "exact scores", "right results" plain
:::

Three points for the exact score, one for the right result. Level on points, the one with
more exact scores goes first.

## Points by round

view: picks as chart hbar by player group round sum points filter points plain

## Match by match

::: grid
view: grid as table columns fixture, Nan, Ana, Tom, Priya, Jo, Sam plain
:::

---

## How this screen works

Every pick in `data/picks.csv` works out its own points. The table adds them up per player:
the block `standings` takes its records from the picks with `per player`, so it has one
record for each player and a total for each column. The chart and the grid read the same
picks. Nothing on this screen is typed in.

```data picks from data/picks.csv as hidden
```

```data standings from picks per player sum points sum exact sum right as hidden
% player, points = sum_points, exact scores = sum_exact, right results = sum_right
```

```data grid from picks where points per fixture across player sum points as hidden
```

```style
.standings .v-table { font-size: 1rem }
.standings .v-table tbody { counter-reset: rank }
.standings .v-table tbody tr { counter-increment: rank }
.standings .v-table tbody td:first-child { font-weight: 650 }
.standings .v-table tbody td:first-child::before { content: counter(rank); display: inline-grid; place-items: center; width: 1.8em; height: 1.8em; margin-right: 0.75em; border-radius: 50%; background: var(--turf); color: var(--pitch); font-size: 0.8em; font-weight: 800 }
.standings .v-table tbody tr:first-child td:first-child::before { background: var(--gold); color: var(--chalk) }
.standings .v-table tbody td:first-child .v-chip-v { padding: 0; border: 0; background: none; color: inherit; font-size: 1.05em; font-weight: 650 }
.pool-grid .v-table tbody td:first-child { font-weight: 600 }
.standings .v-table td.v-calc, .pool-grid .v-table td.v-calc { font-style: normal; color: inherit; font-variant-numeric: tabular-nums }
.standings .v-table td:nth-child(2) { font-size: 1.3em; font-weight: 800 }
.pool-grid .v-table { font-size: 0.95rem }
.pool-grid .v-table td:first-child { white-space: nowrap }
```
