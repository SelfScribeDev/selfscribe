~~~ selfscribe
# Colour-coded comment lists. The origin of Selfscribe.
set  title  Comments
# Each colour has a shade for light pages and one for dark pages, so every kind reads on both.
palette
  critical   #b42318  dark #ff8a80
  question   #175cd3  dark #8ab8ff
  info       #1d5f8a  dark #8ecbf0
  highlight  #8a5a00  dark #f5c451
  done       #5f6b7a  dark #a3adb9
  comment    #59636e  dark #a4acb6
  todo       #a14a00  dark #ffab61
line    // ! _   -> p.critical   { color: var(--critical);  font-weight: 600 }  as critical
line    // ? _   -> p.question   { color: var(--question) }                     as question
line    // ~ _   -> p.info       { color: var(--info) }                         as info
line    // * _   -> p.highlight  { color: var(--highlight) }                    as highlight
line    // - _   -> p.done       { color: var(--done); text-decoration: line-through }  as done
line    // _     -> p.comment    { color: var(--comment) }                      as comment
word    TODO:    -> span.todo    { color: var(--todo); font-weight: 600 }
word    FIXME:   -> span.fixme   { color: var(--critical); font-weight: 600 }
word    NOTE:    -> span.note    { color: var(--info); font-weight: 600 }
~~~
