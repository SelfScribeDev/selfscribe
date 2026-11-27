~~~ selfscribe
use markdown
block   $$ {#_} ... $$    -> equation label=_1 verbatim
block   $$ ... $$         -> math verbatim
inline  [@eq:_]           -> eqref
~~~
Euler's identity is [@eq:euler]; see also [@eq:sum] and [@eq:none].

$$ {#eq:euler}
e^{i\pi} + 1 = 0
$$

$$ {#sum}
\sum_{k=1}^n k = \frac{n(n+1)}{2}
$$

$$ {#}
a < b
$$

$$
x
$$

$$ {#euler}
dup
$$
