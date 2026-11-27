~~~ selfscribe
use data
~~~
```data clients as hidden
name, rate:number, city
Harbour Co, 80, Leith
Cafe Luna, 60, Porto
```

```data jobs as hidden
job, client:choice(from clients.name), hours:number, done:bool
Survey, Harbour Co, 12, no
Menu, Cafe Luna, 4, yes
Plans, Harbour Co, 30, no
Signs, Cafe Luna, 9, no
Stall, , 2, no
```

```data bill from jobs per client sum hours count as table sum cost
% client, rate = client.rate, cost = sum_hours * client.rate, city = client.city
```

view: bill as chart by city sum cost

```data dear from bill where cost > 1000 as list
```

```data lost from jobs per client sum hours
% client, cost = sum_hours * client.price
```
