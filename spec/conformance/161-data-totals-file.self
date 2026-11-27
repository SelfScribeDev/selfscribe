~~~ selfscribe
use data
~~~
view: 161-players.csv as table sort points desc

```data picks from 161-picks.csv as hidden
```

```data players from 161-players.csv
% name, again = sum(picks.points), lost = count(nobody)
```
