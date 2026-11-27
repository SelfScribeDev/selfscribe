~~~ selfscribe
use data
~~~
```data f as hidden
name, n:number, d:date, ok:bool, s:choice(lo|mid|hi), tags:list
a, 1, 2026-01-10, yes, lo, "x, y"
b, 10, 2026-01-10T08:00Z, no, hi, y
c, , , , mid,
```
view: f columns name filter n < 5 or not n
view: f columns name filter d = 2026-01-10
view: f columns name filter d > 2026-01-10T07:00Z
view: f columns name filter s >= mid and not (tags contains x)
view: f columns name filter tags = y and ok
view: f columns name filter s = lo|hi and name != "c"
view: f columns name filter d < today
view: f columns name filter name contains A
view: f columns name filter ok != yes
