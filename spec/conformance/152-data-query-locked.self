~~~ selfscribe
use data
~~~
```data jobs as hidden readonly views table, cards
job, client, hours:number, done:bool
Survey, Harbour Co, 12, no
Menu, Cafe Luna, 4, yes
Plans, Harbour Co, 30, no
```

```data open from jobs where not done and hours > 5 as list locked
% job, cost = hours * 10
```

view: jobs
view: jobs as board unlocked views none
view: open as table sum cost

```data loop from pool where hours > 1 as hidden
```

```data pool from loop as list
```

```data nowhere from missing where x = 1
```
