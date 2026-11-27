~~~ selfscribe
use data
set currency £ without tips
set dates weekday for due
~~~
view: plan as stats sum spent, left, count plain

```data bills group category sum amount, tips
item, category:choice(from plan.category), amount:number, tips:number, due:date, paid:bool, cleared = if(paid; amount; 0.00)
Rent, Home, 1095.00, 0, 2026-09-01, yes
Energy, Home, 96.40, 0, 2026-09-12, no
Concert, Fun, 2058.50, 12, 2026-10-27, no
```

view: bills as list columns item, amount, due filter not paid sum amount avg amount

```data plan as table plain sum planned, left when left < 0 -> red, when left > 200 -> bold in left
category, planned:number, spent = sum(bills.cleared), left = planned - sum(bills.amount)
Home, 1480.00
Fun, 150.00
```
