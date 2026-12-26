~~~ selfscribe
# Text that draws itself: {bar 70%} is a bar, {sum 347 + 589 =} shows its answer. The text stays
# what was typed, to select, copy, search and edit. Change `drawing` for another colour.
set  title  Drawings
palette
  drawing  #09706b  dark #5fd0c5
inline  {bar _}        -> span.bar       { draw bar drawing }        as bar
inline  {slider _}     -> span.slider    { draw slider drawing }     as slider
inline  {pie _}        -> span.pie       { draw pie drawing }        as pie
inline  {ring _}       -> span.ring      { draw ring drawing }       as ring
inline  {bars _}       -> span.bars      { draw bars drawing }       as bars
inline  {line _}       -> span.line      { draw line drawing }       as line
inline  {heat _}       -> span.heat      { draw heat drawing }       as heat
inline  {change _}     -> span.change    { draw change }             as change
inline  {stars _}      -> span.stars     { draw stars drawing }      as stars
inline  {dots _}       -> span.dots      { draw dots drawing }       as dots
inline  {tick _}       -> span.tick      { draw tick drawing }       as tick
inline  {switch _}     -> span.switch    { draw switch drawing }     as switch
inline  {track _}      -> span.track     { draw track drawing }      as track
inline  {tabs _}       -> span.tabs      { draw tabs drawing }       as tabs
inline  {keys _}       -> span.keys      { draw keys }               as keys
inline  {swatch _}     -> span.swatch    { draw swatch }             as swatch
inline  {cover _}      -> span.cover     { draw cover }              as cover
inline  {tally _}      -> span.tally     { draw tally drawing }      as tally
inline  {beats _}      -> span.beats     { draw beats drawing }      as beats
inline  {chords _}     -> span.chords    { draw chords }             as chords
inline  {knit _}       -> span.knit      { draw knit drawing }       as knit
inline  {dice _}       -> span.dice      { draw dice }               as dice
inline  {clock _}      -> span.clock     { draw clock }              as clock
inline  {hours _}      -> span.hours     { draw hours drawing }      as hours
inline  {sum _}        -> span.sum       { draw sum }                as sum
inline  {metric _}     -> span.metric    { draw metric }             as metric
inline  {imperial _}   -> span.imperial  { draw imperial }           as imperial
inline  {roman _}      -> span.roman     { draw roman }              as roman
inline  {morse _}      -> span.morse     { draw morse }              as morse
inline  {sort _}       -> span.sort      { draw sort }               as sort
~~~
