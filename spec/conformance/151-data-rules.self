~~~ selfscribe
use data
~~~
```data tasks as list
task:text required unique, status:choice(todo|done) default todo, finished:date when status = done then today else '', note:text hidden, id:number readonly
Brief, done, 2026-10-01, internal, 1
, todo, , , 2
brief, todo, , , 3
```

```data bad
a:number default lots, b:text when nothing = 1 then x, c:text sometimes, d:text when a > 1, e:number = a * 2
1
```
