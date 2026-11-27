~~~ selfscribe
use data
set currency €
~~~
```data sales as hidden
day:date, region:choice(north|south), revenue:number, orders:number
2026-07-03, north, 1200, 4
2026-07-19, south, 845.50, 3
2026-08-02, north, 2310, 6
2026-08-21, south, 12500, 9
```

view: sales as chart hbar by region sum revenue plain

view: sales as chart by day month sum revenue, orders

view: sales as chart donut by region sum orders plain
