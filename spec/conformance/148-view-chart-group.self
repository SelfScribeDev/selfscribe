~~~ selfscribe
use data
~~~
```data sales as hidden
region, product:choice(tea|coffee), units:number, stars:rating, day:date
North, tea, 12, 4, 2026-09-01
North, coffee, 30, 3, 2026-09-02
South, tea, 8, 5, 2026-09-02
South, coffee, 14, 2, 2026-09-03
West, tea, 3, 3, 2026-09-04
```

view: sales as chart hbar by region group product sum units

view: sales as chart pie by product sum units

view: sales as chart donut group region max stars min day
