~~~ selfscribe
rule critical
  where   line
  match   // ! _
  out     p.critical
  style   color: crimson
  style   font-weight: 600
  editor  colour crimson, icon "!"
  doc     Critical item
rule
  where inline
  match *_*
  out   em
inline  **_**  -> strong
~~~
// ! Ship **now**
*x*
