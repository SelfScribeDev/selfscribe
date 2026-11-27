~~~ selfscribe
rule item
  where  line
  match  - _
  out    li
  group  ul
  nest
  input  checkbox checked
rule
  where  line
  match  | _ |
  out    tr
  group  table
  split  "|" td
rule
  where  inline
  match  `_`
  out    code
  verbatim
rule
  where  inline
  match  =_=
rule
  where  inline
  match  ~_~
  out    s
  colour red
  keep
  bound
~~~
- a
  - b
| c | d |
`*e*` ~f~
