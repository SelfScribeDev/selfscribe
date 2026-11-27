~~~ selfscribe
set step set-cell data/matches.csv id = {id} | full time = yes
set step copy {home} {home-goals} - {away-goals} {away}
set step notify Full time: {home} {home-goals}–{away-goals} {away}. The line for the bracket is copied.
~~~
# Full time

Runs when you press **Full time** in a row of the table on the Results screen. The button
gives the action that row's record: its `id` is `{id}`, its goals are `{home-goals}` and
`{away-goals}`.

1. `set-cell` finds the match in `data/matches.csv` whose `id` is that one, and ticks its
   `full time`. Every pick of the match works out its points from then on.
2. `copy` puts the result on the clipboard as a line for the bracket, such as
   `🇧🇷 Brazil 2 - 1 🇪🇸 Spain`. Paste it under its round on the Matches screen.
3. `notify` says it is done.
