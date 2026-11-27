~~~ selfscribe
use markdown
use data
set style sans
set lang en-GB

# ---- The pool's colours, each with its shade for dark pages
palette
  pitch   #17804f  dark #4fd08f
  night   #10233f  dark #dce6f5
  gold    #b7811a  dark #f2c35b
  chalk   #f4f7f5  dark #16202c
  board       #10233f  dark #22344f
  board-text  #ffffff  dark #f4f7fb
  line    color-mix(in srgb, var(--night) 14%, transparent)
  turf    color-mix(in srgb, var(--pitch) 10%, transparent)

# ---- ::: next … ::: the matches still to play, as scoreboards
block  ::: next ... :::     -> div.next
# ---- ::: picks … ::: everyone's picks, a small card each, under their match
block  ::: picks ... :::    -> div.picks
# ---- ::: standings … ::: the league table, numbered; ::: grid … ::: points match by match
block  ::: standings ... ::: -> div.standings
block  ::: grid ... :::     -> div.pool-grid

# ---- The knockouts as a bracket: one line a match, Brazil 2 - 1 Japan
block  ``` bracket ... ```  -> bracket  verbatim

# ---- A ```style block at the end of a screen: CSS for that screen
block  ``` style ... ```  -> style  verbatim
~~~
# The pool's look

Every screen of the app starts with `use ./look.self`, so they share these rules: the colours,
the boxes that the scoreboards and the picks are drawn in, the bracket and the style blocks.
Change a colour here, and every screen follows.
