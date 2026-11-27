~~~ selfscribe
use data
~~~
```data clients as hidden
name, rate:number
Harbour Co, 80
Cafe Luna, 60
```

```data jobs
job, client:choice(from clients.name), hours:number, due:date, done:bool
Survey, Harbour Co, 12, 2026-10-01, no
Menu, Cafe Luna, 4, 2026-09-20, yes
Plans, Harbour Co, 30, 2026-11-05, no
Signs, Cafe Luna, 9, , no
```

```data load from jobs where not done per client sum hours avg hours min due count as table sum sum_hours
% client, days = sum_hours / 8
```

view: load as chart by client sum sum_hours

```data busy from load where records > 1 as list
```

```data wrong from jobs per nobody sum job, missing count
```
