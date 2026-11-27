~~~ selfscribe
use data
~~~
```data n
a, b:number
x, 1
```
```data n
a
```
```data 9bad as nope
a
1
```
view: missing as table
view: sqlite ./crm.db "select * from people"
view: n as grid sort zz page 0 sort b
view: n filter b > ten
view: n filter (a = x and
view: n as board
view: n as calendar by a
view: n sum a columns a, q
