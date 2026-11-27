~~~ selfscribe
use markdown
# A short notation for sums, read as LaTeX by the math block.
set slot @
rewrite block ``` sums ... ``` -> math
  line  @ over @    ->  \frac{@1}{@2}
  line  sum @ to @  ->  \sum_{@1}^{@2}
  first             ->  \begin{aligned}
  last              ->  \end{aligned}
set slot _
# Steps as arrows; a line no template matches stays as written.
rewrite block ::: steps ... ::: -> pre.steps
  line  _ then _  ->  _1 → _2
  line  _#. _     ->  step _#: _1
~~~
# Notation

``` sums
a over b
sum i=1 to n
x_1 + x_2
```

::: steps
  1. board
dock then sail
# not a heading here
:::

``` python
print(1)
```
