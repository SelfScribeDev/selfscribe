~~~ selfscribe
block  ::: box ... :::  -> div.panel  { border: 1px solid }  as box
line   !! _             -> div.box
line   - _              -> li  group ul.box
class  box  { padding: 1em }
line   ?? _             -> p  { color: teal }  as note
~~~
::: box
in the box
:::
!! other
- one
?? alone
