~~~ selfscribe
word  @_     -> span.mention
word  @ana   -> strong
word  #_     -> a.tag  href="#_1"  keep
word  #_/_   -> span.path  title="_2"
word  $_     -> span.money  keep
word  _%     -> span.pct
word  v_     -> span.version
word  TODO   -> mark
word  _      -> b
word  #_#    -> i
word  _:_:_  -> i
~~~
Meet @ana and @bob at @9:30, then @Zoë. Write to email@host, not @-x.

Buy #groceries and #food/fresh/veg. Tickets $12.50; 50% off (v1.2).

TODO: check @ana.b and x#tag and \@esc.
