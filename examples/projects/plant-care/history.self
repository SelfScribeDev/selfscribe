~~~ selfscribe
use markdown
use data
~~~
# History

view: data/log.csv as calendar by day

## Waterings per week

view: data/log.csv as chart bar by day week count plain

## Waterings per plant

view: data/log.csv as chart hbar by plant count plain

---

## How this screen works

Every press of **Watered** on the Today screen adds a line to `data/log.csv`: the day and the plant. The calendar puts each line on its day, and the charts count the lines by week and by plant.
