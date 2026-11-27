~~~ selfscribe
set step set-cell data/plants.csv name = {name} | last watered = {today}
set step add-row data/log.csv {today} | {name}
set step notify Watered {name}. Next time is on the Plants screen.
~~~
# Watered

Runs when you press **Watered** in a row of the table on the Today screen. The button gives
the action that row's record: its `name` is `{name}`, its `room` is `{room}`, and `{today}` is
today's date.

1. `set-cell` finds the record of `data/plants.csv` whose `name` is that plant, and writes
   today's date into its `last watered`. Its `next due` follows by itself.
2. `add-row` adds a line to `data/log.csv`: the day and the plant. The History screen draws it.
3. `notify` says it is done.
