~~~ selfscribe
use data
~~~
```data expenses as hidden
item, amount:number, date:date
Rent, 950.00, 2026-07-01
Groceries, 80.50, 2026-07-12
Cinema, 24, 2026-09-03
Market, 19.50, 2026-09-20
Refund, -12, 2026-10-02
Lost receipt, 7,
```

view: expenses as chart line by month sum amount avg amount title "Spending by month"

view: expenses as chart area by date week count

view: expenses as chart by item month
