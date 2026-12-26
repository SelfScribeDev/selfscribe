~~~ selfscribe
palette
  warm  #c2410c  dark #ff8a4c
  gold  #b08d00
line   ! _   -> p.alert   { bold warm pill; letter-spacing: 1px }  as alert
line   ? _   -> p.ask     { on warm  pad 0.2em 0.6em }  as ask
line   + _   -> p.sun     { white on warm to gold down  round 8px }  as sun
line   ~ _   -> p.gold    { gold  #333 dark #eee 50% }  as gold
line   > _   -> p.card    { pad 2em  card warm  line left 4px warm }  as card
word   NEW   -> span.chip { chip crimson  semibold  raise 0.1em }
class  crumb::after  { text " › "  faint }
class  row   { row nowrap  gap 1em  pack spread }
rule tag
  where  word
  match  TAG
  out    span.tag
  style  label gold; transform: rotate(-1deg)
line   * _   -> p.typo    { blod  size big  font-weight 600  italic }  as typo
~~~
! Style words stand for CSS.

? Text on a colour reads on it.

+ A gradient from warm to gold, down.

~ A palette name wins over the CSS colour of that name.

> Words written before a card are kept.

NEW in the TAG box.

* Problems point at the braces; the rest still applies.
