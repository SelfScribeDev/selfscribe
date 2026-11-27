~~~ selfscribe
use data
~~~
```data jobs
job, client:choice(from 155-shop.sqlite/clients.csv name), hours:number, cost = hours * client.rate
Survey, Harbour Co, 12
Menu, Cafe Luna, 4
```

```data notes
note, about:choice(from 118-data-files.csv)
Call back, x
```
