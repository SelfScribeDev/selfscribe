~~~ selfscribe
use data
~~~
```data scores
team, for:number, against:number, diff = for - against hidden, level = for = against help 'Both sides scored the same', note = concat(team; '!') required default x
Harbour, 3, 1
Quay, 2, 2
```

view: scores columns team, diff
