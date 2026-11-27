~~~ selfscribe
inline  *_*          -> em
block   ::: ... :::  -> div
block   ``` ... ```  -> pre  verbatim
scope s
inline  *_*          -> b
~~~
:::
@scope s
*a*
:::
*b*
```
@scope s
```
  @scope s
*c*
