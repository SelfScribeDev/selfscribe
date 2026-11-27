~~~ selfscribe
use data
~~~
```data a json as list
[
  {"name": "Ada", "born": "1815-12-10", "langs": ["en", "fr"], "n": 3},
  {"name": "Alan", "born": null, "n": 2.5, "ok": true}
]
```
```data b as list
{"k": "x", "v": 1}
{"k": "y"}
```
```data c records as list
% name, born:date
# people
name: Grace
born: 1906-12-09

name: Linus
```
```data d as list
city	pop
Oslo	0.7
```
