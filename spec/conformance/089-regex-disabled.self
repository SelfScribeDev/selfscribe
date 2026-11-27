~~~ selfscribe
rule nums
  where  inline
  re     [0-9]+
  out    b
inline  *_*  -> em
~~~
*a* 123
