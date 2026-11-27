~~~ selfscribe
set  title  BBCode
inline  [b]_[/b]          -> strong
inline  [i]_[/i]          -> em
inline  [u]_[/u]          -> u
inline  [s]_[/s]          -> s
inline  [url=_]_[/url]    -> a href=_1
inline  [url]_[/url]      -> a href=_1 _1
inline  [img]_[/img]      -> img src=_1
inline  [color=_]_[/color] -> span style="color: _1"      as colour
inline  [size=_]_[/size]  -> span style="font-size: _1"  as size
block   [quote] ... [/quote]     -> blockquote
block   [quote=_] ... [/quote]   -> blockquote cite=_1
block   [code] ... [/code]       -> pre        verbatim
block   [spoiler] ... [/spoiler] -> details
block   [list] ... [/list]       -> ul
line    [*] _             -> li
~~~
