~~~ selfscribe
# Built-in Markdown template (the 90% people write; not full CommonMark)
set  title  Markdown
set  slot   $
line    # $               -> h1              fold 1  key Ctrl+1
line    ## $              -> h2              fold 2  key Ctrl+2
line    ### $             -> h3              fold 3  key Ctrl+3
line    #### $            -> h4              fold 4
line    ##### $           -> h5              fold 5
line    ###### $          -> h6              fold 6
line    - [ ] $           -> li.task         group ul  nest  input=checkbox
line    - [x] $           -> li.task.done    group ul  nest  input=checkbox checked
line    - $               -> li              group ul  nest  key Ctrl+Shift+8
line    * $               -> li              group ul  nest
line    + $               -> li              group ul  nest
line    $#. $             -> li              group ol  nest  group-start=$#  key Ctrl+Shift+7
line    > $               -> p               group blockquote
line    | $ |             -> tr              group table  split "|" td
line    |--$|             -> hidden
line    | --$|            -> hidden
line    |:--$|            -> hidden
line    | :--$|           -> hidden
line    ---               -> hr
line    ***               -> hr
block   ``` $ ... ```     -> code lang=$1    verbatim
block   ~~~ $ ... ~~~     -> code lang=$1    verbatim
block   <!-- ... -->      -> hidden          verbatim
inline  <a id="$"></a>    -> span id=$1
inline  <a name="$"></a>  -> span id=$1
inline  ![$]($)           -> img alt=$1 src=$2
inline  [$]($)            -> a href=$2
inline  **$**             -> strong          key Ctrl+B
inline  __$__             -> strong          bound
inline  *$*               -> em              key Ctrl+I
inline  _$_               -> em              bound
inline  ~~$~~             -> del
inline  `$`               -> code            verbatim  key Ctrl+E
inline  [^$]              -> footref
line    [^$]: $           -> footnote        key=$1
line    ---page---        -> hr.self-pagebreak
# A longer fence holds examples that have fences of their own (CommonMark's rule).
block   ```` $ ... ````   -> code lang=$1    verbatim
word    https://$         -> a href="https://$1"  keep  url
word    http://$          -> a href="http://$1"  keep  url
word    www.$             -> a href="https://www.$1"  keep  url
~~~
