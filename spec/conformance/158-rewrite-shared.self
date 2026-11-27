~~~ selfscribe
use markdown
use 158-rewrite-shared.base.self
rewrite inline {{_}} -> math
rewrite block ``` table ... ``` -> data
rewrite block ``` times ... ``` -> pre
  line  _ at _  ->  _2 _3
  later -> x
~~~
``` ferry
Harbour at 09:10
Island at 09:40
```

``` times
Quay at 10:00
```

``` table
a,b
```
