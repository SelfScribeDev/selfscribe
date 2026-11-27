~~~ selfscribe
set  title  Form
use  markdown
scope form
line    ? _        -> label  input=text
line    [ ] _      -> label  input=checkbox
line    ( ) _      -> label  input=radio
inline  {{_}}      -> var
~~~
