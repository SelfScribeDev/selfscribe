~~~ selfscribe
palette  accent  #7c5cff  dark #b197fc
palette
  soft     color-mix(in srgb, var(--accent) 12%, transparent)   # derived from accent
  sunrise  linear-gradient(90deg, var(--soft), transparent)
  Bad      red
  glow     linear-gradient(red, blue) dark blue
  empty
  ui-fg    red
palette  accent  crimson
line  ! _  -> p  { color: var(--accent); background: var(--soft) }
~~~
! A palette names values; rules read them as var(--name).
