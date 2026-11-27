~~~ selfscribe
line   > _     -> nav.crumbs  split "/" span.crumb
class  crumb::after  { content: " › "; opacity: 0.5 }
class  crumb:last-child::after  { content: none }
block  ::: card ... :::  -> div.card
line   ## _    -> h3
class  card h3  { margin-top: 0 }
class  card > p:nth-child(2n+1)  { color: gray }
class  card:hover  { outline: 1px solid teal }
class  card h3  { margin: 0 }
line   - _     -> li  group ul.steps
class  steps li::marker  { color: teal }
class  crumb::before  { content: "\203A"; color: gray }
class  card > p > b  { color: red }
class  card::after h3  { color: red }
class  card:focus  { color: red }
class  card:nth-child(1);x  { color: red }
class  card .x  { color: red }
class  card, p  { color: red }
~~~
> Home / Ferries / Timetable

::: card
## Saturday

Leaves at 09:40.

Back by six.
:::

- Buy tickets
- Board
