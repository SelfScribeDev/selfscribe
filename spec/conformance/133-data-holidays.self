~~~ selfscribe
use data
set holidays off
~~~
```data off as hidden
day:date, to:date
2026-12-24, 2026-12-26
2027-01-01,
```
```data t columns task
task, due:date
a, 2026-12-28
b, 2027-02-01
```
view: t columns task filter due <= today+10wd
view: t columns task filter due >= today-1m and due < today+2w
