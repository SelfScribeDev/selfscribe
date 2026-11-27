~~~ selfscribe
use markdown
block   ::: figure {#_} _ ... :::   -> numbered kind=figure label=_1 caption=_2
block   ::: table {#_} _ ... :::    -> numbered kind=table label=_1 caption=_2
block   ::: theorem {#_} _ ... :::  -> numbered kind=theorem label=_1 caption=_2
block   ::: satz {#_} ... :::       -> numbered kind=theorem label=_1 name=Satz
block   ::: odd {#_} ... :::        -> numbered kind=_1
block   $$ {#_} ... $$              -> equation label=_1 verbatim
inline  [@eq:_]                     -> eqref
inline  [@_]                        -> ref
~~~
The harbour is in [@fig:harbour], its tides in [@tbl:tides], and the proof rests on
[@thm:pythagoras] and [@eq:euler]. A bare label finds any kind: [@tides]. Unknown: [@fig:none],
[@nothing].

::: figure {#harbour} The harbour at dawn
A picture of boats.
:::

::: table {#tides} Tides in October
| Day | High |
| --- | ---- |
| 1   | 6:10 |
:::

::: theorem {#pythagoras} Pythagoras
In a right triangle, *a² + b² = c²*.
:::

::: theorem {#}
Unlabelled, still numbered.
:::

::: satz {#fig:x}
A theorem named in German, with a label that repeats a prefix.
:::

::: figure {#harbour} A second harbour
Duplicate label.
:::

::: figure {#bad label}
Invalid label.
:::

::: odd {#two words}
Invalid kind.
:::

$$ {#euler}
e^{i\pi} + 1 = 0
$$
