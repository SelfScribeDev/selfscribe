~~~ selfscribe
use data
~~~
```data expenses as chart by kind sum amount
item, kind:choice(home|food|fun), amount:number, date:date
Rent, home, 950.00, 2026-07-01
Groceries, food, 80.50, 2026-07-12
Cinema, fun, 24, 2026-09-03
Market, food, 19.50, 2026-09-20
Snacks, , 5, 2026-09-21
```

view: expenses as chart sideways filter amount > 10
