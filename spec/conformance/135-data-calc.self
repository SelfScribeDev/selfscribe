~~~ selfscribe
use data
~~~
```data clients as hidden
name, email, rate:number
Harbour Co, ops@harbour.example, 80
Tide Ltd, hi@tide.example, 95.50
```
```data jobs columns job, start, review, due, days, hours, total, email
job, client:choice(from clients.name), start:date, review:date = start + 3w, due = start + 10wd, days = due - start, hours:number, total = hours * client.rate, email = client.email
Survey, Harbour Co, 2026-09-11, 12
Report, Tide Ltd, 2026-01-31, 2.5
Draft, , , 1
```
view: jobs as table columns job, due sort due filter due < 2026-10-01 sum total
