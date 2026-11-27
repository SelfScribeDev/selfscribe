~~~ selfscribe
use data
~~~
```data tasks as board
title, status:choice(todo|doing|done), owner, hours:number
Spec, doing, Ada, 5
Tests, todo, , 3
Docs, todo, Bo,
```

view: tasks as cards columns title, owner, hours group owner
view: tasks as board by owner avg hours count
