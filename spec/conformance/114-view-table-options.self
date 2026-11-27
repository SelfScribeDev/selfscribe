~~~ selfscribe
use data
~~~
```data costs as hidden
item, cat:choice(food|rent|fun), amount:number, when:date
Rent, rent, 900, 2026-09-01
Bread, food, 3.20, 2026-09-03
Cinema, fun, 12.5, 2026-09-05
Cheese, food, 7, 2026-09-02
```

view: costs sort amount desc columns item, amount page 2 sum amount count
view: costs group cat sort when filter cat != rent search a title "Food and fun"
