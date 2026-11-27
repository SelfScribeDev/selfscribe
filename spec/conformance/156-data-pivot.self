~~~ selfscribe
use data
~~~
```data sales as hidden
item, region:choice(north|south|east), quarter, amount:number, sold:date
Nails, north, Q1, 40, 2026-01-10
Glue, north, Q2, 15, 2026-04-02
Paint, south, Q1, 22, 2026-02-11
Nails, south, Q1, 8, 2026-03-01
Rope, south, Q3, 30, 2026-08-20
Tape, , Q2, 5, 2026-05-05
total, north, total, 1, 2026-06-06
```

```data pivot from sales per region across quarter sum amount as table sum total
```

view: pivot as chart by region sum Q1

```data counts from sales where amount > 9 per quarter across region
```

```data latest from sales per region across quarter max sold
```

```data both from sales per region across quarter sum amount count
```

```data wrong from sales per region across nothing sum amount
```

```data bare from sales per region across
```

```data echo from echo where amount > 1
```
