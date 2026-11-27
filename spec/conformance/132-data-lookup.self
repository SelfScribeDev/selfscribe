~~~ selfscribe
use data
~~~
```data clients as hidden
name, city
Harbour Co, Porto
Tide Ltd, Leith
Harbour Co, Faro
```

```data jobs
job, client:choice(from clients.name), city:suggest(from clients.city), owner:suggest(from people)
Guide, Harbour Co, Porto, Ana
Map, Nobody Inc, Leith,
```

```data broken
a:choice(from nowhere), b:suggest(from clients.phone)
x, y
```
