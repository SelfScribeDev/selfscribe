~~~ selfscribe
use markdown

# ---- Headings ----
line  !! _  -> h2
line  ! _   -> h3

# region Callouts
# ---- Notes ----
line  NOTE: _  -> aside.note
#region nested
line  TIP: _  -> aside.tip
# endregion
# endregion

# region never closed
inline  ==_==  -> mark

~~~
! Hello
