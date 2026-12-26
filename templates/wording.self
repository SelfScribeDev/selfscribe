~~~ selfscribe
# Marks what weakens a text: phrases worn out by use, long ways to say short things (rest the
# pointer on one for the short way), and words that hedge. Nothing is changed. Switch one off
# with `off just`, or add your own with a `word` line.
set  title  Wording
palette
  worn   #b42318  dark #ff8a80
  long   #175cd3  dark #8ab8ff
  weak   #8a5a00  dark #f5c451
class worn  { text-decoration: underline wavy 1px var(--worn); text-underline-offset: 0.2em }
class long  { text-decoration: underline wavy 1px var(--long); text-underline-offset: 0.2em }
class weak  { text-decoration: underline dotted 2px var(--weak); text-underline-offset: 0.2em }
word  at the end of the day  -> span.worn
word  At the end of the day  -> span.worn
word  think outside the box  -> span.worn
word  Think outside the box  -> span.worn
word  low-hanging fruit  -> span.worn
word  Low-hanging fruit  -> span.worn
word  move the needle  -> span.worn
word  Move the needle  -> span.worn
word  circle back  -> span.worn
word  Circle back  -> span.worn
word  touch base  -> span.worn
word  Touch base  -> span.worn
word  deep dive  -> span.worn
word  Deep dive  -> span.worn
word  game changer  -> span.worn
word  Game changer  -> span.worn
word  game-changer  -> span.worn
word  Game-changer  -> span.worn
word  best of breed  -> span.worn
word  Best of breed  -> span.worn
word  take it to the next level  -> span.worn
word  Take it to the next level  -> span.worn
word  the fact of the matter is  -> span.worn
word  The fact of the matter is  -> span.worn
word  when all is said and done  -> span.worn
word  When all is said and done  -> span.worn
word  hit the ground running  -> span.worn
word  Hit the ground running  -> span.worn
word  push the envelope  -> span.worn
word  Push the envelope  -> span.worn
word  paradigm shift  -> span.worn
word  Paradigm shift  -> span.worn
word  win-win  -> span.worn
word  Win-win  -> span.worn
word  boil the ocean  -> span.worn
word  Boil the ocean  -> span.worn
word  needless to say  -> span.worn
word  Needless to say  -> span.worn
word  it goes without saying  -> span.worn
word  It goes without saying  -> span.worn
word  last but not least  -> span.worn
word  Last but not least  -> span.worn
word  in this day and age  -> span.worn
word  In this day and age  -> span.worn
word  a perfect storm  -> span.worn
word  A perfect storm  -> span.worn
word  back to the drawing board  -> span.worn
word  Back to the drawing board  -> span.worn
word  tip of the iceberg  -> span.worn
word  Tip of the iceberg  -> span.worn
word  back to square one  -> span.worn
word  Back to square one  -> span.worn
word  double-edged sword  -> span.worn
word  Double-edged sword  -> span.worn
word  only time will tell  -> span.worn
word  Only time will tell  -> span.worn
word  the elephant in the room  -> span.worn
word  The elephant in the room  -> span.worn
word  at this moment in time  -> span.worn
word  At this moment in time  -> span.worn
word  reinvent the wheel  -> span.worn
word  Reinvent the wheel  -> span.worn
word  ahead of the curve  -> span.worn
word  Ahead of the curve  -> span.worn
word  bring to the table  -> span.worn
word  Bring to the table  -> span.worn
word  on the same page  -> span.worn
word  On the same page  -> span.worn
word  cutting-edge  -> span.worn
word  Cutting-edge  -> span.worn
word  world-class  -> span.worn
word  World-class  -> span.worn
word  state-of-the-art  -> span.worn
word  State-of-the-art  -> span.worn
word  synergy  -> span.worn
word  Synergy  -> span.worn
word  seamless  -> span.worn
word  Seamless  -> span.worn
word  in order to  -> span.long  title="to"
word  In order to  -> span.long  title="to"
word  due to the fact that  -> span.long  title="because"
word  Due to the fact that  -> span.long  title="because"
word  at this point in time  -> span.long  title="now"
word  At this point in time  -> span.long  title="now"
word  in the event that  -> span.long  title="if"
word  In the event that  -> span.long  title="if"
word  a large number of  -> span.long  title="many"
word  A large number of  -> span.long  title="many"
word  a majority of  -> span.long  title="most"
word  A majority of  -> span.long  title="most"
word  for the purpose of  -> span.long  title="to"
word  For the purpose of  -> span.long  title="to"
word  in spite of the fact that  -> span.long  title="although"
word  In spite of the fact that  -> span.long  title="although"
word  with regard to  -> span.long  title="about"
word  With regard to  -> span.long  title="about"
word  in regard to  -> span.long  title="about"
word  In regard to  -> span.long  title="about"
word  with reference to  -> span.long  title="about"
word  With reference to  -> span.long  title="about"
word  has the ability to  -> span.long  title="can"
word  Has the ability to  -> span.long  title="can"
word  is able to  -> span.long  title="can"
word  Is able to  -> span.long  title="can"
word  are able to  -> span.long  title="can"
word  Are able to  -> span.long  title="can"
word  in the near future  -> span.long  title="soon"
word  In the near future  -> span.long  title="soon"
word  on a regular basis  -> span.long  title="often"
word  On a regular basis  -> span.long  title="often"
word  on a daily basis  -> span.long  title="every day"
word  On a daily basis  -> span.long  title="every day"
word  prior to  -> span.long  title="before"
word  Prior to  -> span.long  title="before"
word  subsequent to  -> span.long  title="after"
word  Subsequent to  -> span.long  title="after"
word  in addition to  -> span.long  title="besides"
word  In addition to  -> span.long  title="besides"
word  in the absence of  -> span.long  title="without"
word  In the absence of  -> span.long  title="without"
word  until such time as  -> span.long  title="until"
word  Until such time as  -> span.long  title="until"
word  the reason why is that  -> span.long  title="because"
word  The reason why is that  -> span.long  title="because"
word  make a decision  -> span.long  title="decide"
word  Make a decision  -> span.long  title="decide"
word  come to a conclusion  -> span.long  title="conclude"
word  Come to a conclusion  -> span.long  title="conclude"
word  give consideration to  -> span.long  title="consider"
word  Give consideration to  -> span.long  title="consider"
word  take into consideration  -> span.long  title="consider"
word  Take into consideration  -> span.long  title="consider"
word  in close proximity to  -> span.long  title="near"
word  In close proximity to  -> span.long  title="near"
word  utilise  -> span.long  title="use"
word  Utilise  -> span.long  title="use"
word  utilize  -> span.long  title="use"
word  Utilize  -> span.long  title="use"
word  utilisation  -> span.long  title="use"
word  Utilisation  -> span.long  title="use"
word  utilization  -> span.long  title="use"
word  Utilization  -> span.long  title="use"
word  commence  -> span.long  title="start"
word  Commence  -> span.long  title="start"
word  terminate  -> span.long  title="end"
word  Terminate  -> span.long  title="end"
word  endeavour  -> span.long  title="try"
word  Endeavour  -> span.long  title="try"
word  facilitate  -> span.long  title="help"
word  Facilitate  -> span.long  title="help"
word  approximately  -> span.long  title="about"
word  Approximately  -> span.long  title="about"
word  numerous  -> span.long  title="many"
word  Numerous  -> span.long  title="many"
word  sufficient  -> span.long  title="enough"
word  Sufficient  -> span.long  title="enough"
word  additional  -> span.long  title="more"
word  Additional  -> span.long  title="more"
word  assistance  -> span.long  title="help"
word  Assistance  -> span.long  title="help"
word  leverage  -> span.long  title="use"
word  Leverage  -> span.long  title="use"
word  end result  -> span.long  title="result"
word  End result  -> span.long  title="result"
word  past history  -> span.long  title="history"
word  Past history  -> span.long  title="history"
word  future plans  -> span.long  title="plans"
word  Future plans  -> span.long  title="plans"
word  each and every  -> span.long  title="every"
word  Each and every  -> span.long  title="every"
word  first and foremost  -> span.long  title="first"
word  First and foremost  -> span.long  title="first"
word  absolutely essential  -> span.long  title="essential"
word  Absolutely essential  -> span.long  title="essential"
word  completely finished  -> span.long  title="finished"
word  Completely finished  -> span.long  title="finished"
word  very  -> span.weak
word  Very  -> span.weak
word  really  -> span.weak
word  Really  -> span.weak
word  quite  -> span.weak
word  Quite  -> span.weak
word  rather  -> span.weak
word  Rather  -> span.weak
word  somewhat  -> span.weak
word  Somewhat  -> span.weak
word  basically  -> span.weak
word  Basically  -> span.weak
word  actually  -> span.weak
word  Actually  -> span.weak
word  literally  -> span.weak
word  Literally  -> span.weak
word  simply  -> span.weak
word  Simply  -> span.weak
word  just  -> span.weak
word  Just  -> span.weak
word  perhaps  -> span.weak
word  Perhaps  -> span.weak
word  arguably  -> span.weak
word  Arguably  -> span.weak
word  fairly  -> span.weak
word  Fairly  -> span.weak
word  sort of  -> span.weak
word  Sort of  -> span.weak
word  kind of  -> span.weak
word  Kind of  -> span.weak
word  a bit  -> span.weak
word  A bit  -> span.weak
word  obviously  -> span.weak
word  Obviously  -> span.weak
word  clearly  -> span.weak
word  Clearly  -> span.weak
word  of course  -> span.weak
word  Of course  -> span.weak
word  in my opinion  -> span.weak
word  In my opinion  -> span.weak
word  I think that  -> span.weak
word  it seems that  -> span.weak
word  It seems that  -> span.weak
~~~
