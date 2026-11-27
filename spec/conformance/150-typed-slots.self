~~~ selfscribe
line    - _      -> li  group ul  nest
line    _#. _    -> li  group ol  nest  group-start=_#
line    _#) _    -> li  value=_#  data-n="no. _#"
line    _ = _    -> p   data-x=_#
word    https://_  -> a  href="https://_1"  keep  url
word    www._      -> a  href="https://www._1"  keep  url
word    #_         -> span.tag  url
inline  [_]       -> span  data-n=_#
inline  `_`       -> code  verbatim
inline  <_>       -> span  url
inline  [_](_)    -> a  href=_2
~~~
5. five
6. six
   1. inner starts at one
   2. two

- bullet

1. one
2. two

12) twelve

Read https://example.com/a/b?q=1&r=2#top, or (see https://en.wikipedia.org/wiki/Tide_(sea)).
And www.example.org/path. Not this: http://x, nor `https://code.example`.
Quoted "https://quoted.example/x" and https://trail.example/x... done.
A link's text is not linked again: [https://a.example](https://a.example).
